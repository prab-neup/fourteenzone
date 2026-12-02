import logging

import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AuthenticationError, ConflictError
from app.core.security import TokenType, create_token, decode_token, hash_password, verify_password
from app.models import User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest, TokenPair

logger = logging.getLogger(__name__)

# Used to spend the same bcrypt time when the email doesn't exist, so response timing
# doesn't reveal which emails are registered.
_DUMMY_HASH = hash_password("dummy-password-for-timing")


def register(db: Session, data: RegisterRequest) -> User:
    """Public registration always creates a CUSTOMER. Admins are provisioned by the seed script."""
    if db.scalar(select(User.id).where(User.email == data.email)):
        raise ConflictError("An account with this email already exists", code="EMAIL_TAKEN")

    user = User(
        email=data.email,
        full_name=data.full_name,
        phone=data.phone,
        hashed_password=hash_password(data.password),
        role=UserRole.CUSTOMER,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:  # concurrent registration with the same email
        db.rollback()
        raise ConflictError("An account with this email already exists", code="EMAIL_TAKEN") from exc
    logger.info("User registered id=%s", user.id)
    return user


def issue_tokens(user: User) -> TokenPair:
    return TokenPair(
        access_token=create_token(user.id, TokenType.ACCESS, {"role": user.role.value}),
        refresh_token=create_token(user.id, TokenType.REFRESH),
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def login(db: Session, data: LoginRequest) -> TokenPair:
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None:
        verify_password(data.password, _DUMMY_HASH)
        raise AuthenticationError("Invalid email or password", code="INVALID_CREDENTIALS")
    if not verify_password(data.password, user.hashed_password):
        logger.info("Failed login for user id=%s", user.id)
        raise AuthenticationError("Invalid email or password", code="INVALID_CREDENTIALS")
    if not user.is_active:
        raise AuthenticationError("This account is disabled", code="ACCOUNT_DISABLED")
    return issue_tokens(user)


def refresh(db: Session, refresh_token: str) -> TokenPair:
    try:
        payload = decode_token(refresh_token, TokenType.REFRESH)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Refresh token has expired", code="TOKEN_EXPIRED") from exc
    except (jwt.PyJWTError, ValueError) as exc:
        raise AuthenticationError("Invalid refresh token", code="INVALID_TOKEN") from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AuthenticationError("User not found or disabled", code="INVALID_TOKEN")
    return issue_tokens(user)
