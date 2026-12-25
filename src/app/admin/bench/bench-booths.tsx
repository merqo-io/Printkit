"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { unstable_rethrow } from "next/navigation";
import {
  AdminActionDialog,
  AsyncSubmitButton,
  FORM_LABEL_CLASS,
  FormError,
  Timestamp,
} from "@merqo/ui";
import type { ActionResult } from "@merqo/ui/kit-api";
import { Button, Input } from "@merqo/ui/primitives";
import type { BenchBooth } from "@/lib/admin/bench";
import { admin } from "@/lib/admin/manifest";
import {
  createBoothAction,
  deleteBoothAction,
  renameBoothAction,
} from "./actions";

const focusOnMount = (element: HTMLElement | null) => element?.focus();

function NameForm({
  label,
  initial = "",
  maxLength,
  submitLabel,
  save,
  onSaved,
  onCancel,
  focused,
}: {
  label: string;
  initial?: string;
  maxLength: number;
  submitLabel: string;
  save: (name: string) => Promise<ActionResult>;
  onSaved?: () => void;
  onCancel?: () => void;
  focused?: boolean;
}) {
  const id = useId();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await save(name).catch((err: unknown) => {
        unstable_rethrow(err);
        return { success: false as const, error: "Could not save. Try again." };
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setName("");
      onSaved?.();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <label htmlFor={id} className={`${FORM_LABEL_CLASS} wrap-anywhere`}>
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          ref={focused ? focusOnMount : undefined}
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
  // null until first opened, so only a closed rename takes focus back.
  const [renaming, setRenaming] = useState<boolean | null>(null);
  const [, startTransition] = useTransition();

  function remove() {
    return deleteBoothAction(booth.id).catch((err: unknown) => {
      // Next's redirect and 404 errors belong to its boundaries.
      startTransition(() => unstable_rethrow(err));
      return {
        success: false as const,
        error: "Could not delete the booth. Try again.",
      };
    });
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
          focused
        />
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:flex-1">
            <p className="font-medium wrap-anywhere">{booth.label}</p>
            <p className="text-sm text-muted-foreground">
              Created <Timestamp value={booth.createdAt} variant="datetime" />
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              ref={renaming === false ? focusOnMount : undefined}
              variant="outline"
              className="min-h-11"
              aria-label={`Rename ${booth.label}`}
              onClick={() => setRenaming(true)}
            >
              Rename
            </Button>
            {/* The name is part of the trigger so each row's button is distinct. */}
            <AdminActionDialog
              capability={admin.capabilities["printkit.bench_booth.delete"]}
              triggerLabel={`Delete ${booth.label}`}
              className="h-auto min-h-11 whitespace-normal wrap-anywhere"
              title={
                <span className="wrap-anywhere">Delete {booth.label}?</span>
              }
              description="Its test prints are deleted too. This cannot be undone."
              confirmLabel="Delete booth"
              pendingLabel="Deleting…"
              onAction={remove}
            />
          </div>
        </div>
      )}
    </li>
  );
}
