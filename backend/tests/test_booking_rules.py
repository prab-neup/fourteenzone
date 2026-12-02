"""Pure unit tests for the booking state machine (no database)."""

from datetime import UTC, datetime, timedelta

import pytest

from app.core.exceptions import InvalidStatusTransitionError
from app.models.enums import BookingStatus as S
from app.services import booking_rules

VALID = {
    (S.PENDING, S.CONFIRMED),
    (S.PENDING, S.CANCELLED),
    (S.CONFIRMED, S.IN_PROGRESS),
    (S.CONFIRMED, S.CANCELLED),
    (S.IN_PROGRESS, S.COMPLETED),
}


@pytest.mark.parametrize("current", list(S))
@pytest.mark.parametrize("new", list(S))
def test_transition_matrix(current, new):
    expected = (current, new) in VALID
    assert booking_rules.is_valid_transition(current, new) is expected
    if expected:
        booking_rules.ensure_valid_transition(current, new)
    else:
        with pytest.raises(InvalidStatusTransitionError):
            booking_rules.ensure_valid_transition(current, new)


@pytest.mark.parametrize("terminal", [S.COMPLETED, S.CANCELLED])
def test_terminal_states_have_no_exit(terminal):
    assert booking_rules.allowed_next_statuses(terminal) == []


def test_customer_cancellation_rules():
    now = datetime(2030, 1, 1, 12, 0, tzinfo=UTC)
    far = now + timedelta(days=1)
    near = now + timedelta(minutes=30)
    assert booking_rules.customer_can_cancel(S.PENDING, far, now)
    assert booking_rules.customer_can_cancel(S.CONFIRMED, far, now)
    assert not booking_rules.customer_can_cancel(S.IN_PROGRESS, far, now)
    assert not booking_rules.customer_can_cancel(S.PENDING, near, now)  # inside cut-off
