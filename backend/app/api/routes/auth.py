from fastapi import APIRouter, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.auth import LoginRequest, RefreshRequest, RegisterRequest, TokenPair
from app.schemas.common import ErrorResponse
from app.schemas.user import UserOut
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=UserOut,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"model": ErrorResponse, "description": "Email already registered"}},
)
def register(data: RegisterRequest, db: DbSession):
    """Create a customer account."""
    return auth_service.register(db, data)


@router.post("/login", response_model=TokenPair, responses={401: {"model": ErrorResponse}})
def login(data: LoginRequest, db: DbSession):
    """Exchange email + password for an access token and a refresh token."""
    return auth_service.login(db, data)


@router.post("/refresh", response_model=TokenPair, responses={401: {"model": ErrorResponse}})
def refresh(data: RefreshRequest, db: DbSession):
    """Exchange a valid refresh token for a new token pair."""
    return auth_service.refresh(db, data.refresh_token)


@router.get("/me", response_model=UserOut, responses={401: {"model": ErrorResponse}})
def me(user: CurrentUser):
    """Profile of the authenticated user."""
    return user
