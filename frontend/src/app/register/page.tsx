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
import { ApiError, errorMessage } from "@/lib/api";
import { phoneSchema } from "@/lib/validation";

const schema = z
  .object({
    full_name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
    email: z.email("Enter a valid email address"),
    phone: z.union([z.literal(""), phoneSchema]).optional(),
    password: z
      .string()
      .min(8, "At least 8 characters")
      .max(72, "At most 72 characters")
      .regex(/[A-Za-z]/, "Include at least one letter")
      .regex(/\d/, "Include at least one number"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
type FormValues = z.infer<typeof schema>;

export default function RegisterPage() {
  const { register: signUp, user, status } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (status === "authenticated" && user) router.replace(homeFor(user));
  }, [status, user, router]);

  const onSubmit = async (values: FormValues) => {
    setError(null);
    try {
      await signUp({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        phone: values.phone || undefined,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_TAKEN") {
        setFieldError("email", { message: err.message });
      } else {
        setError(errorMessage(err));
      }
    }
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="It takes less than a minute."
      footer={{ text: "Already have an account?", href: "/login", link: "Log in" }}
    >
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Full name" error={errors.full_name?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} autoComplete="name" invalid={!!errors.full_name} {...register("full_name")} />}
        </Field>
        <Field label="Email" error={errors.email?.message}>
          {(id, d) => (
            <Input id={id} aria-describedby={d} type="email" autoComplete="email" invalid={!!errors.email} {...register("email")} />
          )}
        </Field>
        <Field label="Phone (optional)" error={errors.phone?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} type="tel" autoComplete="tel" invalid={!!errors.phone} {...register("phone")} />}
        </Field>
        <Field label="Password" error={errors.password?.message} hint="8+ characters with a letter and a number">
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="password"
              autoComplete="new-password"
              invalid={!!errors.password}
              {...register("password")}
            />
          )}
        </Field>
        <Field label="Confirm password" error={errors.confirm?.message}>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="password"
              autoComplete="new-password"
              invalid={!!errors.confirm}
              {...register("confirm")}
            />
          )}
        </Field>
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
