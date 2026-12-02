import logging
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import BusinessRuleError, ConflictError, NotFoundError
from app.models import Booking, BookingStatus, Service
from app.schemas.common import Page, SortOrder
from app.schemas.service import (
    Availability,
    ServiceCreate,
    ServiceFilters,
    ServiceOut,
    ServiceUpdate,
    TimeSlot,
)
from app.services.cache import service_cache

logger = logging.getLogger(__name__)


def list_services(db: Session, filters: ServiceFilters, *, is_admin: bool) -> dict[str, Any]:
    include_inactive = filters.include_inactive and is_admin
    # Only the public (active-only) catalogue is cached; admin views always read fresh data.
    cacheable = not include_inactive
    cache_params = filters.model_dump(mode="json", exclude={"include_inactive"})
    if cacheable and (cached := service_cache.get(cache_params)) is not None:
        return cached

    conditions = []
    if not include_inactive:
        conditions.append(Service.is_active.is_(True))
    if filters.q:
        pattern = f"%{filters.q.strip()}%"
        conditions.append(or_(Service.name.ilike(pattern), Service.description.ilike(pattern)))
    if filters.category:
        conditions.append(func.lower(Service.category) == filters.category.strip().lower())
    if filters.min_price is not None:
        conditions.append(Service.price >= filters.min_price)
    if filters.max_price is not None:
        conditions.append(Service.price <= filters.max_price)

    sort_column = getattr(Service, filters.sort_by.value)
    direction = asc if filters.order is SortOrder.ASC else desc

    total = db.scalar(select(func.count(Service.id)).where(*conditions)) or 0
    services = db.scalars(
        select(Service)
        .where(*conditions)
        .order_by(direction(sort_column), Service.id)
        .offset(filters.offset)
        .limit(filters.size)
    ).all()
    page = Page.build([ServiceOut.model_validate(s) for s in services], total, filters).model_dump(mode="json")

    if cacheable:
        service_cache.set(cache_params, page)
    return page


def list_categories(db: Session) -> list[str]:
    return list(
        db.scalars(
            select(Service.category).where(Service.is_active.is_(True)).distinct().order_by(Service.category)
        ).all()
    )


def get_service(db: Session, service_id: int, *, is_admin: bool = False) -> Service:
    service = db.get(Service, service_id)
    # Inactive services are invisible to customers, so they get the same 404 as a missing one.
    if service is None or (not service.is_active and not is_admin):
        raise NotFoundError("Service not found")
    return service


def _ensure_name_available(db: Session, name: str, exclude_id: int | None = None) -> None:
    stmt = select(Service.id).where(func.lower(Service.name) == name.lower())
    if exclude_id is not None:
        stmt = stmt.where(Service.id != exclude_id)
    if db.scalar(stmt):
        raise ConflictError("A service with this name already exists", code="SERVICE_NAME_TAKEN")


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError("A service with this name already exists", code="SERVICE_NAME_TAKEN") from exc
    service_cache.invalidate()


def create_service(db: Session, data: ServiceCreate) -> Service:
    _ensure_name_available(db, data.name)
    service = Service(**data.model_dump())
    db.add(service)
    _commit(db)
    logger.info("Service created id=%s name=%r", service.id, service.name)
    return service


def update_service(db: Session, service_id: int, data: ServiceUpdate) -> Service:
    service = get_service(db, service_id, is_admin=True)
    changes = data.model_dump(exclude_unset=True)
    # Explicit nulls on non-nullable fields are treated as "not provided".
    changes = {k: v for k, v in changes.items() if v is not None}

    if "name" in changes:
        _ensure_name_available(db, changes["name"], exclude_id=service.id)
    opening = changes.get("opening_time", service.opening_time)
    closing = changes.get("closing_time", service.closing_time)
    if closing <= opening:
        raise BusinessRuleError("closing_time must be after opening_time")

    for field, value in changes.items():
        setattr(service, field, value)
    _commit(db)
    logger.info("Service updated id=%s fields=%s", service.id, sorted(changes))
    return service


def delete_service(db: Session, service_id: int) -> None:
    """Hard-delete a service that was never booked. Booked services must be deactivated instead,
    so that booking history keeps pointing at a real service."""
    service = get_service(db, service_id, is_admin=True)
    if db.scalar(select(Booking.id).where(Booking.service_id == service_id).limit(1)):
        raise ConflictError(
            "This service has bookings and cannot be deleted. Deactivate it instead.",
            code="SERVICE_HAS_BOOKINGS",
        )
    db.delete(service)
    db.commit()
    service_cache.invalidate()
    logger.info("Service deleted id=%s", service_id)


def get_availability(db: Session, service_id: int, day: date, *, is_admin: bool = False) -> Availability:
    """Split the service's opening hours on `day` into consecutive slots of its duration and
    flag which ones can still be booked."""
    service = get_service(db, service_id, is_admin=is_admin)
    tz = settings.business_tz
    day_open = datetime.combine(day, service.opening_time, tzinfo=tz)
    day_close = datetime.combine(day, service.closing_time, tzinfo=tz)
    step = timedelta(minutes=service.duration_minutes)

    booked = db.execute(
        select(Booking.start_time, Booking.end_time).where(
            Booking.service_id == service_id,
            Booking.status != BookingStatus.CANCELLED,
            Booking.start_time < day_close,
            Booking.end_time > day_open,
        )
    ).all()

    now = datetime.now(UTC)
    earliest = now + timedelta(minutes=settings.MIN_BOOKING_LEAD_MINUTES)
    latest = now + timedelta(days=settings.MAX_BOOKING_DAYS_AHEAD)

    slots: list[TimeSlot] = []
    cursor = day_open
    while cursor + step <= day_close:
        end = cursor + step
        free = not any(b.start_time < end and b.end_time > cursor for b in booked)
        slots.append(
            TimeSlot(
                start_time=cursor,
                end_time=end,
                available=service.is_active and free and earliest <= cursor <= latest,
            )
        )
        cursor = end

    return Availability(
        service_id=service_id, date=day.isoformat(), timezone=settings.BUSINESS_TIMEZONE, slots=slots
    )
