"use client";

import { Alert, AlertDescription, AlertTitle } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { FormError } from "@merqo/ui";
import type { BluetoothSupport } from "@/lib/bluetooth-support";
import { useBridge } from "./bridge-provider";

const UNSUPPORTED_COPY: Record<
  Exclude<BluetoothSupport, "supported">,
  { title: string; body: string }
> = {
  ios: {
    title: "Bluetooth printing does not work on iPhone or iPad",
    body: "Apple blocks Web Bluetooth in every iOS browser. Use the Bridge on an Android phone, or a Windows, Mac or ChromeOS computer with Chrome or Edge, or switch this location to a cloud printer.",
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
}: {
  locationId: string;
  label?: string | null;
  size?: "default" | "sm";
}) {
  const { support } = useBridge();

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
  return <BoothControl locationId={locationId} label={label} size={size} />;
}

function BoothControl({
  locationId,
  label,
  size,
}: {
  locationId: string;
  label: string | null;
  size: "default" | "sm";
}) {
  const { state, booth, connect, disconnect } = useBridge();

  const mine = booth?.locationId === locationId;
  const otherBusy =
    booth !== null &&
    !mine &&
    (state === "connecting" || state === "connected");

  if (mine && state === "connecting") {
    return <p className="text-muted-foreground text-sm">Connecting…</p>;
  }
  if (mine && state === "connected") {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-success-text text-sm font-medium">Connected</p>
        <Button variant="outline" size={size} onClick={disconnect}>
          Disconnect
        </Button>
      </div>
    );
  }
  if (mine && (state === "lost" || state === "error")) {
    const message =
      state === "lost"
        ? "Printer disconnected. Check it is switched on and within a few metres of this device. Orders wait until it is back."
        : "Could not pair with the printer. Check it is on and nearby.";
    return (
      <div className="space-y-3">
        <FormError message={message} />
        <Button size={size} onClick={() => connect(locationId, label)}>
          {state === "lost" ? "Reconnect" : "Try again"}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        size={size}
        disabled={otherBusy}
        onClick={() => connect(locationId, label)}
      >
        Connect printer
      </Button>
      {otherBusy && (
        <p className="text-muted-foreground text-sm">
          Another booth is connected on this device. Disconnect it first.
        </p>
      )}
    </div>
  );
}
