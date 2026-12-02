import { Suspense } from "react";
import { RequireAuth } from "@/components/require-auth";
import { PageLoader } from "@/components/ui/feedback";
import { BookingDetailClient } from "./booking-detail-client";

export default function BookingDetailPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <RequireAuth>
        <BookingDetailClient />
      </RequireAuth>
    </Suspense>
  );
}
