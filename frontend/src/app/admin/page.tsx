"use client";

import Link from "next/link";
import { StatCard } from "@/components/stat-card";
import { ErrorState, PageLoader } from "@/components/ui/feedback";
import { Card, PageHeader, StatusBadge } from "@/components/ui/layout";
import { api } from "@/lib/api";
import { formatDateTime, formatPrice, statusLabel } from "@/lib/format";
import { BOOKING_STATUSES } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function AdminDashboardPage() {
  const stats = useApi(() => api.admin.stats(), []);
  const pending = useApi(
    () => api.admin.bookings({ status: "PENDING", sort_by: "start_time", order: "asc", size: 5 }),
    [],
  );

  if (stats.loading) return <PageLoader />;
  if (stats.error || !stats.data) return <ErrorState error={stats.error} onRetry={stats.reload} />;
  const s = stats.data;
  const max = Math.max(1, ...Object.values(s.bookings_by_status));

  return (
    <>
      <PageHeader title="Admin overview" description="Bookings, services and customers at a glance." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total bookings" value={s.total_bookings} />
        <StatCard label="Upcoming (pending + confirmed)" value={s.upcoming_bookings} />
        <StatCard label="Completed revenue" value={formatPrice(s.completed_revenue)} />
        <StatCard label="Customers" value={s.total_customers} hint={`${s.active_services} of ${s.total_services} services active`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="p-6 lg:col-span-2">
          <h2 className="font-medium">Bookings by status</h2>
          <ul className="mt-4 space-y-3">
            {BOOKING_STATUSES.map((status) => {
              const count = s.bookings_by_status[status] ?? 0;
              return (
                <li key={status}>
                  <Link href={`/admin/bookings?status=${status}`} className="group block">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-700 group-hover:text-slate-900">{statusLabel(status)}</span>
                      <span className="font-medium tabular-nums">{count}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100">
                      <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(count / max) * 100}%` }} />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Awaiting confirmation</h2>
            <Link href="/admin/bookings?status=PENDING" className="text-sm font-medium text-brand-600 hover:underline">
              Manage
            </Link>
          </div>
          <div className="mt-4">
            {pending.loading ? (
              <PageLoader />
            ) : pending.error ? (
              <ErrorState error={pending.error} onRetry={pending.reload} />
            ) : !pending.data?.items.length ? (
              <p className="py-8 text-center text-sm text-slate-500">No pending bookings. You&apos;re all caught up.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {pending.data.items.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{b.service.name}</p>
                      <p className="truncate text-sm text-slate-600">
                        {b.customer.full_name} · {formatDateTime(b.start_time)}
                      </p>
                    </div>
                    <StatusBadge status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
