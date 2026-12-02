"use client";

import { useState } from "react";
import { EmptyState, ErrorState, PageLoader } from "@/components/ui/feedback";
import { Input, Select } from "@/components/ui/form";
import { Badge, PageHeader, Pagination } from "@/components/ui/layout";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useApi, useDebounced } from "@/lib/use-api";

export default function AdminUsersPage() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const debouncedQ = useDebounced(q);
  const list = useApi(() => api.admin.users({ q: debouncedQ, role, page, size: 20 }), [debouncedQ, role, page]);

  return (
    <>
      <PageHeader title="Users" description="Everyone with an account." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <Input
          type="search"
          placeholder="Search name or email"
          aria-label="Search users"
          className="sm:max-w-sm"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          aria-label="Role"
          className="sm:w-44"
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All roles</option>
          <option value="CUSTOMER">Customers</option>
          <option value="ADMIN">Admins</option>
        </Select>
      </div>

      {list.loading && !list.data ? (
        <PageLoader />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : !list.data?.items.length ? (
        <EmptyState title="No users found" />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {u.full_name}
                      {!u.is_active && <span className="ml-2 text-xs text-slate-500">(disabled)</span>}
                    </td>
                    <td className="px-4 py-3">{u.email}</td>
                    <td className="px-4 py-3">{u.phone || "—"}</td>
                    <td className="px-4 py-3">
                      <Badge tone={u.role === "ADMIN" ? "brand" : "slate"}>{u.role.toLowerCase()}</Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onChange={setPage} />
        </>
      )}
    </>
  );
}
