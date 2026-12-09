// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const footerProps = vi.fn();
vi.mock("@merqo/ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@merqo/ui")>()),
  Footer: (props: Record<string, unknown>) => {
    footerProps(props);
    return <footer>{props.wordmark as React.ReactNode}</footer>;
  },
}));

import { SiteFooter } from "./site-footer";

it("passes PrintKit's name and hides sign-in by default", () => {
  render(<SiteFooter />);
  expect(footerProps).toHaveBeenLastCalledWith(
    expect.objectContaining({
      kitName: "printkit",
      showSignIn: false,
      layout: "compact",
      tagline: "a merqo kit",
      copyright: "© 2026 merqo",
    }),
  );
  expect(screen.getByRole("link", { name: "PrintKit home" })).toHaveAttribute(
    "href",
    "/dashboard",
  );
});

it("reserves BackToTop space only when asked", () => {
  render(<SiteFooter />);
  expect(footerProps).toHaveBeenLastCalledWith(
    expect.objectContaining({ reserveBackToTop: false }),
  );
  render(<SiteFooter reserveBackToTop />);
  expect(footerProps).toHaveBeenLastCalledWith(
    expect.objectContaining({ reserveBackToTop: true }),
  );
});
