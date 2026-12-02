from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models import Booking, BookingStatus, Service, User, UserRole
from app.schemas.admin import DashboardStats


def dashboard_stats(db: Session) -> DashboardStats:
    # A handful of aggregate queries; each one is a single round trip regardless of table size.
    users_row = db.execute(
        select(
            func.count(User.id),
            func.count(case((User.role == UserRole.CUSTOMER, 1))),
        )
    ).one()
    services_row = db.execute(
        select(func.count(Service.id), func.count(case((Service.is_active.is_(True), 1))))
    ).one()
    by_status = dict(db.execute(select(Booking.status, func.count(Booking.id)).group_by(Booking.status)).all())
    upcoming = db.scalar(
        select(func.count(Booking.id)).where(
            Booking.start_time >= datetime.now(UTC),
            Booking.status.in_([BookingStatus.PENDING, BookingStatus.CONFIRMED]),
        )
    )
    revenue = db.scalar(
        select(func.coalesce(func.sum(Booking.price), 0)).where(Booking.status == BookingStatus.COMPLETED)
    )
    return DashboardStats(
        total_users=users_row[0],
        total_customers=users_row[1],
        total_services=services_row[0],
        active_services=services_row[1],
        total_bookings=sum(by_status.values()),
        bookings_by_status={s: by_status.get(s, 0) for s in BookingStatus},
        upcoming_bookings=upcoming or 0,
        completed_revenue=Decimal(revenue or 0),
    )
