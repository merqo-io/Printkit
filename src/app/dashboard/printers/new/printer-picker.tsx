"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bluetooth, ChevronDown, Signal, Wifi } from "lucide-react";
import { Badge } from "@merqo/ui/primitives";
import { Button } from "@merqo/ui/primitives";
import { InfoButton } from "@/components/info-button";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import {
  compareRecommended,
  isReceiptPrinter,
  isRecommended,
  listCatalog,
  worksWithIpadAlone,
  type CatalogEntry,
} from "@/lib/printer-catalog";
import {
  BLUETOOTH_ONLY_ADVICE,
  PRINTER_CHOICE_ADVICE,
} from "@/lib/printer-info-copy";
import { cn } from "@merqo/ui/primitives";

type Connection = "4g" | "wifi" | "bluetooth";
type Sort = "recommended" | "setup" | "price";

const CONNECTION_LABEL: Record<Connection, string> = {
  "4g": "4G",
  wifi: "WiFi",
  bluetooth: "Bluetooth",
};

const CONNECTION_ICON = {
  "4g": Signal,
  wifi: Wifi,
  bluetooth: Bluetooth,
};

const PRICE_LABEL = { low: "$", mid: "$$", high: "$$$" } as const;

const WIDTHS = [40, 50, 60] as const;

function setupWords(effort: CatalogEntry["setupEffort"]): string {
  if (effort === 1) return "Plug in and go";
  if (effort === 2) return "A few setup steps";
  return "Needs a second device";
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 items-center rounded-full border px-3 text-sm transition-colors pointer-coarse:h-11 pointer-coarse:px-4",
        "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

export function PrinterPicker({
  locationId,
  verifiedOnly = false,
  currentCatalogId,
}: {
  locationId: string;
  /** The model of the booth's printer, when it has one. */
  currentCatalogId?: string;
  verifiedOnly?: boolean;
}) {
  const [ipadOnly, setIpadOnly] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [width, setWidth] = useState<number | null>(null);
  const [sort, setSort] = useState<Sort>("recommended");

  const entries = useMemo(() => listCatalog({ verifiedOnly }), [verifiedOnly]);

  // A filter is offered only when it can tell the listed printers apart.
  const comparable = entries.length > 1;
  const someWorkAlone = entries.some(worksWithIpadAlone);
  const showIpadChip = someWorkAlone && !entries.every(worksWithIpadAlone);
  const listedConnections = (
    Object.keys(CONNECTION_LABEL) as Connection[]
  ).filter((connection) =>
    entries.some((entry) => entry.connectivity.includes(connection)),
  );
  const showConnectionChips = comparable && listedConnections.length > 1;

  const shown = useMemo(() => {
    const priceOrder = { low: 0, mid: 1, high: 2 };

    return entries
      .filter((entry) => !ipadOnly || worksWithIpadAlone(entry))
      .filter(
        (entry) =>
          connections.length === 0 ||
          connections.some((connection) =>
            entry.connectivity.includes(connection),
          ),
      )
      .filter(
        (entry) =>
          width === null ||
          (!isReceiptPrinter(entry) && entry.labelWidthMm.max >= width),
      )
      .sort((a, b) => {
        if (sort === "price") {
          return priceOrder[a.priceBand] - priceOrder[b.priceBand];
        }
        if (sort === "setup") return a.setupEffort - b.setupEffort;
        return compareRecommended(a, b);
      });
  }, [entries, ipadOnly, connections, width, sort]);

  const toggleConnection = (connection: Connection) => {
    setConnections((current) =>
      current.includes(connection)
        ? current.filter((value) => value !== connection)
        : [...current, connection],
    );
  };

  return (
    <div className="space-y-6">
      {currentCatalogId && (
        <p className="text-sm font-medium">
          Your current printer keeps working until you finish setting up a new
          one.
        </p>
      )}
      <p className="text-muted-foreground text-sm">
        {someWorkAlone ? PRINTER_CHOICE_ADVICE : BLUETOOTH_ONLY_ADVICE}{" "}
        <TextLink href="/guides/bluetooth-printers#why">Read why</TextLink>
      </p>

      {comparable && (
        <div className="space-y-3">
          {(showIpadChip || showConnectionChips) && (
            <div className="flex flex-wrap items-center gap-2">
              {showIpadChip && (
                <>
                  <Chip
                    active={ipadOnly}
                    onClick={() => setIpadOnly(!ipadOnly)}
                  >
                    Works with iPad alone
                  </Chip>
                  <InfoButton topic="ipad_alone" />
                </>
              )}

              {showIpadChip && showConnectionChips && (
                <span className="bg-border mx-1 hidden h-6 w-px sm:block" />
              )}

              {showConnectionChips &&
                listedConnections.map((connection) => (
                  <Chip
                    key={connection}
                    active={connections.includes(connection)}
                    onClick={() => toggleConnection(connection)}
                  >
                    {CONNECTION_LABEL[connection]}
                  </Chip>
                ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-sm">Fits labels</span>
            <InfoButton topic="label_width" />
            {WIDTHS.map((value) => (
              <Chip
                key={value}
                active={width === value}
                onClick={() => setWidth(width === value ? null : value)}
              >
                {value} mm
              </Chip>
            ))}

            <span className="bg-border mx-1 hidden h-6 w-px sm:block" />

            <label className="text-muted-foreground text-sm" htmlFor="sort">
              Sort
            </label>
            {/* Native on purpose: iPadOS opens its own touch picker for it. */}
            <span className="relative inline-flex">
              <select
                id="sort"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
                className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-8 appearance-none rounded-md border bg-transparent pr-8 pl-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] pointer-coarse:h-11 dark:bg-input/30"
              >
                <option value="recommended">Recommended</option>
                <option value="setup">Easiest setup</option>
                <option value="price">Lowest price</option>
              </select>
              <ChevronDown
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2"
              />
            </span>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No printer matches those filters. Turn one off to see more.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {shown.map((entry) => (
            <PrinterCard
              key={entry.id}
              entry={entry}
              locationId={locationId}
              current={entry.id === currentCatalogId}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function PrinterCard({
  entry,
  locationId,
  current,
}: {
  entry: CatalogEntry;
  locationId: string;
  current: boolean;
}) {
  const needsHelper = !worksWithIpadAlone(entry);
  const recommended = isRecommended(entry);

  return (
    <Panel
      as="li"
      data-printer={entry.id}
      className={cn("flex flex-col", recommended && "border-primary/60")}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          {entry.brand && (
            <p className="text-muted-foreground text-xs tracking-wide uppercase">
              {entry.brand}
            </p>
          )}
          <h2 className="text-base font-semibold">{entry.model}</h2>
        </div>
        <span className="text-muted-foreground text-sm">
          {PRICE_LABEL[entry.priceBand]}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {current && <Badge variant="secondary">Current</Badge>}
        {recommended && <Badge>Recommended</Badge>}
        <Badge variant="outline">
          {isReceiptPrinter(entry) ? "Receipt" : "Label"}
        </Badge>
        {/* The one info button on the card: the iPad question decides the buy. */}
        {needsHelper ? (
          <span className="inline-flex items-center gap-1">
            <Badge variant="outline">Needs a second device</Badge>
            <InfoButton topic="helper_device" />
          </span>
        ) : (
          <span className="inline-flex items-center gap-1">
            <Badge variant="secondary">Works with iPad alone</Badge>
            <InfoButton topic="ipad_alone" />
          </span>
        )}
      </div>

      <dl className="text-muted-foreground mt-4 space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt>Connects by</dt>
          <dd className="text-foreground inline-flex flex-wrap justify-end gap-x-3">
            {entry.connectivity
              .filter(
                (value): value is Connection =>
                  value === "4g" || value === "wifi" || value === "bluetooth",
              )
              .map((connection) => {
                const Icon = CONNECTION_ICON[connection];
                return (
                  <span
                    key={connection}
                    className="inline-flex items-center gap-1"
                  >
                    <Icon aria-hidden className="size-3.5" />
                    {CONNECTION_LABEL[connection]}
                  </span>
                );
              })}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Labels up to</dt>
          <dd className="text-foreground">{entry.labelWidthMm.max} mm</dd>
        </div>
      </dl>

      {needsHelper && (
        <p className="border-border text-muted-foreground mt-4 border-t pt-3 text-sm">
          Harder to set up. Read why first.{" "}
          <TextLink href="/guides/bluetooth-printers#why">
            Why a second device is needed
          </TextLink>
        </p>
      )}

      <details className="group mt-4 text-sm">
        <summary className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-flex cursor-pointer list-none items-center gap-1 rounded-md py-1 outline-none focus-visible:ring-[3px] pointer-coarse:min-h-10">
          Details
          <ChevronDown
            aria-hidden
            className="size-4 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="mt-2 space-y-3">
          <dl className="text-muted-foreground space-y-1">
            <div className="flex justify-between gap-3">
              <dt>Setup</dt>
              <dd className="text-foreground">
                {setupWords(entry.setupEffort)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Monthly cost</dt>
              <dd className="text-foreground">
                {entry.monthlyCost === "none" ? "None" : "4G data plan"}
              </dd>
            </div>
            {!entry.hardwareVerified && (
              <div className="flex justify-between gap-3">
                <dt>Testing</dt>
                <dd className="text-foreground">
                  New model, still being checked
                </dd>
              </div>
            )}
          </dl>
          {entry.notes.length > 0 && (
            <ul className="text-muted-foreground space-y-1">
              {entry.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
        </div>
      </details>

      <div className="mt-auto pt-5">
        <Button asChild className="w-full">
          <Link
            href={`/dashboard/printers/setup?location=${encodeURIComponent(
              locationId,
            )}&model=${encodeURIComponent(entry.id)}`}
          >
            Set up this printer
          </Link>
        </Button>
      </div>
    </Panel>
  );
}
