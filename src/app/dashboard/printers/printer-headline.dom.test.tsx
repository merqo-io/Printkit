// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { PrinterHeadline } from "./printer-headline";

afterEach(cleanup);

const base = {
  label: "Stall",
  printerName: "Counter printer",
  connectorLabel: "Cloud printer",
  verified: true,
  lastSeenAt: null,
};

it("shows the booth, its status, the model and the connection together", () => {
  render(<PrinterHeadline {...base} state="online" />);
  expect(screen.getByRole("heading", { name: "Stall" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Printer connected");
  expect(screen.getByText("Counter printer")).toBeVisible();
  expect(screen.getByText("Cloud printer")).toBeVisible();
  expect(screen.queryByText(/still being checked/)).toBeNull();
});

it("says when an unverified model is still being checked", () => {
  render(<PrinterHeadline {...base} state="offline" verified={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("Offline");
  expect(screen.getByText("New model, still being checked")).toBeVisible();
});

it("dates the last time an offline printer was seen", () => {
  render(
    <PrinterHeadline
      {...base}
      state="offline"
      lastSeenAt="2026-12-01T10:00:00Z"
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(/Offline since/);
});

it("omits the model name when there is none", () => {
  render(<PrinterHeadline {...base} state="online" printerName={null} />);
  expect(screen.queryByText("Counter printer")).toBeNull();
  expect(screen.getByText("Cloud printer")).toBeVisible();
});
