import Link from "next/link";
import { Badge } from "@/components/ui/layout";
import { formatDuration, formatPrice } from "@/lib/format";
import type { Service } from "@/lib/types";

export function ServiceCard({ service }: { service: Service }) {
  return (
    <Link
      href={`/services/${service.id}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-brand-200 hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <Badge tone="brand">{service.category}</Badge>
        <span className="text-xs text-slate-500">{formatDuration(service.duration_minutes)}</span>
      </div>
      <h3 className="mt-3 font-semibold text-slate-900 group-hover:text-brand-700">{service.name}</h3>
      <p className="mt-1 line-clamp-2 flex-1 text-sm text-slate-600">{service.description || "No description."}</p>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-lg font-semibold text-slate-900">{formatPrice(service.price)}</span>
        <span className="text-sm font-medium text-brand-600">View details →</span>
      </div>
    </Link>
  );
}
