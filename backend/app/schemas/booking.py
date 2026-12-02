from datetime import date, datetime
from enum import StrEnum

from pydantic import AwareDatetime, BaseModel, Field, computed_field, field_validator, model_validator

from app.models.enums import BookingStatus
from app.schemas.auth import validate_phone
from app.schemas.common import Money, ORMModel, PaginationParams, SortOrder
from app.schemas.service import ServiceSummary
from app.schemas.user import UserSummary
from app.services import booking_rules


class BookingCreate(BaseModel):
    service_id: int = Field(gt=0)
    start_time: AwareDatetime = Field(description="ISO-8601 with timezone offset, e.g. 2025-01-31T10:00:00+05:45")
    contact_phone: str = Field(max_length=30)
    service_address: str | None = Field(default=None, max_length=255)
    customer_notes: str | None = Field(default=None, max_length=2000)

    @field_validator("contact_phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        phone = validate_phone(v)
        if not phone:
            raise ValueError("Contact phone is required")
        return phone

    @field_validator("service_address", "customer_notes")
    @classmethod
    def _blank_to_none(cls, v: str | None) -> str | None:
        return v.strip() or None if v else None


class BookingCancel(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class BookingStatusUpdate(BaseModel):
    status: BookingStatus
    note: str | None = Field(default=None, max_length=500)


class StatusHistoryOut(ORMModel):
    id: int
    from_status: BookingStatus | None
    to_status: BookingStatus
    note: str | None
    changed_by: UserSummary | None
    created_at: datetime


class BookingOut(ORMModel):
    id: int
    status: BookingStatus
    start_time: datetime
    end_time: datetime
    price: Money
    contact_phone: str
    service_address: str | None
    customer_notes: str | None
    cancellation_reason: str | None
    cancelled_at: datetime | None
    created_at: datetime
    updated_at: datetime
    service: ServiceSummary
    customer: UserSummary

    @computed_field  # type: ignore[prop-decorator]
    @property
    def allowed_transitions(self) -> list[BookingStatus]:
        """Statuses an admin may move this booking to next."""
        return booking_rules.allowed_next_statuses(self.status)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def can_cancel(self) -> bool:
        """Whether the customer may still cancel this booking themselves."""
        return booking_rules.customer_can_cancel(self.status, self.start_time)


class BookingDetail(BookingOut):
    status_history: list[StatusHistoryOut]


class BookingSortField(StrEnum):
    START_TIME = "start_time"
    CREATED_AT = "created_at"
    STATUS = "status"
    PRICE = "price"


class BookingFilters(PaginationParams):
    status: BookingStatus | None = None
    date_from: date | None = Field(default=None, description="Bookings starting on/after this date")
    date_to: date | None = Field(default=None, description="Bookings starting on/before this date")
    service_id: int | None = None
    customer_id: int | None = Field(default=None, description="Admin only")
    q: str | None = Field(default=None, max_length=100, description="Admin only: customer name/email")
    sort_by: BookingSortField = BookingSortField.START_TIME
    order: SortOrder = SortOrder.DESC

    @model_validator(mode="after")
    def _date_range(self) -> "BookingFilters":
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("date_from must be on or before date_to")
        return self
