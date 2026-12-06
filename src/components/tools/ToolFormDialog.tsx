"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORIES, type Category, CONDITIONS, type Condition, LIMITS } from "@convex/lib/catalog";
import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { describedBy, Field, FormError, Input, Select, Textarea } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { useAction } from "@/lib/useAction";

export type ToolDraft = { name: string; category: Category; condition: Condition; description: string };

const EMPTY: ToolDraft = { name: "", category: "power_tools", condition: "good", description: "" };

type Props = {
  open: boolean;
  onClose: () => void;
  /** Pass a tool to edit it; leave out to list a new one. */
  editing?: { id: Id<"tools"> } & ToolDraft;
};

export function ToolFormDialog({ open, onClose, editing }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Edit listing" : "List a tool"}
      description={editing ? undefined : "Neighbours will see it on the board straight away."}
    >
      {/* Remount per open so the form starts from the current values. */}
      {open && <ToolForm key={editing?.id ?? "new"} editing={editing} onDone={onClose} />}
    </Dialog>
  );
}

function ToolForm({ editing, onDone }: { editing?: Props["editing"]; onDone: () => void }) {
  const [draft, setDraft] = useState<ToolDraft>(editing ?? EMPTY);
  const [nameError, setNameError] = useState<string | null>(null);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const toast = useToast();
  const save = useAction(async (values: ToolDraft) =>
    editing ? update({ toolId: editing.id, ...values }) : create(values),
  );

  const set = <K extends keyof ToolDraft>(key: K, value: ToolDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    if (name.length < LIMITS.toolNameMin) {
      setNameError("Give the tool a name, like “Cordless drill”.");
      return;
    }
    setNameError(null);
    if (await save.run({ ...draft, name })) {
      toast(editing ? "Listing updated." : `${name} is on the board.`);
      onDone();
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <Field id="tool-name" label="Name" error={nameError}>
        <Input
          id="tool-name"
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
          maxLength={LIMITS.toolNameMax}
          autoComplete="off"
          placeholder="Cordless drill"
          required
          data-autofocus
          aria-invalid={!!nameError}
          aria-describedby={describedBy("tool-name", nameError)}
        />
      </Field>

      <Field id="tool-category" label="Category">
        <Select id="tool-category" value={draft.category} onChange={(e) => set("category", e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Condition</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CONDITIONS.map((c) => (
            <label key={c.value} className="cursor-pointer">
              <input
                type="radio"
                name="condition"
                value={c.value}
                checked={draft.condition === c.value}
                onChange={() => set("condition", c.value)}
                className="peer sr-only"
              />
              <span className="flex min-h-11 items-center justify-center rounded-xl border border-line-strong bg-card px-2 text-sm font-medium text-ink-soft transition-colors peer-checked:border-forest peer-checked:bg-forest-soft peer-checked:text-forest peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tag hover:border-ink">
                {c.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field
        id="tool-description"
        label="Description"
        optional
        hint={`${draft.description.length}/${LIMITS.descriptionMax} · what's included, any quirks, where to collect it`}
      >
        <Textarea
          id="tool-description"
          value={draft.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={LIMITS.descriptionMax}
          rows={4}
          aria-describedby="tool-description-hint"
        />
      </Field>

      <FormError message={save.error} />

      <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" pending={save.pending}>
          {editing ? "Save changes" : "List tool"}
        </Button>
      </div>
    </form>
  );
}
