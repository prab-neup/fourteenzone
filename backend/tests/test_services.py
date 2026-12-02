from tests.conftest import SERVICE_PAYLOAD, book, future_slot


def _create(client, headers, **overrides):
    return client.post("/api/v1/services", json={**SERVICE_PAYLOAD, **overrides}, headers=headers)


def test_customer_cannot_manage_services(client, customer_headers):
    assert _create(client, customer_headers).status_code == 403
    assert client.post("/api/v1/services", json=SERVICE_PAYLOAD).status_code == 401


def test_admin_crud(client, admin_headers):
    created = _create(client, admin_headers).json()
    assert created["price"] == 120.0

    resp = client.patch(f"/api/v1/services/{created['id']}", json={"price": "99.50"}, headers=admin_headers)
    assert resp.status_code == 200
    assert resp.json()["price"] == 99.5
    assert resp.json()["name"] == SERVICE_PAYLOAD["name"]  # untouched

    assert client.delete(f"/api/v1/services/{created['id']}", headers=admin_headers).status_code == 204
    assert client.get(f"/api/v1/services/{created['id']}").status_code == 404


def test_duplicate_name_conflict(client, admin_headers):
    _create(client, admin_headers)
    resp = _create(client, admin_headers, name=SERVICE_PAYLOAD["name"].upper())
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "SERVICE_NAME_TAKEN"


def test_validation(client, admin_headers):
    assert _create(client, admin_headers, price="-1").status_code == 422
    assert _create(client, admin_headers, duration_minutes=0).status_code == 422
    assert _create(client, admin_headers, opening_time="18:00", closing_time="09:00").status_code == 422


def test_inactive_services_hidden_from_public(client, admin_headers):
    svc = _create(client, admin_headers).json()
    client.patch(f"/api/v1/services/{svc['id']}", json={"is_active": False}, headers=admin_headers)

    assert client.get("/api/v1/services").json()["total"] == 0
    assert client.get(f"/api/v1/services/{svc['id']}").status_code == 404
    # admin still sees it
    resp = client.get("/api/v1/services", params={"include_inactive": True}, headers=admin_headers)
    assert resp.json()["total"] == 1
    # include_inactive is ignored for anonymous users
    assert client.get("/api/v1/services", params={"include_inactive": True}).json()["total"] == 0


def test_search_filter_sort_paginate(client, admin_headers):
    _create(client, admin_headers, name="AC Repair", category="Appliance", price="50")
    _create(client, admin_headers, name="Fridge Repair", category="Appliance", price="80")
    _create(client, admin_headers, name="Haircut", category="Beauty", price="20")

    assert client.get("/api/v1/services", params={"q": "repair"}).json()["total"] == 2
    assert client.get("/api/v1/services", params={"category": "beauty"}).json()["total"] == 1
    assert client.get("/api/v1/services", params={"min_price": 30, "max_price": 60}).json()["total"] == 1

    page = client.get("/api/v1/services", params={"sort_by": "price", "order": "desc", "size": 2}).json()
    assert [s["name"] for s in page["items"]] == ["Fridge Repair", "AC Repair"]
    assert page["pages"] == 2 and page["total"] == 3

    assert client.get("/api/v1/services/categories").json() == ["Appliance", "Beauty"]
    assert client.get("/api/v1/services", params={"size": 500}).status_code == 422


def test_cannot_delete_booked_service(client, admin_headers, customer_headers, service):
    assert book(client, customer_headers, service["id"], future_slot()).status_code == 201
    resp = client.delete(f"/api/v1/services/{service['id']}", headers=admin_headers)
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "SERVICE_HAS_BOOKINGS"


def test_availability_marks_booked_slots(client, customer_headers, service):
    start = future_slot(hour=11)
    book(client, customer_headers, service["id"], start)
    resp = client.get(f"/api/v1/services/{service['id']}/availability", params={"date": start.date().isoformat()})
    assert resp.status_code == 200
    slots = resp.json()["slots"]
    assert len(slots) == 9  # 09:00..18:00 in 60 minute slots
    taken = [s for s in slots if not s["available"]]
    assert len(taken) == 1 and taken[0]["start_time"].startswith(start.strftime("%Y-%m-%dT11:00"))
