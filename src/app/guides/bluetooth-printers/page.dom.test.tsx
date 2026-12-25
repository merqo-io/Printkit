// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/nav-user", () => ({
  getNavUser: vi.fn().mockResolvedValue(null),
}));

import BluetoothPrintersGuide from "./page";

it("frames the guide with the shared nav, footer and back-to-top button", async () => {
  render(await BluetoothPrintersGuide());
  expect(
    screen.getByRole("heading", { level: 1, name: "Bluetooth printers" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/login",
  );
  expect(
    screen.getByRole("button", { name: "Back to top", hidden: true }),
  ).toBeInTheDocument();
});

it("presents PrintKit as the print companion for QKit booths in plain copy", async () => {
  const { container } = render(await BluetoothPrintersGuide());
  const prose = container.cloneNode(true) as HTMLElement;
  prose.querySelectorAll("code").forEach((el) => el.remove());
  const copy = (prose.textContent ?? "").replace(/\s+/g, " ");
  expect(copy).toContain("for QKit booths");
  expect(copy).not.toMatch(/\$/);
  expect(copy).not.toContain("—");
  expect(copy).not.toMatch(
    /\b(live|now|available today|proven|tiers?|shopkit|reachkit|free|pro)\b/i,
  );
  expect(copy).toContain("PrintKit");
  expect(copy).not.toMatch(/Printkit|Qkit/);
  const lowercaseBrand = copy
    .split(" ")
    .filter(
      (word) =>
        /^(?:printkit|qkit)$/i.test(word) && word === word.toLowerCase(),
    );
  expect(lowercaseBrand).toEqual([]);
});

it("describes the Connect flow and keeps the why and pi anchors", async () => {
  const { container } = render(await BluetoothPrintersGuide());
  const copy = (container.textContent ?? "").replace(/\s+/g, " ");
  const inOrder = [
    "Choose a printer",
    "Set up this printer",
    "Connect a Bluetooth printer",
    "Press Connect printer",
    "Print test",
  ].map((label) => copy.indexOf(label));
  expect(inOrder).not.toContain(-1);
  expect(inOrder).toEqual([...inOrder].sort((a, b) => a - b));
  expect(copy).not.toMatch(/Pair printer|Connect a Bluetooth printer page/);
  expect(copy).not.toContain("turn Printing on");
  expect(container.querySelector("#why")).not.toBeNull();
  expect(screen.getByRole("link", { name: "short word list" })).toHaveAttribute(
    "href",
    "/guides#glossary",
  );
  const pi = container.querySelector("#pi");
  expect(pi?.querySelector("h2")?.textContent).toMatch(/^Advanced/);
});

it("says a failed label pauses printing until Resume is pressed", async () => {
  render(await BluetoothPrintersGuide());
  const answer = screen.getByText(
    "Orders come in but nothing prints",
  ).nextElementSibling;
  expect(answer).toHaveTextContent(
    "If it says printing is paused, check the printer and press Resume. Otherwise press Connect printer on Printers and pick the printer again. On a Pi, run the status command in the Advanced section below. Waiting labels are kept for 30 minutes.",
  );
});
