"use client";

import { useState } from "react";
import { ServiceCard } from "@/components/service-card";
import { EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { PageHeader, Pagination } from "@/components/ui/layout";
import { api, type ServiceQuery } from "@/lib/api";
import { useApi, useDebounced } from "@/lib/use-api";

const SORTS: { value: string; label: string }[] = [
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "price:asc", label: "Price: low to high" },
  { value: "price:desc", label: "Price: high to low" },
  { value: "duration_minutes:asc", label: "Shortest first" },
  { value: "created_at:desc", label: "Newest" },
];

export default function ServicesPage() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("name:asc");
  const [page, setPage] = useState(1);

  const debouncedQ = useDebounced(q);
  const debouncedMax = useDebounced(maxPrice);
  const [sortBy, order] = sort.split(":") as [ServiceQuery["sort_by"], ServiceQuery["order"]];

  const categories = useApi(() => api.services.categories(), []);
  const services = useApi(
    () =>
      api.services.list({
        q: debouncedQ,
        category,
        max_price: debouncedMax ? Number(debouncedMax) : undefined,
        sort_by: sortBy,
        order,
        page,
        size: 9,
      }),
    [debouncedQ, category, debouncedMax, sort, page],
  );

  const resetPage = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };
  const hasFilters = q || category || maxPrice;

  return (
    <>
      <PageHeader title="Services" description="Find the right service and book an available time slot." />

      <div className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          type="search"
          placeholder="Search services…"
          aria-label="Search services"
          value={q}
          onChange={(e) => resetPage(setQ)(e.target.value)}
        />
        <Select aria-label="Category" value={category} onChange={(e) => resetPage(setCategory)(e.target.value)}>
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Input
          type="number"
          min={0}
          placeholder="Max price"
          aria-label="Maximum price"
          value={maxPrice}
          onChange={(e) => resetPage(setMaxPrice)(e.target.value)}
        />
        <Select aria-label="Sort by" value={sort} onChange={(e) => resetPage(setSort)(e.target.value)}>
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      {services.loading && !services.data ? (
        <PageLoader label="Loading services…" />
      ) : services.error ? (
        <ErrorState error={services.error} onRetry={services.reload} />
      ) : !services.data?.items.length ? (
        <EmptyState
          title={hasFilters ? "No services match your filters" : "No services available yet"}
          description={hasFilters ? "Try a different search term or clear the filters." : "Please check back soon."}
          action={
            hasFilters && (
              <button
                className="text-sm font-medium text-brand-600 hover:underline"
                onClick={() => {
                  setQ("");
                  setCategory("");
                  setMaxPrice("");
                  setPage(1);
                }}
              >
                Clear filters
              </button>
            )
          }
        />
      ) : (
        <div className={services.loading ? "opacity-60 transition-opacity" : undefined}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {services.data.items.map((s) => (
              <ServiceCard key={s.id} service={s} />
            ))}
          </div>
          <Pagination
            page={services.data.page}
            pages={services.data.pages}
            total={services.data.total}
            onChange={setPage}
          />
        </div>
      )}
    </>
  );
}
