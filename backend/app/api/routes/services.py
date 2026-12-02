from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import AdminUser, DbSession, OptionalUser
from app.schemas.common import ErrorResponse, Page
from app.schemas.service import Availability, ServiceCreate, ServiceFilters, ServiceOut, ServiceUpdate
from app.services import service_catalog

router = APIRouter(prefix="/services", tags=["Services"])

_admin_errors = {401: {"model": ErrorResponse}, 403: {"model": ErrorResponse}}


@router.get("", response_model=Page[ServiceOut])
def list_services(filters: Annotated[ServiceFilters, Query()], db: DbSession, user: OptionalUser):
    """Browse services with search, filtering, sorting and pagination.

    Public. Only active services are listed unless an admin passes `include_inactive=true`.
    """
    return service_catalog.list_services(db, filters, is_admin=bool(user and user.is_admin))


@router.get("/categories", response_model=list[str])
def list_categories(db: DbSession):
    """Distinct categories of active services (for filter dropdowns)."""
    return service_catalog.list_categories(db)


@router.get("/{service_id}", response_model=ServiceOut, responses={404: {"model": ErrorResponse}})
def get_service(service_id: int, db: DbSession, user: OptionalUser):
    return service_catalog.get_service(db, service_id, is_admin=bool(user and user.is_admin))


@router.get(
    "/{service_id}/availability", response_model=Availability, responses={404: {"model": ErrorResponse}}
)
def get_availability(
    service_id: int,
    db: DbSession,
    user: OptionalUser,
    day: Annotated[date, Query(alias="date", description="YYYY-MM-DD in the business timezone")],
):
    """Bookable time slots for one day."""
    return service_catalog.get_availability(db, service_id, day, is_admin=bool(user and user.is_admin))


@router.post(
    "",
    response_model=ServiceOut,
    status_code=status.HTTP_201_CREATED,
    responses={**_admin_errors, 409: {"model": ErrorResponse}},
)
def create_service(data: ServiceCreate, db: DbSession, _: AdminUser):
    """Admin: create a service."""
    return service_catalog.create_service(db, data)


@router.patch(
    "/{service_id}",
    response_model=ServiceOut,
    responses={**_admin_errors, 404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
def update_service(service_id: int, data: ServiceUpdate, db: DbSession, _: AdminUser):
    """Admin: partially update a service (details, pricing, availability / active flag)."""
    return service_catalog.update_service(db, service_id, data)


@router.delete(
    "/{service_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={**_admin_errors, 404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
)
def delete_service(service_id: int, db: DbSession, _: AdminUser):
    """Admin: delete a service that has never been booked. Booked services must be deactivated."""
    service_catalog.delete_service(db, service_id)
