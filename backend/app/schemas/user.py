from datetime import datetime

from pydantic import EmailStr, Field

from app.models.enums import UserRole
from app.schemas.common import ORMModel, PaginationParams


class UserSummary(ORMModel):
    id: int
    full_name: str
    email: EmailStr


class UserOut(ORMModel):
    id: int
    email: EmailStr
    full_name: str
    phone: str | None
    role: UserRole
    is_active: bool
    created_at: datetime


class UserFilters(PaginationParams):
    q: str | None = Field(default=None, max_length=100, description="Search by name or email")
    role: UserRole | None = None
    is_active: bool | None = None
