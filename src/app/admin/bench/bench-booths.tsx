"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import {
  AsyncSubmitButton,
  ConfirmDialog,
  FORM_LABEL_CLASS,
  FormError,
  Timestamp,
} from "@merqo/ui";
import { Button, Input } from "@merqo/ui/primitives";
import type { BenchBooth, BenchWriteResult } from "@/lib/admin/bench";
import {
  createBoothAction,
  deleteBoothAction,
  renameBoothAction,
} from "./actions";

function NameForm({
  label,
  initial = "",
  maxLength,
  submitLabel,
  save,
  onSaved,
  onCancel,
}: {
  label: string;
  initial?: string;
  maxLength: number;
  submitLabel: string;
  save: (name: string) => Promise<BenchWriteResult>;
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await save(name).catch(() => ({
        ok: false as const,
        error: "Could not save. Try again.",
      }));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setName("");
      onSaved?.();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <label htmlFor={id} className={FORM_LABEL_CLASS}>
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={maxLength}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-11 sm:flex-1"
        />
        <AsyncSubmitButton pending={pending} className="min-h-11">
          {submitLabel}
        </AsyncSubmitButton>
        {onCancel ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={pending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        ) : null}
      </div>
      <FormError id={`${id}-error`} message={error} />
    </form>
  );
}

export function CreateBoothForm({ maxLength }: { maxLength: number }) {
  return (
    <NameForm
      label="New booth name"
      maxLength={maxLength}
      submitLabel="Create booth"
      save={createBoothAction}
    />
  );
}

export function BoothRow({
  booth,
  maxLength,
}: {
  booth: BenchBooth;
  maxLength: number;
}) {
  const [renaming, setRenaming] = useState(false);

  async function remove() {
    const result = await deleteBoothAction(booth.id);
    if (!result.ok) throw new Error(result.error);
  }

  return (
    <li className="p-4">
      {renaming ? (
        <NameForm
          label={`New name for ${booth.label}`}
          initial={booth.label}
          maxLength={maxLength}
          submitLabel="Save"
          save={(name) => renameBoothAction(booth.id, name)}
          onSaved={() => setRenaming(false)}
          onCancel={() => setRenaming(false)}
        />
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:flex-1">
            <p className="font-medium break-words">{booth.label}</p>
            <p className="text-sm text-muted-foreground">
              Created <Timestamp value={booth.createdAt} variant="datetime" />
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="min-h-11"
              aria-label={`Rename ${booth.label}`}
              onClick={() => setRenaming(true)}
            >
              Rename
            </Button>
            <ConfirmDialog
              trigger={
                <Button
                  variant="outline"
                  className="min-h-11"
                  aria-label={`Delete ${booth.label}`}
                >
                  Delete
                </Button>
              }
              title={`Delete ${booth.label}?`}
              description="Its test prints are deleted too. This cannot be undone."
              confirmLabel="Delete booth"
              pendingLabel="Deleting…"
              variant="destructive"
              onConfirm={remove}
            />
          </div>
        </div>
      )}
    </li>
  );
}
