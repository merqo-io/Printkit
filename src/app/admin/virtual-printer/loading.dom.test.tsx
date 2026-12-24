// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import AdminVirtualPrinterLoading from "./loading";

it("renders skeleton placeholders", () => {
  const { container } = render(<AdminVirtualPrinterLoading />);
  expect(container.firstChild).not.toBeNull();
});
