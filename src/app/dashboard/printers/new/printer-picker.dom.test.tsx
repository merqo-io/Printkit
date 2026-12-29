// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { PrinterPicker } from "./printer-picker";

beforeAll(() => {
  // Radix popovers measure their trigger; jsdom has no layout engine.
  Element.prototype.hasPointerCapture = () => false;
});

function renderPicker() {
  render(<PrinterPicker locationId="loc-1" />);
}

function cardNames(): string[] {
  return screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.textContent ?? "");
}

function card(printerId: string): HTMLElement {
  const found = document.querySelector(`[data-printer="${printerId}"]`);
  if (!found) throw new Error(`No card for ${printerId}`);
  return found as HTMLElement;
}

describe("PrinterPicker", () => {
  it("lists only hardware-tested printers when verifiedOnly is set", () => {
    render(<PrinterPicker locationId="loc-1" verifiedOnly />);
    expect(document.querySelector("[data-printer]")).not.toBeNull();
    expect(card("niimbot-b1")).toBeTruthy();
    expect(
      document.querySelector('[data-printer="star-mc-label2"]'),
    ).toBeNull();
    expect(document.querySelector('[data-printer="feie-fp-n20w"]')).toBeNull();
  });

  it("offers no filters or iPad talk when only one printer is listed", () => {
    render(<PrinterPicker locationId="loc-1" verifiedOnly />);
    expect(document.querySelectorAll("[data-printer]")).toHaveLength(1);
    expect(document.querySelector("[aria-pressed]")).toBeNull();
    expect(screen.queryByText("Fits labels")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(
      screen.getByText(/Your printer connects by Bluetooth/),
    ).toBeInTheDocument();
    // The catalog's own notes, folded under Details, are about the printer
    // rather than the picker.
    document.querySelector("details")?.remove();
    expect(document.body.textContent).not.toContain("iPad");
  });

  it("lists untested printers when verifiedOnly is off", () => {
    renderPicker();
    expect(card("star-mc-label2")).toBeTruthy();
  });

  it("says up front which printers work with an iPad alone, and links to why", () => {
    renderPicker();

    expect(screen.getByText(/works with just your iPad/i)).toBeInTheDocument();
    expect(
      screen.getByText(/A Bluetooth-only printer needs a second device/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read why" })).toHaveAttribute(
      "href",
      "/guides/bluetooth-printers#why",
    );
  });

  it("starts with every printer shown, Bluetooth included", () => {
    renderPicker();

    expect(cardNames()).toContain("FP-N20H");
    expect(cardNames()).toContain("B1");
    expect(
      screen.getByRole("button", { name: "Works with iPad alone" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("hides printers that need a second device once the iPad filter is turned on", () => {
    renderPicker();

    fireEvent.click(
      screen.getByRole("button", { name: "Works with iPad alone" }),
    );

    expect(cardNames()).toContain("FP-N20H");
    expect(cardNames()).not.toContain("B1");
  });

  it("marks a Bluetooth printer as harder to set up and links to the guide", () => {
    renderPicker();

    const bluetooth = card("niimbot-b1");

    expect(
      within(bluetooth).getByText(/harder to set up/i),
    ).toBeInTheDocument();
    expect(
      within(bluetooth).getByRole("link", { name: /why a second device/i }),
    ).toHaveAttribute("href", "/guides/bluetooth-printers#why");
  });

  it("filters by connection", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "4G" }));

    expect(cardNames()).toEqual(["FP-N20H"]);
  });

  it("filters by the label width a stall actually uses", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "60 mm" }));

    expect(cardNames()).not.toContain("FP-N20H");
    expect(cardNames()).toContain("mC-Label2");
  });

  it("says so plainly when the filters leave nothing", () => {
    renderPicker();
    fireEvent.click(screen.getByRole("button", { name: "60 mm" }));
    fireEvent.click(screen.getByRole("button", { name: "4G" }));

    expect(
      screen.getByText(/no printer matches those filters/i),
    ).toBeInTheDocument();
  });

  it("sorts by price when asked", () => {
    renderPicker();
    fireEvent.change(screen.getByLabelText("Sort"), {
      target: { value: "price" },
    });

    expect(cardNames().slice(0, 2)).toEqual(["FP-N20W", "FP-N20H"]);
  });

  it("makes the sort select 44px tall on touch screens", () => {
    renderPicker();
    const sort = screen.getByLabelText("Sort");

    expect(sort.className).toContain("pointer-coarse:h-11");
    expect(sort.className).not.toContain("pointer-coarse:h-10");
  });

  it("puts the cheapest printer with no monthly cost first by default", () => {
    renderPicker();
    expect(cardNames().slice(0, 4)).toEqual([
      "FP-N20W",
      "FP-N80WC",
      "mC-Label2",
      "FP-N20H",
    ]);
  });

  it("tells receipt printers from label printers", () => {
    renderPicker();
    expect(screen.getAllByText("Receipt")).toHaveLength(1);
    expect(screen.getAllByText("Label").length).toBeGreaterThan(1);
  });

  it("states each printer's monthly cost", () => {
    renderPicker();
    expect(screen.getAllByText("4G data plan")).toHaveLength(1);
    expect(screen.getAllByText("None").length).toBeGreaterThan(0);
  });

  it("never lists the development printer", () => {
    renderPicker();
    expect(cardNames()).not.toContain("Virtual printer");
  });

  it("carries the booth through to the setup link", () => {
    renderPicker();

    const link = screen.getAllByRole("link", {
      name: /set up this printer/i,
    })[0];
    expect(link).toHaveAttribute(
      "href",
      "/dashboard/printers/setup?location=loc-1&model=feie-fp-n20w",
    );
  });

  it("explains every badge with a button a finger can hit", () => {
    renderPicker();

    const info = screen.getAllByRole("button", { name: /what does/i });
    expect(info.length).toBeGreaterThan(0);
  });

  it("puts at most one info button on each card", () => {
    renderPicker();

    const cards = document.querySelectorAll<HTMLElement>("[data-printer]");
    expect(cards.length).toBeGreaterThan(1);
    for (const element of cards) {
      expect(
        within(element).queryAllByRole("button", { name: /what does/i }).length,
      ).toBeLessThanOrEqual(1);
    }
  });

  it("keeps secondary facts behind one Details disclosure", () => {
    renderPicker();

    const details = card("feie-fp-n20h").querySelectorAll("details");
    expect(details).toHaveLength(1);
    expect(details[0]).not.toHaveAttribute("open");
    expect(within(details[0]).getByText("Monthly cost")).toBeInTheDocument();
    expect(within(details[0]).getByText("Setup")).toBeInTheDocument();
  });

  it("shows how it connects and the label width up front", () => {
    renderPicker();

    const first = card("feie-fp-n20w");
    expect(within(first).getByText("Connects by")).toBeInTheDocument();
    const width = within(first).getByText("Labels up to");
    expect(width.closest("details")).toBeNull();
  });

  it("marks the recommended printer and lists it first", () => {
    renderPicker();

    const first = document.querySelector<HTMLElement>(
      "[data-printer]",
    ) as HTMLElement;
    expect(within(first).getByText("Recommended")).toBeInTheDocument();
  });

  it("avoids connector jargon in card copy", () => {
    renderPicker();
    expect(document.body.textContent).not.toMatch(/connector|brand-cloud/i);
  });

  it.each([["Works with iPad alone"], ["Needs a second device"]])(
    "keeps the %s badge and its info button on one line",
    (badge) => {
      renderPicker();

      const cards = Array.from(
        document.querySelectorAll<HTMLElement>("[data-printer]"),
      );
      const pairs = cards.flatMap((element) =>
        within(element)
          .queryAllByText(badge, { selector: "[data-slot=badge]" })
          .map((found) => ({ element, found })),
      );
      expect(pairs.length).toBeGreaterThan(0);
      for (const { found } of pairs) {
        const group = found.parentElement as HTMLElement;
        expect(group).toHaveClass("inline-flex");
        expect(
          within(group).getByRole("button", {
            name: `What does "${badge}" mean?`,
          }),
        ).toBeInTheDocument();
        expect(group.querySelectorAll("[data-slot=badge]")).toHaveLength(1);
      }
    },
  );
});

it("marks the booth's current model and says it keeps working", () => {
  const { container } = render(
    <PrinterPicker locationId="loc-1" currentCatalogId="niimbot-b1" />,
  );
  expect(
    screen.getByText(
      "Your current printer keeps working until you finish setting up a new one.",
    ),
  ).toBeInTheDocument();
  const card = container.querySelector('[data-printer="niimbot-b1"]');
  expect(card?.textContent).toContain("Current");
  expect(screen.getAllByText("Current")).toHaveLength(1);
});

it("says nothing about a current printer on a booth without one", () => {
  render(<PrinterPicker locationId="loc-1" />);
  expect(screen.queryByText("Current")).toBeNull();
  expect(screen.queryByText(/current printer keeps working/)).toBeNull();
});
