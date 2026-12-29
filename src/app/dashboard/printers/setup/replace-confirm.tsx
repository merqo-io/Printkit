"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";
import { useBridge } from "../../bridge/bridge-context";

/** The booth's printer, of another model than the one being set up. */
export type Replacing = {
  id: string;
  name: string;
  connector: string;
  boothLabel: string;
};

export function ReplaceConfirm({
  replacing,
  onConfirm,
  ...control
}: {
  replacing: Replacing;
  onConfirm: () => Promise<void>;
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <ConfirmDialog
      {...control}
      title={`Replace the printer for ${replacing.boothLabel}?`}
      description={`${replacing.name} stops receiving orders now. Waiting labels stay and print on the new one if it connects within 30 minutes.`}
      confirmLabel="Replace printer"
      cancelLabel="Keep current printer"
      pendingLabel="Working…"
      variant="destructive"
      onConfirm={onConfirm}
    />
  );
}

/** A setup step's button, which asks first when it would replace a printer. */
export function CommitButton({
  replacing,
  busy,
  onCommit,
  size,
  children,
}: {
  replacing: Replacing | null;
  busy: boolean;
  onCommit: () => Promise<void>;
  size?: "sm";
  children: ReactNode;
}) {
  const button = (
    <Button
      size={size}
      disabled={busy}
      onClick={replacing ? undefined : onCommit}
    >
      {busy ? "Working…" : children}
    </Button>
  );
  if (!replacing) return button;
  // Wrapped so the dialog's trigger does not stretch in a column layout.
  return (
    <div>
      <ReplaceConfirm
        replacing={replacing}
        onConfirm={onCommit}
        trigger={button}
      />
    </div>
  );
}

/**
 * For the setup screens that replace through a server action. `current` is
 * null once the old printer is gone, so nothing asks about it again.
 */
export function useReplacement(
  replacing: Replacing | null,
  locationId: string,
) {
  const [done, setDone] = useState(false);
  const { forget } = useBridge();
  const current = done ? null : replacing;
  const args: [string] | [] = current ? [current.id] : [];

  const settle = (result: { ok: boolean; removed?: true }) => {
    if (!current || !(result.ok || result.removed)) return;
    setDone(true);
    // Stops this browser printing for a booth its Bluetooth printer left.
    if (current.connector === "bridge") forget(locationId);
  };

  return { current, args, settle };
}

export function AfterReplacing() {
  return (
    <p className="text-muted-foreground text-sm">
      This starts once the new printer replaces the current one.
    </p>
  );
}
