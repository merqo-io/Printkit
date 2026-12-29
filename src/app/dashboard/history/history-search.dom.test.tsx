// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { HistorySearch } from "./history-search";

const box = () => screen.getByRole("searchbox", { name: "Search labels" });
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const view = (search: string) => (
  <HistorySearch
    search={search}
    filterQuery={{ status: "failed" }}
    clearHref="/dashboard/history?status=failed"
  />
);

describe("HistorySearch", () => {
  beforeEach(() => push.mockReset());

  it("is a GET form that carries the filter and no cursor", () => {
    render(view("Ada"));
    const form = screen.getByRole("search") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe("/dashboard/history");
    expect([...new FormData(form)]).toEqual([
      ["status", "failed"],
      ["q", "Ada"],
    ]);
    expect(box()).toHaveAttribute("maxlength", "64");
    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute(
      "type",
      "submit",
    );
  });

  it.each([
    ["erasing the text", () => type("")],
    [
      "the clear button",
      () =>
        fireEvent.click(screen.getByRole("button", { name: "Clear search" })),
    ],
    ["Escape", () => fireEvent.keyDown(box(), { key: "Escape" })],
  ])("leaves an active search by %s", (_how, clear) => {
    render(view("Ada"));
    clear();
    expect(push).toHaveBeenCalledExactlyOnceWith(
      "/dashboard/history?status=failed",
    );
  });

  it("does not navigate when there is no active search", () => {
    render(view(""));
    type("Ad");
    type("");
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the new q after navigation", () => {
    const { rerender } = render(view("Ada"));
    rerender(view("Uma"));
    expect(box()).toHaveValue("Uma");
    rerender(view(""));
    expect(box()).toHaveValue("");
  });

  it("keeps typed text across a refresh", () => {
    const { rerender } = render(view("Ada"));
    type("Ada L");
    rerender(view("Ada"));
    expect(box()).toHaveValue("Ada L");
  });

  it("leaves the search again when the same one is submitted before it lands", () => {
    const { rerender } = render(view("Ada"));
    type("");
    type("Ada");
    fireEvent.submit(screen.getByRole("search"));
    rerender(view("Ada"));
    type("");
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("keeps what is typed while the cleared page loads", () => {
    const { rerender } = render(view("Ada"));
    type("");
    type("Um");
    rerender(view(""));
    expect(box()).toHaveValue("Um");
  });
});
