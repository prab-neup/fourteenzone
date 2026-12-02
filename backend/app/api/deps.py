"""Shared FastAPI dependencies: DB session, authentication and role-based authorisation."""

from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import AuthenticationError, PermissionDeniedError
from app.core.security import TokenType, decode_token
from app.db.session import get_db
from app.models import User, UserRole

_bearer = HTTPBearer(auto_error=False, description="Paste the access_token returned by /auth/login")

DbSession = Annotated[Session, Depends(get_db)]
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]


def _user_from_token(db: Session, token: str) -> User:
    try:
        payload = decode_token(token, TokenType.ACCESS)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired", code="TOKEN_EXPIRED") from exc
    except (jwt.PyJWTError, ValueError) as exc:
        raise AuthenticationError("Invalid access token", code="INVALID_TOKEN") from exc

    # The role is read from the database, not trusted from the token, so demoting or disabling a
    # user takes effect immediately rather than when their token expires.
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise AuthenticationError("User not found or disabled", code="INVALID_TOKEN")
    return user


def get_current_user(db: DbSession, credentials: Credentials) -> User:
    if credentials is None:
        raise AuthenticationError("Not authenticated", code="NOT_AUTHENTICATED")
    return _user_from_token(db, credentials.credentials)


def get_optional_user(db: DbSession, credentials: Credentials) -> User | None:
    """For public endpoints that show more to signed-in admins. A bad token is still an error."""
    if credentials is None:
        return None
    return _user_from_token(db, credentials.credentials)


def require_roles(*roles: UserRole):
    def _checker(user: Annotated[User, Depends(get_current_user)]) -> User:
        if user.role not in roles:
            raise PermissionDeniedError("You do not have permission to perform this action")
        return user

    return _checker


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]
AdminUser = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
CustomerUser = Annotated[User, Depends(require_roles(UserRole.CUSTOMER))]
