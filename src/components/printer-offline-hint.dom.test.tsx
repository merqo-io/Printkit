// @vitest-environment jsdom
import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { PrinterOfflineHint } from "./printer-offline-hint";

it("does not point a Bluetooth vendor at a control this page may lack", () => {
  render(
    <PrinterOfflineHint
      printer={{ catalog_id: "niimbot-b1", connector: "bridge" }}
      href="/dashboard/printers"
      linkLabel="Go to Printers"
    />,
  );
  expect(screen.getByText(/Connect it on a phone or computer/)).toBeVisible();
  expect(screen.queryByText(/from this page/)).toBeNull();
});
