"use client";

import { api } from "@convex/_generated/api";
import { LIMITS } from "@convex/lib/catalog";
import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { describedBy, Field, FormError, Input, Textarea } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { addDays, daysInclusive, formatDay, formatRange, localToday } from "@/lib/format";
import { useAction } from "@/lib/useAction";
import type { BoardTool } from "./types";

export function RequestDialog({ tool, onClose }: { tool: BoardTool | null; onClose: () => void }) {
  return (
    <Dialog
      open={tool !== null}
      onClose={onClose}
      title={tool ? `Borrow the ${tool.name}` : "Borrow"}
      description={tool ? `Lent by ${tool.owner.firstName}. They'll get an email and can approve or decline.` : undefined}
    >
      {tool && <RequestForm key={tool.id} tool={tool} onDone={onClose} />}
    </Dialog>
  );
}

function RequestForm({ tool, onDone }: { tool: BoardTool; onDone: () => void }) {
  const today = localToday();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(addDays(today, 1));
  const [note, setNote] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);
  const request = useMutation(api.loans.request);
  const send = useAction(request);
  const toast = useToast();

  const days = startDate && endDate && endDate >= startDate ? daysInclusive(startDate, endDate) : null;
  const clash = tool.booked.find((b) => startDate <= b.endDate && b.startDate <= endDate);

  function validate(): string | null {
    if (!startDate || !endDate) return "Pick a start and end date.";
    if (startDate < today) return "The start date can't be in the past.";
    if (endDate < startDate) return "The end date must be on or after the start date.";
    if (days !== null && days > LIMITS.maxLoanDays) return `Loans can last at most ${LIMITS.maxLoanDays} days.`;
    if (clash) return `It's already booked ${formatRange(clash.startDate, clash.endDate)}.`;
    return null;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = validate();
    setDateError(problem);
    if (problem) return;
    const ok = await send.run({ toolId: tool.id, startDate, endDate, note: note.trim() || undefined });
    if (ok) {
      toast(`Request sent to ${tool.owner.firstName}.`);
      onDone();
    }
  }

  const dateHint = days ? `${days} ${days === 1 ? "day" : "days"} · due back ${formatDay(endDate, true)}` : undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {tool.booked.length > 0 && (
        <div className="rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber">
          <p className="font-semibold">Already booked</p>
          <ul className="mt-1 list-inside list-disc">
            {tool.booked.map((b) => (
              <li key={`${b.startDate}-${b.endDate}`}>{formatRange(b.startDate, b.endDate)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="start-date" label="From">
          <Input
            id="start-date"
            type="date"
            value={startDate}
            min={today}
            max={addDays(today, LIMITS.maxAdvanceDays)}
            data-autofocus
            onChange={(e) => {
              setStartDate(e.target.value);
              if (e.target.value > endDate) setEndDate(e.target.value);
            }}
            required
            aria-invalid={!!dateError}
            aria-describedby={describedBy("dates", dateError, dateHint)}
          />
        </Field>
        <Field id="end-date" label="Until (return day)">
          <Input
            id="end-date"
            type="date"
            value={endDate}
            min={startDate || today}
            max={startDate ? addDays(startDate, LIMITS.maxLoanDays - 1) : undefined}
            onChange={(e) => setEndDate(e.target.value)}
            required
            aria-invalid={!!dateError}
            aria-describedby={describedBy("dates", dateError, dateHint)}
          />
        </Field>
      </div>
      {dateError ? (
        <p id="dates-error" className="-mt-2 text-sm font-medium text-danger">
          {dateError}
        </p>
      ) : (
        dateHint && (
          <p id="dates-hint" className="-mt-2 text-sm text-muted">
            {dateHint}
          </p>
        )
      )}

      <Field id="note" label={`Note for ${tool.owner.firstName}`} optional hint={`${note.length}/${LIMITS.noteMax}`}>
        <Textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={LIMITS.noteMax}
          rows={3}
          placeholder="What it's for, when you could collect it"
          aria-describedby="note-hint"
        />
      </Field>

      <FormError message={send.error} />

      <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" pending={send.pending}>
          Send request
        </Button>
      </div>
    </form>
  );
}
