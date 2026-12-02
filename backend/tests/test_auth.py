from app.core import security
from app.core.config import settings
from app.core.security import TokenType, create_token
from app.models import UserRole
from tests.conftest import PASSWORD, create_user, login

REGISTER = {"email": "New.User@Test.com", "full_name": "New User", "password": "Secret123"}


def test_register_creates_customer_with_hashed_password(client, db):
    resp = client.post("/api/v1/auth/register", json=REGISTER)
    assert resp.status_code == 201
    body = resp.json()
    assert body["email"] == "new.user@test.com"  # normalised
    assert body["role"] == "CUSTOMER"
    assert "password" not in body and "hashed_password" not in body


def test_register_duplicate_email_is_conflict(client):
    client.post("/api/v1/auth/register", json=REGISTER)
    resp = client.post("/api/v1/auth/register", json={**REGISTER, "email": "new.user@test.com"})
    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "EMAIL_TAKEN"


def test_register_rejects_weak_password(client):
    resp = client.post("/api/v1/auth/register", json={**REGISTER, "password": "onlyletters"})
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"


def test_register_cannot_choose_admin_role(client):
    resp = client.post("/api/v1/auth/register", json={**REGISTER, "role": "ADMIN"})
    assert resp.status_code == 201
    assert resp.json()["role"] == "CUSTOMER"


def test_login_and_me(client):
    create_user("carol@test.com")
    headers = login(client, "carol@test.com")
    resp = client.get("/api/v1/auth/me", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["email"] == "carol@test.com"


def test_login_wrong_password(client):
    create_user("carol@test.com")
    resp = client.post("/api/v1/auth/login", json={"email": "carol@test.com", "password": "wrong-pass1"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_disabled_account(client):
    create_user("dave@test.com", is_active=False)
    resp = client.post("/api/v1/auth/login", json={"email": "dave@test.com", "password": PASSWORD})
    assert resp.status_code == 401


def test_me_requires_token(client):
    resp = client.get("/api/v1/auth/me")
    assert resp.status_code == 401
    assert resp.headers["WWW-Authenticate"] == "Bearer"


def test_garbage_token_rejected(client):
    resp = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "INVALID_TOKEN"


def test_expired_token_rejected(client, monkeypatch):
    user = create_user("erin@test.com")
    monkeypatch.setattr(settings, "ACCESS_TOKEN_EXPIRE_MINUTES", -1)
    token = create_token(user.id, TokenType.ACCESS)
    resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401
    assert resp.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_refresh_token_cannot_be_used_as_access_token(client):
    create_user("frank@test.com")
    tokens = client.post("/api/v1/auth/login", json={"email": "frank@test.com", "password": PASSWORD}).json()
    resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tokens['refresh_token']}"})
    assert resp.status_code == 401


def test_refresh_issues_new_tokens(client):
    create_user("gina@test.com")
    tokens = client.post("/api/v1/auth/login", json={"email": "gina@test.com", "password": PASSWORD}).json()
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert resp.status_code == 200
    new_access = resp.json()["access_token"]
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {new_access}"}).status_code == 200

    # ...but an access token is not accepted as a refresh token
    resp = client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["access_token"]})
    assert resp.status_code == 401


def test_token_signed_with_other_key_rejected(client, monkeypatch):
    user = create_user("hank@test.com")
    monkeypatch.setattr(security.settings, "JWT_SECRET_KEY", "attacker-controlled-key-also-32-bytes-long")
    forged = create_token(user.id, TokenType.ACCESS, {"role": UserRole.ADMIN.value})
    monkeypatch.undo()
    resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert resp.status_code == 401


def test_users_list_is_admin_only(client, admin_headers, customer_headers):
    assert client.get("/api/v1/users", headers=customer_headers).status_code == 403
    resp = client.get("/api/v1/users", headers=admin_headers, params={"role": "CUSTOMER"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["email"] == "alice@test.com"
