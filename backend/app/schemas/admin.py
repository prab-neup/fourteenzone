from pydantic import BaseModel

from app.models.enums import BookingStatus
from app.schemas.common import Money


class DashboardStats(BaseModel):
    total_users: int
    total_customers: int
    total_services: int
    active_services: int
    total_bookings: int
    bookings_by_status: dict[BookingStatus, int]
    upcoming_bookings: int
    completed_revenue: Money
