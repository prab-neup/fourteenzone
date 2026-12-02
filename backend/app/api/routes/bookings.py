from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Query, status

from app.api.deps import CurrentUser, CustomerUser, DbSession
from app.models import Booking
from app.schemas.booking import BookingCancel, BookingCreate, BookingDetail, BookingFilters, BookingOut
from app.schemas.common import ErrorResponse, Page
from app.services import booking_service
from app.services.notifications import send_booking_notification

router = APIRouter(prefix="/bookings", tags=["Bookings"])


def notify(background: BackgroundTasks, booking: Booking) -> None:
    background.add_task(
        send_booking_notification,
        booking_id=booking.id,
        recipient_email=booking.customer.email,
        service_name=booking.service.name,
        status=booking.status,
    )


@router.post(
    "",
    response_model=BookingDetail,
    status_code=status.HTTP_201_CREATED,
    responses={
        404: {"model": ErrorResponse, "description": "Service missing or inactive"},
        409: {"model": ErrorResponse, "description": "Time slot already booked"},
        422: {"model": ErrorResponse, "description": "Validation / business rule violation"},
    },
)
def create_booking(data: BookingCreate, db: DbSession, user: CustomerUser, background: BackgroundTasks):
    """Customer: book a service for a given start time. The end time is derived from the service duration."""
    booking = booking_service.create_booking(db, user, data)
    notify(background, booking)
    return booking


@router.get("", response_model=Page[BookingOut])
def my_bookings(filters: Annotated[BookingFilters, Query()], db: DbSession, user: CurrentUser):
    """The current user's bookings (booking history), with filters, sorting and pagination."""
    return booking_service.list_bookings(db, filters, customer=user)


@router.get("/{booking_id}", response_model=BookingDetail, responses={404: {"model": ErrorResponse}})
def get_booking(booking_id: int, db: DbSession, user: CurrentUser):
    """Booking details incl. status history. Customers can only see their own bookings."""
    return booking_service.get_booking(db, booking_id, user)


@router.post(
    "/{booking_id}/cancel",
    response_model=BookingDetail,
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
def cancel_booking(
    booking_id: int, db: DbSession, user: CurrentUser, background: BackgroundTasks, data: BookingCancel | None = None
):
    """Cancel a PENDING or CONFIRMED booking, up to the cancellation cut-off before its start time."""
    booking = booking_service.cancel_booking(db, booking_id, user, data.reason if data else None)
    notify(background, booking)
    return booking
