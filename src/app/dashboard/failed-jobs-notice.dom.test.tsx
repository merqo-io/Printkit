// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FailedJobsNotice } from "./failed-jobs-notice";

describe("FailedJobsNotice", () => {
  it("renders nothing for zero labels", () => {
    const { container } = render(<FailedJobsNotice count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how many labels failed and links to them", () => {
    const { container } = render(<FailedJobsNotice count={3} />);
    expect(container).toHaveTextContent(
      "3 labels did not print in the last 24 hours.",
    );
    expect(
      screen.getByRole("link", { name: "See failed labels" }),
    ).toHaveAttribute("href", "/dashboard/history?status=failed");
  });

  it("uses the singular for one label", () => {
    const { container } = render(<FailedJobsNotice count={1} />);
    expect(container).toHaveTextContent(
      "1 label did not print in the last 24 hours.",
    );
  });
});
