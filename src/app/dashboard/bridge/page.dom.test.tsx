// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: vi
    .fn()
    .mockResolvedValue({ supabase: {}, user: { id: "vendor-1" } }),
}));
vi.mock("@/lib/print-locations", () => ({
  listActiveLocations: vi.fn(),
}));
vi.mock("./bridge-panel", () => ({
  BridgePanel: ({
    locationId,
    label,
    dryRun,
  }: {
    locationId: string;
    label: string | null;
    dryRun?: boolean;
  }) => (
    <div>
      bridge panel for {label} at {locationId}
      {dryRun ? " dryrun" : ""}
    </div>
  ),
}));

import { listActiveLocations } from "@/lib/print-locations";
import { getVendorSession } from "@/lib/vendor-session";
import BridgePage from "./page";

describe("BridgePage", () => {
  beforeEach(() => {
    vi.mocked(listActiveLocations).mockClear();
  });

  it("auto-selects the single active location and renders the bridge panel", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
    ]);
    render(await BridgePage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText("bridge panel for Kopitiam Cart at loc-1"),
    ).toBeInTheDocument();
  });

  it("shows a message directing the vendor to QKit's booth settings when there are no active locations", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([]);
    render(await BridgePage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText(/no booths are ready to print yet/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/bridge panel for/)).not.toBeInTheDocument();
  });

  it("names the signed-in account when there are no active locations", async () => {
    vi.mocked(getVendorSession).mockResolvedValueOnce({
      supabase: {},
      user: { id: "vendor-1", email: "vendor@example.com" },
    } as never);
    vi.mocked(listActiveLocations).mockResolvedValue([]);
    render(await BridgePage({ searchParams: Promise.resolve({}) }));
    expect(
      screen.getByText(
        "Signed in as vendor@example.com. Use the same account in QKit.",
      ),
    ).toBeInTheDocument();
  });

  it("omits the account line when the email is unknown", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([]);
    render(await BridgePage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  });

  it("renders a picker for multiple active locations and shows the bridge panel once one is picked", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
      { id: "loc-2", label: "Ice Cream Cart", source_ref: "booth-2" },
    ]);
    render(await BridgePage({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByText(/bridge panel for/)).not.toBeInTheDocument();
    expect(screen.getByText("Ice Cream Cart")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ice Cream Cart"));

    expect(
      screen.getByText("bridge panel for Ice Cream Cart at loc-2"),
    ).toBeInTheDocument();
  });

  it("skips the picker and goes straight to the bridge panel when ?booth matches a location's source_ref", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
      { id: "loc-2", label: "Ice Cream Cart", source_ref: "booth-2" },
    ]);
    render(
      await BridgePage({ searchParams: Promise.resolve({ booth: "booth-2" }) }),
    );

    expect(
      screen.getByText("bridge panel for Ice Cream Cart at loc-2"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Ice Cream Cart")).not.toBeInTheDocument();
  });

  it("falls back to the picker when ?booth doesn't match any active location", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
      { id: "loc-2", label: "Ice Cream Cart", source_ref: "booth-2" },
    ]);
    render(
      await BridgePage({
        searchParams: Promise.resolve({ booth: "unknown-booth" }),
      }),
    );

    expect(screen.queryByText(/bridge panel for/)).not.toBeInTheDocument();
    expect(screen.getByText("Ice Cream Cart")).toBeInTheDocument();
  });

  it("honours ?dryrun=1 outside production and ignores it in production", async () => {
    vi.mocked(listActiveLocations).mockResolvedValue([
      { id: "loc-1", label: "Kopitiam Cart", source_ref: "booth-1" },
    ]);
    const params = Promise.resolve({ dryrun: "1" });
    vi.stubEnv("VERCEL_ENV", "preview");
    const { unmount } = render(await BridgePage({ searchParams: params }));
    expect(screen.getByText(/at loc-1 dryrun/)).toBeInTheDocument();
    unmount();

    vi.stubEnv("VERCEL_ENV", "production");
    render(await BridgePage({ searchParams: params }));
    expect(screen.getByText(/at loc-1/)).toBeInTheDocument();
    expect(screen.queryByText(/dryrun/)).not.toBeInTheDocument();
    vi.unstubAllEnvs();
  });
});
