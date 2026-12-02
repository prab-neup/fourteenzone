from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Query

from app.api.deps import AdminUser, DbSession
from app.api.routes.bookings import notify
from app.schemas.admin import DashboardStats
from app.schemas.booking import BookingDetail, BookingFilters, BookingOut, BookingStatusUpdate
from app.schemas.common import ErrorResponse, Page
from app.services import booking_service, stats_service

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    responses={401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}},
)


@router.get("/stats", response_model=DashboardStats)
def stats(db: DbSession, _: AdminUser):
    """Headline numbers for the admin dashboard."""
    return stats_service.dashboard_stats(db)


@router.get("/bookings", response_model=Page[BookingOut])
def list_all_bookings(filters: Annotated[BookingFilters, Query()], db: DbSession, _: AdminUser):
    """All customer bookings, filterable by status, date range, service, customer and search text."""
    return booking_service.list_bookings(db, filters)


@router.get("/bookings/{booking_id}", response_model=BookingDetail, responses={404: {"model": ErrorResponse}})
def get_booking(booking_id: int, db: DbSession, admin: AdminUser):
    return booking_service.get_booking(db, booking_id, admin)


@router.patch(
    "/bookings/{booking_id}/status",
    response_model=BookingDetail,
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse, "description": "Invalid transition"}},
)
def update_booking_status(
    booking_id: int, data: BookingStatusUpdate, db: DbSession, admin: AdminUser, background: BackgroundTasks
):
    """Move a booking through its lifecycle. Invalid transitions are rejected with 409."""
    booking = booking_service.update_status(db, booking_id, admin, data)
    notify(background, booking)
    return booking
