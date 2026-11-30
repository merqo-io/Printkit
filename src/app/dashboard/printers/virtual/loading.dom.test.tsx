// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import VirtualPrinterLoading from "./loading";

it("renders skeleton placeholders", () => {
  const { container } = render(<VirtualPrinterLoading />);
  expect(container.firstChild).not.toBeNull();
});
