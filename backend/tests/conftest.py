"""Test setup.

Tests run against a real PostgreSQL database (the booking overlap guarantee relies on a Postgres
exclusion constraint and row locks, which SQLite cannot emulate). The schema is created with the real
Alembic migrations, so the migrations are tested too.

    TEST_DATABASE_URL=postgresql+psycopg://postgres:postgres@localhost:5432/service_booking_test pytest
"""

import os
from datetime import datetime, time, timedelta

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/service_booking_test"
)
# Must happen before the app (and its settings) is imported.
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["REDIS_URL"] = ""
os.environ["BUSINESS_TIMEZONE"] = "UTC"
os.environ["LOG_LEVEL"] = "WARNING"
os.environ["BCRYPT_ROUNDS"] = "4"  # fast hashing in tests only
os.environ["JWT_SECRET_KEY"] = "test-secret-key-that-is-at-least-32-bytes-long"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User, UserRole  # noqa: E402

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSWORD = "Password123"


def _ensure_database_exists() -> None:
    url = make_url(TEST_DATABASE_URL)
    admin_engine = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as conn:
        exists = conn.scalar(text("SELECT 1 FROM pg_database WHERE datname = :n"), {"n": url.database})
        if not exists:
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    admin_engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def database():
    _ensure_database_exists()
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public"))
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "alembic"))
    command.upgrade(cfg, "head")
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def clean_tables():
    yield
    with engine.begin() as conn:
        conn.execute(
            text("TRUNCATE booking_status_history, bookings, services, users RESTART IDENTITY CASCADE")
        )


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


# --------------------------------------------------------------------------- helpers


def create_user(email: str, role: UserRole = UserRole.CUSTOMER, password: str = PASSWORD, **kw) -> User:
    with SessionLocal() as session:
        user = User(
            email=email,
            full_name=kw.pop("full_name", email.split("@")[0].title()),
            hashed_password=hash_password(password),
            role=role,
            **kw,
        )
        session.add(user)
        session.commit()
        return user


def login(client: TestClient, email: str, password: str = PASSWORD) -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def future_slot(days: int = 2, hour: int = 10, minute: int = 0) -> datetime:
    tz = settings.business_tz
    day = (datetime.now(tz) + timedelta(days=days)).date()
    return datetime.combine(day, time(hour, minute), tzinfo=tz)


@pytest.fixture
def admin_headers(client) -> dict[str, str]:
    create_user("admin@test.com", UserRole.ADMIN)
    return login(client, "admin@test.com")


@pytest.fixture
def customer_headers(client) -> dict[str, str]:
    create_user("alice@test.com")
    return login(client, "alice@test.com")


@pytest.fixture
def other_customer_headers(client) -> dict[str, str]:
    create_user("bob@test.com")
    return login(client, "bob@test.com")


SERVICE_PAYLOAD = {
    "name": "Deep Cleaning",
    "description": "Thorough cleaning",
    "category": "Cleaning",
    "price": "120.00",
    "duration_minutes": 60,
    "opening_time": "09:00",
    "closing_time": "18:00",
}


@pytest.fixture
def service(client, admin_headers) -> dict:
    resp = client.post("/api/v1/services", json=SERVICE_PAYLOAD, headers=admin_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def book(client: TestClient, headers: dict, service_id: int, start: datetime, **extra):
    payload = {"service_id": service_id, "start_time": start.isoformat(), "contact_phone": "+1 555 0101", **extra}
    return client.post("/api/v1/bookings", json=payload, headers=headers)
