"use client";

import Link from "next/link";
import { useAuth } from "@/components/providers/auth-provider";
import { RequireAuth } from "@/components/require-auth";
import { StatCard } from "@/components/stat-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Card, PageHeader, StatusBadge } from "@/components/ui/layout";
import { api } from "@/lib/api";
import { formatDateTime, formatPrice, toDateInput } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export default function CustomerDashboardPage() {
  return (
    <RequireAuth roles={["CUSTOMER"]}>
      <CustomerDashboard />
    </RequireAuth>
  );
}

function CustomerDashboard() {
  const { user } = useAuth();
  const upcoming = useApi(
    () =>
      api.bookings.mine({ date_from: toDateInput(new Date()), sort_by: "start_time", order: "asc", size: 20 }),
    [],
  );
  const all = useApi(() => api.bookings.mine({ size: 1 }), []);
  const completed = useApi(() => api.bookings.mine({ status: "COMPLETED", size: 1 }), []);

  const active = upcoming.data?.items.filter((b) => b.status === "PENDING" || b.status === "CONFIRMED") ?? [];

  return (
    <>
      <PageHeader
        title={`Hi, ${user?.full_name.split(" ")[0]}`}
        description="Here's what's coming up."
        actions={<ButtonLink href="/services">Book a service</ButtonLink>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Upcoming bookings" value={upcoming.data ? active.length : "–"} />
        <StatCard label="Total bookings" value={all.data?.total ?? "–"} />
        <StatCard label="Completed" value={completed.data?.total ?? "–"} />
      </div>

      <Card className="mt-6 p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Upcoming</h2>
          <Link href="/bookings" className="text-sm font-medium text-brand-600 hover:underline">
            View all
          </Link>
        </div>
        <div className="mt-4">
          {upcoming.loading ? (
            <PageLoader />
          ) : upcoming.error ? (
            <ErrorState error={upcoming.error} onRetry={upcoming.reload} />
          ) : active.length === 0 ? (
            <EmptyState
              title="Nothing scheduled"
              description="When you book a service, it will show up here."
              action={<ButtonLink href="/services" variant="secondary">Browse services</ButtonLink>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {active.slice(0, 5).map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <Link href={`/bookings/${b.id}`} className="font-medium hover:text-brand-700">
                      {b.service.name}
                    </Link>
                    <p className="text-sm text-slate-600">
                      {formatDateTime(b.start_time)} · {formatPrice(b.price)}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}
