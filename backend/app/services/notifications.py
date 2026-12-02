"""Booking notifications, executed as FastAPI background tasks after the response is sent.

This implementation only logs. Swapping in a real email/SMS provider (or pushing onto a queue such as
Celery/RQ/arq for retries) only touches this module.
"""

import logging

from app.models.enums import BookingStatus

logger = logging.getLogger("app.notifications")

_MESSAGES = {
    BookingStatus.PENDING: "We received your booking #{id} for {service}. We'll confirm it shortly.",
    BookingStatus.CONFIRMED: "Your booking #{id} for {service} is confirmed.",
    BookingStatus.IN_PROGRESS: "Your booking #{id} for {service} is now in progress.",
    BookingStatus.COMPLETED: "Your booking #{id} for {service} is complete. Thank you!",
    BookingStatus.CANCELLED: "Your booking #{id} for {service} was cancelled.",
}


def send_booking_notification(
    *, booking_id: int, recipient_email: str, service_name: str, status: BookingStatus
) -> None:
    try:
        message = _MESSAGES[status].format(id=booking_id, service=service_name)
        logger.info("Notification to %s: %s", recipient_email, message)
    except Exception:  # a failed notification must never affect the booking itself
        logger.exception("Failed to send notification for booking %s", booking_id)
