// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import {
  SetupStepsEmpty,
  boothPrintingSteps,
  DEFAULT_QKIT_URL,
  safeQkitUrl,
} from "./setup-steps-empty";

afterEach(cleanup);

it("renders a dashed block with a heading and numbered steps", () => {
  render(
    <SetupStepsEmpty
      heading="Nothing yet"
      headingId="h"
      steps={[{ done: true, body: "One" }, { body: "Two" }, { body: "Three" }]}
    />,
  );
  const region = screen.getByRole("region", { name: "Nothing yet" });
  expect(region.className).toContain("border-dashed");
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.getByText("Two").closest("[aria-current]")).not.toBeNull();
});

it("links QKit only for an http(s) URL", () => {
  expect(safeQkitUrl("javascript:alert(1)")).toBe(DEFAULT_QKIT_URL);
  expect(safeQkitUrl("not a url")).toBe(DEFAULT_QKIT_URL);
  expect(safeQkitUrl(undefined)).toBe(DEFAULT_QKIT_URL);
  render(
    <SetupStepsEmpty
      heading="H"
      steps={boothPrintingSteps("https://qkit.example.com")}
    />,
  );
  expect(screen.getByRole("link", { name: "QKit" })).toHaveAttribute(
    "href",
    "https://qkit.example.com/",
  );
  expect(
    screen.getByRole("link", { name: "Add your printer here." }),
  ).toHaveAttribute("href", "/dashboard/printers/new");
  expect(screen.getByText(/Print test label/)).toBeVisible();
});
