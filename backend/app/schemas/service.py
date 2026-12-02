from datetime import datetime, time
from decimal import Decimal
from enum import StrEnum

from pydantic import AwareDatetime, BaseModel, Field, field_validator, model_validator

from app.schemas.common import Money, ORMModel, PaginationParams, SortOrder


class _ServiceFields(BaseModel):
    @field_validator("name", "category", check_fields=False)
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        return v.strip() if isinstance(v, str) else v


class ServiceCreate(_ServiceFields):
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=5000)
    category: str = Field(min_length=2, max_length=60)
    price: Decimal = Field(ge=0, le=Decimal("99999999.99"), decimal_places=2)
    duration_minutes: int = Field(gt=0, le=720)
    is_active: bool = True
    opening_time: time = time(9, 0)
    closing_time: time = time(18, 0)

    @model_validator(mode="after")
    def _check_hours(self) -> "ServiceCreate":
        if self.closing_time <= self.opening_time:
            raise ValueError("closing_time must be after opening_time")
        return self


class ServiceUpdate(_ServiceFields):
    """Partial update: only provided fields are changed."""

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=5000)
    category: str | None = Field(default=None, min_length=2, max_length=60)
    price: Decimal | None = Field(default=None, ge=0, le=Decimal("99999999.99"), decimal_places=2)
    duration_minutes: int | None = Field(default=None, gt=0, le=720)
    is_active: bool | None = None
    opening_time: time | None = None
    closing_time: time | None = None


class ServiceOut(ORMModel):
    id: int
    name: str
    description: str
    category: str
    price: Money
    duration_minutes: int
    is_active: bool
    opening_time: time
    closing_time: time
    created_at: datetime
    updated_at: datetime


class ServiceSummary(ORMModel):
    id: int
    name: str
    category: str
    duration_minutes: int


class ServiceSortField(StrEnum):
    NAME = "name"
    PRICE = "price"
    DURATION = "duration_minutes"
    CREATED_AT = "created_at"


class ServiceFilters(PaginationParams):
    q: str | None = Field(default=None, max_length=100, description="Search in name, description")
    category: str | None = None
    min_price: Decimal | None = Field(default=None, ge=0)
    max_price: Decimal | None = Field(default=None, ge=0)
    include_inactive: bool = Field(default=False, description="Admins only; ignored for other users")
    sort_by: ServiceSortField = ServiceSortField.NAME
    order: SortOrder = SortOrder.ASC


class TimeSlot(BaseModel):
    start_time: AwareDatetime
    end_time: AwareDatetime
    available: bool


class Availability(BaseModel):
    service_id: int
    date: str
    timezone: str
    slots: list[TimeSlot]
