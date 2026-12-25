// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("./actions", () => ({
  removePrinter: vi.fn(),
  sendTestPrint: vi.fn(),
}));
const summaries = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({
  user: { id: "vendor-a", email: "vendor@example.com" as string | undefined },
}));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => session,
}));
vi.mock("@/lib/location-printer-summaries", () => ({
  listLocationPrinterSummaries: summaries,
}));
const labelAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor-entitlement")>()),
  vendorHasLabelAccess: labelAccess,
}));
vi.mock("../bridge/bridge-connect", () => ({
  BridgeConnect: ({ locationId }: { locationId: string }) => (
    <button>Connect printer for {locationId}</button>
  ),
}));
import PrintersPage from "./page";

beforeEach(() => {
  labelAccess.mockReset().mockResolvedValue(true);
});

it("warns a vendor without label access and keeps setup open", async () => {
  labelAccess.mockResolvedValue(false);
  summaries.mockResolvedValue([
    {
      location: { id: "a", label: "A", source_ref: "booth-a" },
      printer: null,
      state: "not_set_up",
    },
  ]);
  render(await PrintersPage());
  expect(labelAccess).toHaveBeenCalledWith("vendor-a");
  expect(
    screen.getByText(/needs a paid plan or an active event pass/),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Choose a printer" }),
  ).toBeInTheDocument();
});

it("warns in the empty state too", async () => {
  labelAccess.mockResolvedValue(false);
  summaries.mockResolvedValue([]);
  render(await PrintersPage());
  expect(
    screen.getByText(/needs a paid plan or an active event pass/),
  ).toBeVisible();
});

it.each([true, null])(
  "shows no plan notice when access is %s",
  async (value) => {
    labelAccess.mockResolvedValue(value);
    summaries.mockResolvedValue([]);
    render(await PrintersPage());
    expect(
      screen.queryByText(/needs a paid plan or an active event pass/),
    ).not.toBeInTheDocument();
  },
);

it("shows setup links and live status from the scoped summaries", async () => {
  summaries.mockResolvedValue([
    {
      location: { id: "a", label: "A", source_ref: "booth-a" },
      printer: null,
      state: "not_set_up",
    },
    {
      location: { id: "loc-b", label: "B", source_ref: "booth-b" },
      printer: {
        display_name: "Printer B",
        connector: "bridge",
        catalog_id: "niimbot-b1",
        last_seen_at: null,
      },
      state: "offline",
    },
  ]);
  render(await PrintersPage());
  expect(summaries).toHaveBeenCalledWith("vendor-a");
  expect(
    screen.getByRole("link", { name: "Choose a printer" }),
  ).toHaveAttribute("href", "/dashboard/printers/new?location=a");
  expect(
    screen.getByRole("button", { name: "Connect printer for loc-b" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "Connect a Bluetooth printer" }),
  ).toBeNull();
  expect(screen.getByText("Printer B")).toBeInTheDocument();
  expect(screen.getByText("Offline")).toBeInTheDocument();
  const linkedRow = document.getElementById("booth-loc-b");
  expect(linkedRow).not.toBeNull();
  expect(linkedRow?.className).toContain("target:ring-2");
});
it("directs vendors without active booths to QKit", async () => {
  summaries.mockResolvedValue([]);
  render(await PrintersPage());
  expect(screen.getByText(/No booths are ready to print yet/)).toBeVisible();
  expect(screen.getByText(/Add your printer here/)).toBeVisible();
  expect(screen.getByText(/Print a test label/)).toBeVisible();
  expect(screen.getByRole("link", { name: "QKit" })).toHaveAttribute(
    "href",
    "https://qkit.merqo.io/",
  );
});
it("links to the configured QKit address in the empty state", async () => {
  vi.stubEnv("NEXT_PUBLIC_QKIT_URL", "https://qkit.test");
  summaries.mockResolvedValue([]);
  render(await PrintersPage());
  expect(screen.getByRole("link", { name: "QKit" })).toHaveAttribute(
    "href",
    "https://qkit.test/",
  );
  vi.unstubAllEnvs();
});
const row = (connector: string, catalog: string, state: string) => ({
  location: { id: "loc-1", label: "Stall", source_ref: "stall" },
  printer: {
    display_name: "P",
    connector,
    catalog_id: catalog,
    last_seen_at: null,
  },
  state,
});
it.each([
  ["cloud_poll", "star-mc-label2", "Printer address", "setup?location"],
  ["vendor_cloud", "feie-fp-n20w", "Edit serial and key", "setup?location"],
])("shows the %s primary action", async (connector, catalog, label, href) => {
  summaries.mockResolvedValue([row(connector, catalog, "online")]);
  render(await PrintersPage());
  expect(
    screen.getByRole("link", { name: label }).getAttribute("href"),
  ).toContain(href);
  if (connector === "vendor_cloud") {
    expect(screen.queryByRole("link", { name: "Design label" })).toBeNull();
  } else {
    expect(screen.getByRole("link", { name: "Design label" })).toHaveAttribute(
      "href",
      "/dashboard/printers/designer?location=loc-1",
    );
  }
  expect(screen.getByRole("button", { name: "Remove printer" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Change printer" })).toBeTruthy();
  expect(screen.queryByRole("menuitem")).toBeNull();
});
it("explains booths come from QKit and links to add one", async () => {
  vi.stubEnv("NEXT_PUBLIC_QKIT_URL", "https://qkit.test");
  summaries.mockResolvedValue([row("cloud_poll", "star-mc-label2", "online")]);
  render(await PrintersPage());
  expect(screen.getByText(/Booths come from/)).toBeVisible();
  expect(
    screen.getByRole("link", { name: "Add a booth in QKit" }),
  ).toHaveAttribute("href", "https://qkit.test/");
  vi.unstubAllEnvs();
});
it("shows the connect control inline for a bridge printer, not a link", async () => {
  summaries.mockResolvedValue([row("bridge", "niimbot-b1", "online")]);
  render(await PrintersPage());
  expect(
    screen.getByRole("button", { name: "Connect printer for loc-1" }),
  ).toBeInTheDocument();
});
it.each([
  ["cloud_poll", "star-mc-label2", /connected to WiFi/],
  ["vendor_cloud", "feie-fp-n20w", /has signal/],
  [
    "bridge",
    "niimbot-b1",
    /Connect it in Chrome, or check the Raspberry Pi is on/,
  ],
])("shows an offline hint for %s", async (connector, catalog, hint) => {
  summaries.mockResolvedValue([row(connector, catalog, "offline")]);
  render(await PrintersPage());
  expect(screen.getByText(hint)).toBeVisible();
});
it("keeps a dev-only printer's card neutral, with no setup link", async () => {
  summaries.mockResolvedValue([row("cloud_poll", "virtual", "offline")]);
  const { container } = render(await PrintersPage());
  expect(screen.getByText("Check the printer is on.")).toBeVisible();
  expect(screen.queryByRole("link", { name: "View setup steps" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Printer address" })).toBeNull();
  expect(screen.queryByText(/still being checked/)).toBeNull();
  expect(container.innerHTML).not.toMatch(/setup\?/);
  expect(container.textContent).not.toMatch(/virtual/i);
});
it("shows no offline hint for an online printer", async () => {
  summaries.mockResolvedValue([row("cloud_poll", "star-mc-label2", "online")]);
  render(await PrintersPage());
  expect(screen.queryByText(/connected to WiFi/)).toBeNull();
});
it("words the untested-model badge plainly", async () => {
  summaries.mockResolvedValue([row("cloud_poll", "star-mc-label2", "online")]);
  render(await PrintersPage());
  expect(screen.getByText("New model, still being checked")).toBeTruthy();
  expect(screen.queryByText(/Untested/)).toBeNull();
});

it("gives the offline setup link a tap-sized hit area", async () => {
  summaries.mockResolvedValue([row("bridge", "niimbot-b1", "offline")]);
  render(await PrintersPage());
  const link = screen.getByRole("link", { name: "View setup steps" });
  expect(link).toHaveClass("inline-block", "py-3");
});

it("names the signed-in account when there are no active booths", async () => {
  summaries.mockResolvedValue([]);
  session.user.email = "vendor@example.com";
  render(await PrintersPage());
  expect(
    screen.getByText(
      "Signed in as vendor@example.com. Use the same account in QKit.",
    ),
  ).toBeVisible();
});

it("omits the account line when the email is unknown", async () => {
  summaries.mockResolvedValue([]);
  session.user.email = undefined;
  render(await PrintersPage());
  expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  session.user.email = "vendor@example.com";
});
