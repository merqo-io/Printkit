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
import { useBridgeHeartbeat } from "./use-bridge-heartbeat";
import {
  isSignedOut,
  readLastBooth,
  saveResult,
  writeLastBooth,
} from "./bridge-helpers";
import { useWakeLock } from "./use-wake-lock";
import {
  logBridgeEvent,
  claimBridgeJob,
  bridgeHeartbeat,
  ensureBridgePrinter,
  type ClaimBridgeJobResult,
} from "./actions";
import type { NiimbotBluetoothClient } from "@mmote/niimbluelib";

export type PairState =
  "unpaired" | "connecting" | "connected" | "error" | "lost";

export type Booth = { locationId: string; label: string | null };

export type DryRunLabel = { jobId: string; url: string };

/** Why a connected tab cannot currently do its job. */
export type BridgeProblem = "signed-out" | "unreachable";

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
  /** True after a label failed: nothing is claimed until resume(). */
  paused: boolean;
  resume: () => void;
  problem: BridgeProblem | null;
  /** The reason behind the "error" state, when there is one to show. */
  error: string | null;
  /** Lets go of a booth whose printer the vendor removed or changed. */
  forget: (locationId: string) => void;
};

// Prefix of the ensureBridgePrinter error for a booth that uses another printer.
const OTHER_PRINTER_ERROR = "This booth has another printer configured.";
const PRINTER_GONE =
  "This booth's printer was removed or changed, so this device disconnected.";

// A claim that throws says nothing about the job, only maybe about the session.
async function tryClaim(
  locationId: string,
  jobId?: string,
): Promise<ClaimBridgeJobResult | "signed-out" | "failed"> {
  try {
    return await claimBridgeJob(locationId, jobId);
  } catch (err) {
    console.error("Claim failed", err);
    return (await isSignedOut()) ? "signed-out" : "failed";
  }
}

// Draws one claimed job and sends it on. null means the connection it was for
// is gone, so there is nothing to report.
async function printClaimed(
  client: NiimbotBluetoothClient | typeof DRY_RUN,
  jobId: string,
  isCurrent: () => boolean,
  preview: (entry: DryRunLabel) => void,
): Promise<"printed" | "failed" | null> {
  try {
    const canvas = await fetchLabelCanvas(jobId);
    if (!isCurrent()) return null;
    if (client === DRY_RUN) {
      preview({ jobId, url: canvas.toDataURL("image/png") });
    } else {
      await printLabel(client, canvas);
    }
    return "printed";
  } catch (err) {
    console.error("Print failed", err);
    toast.error("Print failed. Check the printer and try again.");
    return "failed";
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
  paused: false,
  resume: () => {},
  problem: null,
  error: null,
  forget: () => {},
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
  // A ref as well, so a claim queued in the same tick already sees the pause.
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [problem, setProblem] = useState<BridgeProblem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const drop = useCallback(() => {
    generationRef.current += 1;
    // A queued test print from the old connection is skipped, not run.
    testPrintingRef.current = false;
    pausedRef.current = false;
    if (mountedRef.current) {
      setTestPrinting(false);
      setPaused(false);
      setProblem(null);
    }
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

  const refuse = useCallback(() => {
    drop();
    setDryRun(false);
    setError(PRINTER_GONE);
    setState("error");
    writeLastBooth(null);
    setLastBooth(null);
    toast.error(PRINTER_GONE);
  }, [drop]);

  const doPrintJob = useCallback(
    async (isCurrent: () => boolean, jobId?: string) => {
      const client = clientRef.current;
      const locationId = locationRef.current;
      if (!client || !locationId || pausedRef.current || !isCurrent())
        return false;
      const claim = await tryClaim(locationId, jobId);
      if (!isCurrent()) return false;
      if (claim === "signed-out") setProblem("signed-out");
      if (typeof claim === "string") return false;
      if (!claim.ok) {
        if (claim.reason === "refused") refuse();
        return false;
      }
      const result = await printClaimed(
        client,
        claim.jobId,
        isCurrent,
        (entry) =>
          setDryRunLabels((prev) => [entry, ...prev].slice(0, DRY_RUN_KEEP)),
      );
      if (result === null) return false;
      // Whatever broke this label would break the waiting ones too.
      if (result === "failed" && isCurrent()) {
        pausedRef.current = true;
        setPaused(true);
      }
      // A failed acknowledgement must not turn a physically printed label into a failure.
      try {
        await saveResult(claim.jobId, result, claim.sentAt);
      } catch (err) {
        console.error("Print result could not be saved", err);
        toast.error(
          "Print status could not be saved. Check the label before reprinting.",
        );
      }
      // Read again: the vendor may have pressed Resume while this was saving.
      return isCurrent() && !pausedRef.current;
    },
    [refuse],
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

  const resume = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    printJob();
  }, [printJob]);

  const locationId = booth?.locationId ?? null;

  const isPaired = useCallback(
    () => clientRef.current !== null && clientRef.current !== DRY_RUN,
    [],
  );
  useBridgeHeartbeat({
    locationId: connected ? locationId : null,
    isPaired,
    onBeat: printJob,
    setProblem,
  });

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
      setError(null);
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
          setError(registration.error);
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
      setError(null);
      setState("connecting");
      try {
        const registration = await ensureBridgePrinter(targetId);
        if (!isCurrent()) return;
        if (!registration.success) {
          drop();
          toast.error(registration.error);
          setError(registration.error);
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
    setError(null);
    setState("unpaired");
    writeLastBooth(null);
    setLastBooth(null);
    logBridgeEvent("bridge_disconnected").catch(() => {});
  }, [drop]);

  const forget = useCallback(
    (targetId: string) => {
      if (locationRef.current === targetId) {
        disconnect();
      } else if (readLastBooth()?.locationId === targetId) {
        writeLastBooth(null);
        setLastBooth(null);
      }
    },
    [disconnect],
  );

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
      paused,
      resume,
      problem,
      error,
      forget,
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
      paused,
      resume,
      problem,
      error,
      forget,
    ],
  );

  return (
    <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>
  );
}
