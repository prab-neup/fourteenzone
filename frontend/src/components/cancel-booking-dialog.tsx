"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Booking } from "@/lib/types";

export function CancelBookingDialog({
  booking,
  onClose,
  onCancelled,
}: {
  booking: Booking | null;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    setReason("");
    setError(null);
    onClose();
  };

  const confirm = async () => {
    if (!booking) return;
    setBusy(true);
    setError(null);
    try {
      await api.bookings.cancel(booking.id, reason.trim());
      setReason("");
      onCancelled();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!booking} onClose={close} title="Cancel booking?">
      {booking && (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            <span className="font-medium text-slate-900">{booking.service.name}</span> on{" "}
            {formatDateTime(booking.start_time)}. This can&apos;t be undone.
          </p>
          {error && <Alert>{error}</Alert>}
          <Field label="Reason (optional)">
            {(id) => (
              <Textarea id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close} disabled={busy}>
              Keep booking
            </Button>
            <Button variant="danger" onClick={confirm} loading={busy}>
              Cancel booking
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
