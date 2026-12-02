import threading
from datetime import datetime, timedelta

from app.core.config import settings
from tests.conftest import book, create_user, future_slot, login


def _status(client, admin_headers, booking_id, status, note=None):
    return client.patch(
        f"/api/v1/admin/bookings/{booking_id}/status", json={"status": status, "note": note}, headers=admin_headers
    )


def test_create_booking(client, customer_headers, service):
    start = future_slot()
    resp = book(client, customer_headers, service["id"], start, customer_notes="Gate code 1234")
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["status"] == "PENDING"
    assert body["price"] == 120.0
    assert datetime.fromisoformat(body["end_time"]) - datetime.fromisoformat(body["start_time"]) == timedelta(hours=1)
    assert body["allowed_transitions"] == ["CONFIRMED", "CANCELLED"]
    assert body["can_cancel"] is True
    assert body["status_history"][0]["to_status"] == "PENDING"


def test_admin_cannot_book(client, admin_headers, service):
    assert book(client, admin_headers, service["id"], future_slot()).status_code == 403


def test_booking_requires_timezone_and_phone(client, customer_headers, service):
    naive = future_slot().replace(tzinfo=None).isoformat()
    resp = client.post(
        "/api/v1/bookings",
        json={"service_id": service["id"], "start_time": naive, "contact_phone": "+15550101"},
        headers=customer_headers,
    )
    assert resp.status_code == 422
    resp = book(client, customer_headers, service["id"], future_slot(), contact_phone="abc")
    assert resp.status_code == 422


def test_booking_in_the_past_rejected(client, customer_headers, service):
    resp = book(client, customer_headers, service["id"], datetime.now(settings.business_tz) - timedelta(days=1))
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "BOOKING_TOO_SOON"


def test_booking_outside_opening_hours_rejected(client, customer_headers, service):
    resp = book(client, customer_headers, service["id"], future_slot(hour=17, minute=30))  # would end 18:30
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "OUTSIDE_OPENING_HOURS"
    assert book(client, customer_headers, service["id"], future_slot(hour=7)).status_code == 422


def test_booking_inactive_service_rejected(client, admin_headers, customer_headers, service):
    client.patch(f"/api/v1/services/{service['id']}", json={"is_active": False}, headers=admin_headers)
    assert book(client, customer_headers, service["id"], future_slot()).status_code == 404


def test_double_booking_rejected(client, customer_headers, other_customer_headers, service):
    assert book(client, customer_headers, service["id"], future_slot(hour=10)).status_code == 201
    resp = book(client, other_customer_headers, service["id"], future_slot(hour=10, minute=30))  # overlaps
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "SLOT_UNAVAILABLE"
    # back-to-back is fine
    assert book(client, other_customer_headers, service["id"], future_slot(hour=11)).status_code == 201


def test_customer_cannot_double_book_themselves(client, admin_headers, customer_headers, service):
    other = client.post(
        "/api/v1/services",
        json={"name": "Massage", "category": "Wellness", "price": "50", "duration_minutes": 60},
        headers=admin_headers,
    ).json()
    assert book(client, customer_headers, service["id"], future_slot(hour=10)).status_code == 201
    resp = book(client, customer_headers, other["id"], future_slot(hour=10))
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "CUSTOMER_DOUBLE_BOOKING"


def test_cancelled_slot_can_be_rebooked(client, customer_headers, other_customer_headers, service):
    booking = book(client, customer_headers, service["id"], future_slot()).json()
    client.post(f"/api/v1/bookings/{booking['id']}/cancel", json={"reason": "Plans changed"}, headers=customer_headers)
    assert book(client, other_customer_headers, service["id"], future_slot()).status_code == 201


def test_concurrent_requests_for_same_slot_only_one_wins(client, service):
    headers = []
    for i in range(5):
        create_user(f"racer{i}@test.com")
        headers.append(login(client, f"racer{i}@test.com"))

    start = future_slot(hour=14)
    barrier = threading.Barrier(len(headers))
    results: list[int] = []

    def attempt(h):
        barrier.wait()
        results.append(book(client, h, service["id"], start).status_code)

    threads = [threading.Thread(target=attempt, args=(h,)) for h in headers]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert sorted(results) == [201, 409, 409, 409, 409]


def test_my_bookings_only_lists_own(client, customer_headers, other_customer_headers, service):
    book(client, customer_headers, service["id"], future_slot(hour=10))
    book(client, other_customer_headers, service["id"], future_slot(hour=12))
    resp = client.get("/api/v1/bookings", headers=customer_headers)
    assert resp.status_code == 200
    assert resp.json()["total"] == 1


def test_customer_cannot_see_or_cancel_others_booking(client, customer_headers, other_customer_headers, service):
    booking = book(client, customer_headers, service["id"], future_slot()).json()
    assert client.get(f"/api/v1/bookings/{booking['id']}", headers=other_customer_headers).status_code == 404
    resp = client.post(f"/api/v1/bookings/{booking['id']}/cancel", headers=other_customer_headers)
    assert resp.status_code == 404
    assert client.get(f"/api/v1/bookings/{booking['id']}", headers=customer_headers).json()["status"] == "PENDING"


def test_customer_cannot_use_admin_endpoints(client, customer_headers, service):
    booking = book(client, customer_headers, service["id"], future_slot()).json()
    assert client.get("/api/v1/admin/bookings", headers=customer_headers).status_code == 403
    assert _status(client, customer_headers, booking["id"], "CONFIRMED").status_code == 403


def test_cancel_own_booking(client, customer_headers, service):
    booking = book(client, customer_headers, service["id"], future_slot()).json()
    resp = client.post(f"/api/v1/bookings/{booking['id']}/cancel", json={"reason": "Sick"}, headers=customer_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "CANCELLED"
    assert body["cancellation_reason"] == "Sick"
    assert body["cancelled_at"] is not None
    # cancelling twice is an invalid transition
    resp = client.post(f"/api/v1/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert resp.status_code == 409


def test_cannot_cancel_inside_cutoff_window(client, customer_headers, service, monkeypatch):
    booking = book(client, customer_headers, service["id"], future_slot(days=1)).json()
    monkeypatch.setattr(settings, "CANCELLATION_CUTOFF_HOURS", 24 * 7)
    resp = client.post(f"/api/v1/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "CANCELLATION_WINDOW_PASSED"


def test_customer_cannot_cancel_in_progress(client, admin_headers, customer_headers, service):
    booking = book(client, customer_headers, service["id"], future_slot()).json()
    _status(client, admin_headers, booking["id"], "CONFIRMED")
    _status(client, admin_headers, booking["id"], "IN_PROGRESS")
    resp = client.post(f"/api/v1/bookings/{booking['id']}/cancel", headers=customer_headers)
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "NOT_CANCELLABLE"


def test_full_lifecycle_and_history(client, admin_headers, customer_headers, service):
    booking_id = book(client, customer_headers, service["id"], future_slot()).json()["id"]
    for status in ("CONFIRMED", "IN_PROGRESS", "COMPLETED"):
        resp = _status(client, admin_headers, booking_id, status, note=f"-> {status}")
        assert resp.status_code == 200, resp.text
        assert resp.json()["status"] == status

    detail = client.get(f"/api/v1/admin/bookings/{booking_id}", headers=admin_headers).json()
    assert [h["to_status"] for h in detail["status_history"]] == ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED"]
    assert detail["status_history"][1]["changed_by"]["email"] == "admin@test.com"
    assert detail["allowed_transitions"] == []


def test_invalid_transitions_rejected(client, admin_headers, customer_headers, service):
    booking_id = book(client, customer_headers, service["id"], future_slot()).json()["id"]
    resp = _status(client, admin_headers, booking_id, "COMPLETED")  # PENDING -> COMPLETED
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "INVALID_STATUS_TRANSITION"
    assert resp.json()["error"]["details"]["allowed"] == ["CONFIRMED", "CANCELLED"]

    _status(client, admin_headers, booking_id, "CANCELLED", note="No staff available")
    for status in ("PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED"):  # terminal
        assert _status(client, admin_headers, booking_id, status).status_code == 409


def test_admin_list_filters(client, admin_headers, customer_headers, other_customer_headers, service):
    b1 = book(client, customer_headers, service["id"], future_slot(days=2)).json()
    book(client, other_customer_headers, service["id"], future_slot(days=3))
    _status(client, admin_headers, b1["id"], "CONFIRMED")

    def total(**params):
        return client.get("/api/v1/admin/bookings", params=params, headers=admin_headers).json()["total"]

    assert total() == 2
    assert total(status="CONFIRMED") == 1
    assert total(status="PENDING") == 1
    day2 = future_slot(days=2).date().isoformat()
    assert total(date_from=day2, date_to=day2) == 1
    assert total(q="bob") == 1
    resp = client.get(
        "/api/v1/admin/bookings", params={"date_from": "2030-02-01", "date_to": "2030-01-01"}, headers=admin_headers
    )
    assert resp.status_code == 422


def test_admin_stats(client, admin_headers, customer_headers, service):
    booking_id = book(client, customer_headers, service["id"], future_slot()).json()["id"]
    for status in ("CONFIRMED", "IN_PROGRESS", "COMPLETED"):
        _status(client, admin_headers, booking_id, status)
    stats = client.get("/api/v1/admin/stats", headers=admin_headers).json()
    assert stats["total_bookings"] == 1
    assert stats["bookings_by_status"]["COMPLETED"] == 1
    assert stats["completed_revenue"] == 120.0
    assert stats["total_customers"] == 1
