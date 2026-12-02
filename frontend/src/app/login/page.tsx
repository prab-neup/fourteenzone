"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AuthCard } from "@/components/auth-card";
import { homeFor, useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { errorMessage } from "@/lib/api";
import { safeNextPath } from "@/lib/redirect";

const schema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});
type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const { login, user, status } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (status === "authenticated" && user) router.replace(safeNextPath() ?? homeFor(user));
  }, [status, user, router]);

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      await login(values.email, values.password);
      // redirect handled by the effect above
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in to book services and manage your bookings."
      footer={{ text: "New here?", href: "/register", link: "Create an account" }}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Email" error={errors.email?.message}>
          {(id, d) => (
            <Input id={id} aria-describedby={d} type="email" autoComplete="email" invalid={!!errors.email} {...register("email")} />
          )}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="password"
              autoComplete="current-password"
              invalid={!!errors.password}
              {...register("password")}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Log in
        </Button>
      </form>
    </AuthCard>
  );
}
