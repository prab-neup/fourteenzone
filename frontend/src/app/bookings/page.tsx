"use client";

import Link from "next/link";
import { useState } from "react";
import { CancelBookingDialog } from "@/components/cancel-booking-dialog";
import { RequireAuth } from "@/components/require-auth";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { PageHeader, Pagination, StatusBadge } from "@/components/ui/layout";
import { api } from "@/lib/api";
import { formatDateTime, formatPrice, statusLabel } from "@/lib/format";
import { BOOKING_STATUSES, type Booking, type BookingStatus } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function MyBookingsPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <MyBookings />
    </RequireAuth>
  );
}

function MyBookings() {
  const [status, setStatus] = useState<BookingStatus | "">("");
  const [page, setPage] = useState(1);
  const [cancelling, setCancelling] = useState<Booking | null>(null);
  const { data, error, loading, reload } = useApi(
    () => api.bookings.mine({ status, page, size: 10, sort_by: "start_time", order: "desc" }),
    [status, page],
  );

  return (
    <>
      <PageHeader
        title="My bookings"
        description="Your booking history and upcoming appointments."
        actions={<ButtonLink href="/services">New booking</ButtonLink>}
      />

      <div className="mb-4 flex items-center gap-3">
        <label htmlFor="status-filter" className="text-sm text-slate-600">
          Status
        </label>
        <Select
          id="status-filter"
          className="w-48"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as BookingStatus | "");
            setPage(1);
          }}
        >
          <option value="">All</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </Select>
      </div>

      {loading && !data ? (
        <PageLoader label="Loading your bookings…" />
      ) : error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data?.items.length ? (
        <EmptyState
          title={status ? `No ${statusLabel(status).toLowerCase()} bookings` : "You have no bookings yet"}
          description={status ? "Try another status filter." : "Browse our services and book your first appointment."}
          action={!status && <ButtonLink href="/services">Browse services</ButtonLink>}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {data.items.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/bookings/${b.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                      {b.service.name}
                    </Link>
                    <StatusBadge status={b.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {formatDateTime(b.start_time)} · {formatPrice(b.price)} · #{b.id}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <ButtonLink href={`/bookings/${b.id}`} variant="secondary" size="sm">
                    Details
                  </ButtonLink>
                  {b.can_cancel && (
                    <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => setCancelling(b)}>
                      Cancel
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
        </>
      )}

      <CancelBookingDialog
        booking={cancelling}
        onClose={() => setCancelling(null)}
        onCancelled={() => {
          setCancelling(null);
          reload();
        }}
      />
    </>
  );
}
