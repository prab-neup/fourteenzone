"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/components/providers/auth-provider";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, PageLoader } from "@/components/ui/feedback";
import { Badge, Card } from "@/components/ui/layout";
import { ApiError, api } from "@/lib/api";
import { formatClock, formatDuration, formatPrice } from "@/lib/format";
import { useApi } from "@/lib/use-api";

export function ServiceDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: service, error, loading, reload } = useApi(() => api.services.get(Number(id)), [id]);

  if (loading) return <PageLoader />;
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Service not found</h1>
        <p className="mt-2 text-slate-600">It may have been removed or is no longer available.</p>
        <Link href="/services" className="mt-4 inline-block font-medium text-brand-600 hover:underline">
          Back to services
        </Link>
      </div>
    );
  }
  if (error || !service) return <ErrorState error={error} onRetry={reload} />;

  const bookHref = `/services/${service.id}/book`;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/services" className="text-sm text-slate-600 hover:text-slate-900">
        ← All services
      </Link>
      <Card className="mt-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{service.category}</Badge>
          {!service.is_active && <Badge>Inactive</Badge>}
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">{service.name}</h1>
        <p className="mt-4 whitespace-pre-line text-slate-700">{service.description || "No description provided."}</p>

        <dl className="mt-8 grid gap-4 border-t border-slate-100 pt-6 sm:grid-cols-3">
          <div>
            <dt className="text-sm text-slate-500">Price</dt>
            <dd className="mt-1 text-xl font-semibold">{formatPrice(service.price)}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Duration</dt>
            <dd className="mt-1 text-xl font-semibold">{formatDuration(service.duration_minutes)}</dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Daily hours</dt>
            <dd className="mt-1 text-xl font-semibold">
              {formatClock(service.opening_time)}–{formatClock(service.closing_time)}
            </dd>
          </div>
        </dl>

        <div className="mt-8">
          {!user ? (
            <ButtonLink href={`/login?next=${encodeURIComponent(bookHref)}`}>Log in to book</ButtonLink>
          ) : user.role === "CUSTOMER" ? (
            service.is_active && <ButtonLink href={bookHref}>Book this service</ButtonLink>
          ) : (
            <p className="text-sm text-slate-500">Admins can manage this service from the admin area.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
