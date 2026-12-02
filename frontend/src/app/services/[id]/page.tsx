import { Suspense } from "react";
import { PageLoader } from "@/components/ui/feedback";
import { ServiceDetail } from "./service-detail";

export default function ServiceDetailPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <ServiceDetail />
    </Suspense>
  );
}
