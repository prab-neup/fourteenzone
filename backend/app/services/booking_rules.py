"""Booking state machine and other pure business rules (no DB access, easy to unit test).

    PENDING ──► CONFIRMED ──► IN_PROGRESS ──► COMPLETED
       │            │
       └────────────┴──► CANCELLED

COMPLETED and CANCELLED are terminal: there is deliberately no transition out of them. Reopening
would need an explicit administrative process (e.g. creating a new booking), not a status flip.
"""

from datetime import UTC, datetime, timedelta

from app.core.config import settings
from app.core.exceptions import InvalidStatusTransitionError
from app.models.enums import BookingStatus

ALLOWED_TRANSITIONS: dict[BookingStatus, tuple[BookingStatus, ...]] = {
    BookingStatus.PENDING: (BookingStatus.CONFIRMED, BookingStatus.CANCELLED),
    BookingStatus.CONFIRMED: (BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED),
    BookingStatus.IN_PROGRESS: (BookingStatus.COMPLETED,),
    BookingStatus.COMPLETED: (),
    BookingStatus.CANCELLED: (),
}

# Statuses in which a customer may cancel their own booking.
CUSTOMER_CANCELLABLE = frozenset({BookingStatus.PENDING, BookingStatus.CONFIRMED})

# Statuses that occupy a time slot.
ACTIVE_STATUSES = frozenset(set(BookingStatus) - {BookingStatus.CANCELLED})


def allowed_next_statuses(current: BookingStatus) -> list[BookingStatus]:
    return list(ALLOWED_TRANSITIONS[current])


def is_valid_transition(current: BookingStatus, new: BookingStatus) -> bool:
    return new in ALLOWED_TRANSITIONS[current]


def ensure_valid_transition(current: BookingStatus, new: BookingStatus) -> None:
    if not is_valid_transition(current, new):
        allowed = ", ".join(allowed_next_statuses(current)) or "none (terminal status)"
        raise InvalidStatusTransitionError(
            f"Cannot change booking status from {current} to {new}. Allowed: {allowed}",
            details={"current": current, "requested": new, "allowed": allowed_next_statuses(current)},
        )


def cancellation_deadline(start_time: datetime) -> datetime:
    return start_time - timedelta(hours=settings.CANCELLATION_CUTOFF_HOURS)


def customer_can_cancel(status: BookingStatus, start_time: datetime, now: datetime | None = None) -> bool:
    now = now or datetime.now(UTC)
    return status in CUSTOMER_CANCELLABLE and now <= cancellation_deadline(start_time)
