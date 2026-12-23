"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { getBluetoothSupport } from "@/lib/bluetooth-support";
import type { BluetoothSupport } from "@/lib/bluetooth-support";
import {
  connectPrinter,
  printLabel,
  disconnectPrinter,
  onPrinterDisconnect,
} from "@/lib/niimbot-print";
import { fetchSampleLabelCanvas } from "@/lib/label-image";
import { useJobDelivery } from "./use-job-delivery";
import { useBridgeHeartbeat } from "./use-bridge-heartbeat";
import {
  checkSession,
  readLastBooth,
  saveResult,
  writeLastBooth,
} from "./bridge-helpers";
import { DRY_RUN, printClaimed, tryClaim } from "./bridge-jobs";
import { useWakeLock } from "./use-wake-lock";
import { logBridgeEvent, ensureBridgePrinter } from "./actions";
import {
  NO_PRINTER_ERROR,
  OTHER_PRINTER_ERROR,
  REFUSAL_MESSAGE,
} from "./bridge-messages";
import {
  BridgeContext,
  type Booth,
  type BridgeContextValue,
  type BridgeProblem,
  type DryRunLabel,
  type PairState,
  type Refusal,
} from "./bridge-context";
import type { NiimbotBluetoothClient } from "@mmote/niimbluelib";

export { useBridge } from "./bridge-context";
export type {
  Booth,
  BridgeContextValue,
  BridgeProblem,
  PairState,
} from "./bridge-context";

const DRY_RUN_KEEP = 5;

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
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const refusalRef = useRef<Refusal | null>(null);
  // Whether the last attempt was a reconnect, so retrying it stays one.
  const reconnectRef = useRef(false);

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

  useEffect(() => {
    refusalRef.current = refusal;
  }, [refusal]);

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

  // The booth is let go entirely, so nothing left on screen can register a
  // printer for it again.
  const refuse = useCallback(
    (reason: Refusal["reason"]) => {
      const locationId = locationRef.current;
      if (!locationId) return;
      drop();
      locationRef.current = null;
      setBooth(null);
      setDryRun(false);
      setError(null);
      setState("unpaired");
      setRefusal({ locationId, reason });
      writeLastBooth(null);
      setLastBooth(null);
      toast.error(REFUSAL_MESSAGE[reason]);
    },
    [drop],
  );

  // A job claimed for a connection that has since gone would otherwise sit in
  // `sent` until it times out. Only for jobs that never started printing.
  const abandon = useCallback(async (jobId: string, sentAt: string) => {
    try {
      await saveResult(jobId, "failed", sentAt);
    } catch (err) {
      console.error("Abandoned job could not be reported", err);
    }
  }, []);

  // Only a successful claim comes back; anything else is dealt with here.
  const claimNext = useCallback(
    async (isCurrent: () => boolean, locationId: string, jobId?: string) => {
      const claim = await tryClaim(locationId, jobId);
      if (typeof claim === "string") {
        if (claim === "signed-out" && isCurrent()) setProblem("signed-out");
        return null;
      }
      if (claim.ok) return claim;
      const { reason } = claim;
      if (isCurrent() && (reason === "refused" || reason === "not-yours"))
        refuse(reason);
      return null;
    },
    [refuse],
  );

  const doPrintJob = useCallback(
    async (isCurrent: () => boolean, jobId?: string) => {
      const client = clientRef.current;
      const locationId = locationRef.current;
      if (!client || !locationId || pausedRef.current || !isCurrent())
        return false;
      const claim = await claimNext(isCurrent, locationId, jobId);
      if (!claim) return false;
      const result = isCurrent()
        ? await printClaimed(client, claim.jobId, isCurrent, (entry) =>
            setDryRunLabels((prev) => [entry, ...prev].slice(0, DRY_RUN_KEEP)),
          )
        : null;
      if (result === null) {
        await abandon(claim.jobId, claim.sentAt);
        return false;
      }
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
    [claimNext, abandon],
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
    onRefused: refuse,
    setProblem,
  });

  useJobDelivery(vendorId, connected ? locationId : null, printJob);

  const openBooth = useCallback(
    async (targetId: string, label: string | null, reconnect: boolean) => {
      // One booth per tab: another booth must be disconnected first.
      if (connectingRef.current || state === "connected") return;
      connectingRef.current = true;
      reconnectRef.current = reconnect;
      setRefusal(null);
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
        const registration = await ensureBridgePrinter(targetId, {
          createIfMissing: !reconnect,
        });
        if (!isCurrent()) return;
        if (!registration.success) {
          const gone =
            registration.error === NO_PRINTER_ERROR ||
            registration.error === OTHER_PRINTER_ERROR;
          if (reconnect && gone) {
            refuse("refused");
            return;
          }
          drop();
          toast.error(registration.error);
          setError(registration.error);
          setState("error");
          if (registration.error === OTHER_PRINTER_ERROR) {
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
    [state, drop, printJob, refuse],
  );

  const connect = useCallback(
    (targetId: string, label: string | null = null) =>
      openBooth(targetId, label, false),
    [openBooth],
  );

  // A dropped or remembered booth already had its printer; only an attempt
  // that began as a first pairing may still register one.
  const retry = useCallback(() => {
    const target = booth ?? lastBooth;
    if (!target) return;
    const reconnect = state === "error" ? reconnectRef.current : true;
    void openBooth(target.locationId, target.label, reconnect);
  }, [booth, lastBooth, state, openBooth]);

  const dismissRefusal = useCallback(() => setRefusal(null), []);

  // Asked of the server, never read off a rendered page, which may be cached
  // from before the booth was let go. It registers nothing.
  const recheckRefusal = useCallback(async (targetId: string) => {
    const held = refusalRef.current;
    if (held?.locationId !== targetId) return;
    try {
      if ((await checkSession()) !== "ok") return;
      const check = await ensureBridgePrinter(targetId, {
        createIfMissing: false,
      });
      // Only the refusal that was asked about: a newer one stands.
      if (check.success && mountedRef.current) {
        setRefusal((current) => (current === held ? null : current));
      }
    } catch (err) {
      console.error("Refused booth could not be checked again", err);
    }
  }, []);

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
      setRefusal(null);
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
    setRefusal(null);
    setState("unpaired");
    writeLastBooth(null);
    setLastBooth(null);
    logBridgeEvent("bridge_disconnected").catch(() => {});
  }, [drop]);

  const forget = useCallback(
    (targetId: string) => {
      setRefusal((current) =>
        current?.locationId === targetId ? null : current,
      );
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
      retry,
      refusal,
      dismissRefusal,
      recheckRefusal,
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
      retry,
      refusal,
      dismissRefusal,
      recheckRefusal,
    ],
  );

  return (
    <BridgeContext.Provider value={value}>{children}</BridgeContext.Provider>
  );
}
