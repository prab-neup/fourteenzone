"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuth } from "@/components/providers/auth-provider";
import { PageLoader } from "@/components/ui/feedback";
import type { Role } from "@/lib/types";

/**
 * Client-side route guard. It only controls what the UI shows: every API endpoint enforces the
 * same rules on the server, so bypassing this component gains nothing.
 */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: React.ReactNode }) {
  const { user, status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") {
      const next = window.location.pathname + window.location.search;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
    }
  }, [status, router]);

  if (status !== "authenticated" || !user) return <PageLoader />;

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <p className="text-sm font-semibold text-brand-600">403</p>
        <h1 className="mt-2 text-2xl font-semibold">You don&apos;t have access to this page</h1>
        <p className="mt-2 text-slate-600">This area is for {roles.join(" / ").toLowerCase()} accounts.</p>
        <Link href={homeFor(user)} className="mt-6 inline-block font-medium text-brand-600 hover:underline">
          Go to your dashboard
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
