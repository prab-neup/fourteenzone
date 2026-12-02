from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import AdminUser, DbSession
from app.schemas.common import ErrorResponse, Page
from app.schemas.user import UserFilters, UserOut
from app.services import user_service

router = APIRouter(
    prefix="/users",
    tags=["Users"],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
)


@router.get("", response_model=Page[UserOut])
def list_users(filters: Annotated[UserFilters, Query()], db: DbSession, _: AdminUser):
    """Admin: list users with search, role/active filters and pagination."""
    return user_service.list_users(db, filters)
