"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import {
  getBluetoothSupport,
  type BluetoothSupport,
} from "@/lib/bluetooth-support";
import {
  connectPrinter,
  printLabel,
  disconnectPrinter,
  onPrinterDisconnect,
} from "@/lib/niimbot-print";
import { fetchLabelCanvas, fetchSampleLabelCanvas } from "@/lib/label-image";
import { useJobDelivery } from "./use-job-delivery";
import { useWakeLock } from "./use-wake-lock";
import {
  reportPrintResult,
  logBridgeEvent,
  claimBridgeJob,
  bridgeHeartbeat,
  ensureBridgePrinter,
} from "./actions";
import type { NiimbotBluetoothClient } from "@mmote/niimbluelib";

export type PairState =
  "unpaired" | "connecting" | "connected" | "error" | "lost";

export type Booth = { locationId: string; label: string | null };

export type DryRunLabel = { jobId: string; url: string };

const DRY_RUN = "dry-run";
const DRY_RUN_KEEP = 5;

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
  connectDryRun: (locationId: string, label?: string | null) => Promise<void>;
  connect: (locationId: string, label?: string | null) => Promise<void>;
  disconnect: () => void;
  testPrint: (sample?: "b1-40x60") => void;
};

// Well inside the 150 s online window in lib/printers.ts; each beat is two server-action invocations.
const HEARTBEAT_MS = 60_000;
// Prefix of the ensureBridgePrinter error for a booth that uses another printer.
const OTHER_PRINTER_ERROR = "This booth has another printer configured.";
const LAST_BOOTH_KEY = "printkit:bridge-last-booth";

function readLastBooth(): Booth | null {
  try {
    const raw = window.localStorage.getItem(LAST_BOOTH_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "locationId" in parsed &&
      typeof parsed.locationId === "string"
    ) {
      const label =
        "label" in parsed && typeof parsed.label === "string"
          ? parsed.label
          : null;
      return { locationId: parsed.locationId, label };
    }
  } catch {
    // Storage blocked or corrupt: behave as if nothing was remembered.
  }
  return null;
}

function writeLastBooth(booth: Booth | null): void {
  try {
    if (booth) {
      window.localStorage.setItem(LAST_BOOTH_KEY, JSON.stringify(booth));
    } else {
      window.localStorage.removeItem(LAST_BOOTH_KEY);
    }
  } catch {
    // Remembering the booth is a convenience only.
  }
}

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
};

const BridgeContext = createContext<BridgeContextValue>(INERT);

export function useBridge(): BridgeContextValue {
  return useContext(BridgeContext);
}

/**
 * Owns the Web Bluetooth connection above every dashboard page so App Router
 * navigation cannot drop it: connect from a user gesture -> claim a delivered
 * job -> print the label printkit rendered -> report the outcome. The bridge
 * draws nothing itself, and a realtime event is only a hint: the claim is
 * what decides this device may print. One booth per tab.
 */
export function BridgeProvider({
  vendorId,
  children,
}: {
  vendorId: string;
  children: ReactNode;
}) {
  const [support, setSupport] = useState<BluetoothSupport | null>(null);
  const [state, setState] = useState<PairState>("unpaired");
  const [booth, setBooth] = useState<Booth | null>(null);
  const [lastBooth, setLastBooth] = useState<Booth | null>(null);
  const clientRef = useRef<NiimbotBluetoothClient | typeof DRY_RUN | null>(
    null,
  );
  const [dryRun, setDryRun] = useState(false);
  const [dryRunLabels, setDryRunLabels] = useState<DryRunLabel[]>([]);
  const locationRef = useRef<string | null>(null);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const generationRef = useRef(0);
  const mountedRef = useRef(false);
  const drainingRef = useRef(false);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  // Holds the chosen device until the booth's printer row is confirmed, so a
  // booth configured for another printer never claims a job.
  const pendingClientRef = useRef<NiimbotBluetoothClient | null>(null);
  // A ref so two clicks in the same frame cannot open two chooser dialogs.
  const connectingRef = useRef(false);
  // A ref, not only state, so clicks in the same frame see it at once.
  const testPrintingRef = useRef(false);
  const [testPrinting, setTestPrinting] = useState(false);

  const drop = useCallback(() => {
    generationRef.current += 1;
    // A queued test print from the old connection is skipped, not run.
    testPrintingRef.current = false;
    if (mountedRef.current) setTestPrinting(false);
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    connectingRef.current = false;
    for (const client of [clientRef.current, pendingClientRef.current]) {
      if (client && client !== DRY_RUN)
        disconnectPrinter(client).catch(() => {});
    }
    clientRef.current = null;
    pendingClientRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    /* eslint-disable react-hooks/set-state-in-effect -- browser APIs are only readable after hydration */
    setSupport(getBluetoothSupport(navigator, navigator.userAgent));
    setLastBooth(readLastBooth());
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      mountedRef.current = false;
      drop();
    };
  }, [drop]);

  const connected = state === "connected";
  useWakeLock(connected);

  // Navigating inside the app keeps the connection; only a reload or closing
  // the tab drops it, so only those are worth a prompt.
  useEffect(() => {
    if (!connected) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [connected]);

  const enqueue = useCallback(
    (task: (isCurrent: () => boolean) => Promise<void>) => {
      const generation = generationRef.current;
      const isCurrent = () =>
        mountedRef.current && generationRef.current === generation;
      queueRef.current = queueRef.current
        .then(async () => {
          if (isCurrent()) await task(isCurrent);
        })
        .catch((err: unknown) => {
          console.error("Unexpected error in print queue", err);
        });
    },
    [],
  );

  const doPrintJob = useCallback(
    async (isCurrent: () => boolean, jobId?: string) => {
      const client = clientRef.current;
      const locationId = locationRef.current;
      if (!client || !locationId || !isCurrent()) return false;
      const claim = await claimBridgeJob(locationId, jobId);
      if (!claim.ok || !isCurrent()) return false;
      let result: "printed" | "failed" = "printed";
      try {
        const canvas = await fetchLabelCanvas(claim.jobId);
        if (!isCurrent()) return false;
        if (client === DRY_RUN) {
          const url = canvas.toDataURL("image/png");
          setDryRunLabels((prev) =>
            [{ jobId: claim.jobId, url }, ...prev].slice(0, DRY_RUN_KEEP),
          );
        } else {
          await printLabel(client, canvas);
        }
      } catch (err) {
        console.error("Print failed", err);
        toast.error("Print failed. Check the printer and try again.");
        result = "failed";
      }
      // A failed acknowledgement must not turn a physically printed label into a failure.
      try {
        const outcome = await reportPrintResult(
          claim.jobId,
          result,
          claim.sentAt,
        );
        if (!outcome.success) throw new Error(outcome.error);
      } catch (err) {
        console.error("Print result could not be saved", err);
        toast.error(
          "Print status could not be saved. Check the label before reprinting.",
        );
      }
      return isCurrent();
    },
    [],
  );

  const printJob = useCallback(
    (jobId?: string) => {
      if (!clientRef.current) return;
      if (jobId) {
        enqueue(async (isCurrent) => {
          await doPrintJob(isCurrent, jobId);
        });
        return;
      }
      if (drainingRef.current) return;
      drainingRef.current = true;
      enqueue(async (isCurrent) => {
        for (let count = 0; count < 10 && isCurrent(); count += 1) {
          if (!(await doPrintJob(isCurrent))) break;
        }
      });
      queueRef.current = queueRef.current.finally(() => {
        drainingRef.current = false;
      });
    },
    [doPrintJob, enqueue],
  );

  const locationId = booth?.locationId ?? null;

  useEffect(() => {
    if (!locationId || !connected) return;
    const beat = () => {
      bridgeHeartbeat(
        locationId,
        clientRef.current !== null && clientRef.current !== DRY_RUN,
      ).catch((err: unknown) => {
        console.error("Heartbeat failed", err);
      });
      printJob();
    };
    beat();
    // Not usePolling: a bridge tablet left with its screen off must keep
    // reporting online and printing, which a hidden-tab pause would stop.
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [locationId, connected, printJob]);

  useJobDelivery(vendorId, connected ? locationId : null, printJob);

  const connect = useCallback(
    async (targetId: string, label: string | null = null) => {
      // One booth per tab: another booth must be disconnected first.
      if (connectingRef.current || state === "connected") return;
      connectingRef.current = true;
      const generation = generationRef.current;
      const isCurrent = () =>
        mountedRef.current && generationRef.current === generation;
      locationRef.current = targetId;
      const target: Booth = { locationId: targetId, label };
      setBooth(target);
      setState("connecting");
      try {
        const client = await connectPrinter();
        if (!isCurrent()) {
          await disconnectPrinter(client);
          return;
        }
        pendingClientRef.current = client;
        unsubscribeRef.current?.();
        unsubscribeRef.current = onPrinterDisconnect(client, () => {
          if (
            clientRef.current !== client &&
            pendingClientRef.current !== client
          )
            return;
          drop();
          setState("lost");
          toast.error("Printer disconnected.");
        });
        const registration = await ensureBridgePrinter(targetId);
        if (!isCurrent()) return;
        if (!registration.success) {
          drop();
          toast.error(registration.error);
          setState("error");
          if (registration.error.startsWith(OTHER_PRINTER_ERROR)) {
            writeLastBooth(null);
            setLastBooth(null);
          }
          return;
        }
        clientRef.current = client;
        pendingClientRef.current = null;
        connectingRef.current = false;
        setState("connected");
        writeLastBooth(target);
        setLastBooth(target);
        logBridgeEvent("printer_paired").catch(() => {});
        // Show the booth online now, not at the next 20-second beat.
        bridgeHeartbeat(targetId, true).catch((err: unknown) => {
          console.error("Heartbeat failed", err);
        });
        printJob();
      } catch (err) {
        if (!isCurrent()) return;
        drop();
        console.error("Pairing failed", err);
        toast.error("Could not pair with the printer.");
        setState("error");
      } finally {
        if (generationRef.current === generation) connectingRef.current = false;
      }
    },
    [state, drop, printJob],
  );

  const connectDryRun = useCallback(
    async (targetId: string, label: string | null = null) => {
      if (connectingRef.current || state === "connected") return;
      connectingRef.current = true;
      const generation = generationRef.current;
      const isCurrent = () =>
        mountedRef.current && generationRef.current === generation;
      locationRef.current = targetId;
      setBooth({ locationId: targetId, label });
      setState("connecting");
      try {
        const registration = await ensureBridgePrinter(targetId);
        if (!isCurrent()) return;
        if (!registration.success) {
          drop();
          toast.error(registration.error);
          setState("error");
          return;
        }
        clientRef.current = DRY_RUN;
        connectingRef.current = false;
        setDryRun(true);
        setDryRunLabels([]);
        setState("connected");
        printJob();
      } catch (err) {
        if (!isCurrent()) return;
        drop();
        console.error("Dry run start failed", err);
        setState("error");
      } finally {
        if (generationRef.current === generation) connectingRef.current = false;
      }
    },
    [state, drop, printJob],
  );

  const disconnect = useCallback(() => {
    setDryRun(false);
    drop();
    locationRef.current = null;
    setBooth(null);
    setState("unpaired");
    writeLastBooth(null);
    setLastBooth(null);
    logBridgeEvent("bridge_disconnected").catch(() => {});
  }, [drop]);

  const testPrint = useCallback(
    (sample?: "b1-40x60") => {
      if (testPrintingRef.current) return;
      testPrintingRef.current = true;
      setTestPrinting(true);
      enqueue(async (isCurrent) => {
        const client = clientRef.current;
        const target = locationRef.current;
        try {
          if (!client || client === DRY_RUN || !target) return;
          const canvas = sample
            ? await fetchSampleLabelCanvas(target, sample)
            : await fetchSampleLabelCanvas(target);
          if (!isCurrent()) return;
          await printLabel(client, canvas);
          toast.success("Test label sent.");
        } catch (err) {
          console.error("Test print failed", err);
          toast.error("Test print failed.");
        } finally {
          testPrintingRef.current = false;
          if (mountedRef.current) setTestPrinting(false);
        }
      });
    },
    [enqueue],
  );

  const value = useMemo<BridgeContextValue>(
    () => ({
      support,
      state,
      booth,
      lastBooth,
      testPrinting,
      dryRun,
      dryRunLabels,
      connectDryRun,
      connect,
      disconnect,
      testPrint,
    }),
    [
      support,
      state,
      booth,
      lastBooth,
      testPrinting,
      dryRun,
      dryRunLabels,
      connectDryRun,
      connect,
      disconnect,
      testPrint,
    ],
  );

  return (
    <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>
  );
}
