"""Idempotent seed script: `python -m app.seed`.

- Always ensures the admin account from FIRST_ADMIN_EMAIL / FIRST_ADMIN_PASSWORD exists.
- With SEED_DEMO_DATA=true, also creates a demo customer and a sample service catalogue
  (only if the services table is empty).
"""

import logging
from datetime import time
from decimal import Decimal

from sqlalchemy import func, select

from app.core.config import settings
from app.core.logging import setup_logging
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import Service, User, UserRole

logger = logging.getLogger("app.seed")

DEMO_CUSTOMER = {"email": "customer@example.com", "password": "Customer123", "full_name": "Demo Customer"}

DEMO_SERVICES = [
    ("Home Deep Cleaning", "Cleaning", "149.00", 180, "Top-to-bottom cleaning of kitchen, bathrooms and living areas."),
    ("Standard Apartment Cleaning", "Cleaning", "69.00", 120, "Regular cleaning for apartments up to 2 bedrooms."),
    ("AC Servicing", "Appliance Repair", "59.00", 60, "Filter cleaning, gas check and performance tune-up for split ACs."),
    ("Washing Machine Repair", "Appliance Repair", "45.00", 60, "Diagnosis and repair of front and top load washing machines."),
    ("Plumbing Visit", "Plumbing", "40.00", 60, "Leaks, blocked drains, tap and fixture replacement."),
    ("Electrical Wiring Check", "Electrical", "55.00", 90, "Safety inspection of wiring, switches and the distribution board."),
    ("Haircut at Home", "Beauty & Wellness", "25.00", 45, "Professional haircut and styling in the comfort of your home."),
    ("Full Body Massage", "Beauty & Wellness", "80.00", 90, "Relaxing 90-minute massage by a certified therapist."),
    ("Pest Control", "Cleaning", "99.00", 120, "Treatment for cockroaches, ants and other common household pests."),
    ("Laptop Tune-up", "IT Support", "35.00", 60, "OS clean-up, malware scan, and hardware health check."),
]


def seed_admin(db) -> None:
    if not settings.FIRST_ADMIN_EMAIL or not settings.FIRST_ADMIN_PASSWORD:
        logger.warning("FIRST_ADMIN_EMAIL/FIRST_ADMIN_PASSWORD not set; skipping admin creation")
        return
    email = settings.FIRST_ADMIN_EMAIL.lower()
    if db.scalar(select(User).where(User.email == email)):
        logger.info("Admin %s already exists", email)
        return
    db.add(
        User(
            email=email,
            full_name=settings.FIRST_ADMIN_NAME,
            hashed_password=hash_password(settings.FIRST_ADMIN_PASSWORD),
            role=UserRole.ADMIN,
        )
    )
    db.commit()
    logger.info("Created admin %s", email)


def seed_demo(db) -> None:
    if not db.scalar(select(User).where(User.email == DEMO_CUSTOMER["email"])):
        db.add(
            User(
                email=DEMO_CUSTOMER["email"],
                full_name=DEMO_CUSTOMER["full_name"],
                phone="+1 555 0100",
                hashed_password=hash_password(DEMO_CUSTOMER["password"]),
                role=UserRole.CUSTOMER,
            )
        )
        logger.info("Created demo customer %s", DEMO_CUSTOMER["email"])

    if db.scalar(select(func.count(Service.id))) == 0:
        for name, category, price, duration, description in DEMO_SERVICES:
            db.add(
                Service(
                    name=name,
                    category=category,
                    price=Decimal(price),
                    duration_minutes=duration,
                    description=description,
                    opening_time=time(8, 0),
                    closing_time=time(20, 0),
                )
            )
        logger.info("Created %d demo services", len(DEMO_SERVICES))
    db.commit()


def main() -> None:
    setup_logging(settings.LOG_LEVEL)
    with SessionLocal() as db:
        seed_admin(db)
        if settings.SEED_DEMO_DATA:
            seed_demo(db)


if __name__ == "__main__":
    main()
