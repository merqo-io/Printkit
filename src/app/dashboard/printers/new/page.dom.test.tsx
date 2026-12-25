// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listActiveLocations = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({
  user: { id: "vendor-a", email: "vendor@example.com" as string | undefined },
}));
vi.mock("@/lib/vendor-session", () => ({
  getVendorSession: async () => session,
}));
vi.mock("@/lib/print-locations", () => ({ listActiveLocations }));
const getPrinterByLocation = vi.hoisted(() => vi.fn());
vi.mock("@/lib/printers", () => ({ getPrinterByLocation }));
const labelAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vendor-entitlement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/vendor-entitlement")>()),
  vendorHasLabelAccess: labelAccess,
}));
vi.mock("./printer-picker", () => ({
  PrinterPicker: ({
    locationId,
    currentCatalogId,
  }: {
    locationId: string;
    currentCatalogId?: string;
  }) => (
    <div data-testid="picker" data-current={currentCatalogId}>
      {locationId}
    </div>
  ),
}));

import NewPrinterPage from "./page";

const LOCATIONS = [
  { id: "loc-a", label: "Booth A", source_ref: "booth-a" },
  { id: "loc-b", label: "Booth B", source_ref: "booth-b" },
];

function page(location?: string) {
  return NewPrinterPage({ searchParams: Promise.resolve({ location }) });
}

beforeEach(() => {
  session.user.email = "vendor@example.com";
  labelAccess.mockReset().mockResolvedValue(true);
  listActiveLocations.mockReset().mockResolvedValue(LOCATIONS);
  getPrinterByLocation.mockReset().mockResolvedValue(null);
});

describe("NewPrinterPage", () => {
  it("tells the picker which model the booth has now", async () => {
    getPrinterByLocation.mockResolvedValue({ catalog_id: "niimbot-b1" });
    render(await page("loc-b"));
    expect(getPrinterByLocation).toHaveBeenCalledWith("loc-b");
    expect(screen.getByTestId("picker")).toHaveAttribute(
      "data-current",
      "niimbot-b1",
    );
  });

  it("warns a vendor without label access and keeps the picker", async () => {
    labelAccess.mockResolvedValue(false);
    render(await page());

    expect(labelAccess).toHaveBeenCalledWith("vendor-a");
    expect(
      screen.getByText(/needs a paid plan or an active event pass/),
    ).toBeVisible();
    expect(screen.getByTestId("picker")).toBeInTheDocument();
  });

  it("warns in the empty state too", async () => {
    labelAccess.mockResolvedValue(false);
    listActiveLocations.mockResolvedValue([]);
    render(await page());

    expect(
      screen.getByText(/needs a paid plan or an active event pass/),
    ).toBeVisible();
  });

  it.each([true, null])(
    "shows no plan notice when access is %s",
    async (value) => {
      labelAccess.mockResolvedValue(value);
      render(await page());

      expect(
        screen.queryByText(/needs a paid plan or an active event pass/),
      ).not.toBeInTheDocument();
    },
  );

  it("opens the picker for the booth the link names", async () => {
    render(await page("loc-b"));

    expect(listActiveLocations).toHaveBeenCalledWith("vendor-a");
    expect(screen.getByTestId("picker")).toHaveTextContent("loc-b");
    expect(screen.getByText(/labels at Booth B/)).toBeInTheDocument();
  });

  it("opens the picker for the first booth when the link names none", async () => {
    render(await page());

    expect(screen.getByTestId("picker")).toHaveTextContent("loc-a");
  });

  it("never opens another booth's picker for a booth it cannot find", async () => {
    render(await page("loc-gone"));

    expect(screen.queryByTestId("picker")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to printers" }),
    ).toHaveAttribute("href", "/dashboard/printers");
  });

  it("links QKit when no booth has printing turned on", async () => {
    listActiveLocations.mockResolvedValue([]);
    render(await page());

    const links = screen.getAllByRole("link", { name: "QKit" });
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute("href", "https://qkit.merqo.io/");
    }
  });

  it("names the signed-in account when no booth is ready", async () => {
    listActiveLocations.mockResolvedValue([]);
    render(await page());

    expect(
      screen.getByText(
        "Signed in as vendor@example.com. Use the same account in QKit.",
      ),
    ).toBeInTheDocument();
  });

  it("omits the account line when the email is unknown", async () => {
    listActiveLocations.mockResolvedValue([]);
    session.user.email = undefined;
    render(await page());

    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  });
});
