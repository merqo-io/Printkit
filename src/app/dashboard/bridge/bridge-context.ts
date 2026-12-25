import { createContext, useContext } from "react";
import type { BluetoothSupport } from "@/lib/bluetooth-support";

export type PairState =
  "unpaired" | "connecting" | "connected" | "error" | "lost";

export type Booth = { locationId: string; label: string | null };

export type Refusal = {
  locationId: string;
  reason: "refused" | "not-yours";
};

export type DryRunLabel = { jobId: string; url: string };

/** Why a connected tab cannot currently do its job. */
export type BridgeProblem = "signed-out" | "unreachable";

/** What stopped the last label: the printer, or the label never reaching it. */
export type PauseCause = "printer" | "download" | "draw";

export type BridgeContextValue = {
  /** null until the browser has been inspected after hydration. */
  support: BluetoothSupport | null;
  state: PairState;
  /** The booth this tab is connected (or connecting, or lost) for. */
  booth: Booth | null;
  /** The booth connected before a reload; reopening Bluetooth needs a tap. */
  lastBooth: Booth | null;
  testPrinting: boolean;
  /** True while this tab claims and renders labels without a printer. */
  dryRun: boolean;
  dryRunLabels: DryRunLabel[];
  connectDryRun: (
    locationId: string,
    label?: string | null,
    replacePrinterId?: string,
  ) => Promise<void>;
  /**
   * `replacePrinterId` is the other printer the vendor confirmed replacing; it
   * is taken off the booth only once a device is connected.
   */
  connect: (
    locationId: string,
    label?: string | null,
    replacePrinterId?: string,
  ) => Promise<void>;
  disconnect: () => void;
  testPrint: (sample?: "b1-40x60") => void;
  /** Reconnects the current or last booth; only a first pairing may register. */
  retry: () => void;
  /** Set after a claim or heartbeat was refused; the booth is let go. */
  refusal: Refusal | null;
  dismissRefusal: () => void;
  /** Lifts the booth's refusal if the server says its printer is there. */
  recheckRefusal: (locationId: string) => Promise<void>;
  /** True after a label failed: nothing is claimed until resume(). */
  paused: boolean;
  /** null while not paused. */
  pauseCause: PauseCause | null;
  resume: () => void;
  problem: BridgeProblem | null;
  /** The reason behind the "error" state, when there is one to show. */
  error: string | null;
  /** Lets go of a booth whose printer the vendor removed or changed. */
  forget: (locationId: string) => void;
};

const INERT: BridgeContextValue = {
  support: null,
  state: "unpaired",
  booth: null,
  lastBooth: null,
  testPrinting: false,
  dryRun: false,
  dryRunLabels: [],
  connectDryRun: async () => {},
  connect: async () => {},
  disconnect: () => {},
  testPrint: () => {},
  paused: false,
  pauseCause: null,
  resume: () => {},
  problem: null,
  error: null,
  forget: () => {},
  retry: () => {},
  refusal: null,
  dismissRefusal: () => {},
  recheckRefusal: async () => {},
};

export const BridgeContext = createContext<BridgeContextValue>(INERT);

export function useBridge(): BridgeContextValue {
  return useContext(BridgeContext);
}
