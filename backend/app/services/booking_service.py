"""Booking use cases.

Concurrency strategy for creating bookings:
  1. The customer row and the service row are locked with SELECT ... FOR UPDATE (always in that order,
     so concurrent transactions cannot deadlock). Two requests for the same service are therefore
     serialised and the second one sees the first one's booking in its overlap check.
  2. A PostgreSQL exclusion constraint (ex_bookings_no_overlap) guarantees at the database level that
     no two active bookings of a service overlap, even if some future code path skips step 1.

Status changes lock the booking row so two admins cannot apply conflicting transitions at once.
"""

import logging
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import Select, asc, desc, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import settings
from app.core.exceptions import (
    BusinessRuleError,
    ConflictError,
    InvalidStatusTransitionError,
    NotFoundError,
)
from app.models import Booking, BookingStatus, BookingStatusHistory, Service, User
from app.schemas.booking import BookingCreate, BookingFilters, BookingOut, BookingStatusUpdate
from app.schemas.common import Page, SortOrder
from app.services import booking_rules

logger = logging.getLogger(__name__)

_LIST_LOADERS = (joinedload(Booking.service), joinedload(Booking.customer))
_DETAIL_LOADERS = (
    *_LIST_LOADERS,
    selectinload(Booking.status_history).joinedload(BookingStatusHistory.changed_by),
)


# --------------------------------------------------------------------------- helpers


def _day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=settings.business_tz)


def _validate_booking_window(service: Service, start: datetime, end: datetime) -> None:
    now = datetime.now(UTC)
    if start < now + timedelta(minutes=settings.MIN_BOOKING_LEAD_MINUTES):
        raise BusinessRuleError(
            f"Bookings must be made at least {settings.MIN_BOOKING_LEAD_MINUTES} minutes in advance",
            code="BOOKING_TOO_SOON",
        )
    if start > now + timedelta(days=settings.MAX_BOOKING_DAYS_AHEAD):
        raise BusinessRuleError(
            f"Bookings can be made at most {settings.MAX_BOOKING_DAYS_AHEAD} days in advance",
            code="BOOKING_TOO_FAR",
        )

    tz = settings.business_tz
    local_start, local_end = start.astimezone(tz), end.astimezone(tz)
    if (
        local_start.date() != local_end.date()
        or local_start.time() < service.opening_time
        or local_end.time() > service.closing_time
    ):
        raise BusinessRuleError(
            f"{service.name} can only be booked between {service.opening_time:%H:%M} and "
            f"{service.closing_time:%H:%M} ({settings.BUSINESS_TIMEZONE}), and must finish by closing time",
            code="OUTSIDE_OPENING_HOURS",
        )


def _overlapping(start: datetime, end: datetime) -> list:
    return [
        Booking.status != BookingStatus.CANCELLED,
        Booking.start_time < end,
        Booking.end_time > start,
    ]


def _get_with_relations(db: Session, booking_id: int) -> Booking:
    booking = db.scalar(select(Booking).options(*_DETAIL_LOADERS).where(Booking.id == booking_id))
    if booking is None:
        raise NotFoundError("Booking not found")
    return booking


def _lock_booking(db: Session, booking_id: int) -> Booking:
    booking = db.scalar(select(Booking).where(Booking.id == booking_id).with_for_update())
    if booking is None:
        raise NotFoundError("Booking not found")
    return booking


def _change_status(
    booking: Booking, new_status: BookingStatus, actor: User, note: str | None
) -> None:
    booking_rules.ensure_valid_transition(booking.status, new_status)
    booking.status_history.append(
        BookingStatusHistory(
            from_status=booking.status, to_status=new_status, changed_by_id=actor.id, note=note
        )
    )
    if new_status == BookingStatus.CANCELLED:
        booking.cancelled_at = datetime.now(UTC)
        booking.cancellation_reason = note
    booking.status = new_status


# --------------------------------------------------------------------------- commands


def create_booking(db: Session, customer: User, data: BookingCreate) -> Booking:
    # Lock order: customer, then service (see module docstring).
    db.execute(select(User.id).where(User.id == customer.id).with_for_update())
    service = db.scalar(select(Service).where(Service.id == data.service_id).with_for_update())
    if service is None or not service.is_active:
        raise NotFoundError("Service not found or not currently available")

    start = data.start_time.astimezone(UTC)
    end = start + timedelta(minutes=service.duration_minutes)
    _validate_booking_window(service, start, end)

    if db.scalar(select(Booking.id).where(Booking.service_id == service.id, *_overlapping(start, end)).limit(1)):
        raise ConflictError("This time slot is already booked. Please choose another time.", code="SLOT_UNAVAILABLE")
    if db.scalar(select(Booking.id).where(Booking.customer_id == customer.id, *_overlapping(start, end)).limit(1)):
        raise ConflictError("You already have another booking at this time.", code="CUSTOMER_DOUBLE_BOOKING")

    booking = Booking(
        customer_id=customer.id,
        service_id=service.id,
        start_time=start,
        end_time=end,
        price=service.price,
        contact_phone=data.contact_phone,
        service_address=data.service_address,
        customer_notes=data.customer_notes,
        status=BookingStatus.PENDING,
    )
    booking.status_history.append(
        BookingStatusHistory(from_status=None, to_status=BookingStatus.PENDING, changed_by_id=customer.id)
    )
    db.add(booking)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if "ex_bookings_no_overlap" in str(exc.orig):
            raise ConflictError("This time slot was just booked by someone else.", code="SLOT_UNAVAILABLE") from exc
        raise

    logger.info("Booking created id=%s customer=%s service=%s start=%s", booking.id, customer.id, service.id, start)
    return _get_with_relations(db, booking.id)


def cancel_booking(db: Session, booking_id: int, user: User, reason: str | None) -> Booking:
    booking = _lock_booking(db, booking_id)
    if booking.customer_id != user.id and not user.is_admin:
        raise NotFoundError("Booking not found")

    if not user.is_admin:
        if booking.status not in booking_rules.CUSTOMER_CANCELLABLE:
            raise InvalidStatusTransitionError(
                f"A {booking.status} booking can no longer be cancelled", code="NOT_CANCELLABLE"
            )
        if not booking_rules.customer_can_cancel(booking.status, booking.start_time):
            raise BusinessRuleError(
                f"Bookings can only be cancelled up to {settings.CANCELLATION_CUTOFF_HOURS} hours "
                "before the start time",
                code="CANCELLATION_WINDOW_PASSED",
            )

    _change_status(booking, BookingStatus.CANCELLED, user, reason or "Cancelled by customer")
    db.commit()
    logger.info("Booking cancelled id=%s by user=%s", booking.id, user.id)
    return _get_with_relations(db, booking.id)


def update_status(db: Session, booking_id: int, admin: User, data: BookingStatusUpdate) -> Booking:
    booking = _lock_booking(db, booking_id)
    previous = booking.status
    _change_status(booking, data.status, admin, data.note)
    db.commit()
    logger.info("Booking status changed id=%s %s -> %s by admin=%s", booking.id, previous, data.status, admin.id)
    return _get_with_relations(db, booking.id)


# --------------------------------------------------------------------------- queries


def get_booking(db: Session, booking_id: int, user: User) -> Booking:
    booking = _get_with_relations(db, booking_id)
    # Customers get a 404 (not 403) for other people's bookings so ids can't be probed.
    if booking.customer_id != user.id and not user.is_admin:
        raise NotFoundError("Booking not found")
    return booking


def _filtered(stmt: Select, filters: BookingFilters, *, admin_view: bool) -> Select:
    if filters.status:
        stmt = stmt.where(Booking.status == filters.status)
    if filters.service_id:
        stmt = stmt.where(Booking.service_id == filters.service_id)
    if filters.date_from:
        stmt = stmt.where(Booking.start_time >= _day_start(filters.date_from))
    if filters.date_to:
        stmt = stmt.where(Booking.start_time < _day_start(filters.date_to + timedelta(days=1)))
    if admin_view:
        if filters.customer_id:
            stmt = stmt.where(Booking.customer_id == filters.customer_id)
        if filters.q:
            pattern = f"%{filters.q.strip()}%"
            stmt = stmt.join(Booking.customer).where(
                or_(User.full_name.ilike(pattern), User.email.ilike(pattern))
            )
    return stmt


def list_bookings(
    db: Session, filters: BookingFilters, *, customer: User | None = None
) -> Page[BookingOut]:
    """List bookings. With `customer`, only that customer's bookings; otherwise all (admin view)."""
    admin_view = customer is None
    base = select(Booking)
    if customer is not None:
        base = base.where(Booking.customer_id == customer.id)
    base = _filtered(base, filters, admin_view=admin_view)

    total = db.scalar(select(func.count()).select_from(base.with_only_columns(Booking.id).subquery())) or 0

    sort_column = getattr(Booking, filters.sort_by.value)
    direction = asc if filters.order is SortOrder.ASC else desc
    rows = db.scalars(
        base.options(*_LIST_LOADERS)
        .order_by(direction(sort_column), Booking.id.desc())
        .offset(filters.offset)
        .limit(filters.size)
    ).all()
    return Page.build([BookingOut.model_validate(b) for b in rows], total, filters)
