import { Card, StatusBadge } from "@/components/ui/layout";
import { formatDateTime, formatPrice, formatTime, statusLabel } from "@/lib/format";
import type { BookingDetail } from "@/lib/types";

/** Read-only booking summary + status timeline, shared by the customer and admin views. */
export function BookingDetailView({ booking, showCustomer }: { booking: BookingDetail; showCustomer?: boolean }) {
  const rows: [string, React.ReactNode][] = [
    ["Service", booking.service.name],
    ["When", `${formatDateTime(booking.start_time)} – ${formatTime(booking.end_time)}`],
    ["Price", formatPrice(booking.price)],
    ["Contact phone", booking.contact_phone],
    ["Address", booking.service_address || "—"],
    ["Notes", booking.customer_notes || "—"],
  ];
  if (showCustomer) rows.unshift(["Customer", `${booking.customer.full_name} (${booking.customer.email})`]);
  if (booking.status === "CANCELLED") rows.push(["Cancellation reason", booking.cancellation_reason || "—"]);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-6 lg:col-span-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-medium">Booking #{booking.id}</h2>
          <StatusBadge status={booking.status} />
        </div>
        <dl className="mt-4 divide-y divide-slate-100">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm text-slate-500">{label}</dt>
              <dd className="text-sm whitespace-pre-line text-slate-900 sm:col-span-2">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="p-6">
        <h2 className="font-medium">Status history</h2>
        <ol className="mt-4 space-y-4 border-l border-slate-200 pl-4">
          {booking.status_history.map((h) => (
            <li key={h.id} className="relative">
              <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
              <p className="text-sm font-medium text-slate-900">
                {h.from_status ? `${statusLabel(h.from_status)} → ` : "Created · "}
                {statusLabel(h.to_status)}
              </p>
              <p className="text-xs text-slate-500">
                {formatDateTime(h.created_at)}
                {h.changed_by && ` · ${h.changed_by.full_name}`}
              </p>
              {h.note && <p className="mt-1 text-sm text-slate-600">{h.note}</p>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
