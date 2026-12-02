"use client";

import { useState } from "react";
import { BookingDetailView } from "@/components/booking-detail-view";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { PageHeader, Pagination, StatusBadge } from "@/components/ui/layout";
import { Modal } from "@/components/ui/modal";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime, formatPrice, statusLabel } from "@/lib/format";
import { BOOKING_STATUSES, type BookingStatus } from "@/lib/types";
import { useApi, useDebounced } from "@/lib/use-api";

function initialStatus(): BookingStatus | "" {
  const s = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("status");
  return BOOKING_STATUSES.includes(s as BookingStatus) ? (s as BookingStatus) : "";
}

export default function AdminBookingsPage() {
  const [status, setStatus] = useState<BookingStatus | "">(initialStatus);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const debouncedQ = useDebounced(q);

  const rangeInvalid = !!dateFrom && !!dateTo && dateFrom > dateTo;
  const list = useApi(
    () =>
      api.admin.bookings({
        status,
        date_from: dateFrom,
        date_to: dateTo,
        q: debouncedQ,
        page,
        size: 15,
        sort_by: "start_time",
        order: "desc",
      }),
    [status, dateFrom, dateTo, debouncedQ, page],
    !rangeInvalid,
  );

  const update = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };
  const filtered = status || dateFrom || dateTo || q;

  return (
    <>
      <PageHeader title="Bookings" description="Review customer bookings and move them through their lifecycle." />

      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Input
          type="search"
          placeholder="Customer name or email"
          aria-label="Search by customer"
          value={q}
          onChange={(e) => update(setQ)(e.target.value)}
          className="lg:col-span-2"
        />
        <Select aria-label="Status" value={status} onChange={(e) => update(setStatus)(e.target.value as BookingStatus | "")}>
          <option value="">All statuses</option>
          {BOOKING_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </Select>
        <Input type="date" aria-label="From date" value={dateFrom} onChange={(e) => update(setDateFrom)(e.target.value)} />
        <Input
          type="date"
          aria-label="To date"
          value={dateTo}
          min={dateFrom || undefined}
          invalid={rangeInvalid}
          onChange={(e) => update(setDateTo)(e.target.value)}
        />
      </div>
      {rangeInvalid && <Alert className="mb-4">The &quot;from&quot; date must be on or before the &quot;to&quot; date.</Alert>}

      {list.loading && !list.data ? (
        <PageLoader label="Loading bookings…" />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data?.items.length ? (
        <EmptyState
          title={filtered ? "No bookings match these filters" : "No bookings yet"}
          description={filtered ? "Adjust or clear the filters." : "Customer bookings will appear here."}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Scheduled</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-100 ${list.loading ? "opacity-60" : ""}`}>
                {list.data.items.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-500 tabular-nums">{b.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{b.customer.full_name}</p>
                      <p className="text-xs text-slate-500">{b.customer.email}</p>
                    </td>
                    <td className="px-4 py-3">{b.service.name}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(b.start_time)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPrice(b.price)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setSelectedId(b.id)}>
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onChange={setPage} />
        </>
      )}

      <Modal open={selectedId !== null} onClose={() => setSelectedId(null)} title={`Booking #${selectedId ?? ""}`} wide>
        {selectedId !== null && <ManageBooking bookingId={selectedId} onChanged={list.reload} />}
      </Modal>
    </>
  );
}

function ManageBooking({ bookingId, onChanged }: { bookingId: number; onChanged: () => void }) {
  const { data: booking, error, loading, reload } = useApi(() => api.admin.booking(bookingId), [bookingId]);
  const [next, setNext] = useState<BookingStatus | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (loading && !booking) return <PageLoader />;
  if (error || !booking) return <ErrorState error={error} onRetry={reload} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!next) return;
    setBusy(true);
    setActionError(null);
    setSuccess(null);
    try {
      await api.admin.updateStatus(booking.id, next, note.trim());
      setSuccess(`Status changed to ${statusLabel(next)}.`);
      setNext("");
      setNote("");
      reload();
      onChanged();
    } catch (err) {
      setActionError(errorMessage(err));
      reload(); // someone else may have changed it meanwhile
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {booking.allowed_transitions.length > 0 ? (
        <form onSubmit={submit} className="space-y-3 rounded-lg bg-slate-50 p-4">
          <p className="text-sm font-medium">Update status</p>
          {actionError && <Alert>{actionError}</Alert>}
          {success && <Alert tone="success">{success}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="New status">
              {(id) => (
                <Select id={id} value={next} onChange={(e) => setNext(e.target.value as BookingStatus)} required>
                  <option value="">Select…</option>
                  {booking.allowed_transitions.map((s) => (
                    <option key={s} value={s}>
                      {statusLabel(s)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={next === "CANCELLED" ? "Cancellation reason" : "Note (optional)"}>
              {(id) => (
                <Textarea id={id} rows={1} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              )}
            </Field>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={busy} disabled={!next} variant={next === "CANCELLED" ? "danger" : "primary"}>
              Apply
            </Button>
          </div>
        </form>
      ) : (
        <>
          {success && <Alert tone="success">{success}</Alert>}
          <Alert tone="info">
            This booking is {statusLabel(booking.status).toLowerCase()}, which is a final status. It can&apos;t be
            reopened.
          </Alert>
        </>
      )}
      <BookingDetailView booking={booking} showCustomer />
    </div>
  );
}
