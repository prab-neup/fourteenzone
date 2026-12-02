from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.enums import BookingStatus

if TYPE_CHECKING:
    from app.models.service import Service
    from app.models.user import User

booking_status_enum = Enum(BookingStatus, name="booking_status")


class Booking(TimestampMixin, Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("end_time > start_time", name="time_order"),
        CheckConstraint("price >= 0", name="price_non_negative"),
        Index("ix_bookings_service_id_start_time", "service_id", "start_time"),
        Index("ix_bookings_customer_id_start_time", "customer_id", "start_time"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # RESTRICT: bookings are business records, so users/services with bookings cannot be hard-deleted.
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id", ondelete="RESTRICT"))
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[BookingStatus] = mapped_column(
        booking_status_enum,
        default=BookingStatus.PENDING,
        server_default=BookingStatus.PENDING.value,
        index=True,
    )
    # Snapshot of the service price at booking time, so later price changes don't rewrite history.
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    customer_notes: Mapped[str | None] = mapped_column(Text)
    contact_phone: Mapped[str] = mapped_column(String(30))
    service_address: Mapped[str | None] = mapped_column(String(255))
    cancellation_reason: Mapped[str | None] = mapped_column(String(500))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    customer: Mapped["User"] = relationship(back_populates="bookings", foreign_keys=[customer_id])
    service: Mapped["Service"] = relationship(back_populates="bookings")
    status_history: Mapped[list["BookingStatusHistory"]] = relationship(
        back_populates="booking",
        cascade="all, delete-orphan",
        order_by="BookingStatusHistory.created_at",
    )


# Database-level guarantee against double booking: two non-cancelled bookings of the same service
# may never have overlapping [start, end) ranges. This holds even under concurrent requests and
# complements the application-level check (which exists to give a friendly error message).
Booking.__table__.append_constraint(
    ExcludeConstraint(
        (Booking.__table__.c.service_id, "="),
        (func.tstzrange(Booking.__table__.c.start_time, Booking.__table__.c.end_time), "&&"),
        name="ex_bookings_no_overlap",
        using="gist",
        where=text("status <> 'CANCELLED'"),
    )
)


class BookingStatusHistory(Base):
    """Audit trail of every status change (who, when, from what, to what)."""

    __tablename__ = "booking_status_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[BookingStatus | None] = mapped_column(booking_status_enum)
    to_status: Mapped[BookingStatus] = mapped_column(booking_status_enum)
    changed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    booking: Mapped[Booking] = relationship(back_populates="status_history")
    changed_by: Mapped["User | None"] = relationship()
