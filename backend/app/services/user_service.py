from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models import User
from app.schemas.common import Page
from app.schemas.user import UserFilters, UserOut


def list_users(db: Session, filters: UserFilters) -> Page[UserOut]:
    conditions = []
    if filters.role:
        conditions.append(User.role == filters.role)
    if filters.is_active is not None:
        conditions.append(User.is_active == filters.is_active)
    if filters.q:
        pattern = f"%{filters.q.strip()}%"
        conditions.append(or_(User.email.ilike(pattern), User.full_name.ilike(pattern)))

    total = db.scalar(select(func.count(User.id)).where(*conditions)) or 0
    users = db.scalars(
        select(User)
        .where(*conditions)
        .order_by(User.created_at.desc(), User.id.desc())
        .offset(filters.offset)
        .limit(filters.size)
    ).all()
    return Page.build([UserOut.model_validate(u) for u in users], total, filters)
