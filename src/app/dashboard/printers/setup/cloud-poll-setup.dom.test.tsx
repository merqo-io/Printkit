// @vitest-environment jsdom
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  expect(screen.getByRole("status")).toHaveTextContent(
    /Waiting for your printer/,
  );
});

it.each([
  ["seen", "This printer has connected before."],
  ["address_made", "Not connected yet"],
] as const)(
  "shows the %s state without a Create button and asks before renewing",
  async (cloudState, text) => {
    m.url.mockResolvedValue({
      ok: true,
      url: "https://x.test/api/cloudprnt/t",
    });
    render(
      <CloudPollSetup
        entry={entry("star-mc-label2")}
        locationId="location"
        cloudState={cloudState}
        lastSeenAt={
          cloudState === "seen" ? "2026-09-22T00:00:00.000Z" : undefined
        }
      />,
    );
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByText(/Your printer is set up/)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Create the address" }),
    ).toBeNull();
    expect(document.querySelector("time")?.getAttribute("datetime")).toBe(
      cloudState === "seen" ? "2026-09-22T00:00:00.000Z" : undefined,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Make a new address" }),
    );
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      /old address stops working at once/,
    );
    expect(m.url).not.toHaveBeenCalled();

    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Make a new address",
      }),
    );
    expect(
      await screen.findByText("https://x.test/api/cloudprnt/t"),
    ).toBeVisible();
    expect(screen.queryByText(text)).toBeNull();
    expect(m.url).toHaveBeenCalledTimes(1);
  },
);

it("keeps the dialog open with the reason when a new address fails", async () => {
  m.url.mockResolvedValue({ ok: false, error: "No luck" });
  render(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="location"
      cloudState="address_made"
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Make a new address" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Make a new address",
    }),
  );
  expect(
    await within(screen.getByRole("alertdialog")).findByText("No luck"),
  ).toBeVisible();
});

it("restarts the wait when a new address is made", async () => {
  m.state.mockResolvedValue("online");
  m.url.mockResolvedValue({ ok: true, url: "https://x.test/two" });
  render(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="location"
      cloudState="seen"
      lastSeenAt="2026-09-22T00:00:00.000Z"
    />,
  );
  await waitFor(
    () => expect(screen.getByRole("status")).toHaveTextContent(/^Connected\./),
    { timeout: 6000 },
  );

  m.state.mockResolvedValue("offline");
  await userEvent.click(
    screen.getByRole("button", { name: "Make a new address" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Make a new address",
    }),
  );

  await screen.findByText("https://x.test/two");
  expect(screen.getAllByText(/Waiting for your printer/)).not.toHaveLength(0);
  expect(screen.queryByText(/^Connected\./)).toBeNull();
}, 15_000);

it("drops the never-connected warning once the printer is online, until a new address", async () => {
  m.state.mockResolvedValue("online");
  m.url.mockResolvedValue({ ok: true, url: "https://x.test/three" });
  render(
    <CloudPollSetup
      entry={entry("star-mc-label2")}
      locationId="location"
      cloudState="address_made"
    />,
  );
  expect(screen.getByText("Not connected yet")).toBeVisible();

  expect(
    await screen.findByText("This printer has connected before.", undefined, {
      timeout: 6000,
    }),
  ).toBeVisible();
  expect(screen.queryByText("Not connected yet")).toBeNull();

  m.state.mockResolvedValue("offline");
  await userEvent.click(
    screen.getByRole("button", { name: "Make a new address" }),
  );
  await userEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "Make a new address",
    }),
  );
  expect(await screen.findByText("https://x.test/three")).toBeVisible();
  expect(screen.queryByText("This printer has connected before.")).toBeNull();
}, 15_000);

it.each([
  ["none", false],
  ["address_made", true],
] as const)(
  "times the wait only once an address exists (%s)",
  async (cloudState, advised) => {
    vi.useFakeTimers();
    try {
      render(
        <CloudPollSetup
          entry={entry("star-mc-label2")}
          locationId="location"
          cloudState={cloudState}
        />,
      );
      await act(async () => vi.advanceTimersByTimeAsync(121_000));
      expect(screen.queryByText("Still not connected") !== null).toBe(advised);
    } finally {
      vi.useRealTimers();
    }
  },
);
