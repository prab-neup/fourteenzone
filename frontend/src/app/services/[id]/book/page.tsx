import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireAuth } from "@/components/require-auth";
import { PageLoader } from "@/components/ui/feedback";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { title: "Book a service" };

export default function BookServicePage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <RequireAuth roles={["CUSTOMER"]}>
        <BookingForm />
      </RequireAuth>
    </Suspense>
  );
}
