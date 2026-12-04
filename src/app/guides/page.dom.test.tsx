// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/nav-user", () => ({
  getNavUser: vi.fn().mockResolvedValue(null),
}));

import GuidesIndex from "./page";

it("lists the Bluetooth guide under the shared nav", async () => {
  render(await GuidesIndex());
  expect(
    screen.getByRole("heading", { level: 1, name: "Guides" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: /Bluetooth printers/ }),
  ).toHaveAttribute("href", "/guides/bluetooth-printers");
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/login",
  );
});

it("explains booth, printer, label and order in plain words", async () => {
  render(await GuidesIndex());
  expect(
    screen.getByRole("heading", { level: 2, name: "Words we use" }),
  ).toBeInTheDocument();
  for (const term of ["Booth", "Printer", "Label", "Order"]) {
    expect(screen.getByText(term, { selector: "dt" })).toBeInTheDocument();
  }
});
