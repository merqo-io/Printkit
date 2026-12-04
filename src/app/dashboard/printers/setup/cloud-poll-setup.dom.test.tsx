// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getCatalogEntry } from "@/lib/printer-catalog";
import { CloudPollSetup } from "./cloud-poll-setup";

const m = vi.hoisted(() => ({ url: vi.fn(), state: vi.fn(), test: vi.fn() }));
vi.mock("./actions", () => ({
  createPrinterUrl: m.url,
  readPrinterState: m.state,
}));
vi.mock("../actions", () => ({ sendTestPrint: m.test }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function entry(id: string) {
  const result = getCatalogEntry(id);
  if (!result) throw new Error(`Missing catalog fixture ${id}`);
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  m.state.mockResolvedValue("offline");
});
afterEach(cleanup);

it("gives the virtual printer its own steps without CloudPRNT or WiFi copy", async () => {
  render(<CloudPollSetup entry={entry("virtual")} locationId="location" />);
  expect(
    screen.getByRole("link", { name: "Open the virtual printer." }),
  ).toHaveAttribute("href", "/dashboard/printers/virtual");
  expect(screen.getByText(/Start virtual printer/)).toBeVisible();
  expect(screen.queryByText(/CloudPRNT/)).toBeNull();
  expect(screen.queryByText(/WiFi/)).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Create the address" }),
  ).toBeNull();
  expect(await screen.findByText(/Waiting for your printer/)).toBeVisible();
});

it("keeps the CloudPRNT steps for a Star printer", async () => {
  render(
    <CloudPollSetup entry={entry("star-mc-label2")} locationId="location" />,
  );
  expect(
    screen.getByRole("button", { name: "Create the address" }),
  ).toBeVisible();
  expect(screen.getByText(/cloud printing option/)).toBeVisible();
  expect(screen.getByText(/same WiFi as your phone or tablet/)).toBeVisible();
  expect(screen.queryByText(/iPad/)).toBeNull();
  expect(screen.queryByRole("link", { name: /virtual printer/i })).toBeNull();
  expect(await screen.findByText(/Waiting for your printer/)).toBeVisible();
});

it("shows a set-up printer without a Create button and asks before renewing", async () => {
  m.url.mockResolvedValue({ ok: true, url: "https://x.test/api/cloudprnt/t" });
  render(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="location"
      addressMade
    />,
  );
  expect(screen.getByText("Your printer is set up")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Create the address" }),
  ).toBeNull();

  await userEvent.click(
    screen.getByRole("button", { name: "Make a new address" }),
  );
  expect(screen.getByText(/old address stops working at once/)).toBeVisible();
  expect(m.url).not.toHaveBeenCalled();

  await userEvent.click(
    screen.getByRole("button", { name: "Make a new address" }),
  );
  expect(
    await screen.findByText("https://x.test/api/cloudprnt/t"),
  ).toBeVisible();
  expect(m.url).toHaveBeenCalledTimes(1);
});
