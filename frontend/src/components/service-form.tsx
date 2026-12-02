"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/form";
import { ApiError, errorMessage } from "@/lib/api";
import { formatClock } from "@/lib/format";
import type { Service, ServiceInput } from "@/lib/types";

const schema = z
  .object({
    name: z.string().trim().min(2, "At least 2 characters").max(120),
    category: z.string().trim().min(2, "At least 2 characters").max(60),
    description: z.string().max(5000),
    price: z.coerce
      .number({ error: "Enter a price" })
      .min(0, "Price can't be negative")
      .max(99_999_999, "Too large")
      .refine((v) => Math.round(v * 100) === v * 100, "At most 2 decimal places"),
    duration_minutes: z.coerce
      .number({ error: "Enter a duration" })
      .int("Whole minutes only")
      .min(5, "At least 5 minutes")
      .max(720, "At most 12 hours"),
    opening_time: z.string().regex(/^\d{2}:\d{2}$/, "Required"),
    closing_time: z.string().regex(/^\d{2}:\d{2}$/, "Required"),
    is_active: z.boolean(),
  })
  .refine((v) => v.closing_time > v.opening_time, { path: ["closing_time"], message: "Must be after opening time" });

type FormInput = z.input<typeof schema>;
type FormValues = z.output<typeof schema>;

export function ServiceForm({
  service,
  onSubmit,
  onCancel,
}: {
  service?: Service;
  onSubmit: (data: ServiceInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, FormValues>({
    resolver: zodResolver(schema),
    defaultValues: service
      ? {
          name: service.name,
          category: service.category,
          description: service.description,
          price: service.price,
          duration_minutes: service.duration_minutes,
          opening_time: formatClock(service.opening_time),
          closing_time: formatClock(service.closing_time),
          is_active: service.is_active,
        }
      : {
          name: "",
          category: "",
          description: "",
          price: "",
          duration_minutes: 60,
          opening_time: "09:00",
          closing_time: "18:00",
          is_active: true,
        },
  });

  const submit = async (values: FormValues) => {
    setError(null);
    try {
      await onSubmit(values);
    } catch (err) {
      if (err instanceof ApiError && err.code === "SERVICE_NAME_TAKEN") setFieldError("name", { message: err.message });
      else setError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      {error && <Alert>{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} invalid={!!errors.name} {...register("name")} />}
        </Field>
        <Field label="Category" error={errors.category?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} invalid={!!errors.category} {...register("category")} />}
        </Field>
      </div>
      <Field label="Description" error={errors.description?.message}>
        {(id, d) => <Textarea id={id} aria-describedby={d} rows={3} {...register("description")} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Price (USD)" error={errors.price?.message}>
          {(id, d) => (
            <Input id={id} aria-describedby={d} type="number" step="0.01" min={0} invalid={!!errors.price} {...register("price")} />
          )}
        </Field>
        <Field label="Duration (minutes)" error={errors.duration_minutes?.message}>
          {(id, d) => (
            <Input
              id={id}
              aria-describedby={d}
              type="number"
              step={5}
              min={5}
              invalid={!!errors.duration_minutes}
              {...register("duration_minutes")}
            />
          )}
        </Field>
        <Field label="Opens at" error={errors.opening_time?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} type="time" invalid={!!errors.opening_time} {...register("opening_time")} />}
        </Field>
        <Field label="Closes at" error={errors.closing_time?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} type="time" invalid={!!errors.closing_time} {...register("closing_time")} />}
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" className="size-4 rounded border-slate-300 accent-brand-600" {...register("is_active")} />
        Active (visible to customers and bookable)
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" loading={isSubmitting}>
          {service ? "Save changes" : "Create service"}
        </Button>
      </div>
    </form>
  );
}
