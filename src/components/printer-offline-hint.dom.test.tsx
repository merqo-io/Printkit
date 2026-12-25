// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PrinterOfflineHint } from "./printer-offline-hint";

const virtual = { catalog_id: "virtual", connector: "cloud_poll" };

it("gives a dev-only printer the neutral line and keeps the given link", () => {
  render(
    <PrinterOfflineHint
      printer={virtual}
      href="/dashboard/printers"
      linkLabel="Go to Printers"
    />,
  );
  expect(screen.getByText("Check the printer is on.")).toBeVisible();
  expect(screen.getByRole("link", { name: "Go to Printers" })).toHaveAttribute(
    "href",
    "/dashboard/printers",
  );
});

it("renders no link when none is given", () => {
  render(<PrinterOfflineHint printer={virtual} />);
  expect(screen.queryByRole("link")).toBeNull();
});

it("does not point a Bluetooth vendor at a control this page may lack", () => {
  render(
    <PrinterOfflineHint
      printer={{ catalog_id: "niimbot-b1", connector: "bridge" }}
      href="/dashboard/printers"
      linkLabel="Go to Printers"
    />,
  );
  expect(
    screen.getByText(
      /Offline or paused\? Connect it in Chrome, or check the Raspberry Pi is on\. If paused, press Resume/,
    ),
  ).toBeVisible();
  expect(screen.queryByText(/from this page/)).toBeNull();
});
