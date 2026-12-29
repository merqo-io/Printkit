"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@merqo/ui/primitives";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { formatTime } from "@merqo/ui";
import { sendBenchTestPrint, startVirtualPrinter } from "./actions";
import { clearSession, loadSession, saveSession } from "./stored-session";
import { createBrowserTickWorker, startTicker } from "./ticker";

const POLL_INTERVAL_MS = 3000;
const MAX_PREVIEWS = 20;

type Printed = { jobId: string; src: string; at: string };
type Link = "connecting" | "online" | "trouble";
export type BoothGroup = {
  key: string;
  label: string;
  showcase: boolean;
  bench: boolean;
  locations: { id: string; label: string }[];
};

const boothItems = (locations: BoothGroup["locations"]) =>
  locations.map((location) => (
    <SelectItem key={location.id} value={location.id}>
      {location.label}
    </SelectItem>
  ));

const hasBooth = (group: BoothGroup, id: string | undefined) =>
  group.locations.some((location) => location.id === id);

function BoothSelect({
  groups,
  value,
  onValueChange,
  disabled,
}: {
  groups: BoothGroup[];
  value: string;
  onValueChange: (value: string) => void;
  disabled: boolean;
}) {
  const grouped =
    groups.length > 1 || groups.some((group) => group.showcase || group.bench);
  return (
    <div className="w-full space-y-1 sm:w-auto">
      <label
        htmlFor="virtual-booth"
        className="text-muted-foreground text-sm font-medium"
      >
        Booth
      </label>
      <Select value={value} onValueChange={onValueChange} disabled={disabled}>
        <SelectTrigger
          id="virtual-booth"
          className="min-h-11 w-full sm:w-64 md:min-h-0"
        >
          <SelectValue placeholder="Choose a booth" />
        </SelectTrigger>
        <SelectContent>
          {grouped
            ? groups.map((group) => (
                <SelectGroup key={group.key}>
                  <SelectLabel>{group.label}</SelectLabel>
                  {boothItems(group.locations)}
                </SelectGroup>
              ))
            : groups.map((group) => boothItems(group.locations))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ShowcaseNotice({
  groups,
  locationId,
}: {
  groups: BoothGroup[];
  locationId: string;
}) {
  const shown = groups.some(
    (group) => group.showcase && hasBooth(group, locationId),
  );
  if (!shown) return null;
  return (
    <p className="text-muted-foreground text-sm">
      Labels from this account&apos;s real orders will print here while it runs.
    </p>
  );
}

function BenchSendButtons({
  disabled,
  onSend,
}: {
  disabled: boolean;
  onSend: (kind: "label" | "receipt") => void;
}) {
  return (
    <>
      {(["label", "receipt"] as const).map((kind) => (
        <Button
          key={kind}
          variant="outline"
          className="min-h-11 md:min-h-0"
          onClick={() => onSend(kind)}
          disabled={disabled}
        >
          Send test {kind}
        </Button>
      ))}
    </>
  );
}

function WaitingHint({ onBench }: { onBench: boolean }) {
  return (
    <p className="text-muted-foreground text-sm">
      {onBench
        ? "Waiting for a job. Send a test label or a test receipt."
        : "Waiting for a job. Place an order in QKit for this booth, or press Print test label on the Printers page or in the label designer."}
    </p>
  );
}

function PrinterStatus({
  link,
  lastPollAt,
  printedCount,
}: {
  link: Link;
  lastPollAt: string | null;
  printedCount: number;
}) {
  let statusText = "Connecting…";
  if (link === "online") statusText = "Online, polling";
  else if (link === "trouble") statusText = "Connection problem, retrying";

  return (
    <div role="status" aria-live="polite" className="space-y-0.5">
      <p
        className={
          link === "online"
            ? "text-success-text font-medium"
            : "text-muted-foreground font-medium"
        }
      >
        {statusText}
      </p>
      <p className="text-muted-foreground text-sm">
        {lastPollAt ? `Last poll ${lastPollAt}` : "No poll yet"}
        {" · "}
        {printedCount === 1 ? "1 label" : `${printedCount} labels`}
      </p>
    </div>
  );
}

/**
 * A printer made of HTML. It speaks the same CloudPRNT exchange a real Star
 * printer does, against the same endpoint, so the whole path can be proven
 * before any hardware is bought: poll, fetch the PNG, show it, confirm it.
 */
export function VirtualPrinterPanel({ groups }: { groups: BoothGroup[] }) {
  const [locationId, setLocationId] = useState(
    groups[0]?.locations[0]?.id ?? "",
  );
  const [token, setToken] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [printed, setPrinted] = useState<Printed[]>([]);
  const [printedCount, setPrintedCount] = useState(0);
  const [link, setLink] = useState<Link>("connecting");
  const [lastPollAt, setLastPollAt] = useState<string | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);
  const printedRef = useRef<Printed[]>([]);
  // The token the printer is currently running with; a poll that outlives Stop or a token change must not touch state.
  const activeTokenRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const saved = loadSession();
    const listed = groups.some((group) => hasBooth(group, saved?.locationId));
    if (saved && listed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage does not exist during SSR, so the resume must happen after mount
      setLocationId(saved.locationId);
      setToken(saved.token);
    }
    return () => {
      mountedRef.current = false;
      for (const preview of printedRef.current)
        URL.revokeObjectURL(preview.src);
      printedRef.current = [];
    };
  }, [groups]);

  const stop = useCallback(() => {
    activeTokenRef.current = null;
    clearSession();
    setToken(null);
    setLink("connecting");
    setLastPollAt(null);
  }, []);

  const pollOnce = useCallback(
    async (deviceToken: string) => {
      if (busyRef.current || !mountedRef.current) return;
      busyRef.current = true;
      const live = () =>
        mountedRef.current && activeTokenRef.current === deviceToken;
      try {
        const url = `/api/cloudprnt/${deviceToken}`;
        const poll = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            printerMAC: "virtual-printer",
            statusCode: "200 OK",
          }),
        });
        if (!live()) return;
        if (poll.status === 401 || poll.status === 403 || poll.status === 404) {
          stop();
          toast.error("The virtual printer's token is no longer valid.");
          return;
        }
        if (!poll.ok) {
          setLink("trouble");
          return;
        }
        setLink("online");
        setLastPollAt(formatTime(new Date()));

        const body: { jobReady?: boolean; jobToken?: string } =
          await poll.json();
        if (!body.jobReady || !body.jobToken) return;

        const jobId = body.jobToken;
        const job = await fetch(`${url}?token=${encodeURIComponent(jobId)}`);
        if (!job.ok) return;

        const blob = await job.blob();
        if (!live()) return;
        const previews = [
          {
            jobId,
            src: URL.createObjectURL(blob),
            at: formatTime(new Date()),
          },
          ...printedRef.current,
        ];
        for (const dropped of previews.splice(MAX_PREVIEWS))
          URL.revokeObjectURL(dropped.src);
        printedRef.current = previews;
        setPrinted(previews);
        setPrintedCount((count) => count + 1);

        await fetch(`${url}?token=${encodeURIComponent(jobId)}&code=200`, {
          method: "DELETE",
        });
      } catch (err) {
        console.error("virtual printer poll failed", err);
        if (live()) setLink("trouble");
      } finally {
        busyRef.current = false;
      }
    },
    [stop],
  );

  useEffect(() => {
    if (!token) return;
    activeTokenRef.current = token;
    return startTicker(
      () => void pollOnce(token),
      POLL_INTERVAL_MS,
      createBrowserTickWorker,
    );
  }, [token, pollOnce]);

  const onStart = async () => {
    setStarting(true);
    try {
      const result = await startVirtualPrinter(locationId);
      if (!mountedRef.current) return;
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      saveSession({ token: result.token, locationId });
      setToken(result.token);
      toast.success("Virtual printer running");
    } catch {
      if (mountedRef.current)
        toast.error("Could not start the virtual printer. Please try again.");
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  };

  const onSend = async (kind: "label" | "receipt") => {
    setSending(true);
    try {
      const result = await sendBenchTestPrint(locationId, kind);
      if (!mountedRef.current) return;
      if (!result.success) toast.error(result.error);
      else toast.success(`Test ${kind} sent`);
    } catch {
      if (mountedRef.current)
        toast.error(`Could not send the test ${kind}. Please try again.`);
    } finally {
      if (mountedRef.current) setSending(false);
    }
  };

  const onBench = groups.some(
    (group) => group.bench && hasBooth(group, locationId),
  );

  return (
    <div className="space-y-6">
      {!token && (
        <div className="flex flex-wrap items-end gap-3">
          <BoothSelect
            groups={groups}
            value={locationId}
            onValueChange={setLocationId}
            disabled={starting}
          />
          <Button
            className="min-h-11 md:min-h-0"
            onClick={onStart}
            disabled={!locationId || starting}
          >
            {starting ? "Starting…" : "Start virtual printer"}
          </Button>
          {onBench && <BenchSendButtons disabled onSend={onSend} />}
        </div>
      )}

      {token && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <PrinterStatus
            link={link}
            lastPollAt={lastPollAt}
            printedCount={printedCount}
          />
          <div className="flex flex-wrap gap-3">
            {onBench && <BenchSendButtons disabled={sending} onSend={onSend} />}
            <Button
              variant="outline"
              className="min-h-11 md:min-h-0"
              onClick={stop}
            >
              Stop
            </Button>
          </div>
        </div>
      )}

      {!token && onBench && (
        <p className="text-muted-foreground text-sm">
          Start the virtual printer to send a test print.
        </p>
      )}

      <ShowcaseNotice groups={groups} locationId={locationId} />

      {token && printed.length === 0 && <WaitingHint onBench={onBench} />}

      <div className="grid gap-4 lg:grid-cols-2">
        {printed.map((label) => (
          <figure key={label.src} className="rounded-lg border p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob label preview, nothing for next/image to optimise */}
            <img
              src={label.src}
              alt={`Label for job ${label.jobId}`}
              className="w-full bg-white"
              style={{ imageRendering: "pixelated" }}
            />
            <figcaption className="text-muted-foreground mt-2 flex justify-between gap-3 text-sm">
              <span>{label.at}</span>
              <span className="truncate">Job {label.jobId}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
