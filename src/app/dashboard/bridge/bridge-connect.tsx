"use client";

import { Alert, AlertDescription, AlertTitle } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { FormError } from "@merqo/ui";
import { useRef } from "react";
import type { BluetoothSupport } from "@/lib/bluetooth-support";
import { useBridge } from "./bridge-provider";
import { BridgeNotice } from "./bridge-notice";
import { BridgeRefusal, useRefusalRecheck } from "./bridge-refusal";
import {
  ReplaceConfirm,
  type Replacing,
} from "../printers/setup/replace-confirm";

const UNSUPPORTED_COPY: Record<
  Exclude<BluetoothSupport, "supported">,
  { title: string; body: string }
> = {
  ios: {
    title: "Bluetooth printing does not work on iPhone or iPad",
    body: "Apple blocks Bluetooth for websites on iPhone and iPad. Open PrintKit in Chrome on an Android phone, or in Chrome or Edge on a Windows, Mac or ChromeOS computer.",
  },
  "unsupported-browser": {
    title: "This browser cannot use Bluetooth printers",
    body: "Open this page in Chrome or Edge on an Android phone, or on a Windows, Mac or ChromeOS computer.",
  },
  "insecure-context": {
    title: "Bluetooth needs a secure connection",
    body: "Open this page over https in Chrome or Edge.",
  },
};

const SHORT_UNSUPPORTED: Record<
  Exclude<BluetoothSupport, "supported">,
  string
> = {
  ios: "Not available on iPhone or iPad.",
  "unsupported-browser": "Open in Chrome or Edge to connect.",
  "insecure-context": "Open over https to connect.",
};

function UnsupportedAlert({
  support,
}: {
  support: Exclude<BluetoothSupport, "supported">;
}) {
  const copy = UNSUPPORTED_COPY[support];
  return (
    <Alert>
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>{copy.body}</AlertDescription>
    </Alert>
  );
}

/**
 * The one Connect/Disconnect control for a booth's Bluetooth printer, driven
 * by the dashboard-wide provider so it reads the same on Printers and on the
 * dedicated page.
 */
export function BridgeConnect({
  locationId,
  label = null,
  size = "default",
  inRow = false,
  replacing = null,
}: {
  locationId: string;
  label?: string | null;
  size?: "default" | "sm";
  /** Items join the caller's flex row; the error message takes a full-width line. */
  inRow?: boolean;
  /** Set while the booth has another printer, which connecting would replace. */
  replacing?: Replacing | null;
}) {
  const { support, refusal } = useBridge();
  useRefusalRecheck(locationId);

  if (support === null) return null;
  if (support !== "supported") {
    if (size === "sm") {
      return (
        <p className="text-muted-foreground text-sm">
          {SHORT_UNSUPPORTED[support]}
        </p>
      );
    }
    return <UnsupportedAlert support={support} />;
  }
  // A confirmed replacement is a fresh start, which a past refusal cannot block.
  if (!replacing && refusal?.locationId === locationId) {
    return (
      <div className={inRow ? "basis-full" : undefined}>
        <BridgeRefusal />
      </div>
    );
  }
  return (
    <BoothControl
      locationId={locationId}
      label={label}
      size={size}
      inRow={inRow}
      replacing={replacing}
    />
  );
}

function ConnectError({
  lost,
  size,
  inRow,
  onRetry,
  reason,
}: {
  lost: boolean;
  reason: string | null;
  size: "default" | "sm";
  inRow: boolean;
  onRetry: () => void;
}) {
  const message = lost
    ? "Printer disconnected. Check it is switched on and within a few metres of this device. Orders wait until it is back."
    : (reason ?? "Could not pair with the printer. Check it is on and nearby.");
  return (
    <div className={inRow ? "contents" : "space-y-3"}>
      <div className={inRow ? "basis-full" : undefined}>
        <FormError message={message} />
      </div>
      <Button size={size} onClick={onRetry}>
        {lost ? "Reconnect" : "Try again"}
      </Button>
    </div>
  );
}

function ConnectedControl({ size }: { size: "default" | "sm" }) {
  const { disconnect, problem } = useBridge();
  const disconnectRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {!problem && (
        <p className="text-success-text text-sm font-medium">Connected</p>
      )}
      <Button
        ref={disconnectRef}
        variant="outline"
        size={size}
        onClick={disconnect}
      >
        Disconnect
      </Button>
      <BridgeNotice focusAfterResume={disconnectRef} />
    </div>
  );
}

/** The button shown while this booth is neither connected nor connecting. */
function IdleControl({
  locationId,
  label,
  size,
  replacing,
  disabled,
  error,
}: {
  locationId: string;
  label: string | null;
  size: "default" | "sm";
  replacing: Replacing | null;
  /** Another booth holds this tab's connection. */
  disabled: boolean;
  error: string | null;
}) {
  const { connect } = useBridge();
  return (
    <div className="flex flex-wrap items-center gap-3">
      {replacing ? (
        <>
          {error && (
            <div className="basis-full">
              <FormError message={error} />
            </div>
          )}
          <ReplaceConfirm
            replacing={replacing}
            // Not awaited: the Bluetooth chooser opens from this click, and the
            // control shows the progress once the dialog closes.
            onConfirm={async () => {
              void connect(locationId, label, replacing.id);
            }}
            trigger={
              <Button size={size} disabled={disabled}>
                Connect a Bluetooth printer
              </Button>
            }
          />
        </>
      ) : (
        <Button
          size={size}
          disabled={disabled}
          onClick={() => connect(locationId, label)}
        >
          Connect printer
        </Button>
      )}
      {disabled && (
        <p className="text-muted-foreground text-sm">
          Another booth is connected on this device. Disconnect it first.
        </p>
      )}
    </div>
  );
}

function BoothControl({
  locationId,
  label,
  size,
  inRow,
  replacing,
}: {
  locationId: string;
  label: string | null;
  size: "default" | "sm";
  inRow: boolean;
  replacing: Replacing | null;
}) {
  const { state, booth, retry, error } = useBridge();

  const mine = booth?.locationId === locationId;
  const otherBusy =
    booth !== null &&
    !mine &&
    (state === "connecting" || state === "connected");

  if (mine && state === "connecting") {
    return <p className="text-muted-foreground text-sm">Connecting…</p>;
  }
  if (mine && state === "connected") {
    return <ConnectedControl size={size} />;
  }
  // Retrying never replaces, so a failed replacement is asked about again.
  if (!replacing && mine && (state === "lost" || state === "error")) {
    return (
      <ConnectError
        lost={state === "lost"}
        reason={error}
        size={size}
        inRow={inRow}
        onRetry={retry}
      />
    );
  }
  return (
    <IdleControl
      locationId={locationId}
      label={label}
      size={size}
      replacing={replacing}
      disabled={otherBusy}
      error={mine ? error : null}
    />
  );
}
