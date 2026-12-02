from datetime import time
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, Numeric, String, Text, Time
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.booking import Booking


class Service(TimestampMixin, Base):
    __tablename__ = "services"
    __table_args__ = (
        CheckConstraint("price >= 0", name="price_non_negative"),
        CheckConstraint("duration_minutes > 0 AND duration_minutes <= 720", name="duration_range"),
        CheckConstraint("closing_time > opening_time", name="opening_hours_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    description: Mapped[str] = mapped_column(Text, default="", server_default="")
    category: Mapped[str] = mapped_column(String(60), index=True)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    duration_minutes: Mapped[int]
    # Availability: a service can be switched off entirely, and is bookable only within its daily hours
    # (interpreted in the configured BUSINESS_TIMEZONE).
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", index=True)
    opening_time: Mapped[time] = mapped_column(Time, default=time(9, 0), server_default="09:00")
    closing_time: Mapped[time] = mapped_column(Time, default=time(18, 0), server_default="18:00")

    bookings: Mapped[list["Booking"]] = relationship(back_populates="service")
