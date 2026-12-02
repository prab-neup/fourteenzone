# Database design

PostgreSQL 16, managed by SQLAlchemy 2.0 models (`backend/app/models`) and Alembic migrations
(`backend/alembic/versions`).

## ER diagram

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : "places (customer_id)"
    SERVICES ||--o{ BOOKINGS : "is booked in (service_id)"
    BOOKINGS ||--|{ BOOKING_STATUS_HISTORY : "has (booking_id)"
    USERS |o--o{ BOOKING_STATUS_HISTORY : "changed (changed_by_id)"

    USERS {
        int id PK
        varchar email UK "lower-cased"
        varchar full_name
        varchar phone "nullable"
        varchar hashed_password "bcrypt"
        user_role role "CUSTOMER | ADMIN"
        bool is_active
        timestamptz created_at
        timestamptz updated_at
    }
    SERVICES {
        int id PK
        varchar name UK
        text description
        varchar category "indexed"
        numeric price "CHECK >= 0"
        int duration_minutes "CHECK 1..720"
        bool is_active "indexed"
        time opening_time
        time closing_time "CHECK > opening_time"
        timestamptz created_at
        timestamptz updated_at
    }
    BOOKINGS {
        int id PK
        int customer_id FK "users.id ON DELETE RESTRICT"
        int service_id FK "services.id ON DELETE RESTRICT"
        timestamptz start_time
        timestamptz end_time "CHECK > start_time"
        booking_status status "indexed"
        numeric price "snapshot at booking time"
        varchar contact_phone
        varchar service_address "nullable"
        text customer_notes "nullable"
        varchar cancellation_reason "nullable"
        timestamptz cancelled_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    BOOKING_STATUS_HISTORY {
        int id PK
        int booking_id FK "bookings.id ON DELETE CASCADE"
        booking_status from_status "nullable (creation)"
        booking_status to_status
        int changed_by_id FK "users.id ON DELETE SET NULL"
        varchar note "nullable"
        timestamptz created_at
    }
```

## Relationships

| Relationship | Cardinality | Notes |
|---|---|---|
| User → Bookings | 1 : N | A customer places many bookings. `RESTRICT` on delete: bookings are business records, so a user with bookings can't be hard-deleted (disable them with `is_active` instead). |
| Service → Bookings | 1 : N | `RESTRICT` on delete. The API turns this into a friendly `409 SERVICE_HAS_BOOKINGS` and tells the admin to deactivate the service instead. |
| Booking → Status history | 1 : N | Audit trail: every transition with who, when and why. `CASCADE` so history goes with its booking. |
| User → Status history | 1 : N (optional) | The actor of a change. `SET NULL` keeps the history if that user is ever removed. |

## Constraints worth calling out

| Constraint | Why |
|---|---|
| `ex_bookings_no_overlap`: `EXCLUDE USING gist (service_id WITH =, tstzrange(start_time, end_time) WITH &&) WHERE (status <> 'CANCELLED')` | The database itself refuses two active bookings of the same service whose time ranges overlap. This is the last line of defence against double booking, independent of application code and safe under concurrency. Needs the `btree_gist` extension (created by the migration). |
| `ck_bookings_time_order`, `ck_services_opening_hours_order` | No zero-length or inverted ranges. |
| `ck_*_price_non_negative`, `ck_services_duration_range` | Pricing and duration sanity at the DB level, not only in Pydantic. |
| `uq_services_name`, unique `ix_users_email` | Natural keys. Emails are lower-cased before storage so the unique index is effectively case-insensitive. |
| Native enums `user_role`, `booking_status` | Invalid status strings can't be stored. |

## Indexes

- `bookings (service_id, start_time)`: overlap checks, availability lookups, admin filters per service.
- `bookings (customer_id, start_time)`: "my bookings" list and the customer double-booking check.
- `bookings (status)`: admin status filter and dashboard counts.
- `services (category)`, `services (is_active)`: catalogue filters.
- The GiST index behind the exclusion constraint also serves range overlap queries.

## Design decisions

- **Price snapshot on the booking.** `bookings.price` copies the service price at booking time, so a later
  price change doesn't rewrite what the customer agreed to pay.
- **`end_time` is stored, not computed.** Derived from the service duration at booking time; storing it makes the
  overlap constraint and range queries possible and keeps old bookings correct if the duration changes later.
- **Timestamps are `timestamptz` in UTC.** Opening hours are a wall-clock `time` interpreted in the configured
  `BUSINESS_TIMEZONE`.
- **Soft "delete" for booked services.** `is_active = false` hides a service from customers and stops new
  bookings while keeping history intact.
