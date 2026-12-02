"use client";

import { useState } from "react";
import { ServiceForm } from "@/components/service-form";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";
import { Badge, PageHeader, Pagination } from "@/components/ui/layout";
import { Modal } from "@/components/ui/modal";
import { api, errorMessage } from "@/lib/api";
import { formatClock, formatDuration, formatPrice } from "@/lib/format";
import type { Service } from "@/lib/types";
import { useApi, useDebounced } from "@/lib/use-api";

type Editing = { mode: "create" } | { mode: "edit"; service: Service } | null;

export default function AdminServicesPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Service | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const debouncedQ = useDebounced(q);

  const list = useApi(
    () => api.services.list({ q: debouncedQ, include_inactive: true, page, size: 15, sort_by: "name" }),
    [debouncedQ, page],
  );

  const toggleActive = async (s: Service) => {
    setBusyId(s.id);
    setNotice(null);
    try {
      await api.services.update(s.id, { is_active: !s.is_active });
      setNotice({ tone: "success", text: `${s.name} ${s.is_active ? "deactivated" : "activated"}.` });
      list.reload();
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Services"
        description="Create services and manage pricing and availability."
        actions={<Button onClick={() => setEditing({ mode: "create" })}>New service</Button>}
      />

      <div className="mb-4 max-w-sm">
        <Input
          type="search"
          placeholder="Search services…"
          aria-label="Search services"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </div>
      {notice && (
        <Alert tone={notice.tone} className="mb-4">
          {notice.text}
        </Alert>
      )}

      {list.loading && !list.data ? (
        <PageLoader />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data?.items.length ? (
        <EmptyState
          title={q ? "No services match your search" : "No services yet"}
          action={!q && <Button onClick={() => setEditing({ mode: "create" })}>Create the first service</Button>}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3 text-right">Price</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Hours</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500">{s.category}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatPrice(s.price)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDuration(s.duration_minutes)}</td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {formatClock(s.opening_time)}–{formatClock(s.closing_time)}
                    </td>
                    <td className="px-4 py-3">
                      {s.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing({ mode: "edit", service: s })}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" loading={busyId === s.id} onClick={() => toggleActive(s)}>
                          {s.is_active ? "Deactivate" : "Activate"}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          onClick={() => setDeleting(s)}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onChange={setPage} />
        </>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.mode === "edit" ? `Edit ${editing.service.name}` : "New service"}
        wide
      >
        {editing && (
          <ServiceForm
            key={editing.mode === "edit" ? editing.service.id : "new"}
            service={editing.mode === "edit" ? editing.service : undefined}
            onCancel={() => setEditing(null)}
            onSubmit={async (data) => {
              const saved =
                editing.mode === "edit" ? await api.services.update(editing.service.id, data) : await api.services.create(data);
              setEditing(null);
              setNotice({ tone: "success", text: `${saved.name} saved.` });
              list.reload();
            }}
          />
        )}
      </Modal>

      <DeleteServiceDialog
        service={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={(name) => {
          setDeleting(null);
          setNotice({ tone: "success", text: `${name} deleted.` });
          list.reload();
        }}
      />
    </>
  );
}

function DeleteServiceDialog({
  service,
  onClose,
  onDeleted,
}: {
  service: Service | null;
  onClose: () => void;
  onDeleted: (name: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  const confirm = async () => {
    if (!service) return;
    setBusy(true);
    setError(null);
    try {
      await api.services.remove(service.id);
      onDeleted(service.name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!service} onClose={close} title="Delete service?">
      {service && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-900">{service.name}</span> will be permanently removed. Services
            that already have bookings can&apos;t be deleted; deactivate them instead.
          </p>
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={confirm}>
              Delete
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
