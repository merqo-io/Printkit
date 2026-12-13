// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WaitingJobsNotice } from "./waiting-jobs-notice";

describe("WaitingJobsNotice", () => {
  it("renders nothing for zero jobs", () => {
    const { container } = render(<WaitingJobsNotice count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says how many labels wait and links to Printers", () => {
    const { container } = render(<WaitingJobsNotice count={3} />);
    expect(container).toHaveTextContent(
      "3 labels waiting. Your printer isn't connected. Labels older than 30 minutes are dropped.",
    );
    expect(
      screen.getByRole("link", { name: "Connect your printer" }),
    ).toHaveAttribute("href", "/dashboard/printers");
  });

  it("uses the singular for one label", () => {
    const { container } = render(<WaitingJobsNotice count={1} />);
    expect(container).toHaveTextContent("1 label is waiting.");
  });

  it("is a static note in the warning colours, not a live region", () => {
    render(<WaitingJobsNotice count={1} />);
    const note = screen.getByRole("note");
    expect(note).toHaveClass("bg-warning/12");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
