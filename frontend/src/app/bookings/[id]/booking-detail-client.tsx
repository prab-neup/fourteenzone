"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BookingDetailView } from "@/components/booking-detail-view";
import { CancelBookingDialog } from "@/components/cancel-booking-dialog";
import { Button } from "@/components/ui/button";
import { Alert, ErrorState, PageLoader } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/layout";
import { ApiError, api } from "@/lib/api";
import { useApi } from "@/lib/use-api";

export function BookingDetailClient() {
  const { id } = useParams<{ id: string }>();
  const [cancelOpen, setCancelOpen] = useState(false);
  // Read once on mount: shows a success banner right after the booking form redirects here.
  const [justCreated] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("created"),
  );
  const { data: booking, error, loading, reload } = useApi(() => api.bookings.get(Number(id)), [id]);

  if (loading && !booking) return <PageLoader />;
  if (error instanceof ApiError && error.status === 404) {
    return (
      <div className="py-16 text-center">
        <h1 className="text-xl font-semibold">Booking not found</h1>
        <Link href="/bookings" className="mt-4 inline-block font-medium text-brand-600 hover:underline">
          Back to my bookings
        </Link>
      </div>
    );
  }
  if (error || !booking) return <ErrorState error={error} onRetry={reload} />;

  return (
    <>
      <Link href="/bookings" className="text-sm text-slate-600 hover:text-slate-900">
        ← My bookings
      </Link>
      <div className="mt-4">
        <PageHeader
          title={booking.service.name}
          actions={
            booking.can_cancel && (
              <Button variant="danger" onClick={() => setCancelOpen(true)}>
                Cancel booking
              </Button>
            )
          }
        />
      </div>
      {justCreated && booking.status === "PENDING" && (
        <Alert tone="success" title="Booking received" className="mb-6">
          We&apos;ll confirm your booking shortly. You can track its status here.
        </Alert>
      )}
      <BookingDetailView booking={booking} />
      <CancelBookingDialog
        booking={cancelOpen ? booking : null}
        onClose={() => setCancelOpen(false)}
        onCancelled={() => {
          setCancelOpen(false);
          reload();
        }}
      />
    </>
  );
}
