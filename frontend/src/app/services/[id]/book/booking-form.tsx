"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import clsx from "clsx";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Alert, ErrorState, PageLoader, Spinner } from "@/components/ui/feedback";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Card, PageHeader } from "@/components/ui/layout";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatDateTime, formatDuration, formatPrice, formatTime, toDateInput } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { phoneSchema } from "@/lib/validation";

const schema = z.object({
  start_time: z.string({ error: "Choose a time slot" }).min(1, "Choose a time slot"),
  contact_phone: phoneSchema,
  service_address: z.string().trim().max(255).optional(),
  customer_notes: z.string().trim().max(2000, "Keep notes under 2000 characters").optional(),
});
type FormValues = z.infer<typeof schema>;

export function BookingForm() {
  const { id } = useParams<{ id: string }>();
  const serviceId = Number(id);
  const router = useRouter();
  const { user } = useAuth();
  const [date, setDate] = useState(() => toDateInput(new Date(Date.now() + 24 * 3600 * 1000)));
  const [submitError, setSubmitError] = useState<string | null>(null);

  const service = useApi(() => api.services.get(serviceId), [serviceId]);
  const availability = useApi(() => api.services.availability(serviceId, date), [serviceId, date], !!date);

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { start_time: "", contact_phone: user?.phone ?? "", service_address: "", customer_notes: "" },
  });
  const selected = useWatch({ control, name: "start_time" });

  const onSubmit = async (values: FormValues) => {
    setSubmitError(null);
    try {
      const booking = await api.bookings.create({
        service_id: serviceId,
        start_time: values.start_time,
        contact_phone: values.contact_phone,
        service_address: values.service_address || undefined,
        customer_notes: values.customer_notes || undefined,
      });
      router.push(`/bookings/${booking.id}?created=1`);
    } catch (err) {
      setSubmitError(errorMessage(err));
      if (err instanceof ApiError && err.code === "SLOT_UNAVAILABLE") {
        setValue("start_time", "");
        availability.reload();
      }
    }
  };

  if (service.loading) return <PageLoader />;
  if (service.error || !service.data) return <ErrorState error={service.error} onRetry={service.reload} />;
  const svc = service.data;
  const slots = availability.data?.slots ?? [];
  const freeSlots = slots.filter((s) => s.available);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/services/${svc.id}`} className="text-sm text-slate-600 hover:text-slate-900">
        ← Back to service
      </Link>
      <div className="mt-4">
        <PageHeader
          title={`Book: ${svc.name}`}
          description={`${formatDuration(svc.duration_minutes)} · ${formatPrice(svc.price)}`}
        />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
        {submitError && <Alert title="Booking failed">{submitError}</Alert>}
        <input type="hidden" {...register("start_time")} />

        <Card className="p-6">
          <h2 className="font-medium">1. Choose a date and time</h2>
          <div className="mt-4 max-w-xs">
            <Field label="Date">
              {(fid) => (
                <Input
                  id={fid}
                  type="date"
                  value={date}
                  min={toDateInput(new Date())}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setValue("start_time", "");
                  }}
                />
              )}
            </Field>
          </div>

          <div className="mt-5">
            {availability.loading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Spinner className="size-4" /> Checking availability…
              </div>
            ) : availability.error ? (
              <Alert>{errorMessage(availability.error)}</Alert>
            ) : freeSlots.length === 0 ? (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                No free slots on this date. Please pick another day.
              </p>
            ) : (
              <div role="radiogroup" aria-label="Available time slots" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {slots.map((slot) => (
                  <button
                    key={slot.start_time}
                    type="button"
                    role="radio"
                    aria-checked={selected === slot.start_time}
                    disabled={!slot.available}
                    onClick={() => setValue("start_time", slot.start_time, { shouldValidate: true })}
                    className={clsx(
                      "rounded-lg px-2 py-2 text-sm font-medium ring-1 ring-inset transition",
                      selected === slot.start_time
                        ? "bg-brand-600 text-white ring-brand-600"
                        : slot.available
                          ? "bg-white text-slate-700 ring-slate-300 hover:ring-brand-500"
                          : "cursor-not-allowed bg-slate-50 text-slate-400 line-through ring-slate-200",
                    )}
                  >
                    {formatTime(slot.start_time)}
                  </button>
                ))}
              </div>
            )}
            {errors.start_time && <p className="mt-2 text-sm text-red-600">{errors.start_time.message}</p>}
            {selected && (
              <p className="mt-3 text-sm text-slate-600">
                Selected: <span className="font-medium text-slate-900">{formatDateTime(selected)}</span>
              </p>
            )}
          </div>
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="font-medium">2. Booking details</h2>
          <Field label="Contact phone" error={errors.contact_phone?.message}>
            {(fid, d) => (
              <Input id={fid} aria-describedby={d} type="tel" invalid={!!errors.contact_phone} {...register("contact_phone")} />
            )}
          </Field>
          <Field label="Service address (optional)" error={errors.service_address?.message}>
            {(fid, d) => (
              <Input id={fid} aria-describedby={d} invalid={!!errors.service_address} {...register("service_address")} />
            )}
          </Field>
          <Field label="Notes for the provider (optional)" error={errors.customer_notes?.message}>
            {(fid, d) => (
              <Textarea
                id={fid}
                aria-describedby={d}
                placeholder="Access instructions, specific requirements…"
                invalid={!!errors.customer_notes}
                {...register("customer_notes")}
              />
            )}
          </Field>
        </Card>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link
            href={`/services/${svc.id}`}
            className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </Link>
          <Button type="submit" loading={isSubmitting}>
            Confirm booking · {formatPrice(svc.price)}
          </Button>
        </div>
      </form>
    </div>
  );
}
