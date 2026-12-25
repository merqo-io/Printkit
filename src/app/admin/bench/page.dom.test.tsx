// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const { listBenchBooths, actions } = vi.hoisted(() => ({
  listBenchBooths: vi.fn(),
  actions: {
    createBoothAction: vi.fn(),
    renameBoothAction: vi.fn(),
    deleteBoothAction: vi.fn(),
  },
}));
vi.mock("@/lib/admin/access", () => ({
  requireAdmin: async () => ({ user: { id: "admin" } }),
}));
vi.mock("@/lib/admin/bench", () => ({ BENCH_LABEL_MAX: 128, listBenchBooths }));
vi.mock("./actions", () => actions);

import AdminBenchPage from "./page";
import AdminBenchLoading from "./loading";

const ONE = {
  status: "ok",
  booths: [{ id: "b1", label: "Desk", createdAt: "2026-12-23T01:30:00Z" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  listBenchBooths.mockResolvedValue(ONE);
  for (const action of Object.values(actions)) {
    action.mockResolvedValue({ success: true });
  }
});

class Boundary extends Component<
  { onError: (error: unknown) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const show = async () => render(await AdminBenchPage());

describe("bench booths page", () => {
  it("lists the admin's booths with Singapore created times", async () => {
    await show();
    expect(listBenchBooths).toHaveBeenCalledWith("admin");
    expect(screen.getByText("Desk")).toBeInTheDocument();
    expect(screen.getByText(/9:30/)).toBeInTheDocument();
  });

  it("has an empty state", async () => {
    listBenchBooths.mockResolvedValue({ status: "ok", booths: [] });
    await show();
    expect(screen.getByText("No bench booths yet.")).toBeInTheDocument();
  });

  it("shows a failed read as a failure, never as empty", async () => {
    listBenchBooths.mockResolvedValue({ status: "failed" });
    await show();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load bench booths.",
    );
    expect(screen.queryByText("No bench booths yet.")).not.toBeInTheDocument();
  });

  it("creates a booth and clears the field", async () => {
    await show();
    const field = screen.getByLabelText("New booth name");
    await userEvent.type(field, "Shelf");
    await userEvent.click(screen.getByRole("button", { name: "Create booth" }));
    expect(actions.createBoothAction).toHaveBeenCalledWith("Shelf");
    await waitFor(() => expect(field).toHaveValue(""));
  });

  it("disables the button while saving and announces an error", async () => {
    let finish: (value: unknown) => void = () => {};
    actions.createBoothAction.mockReturnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    await show();
    await userEvent.type(screen.getByLabelText("New booth name"), "Shelf");
    const button = screen.getByRole("button", { name: "Create booth" });
    await userEvent.click(button);
    expect(button).toBeDisabled();
    finish({ success: false, error: "Could not create the booth. Try again." });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not create the booth.",
    );
    expect(screen.getByLabelText("New booth name")).toHaveValue("Shelf");
  });

  it("renames a booth in place", async () => {
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Rename Desk" }));
    const field = screen.getByLabelText("New name for Desk");
    await userEvent.clear(field);
    await userEvent.type(field, "Shelf");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(actions.renameBoothAction).toHaveBeenCalledWith("b1", "Shelf");
    await waitFor(() =>
      expect(
        screen.queryByLabelText("New name for Desk"),
      ).not.toBeInTheDocument(),
    );
  });

  it("asks before deleting, and keeps the dialog open on an error", async () => {
    actions.deleteBoothAction.mockResolvedValue({
      success: false,
      error: "Could not delete the booth. Try again.",
    });
    await show();
    await userEvent.click(screen.getByRole("button", { name: "Delete Desk" }));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Delete Desk?");
    expect(dialog).toHaveTextContent("Its test prints are deleted too.");
    expect(actions.deleteBoothAction).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete booth" }));
    expect(actions.deleteBoothAction).toHaveBeenCalledWith("b1");
    expect(
      await screen.findByText("Could not delete the booth. Try again."),
    ).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("moves focus into rename and back to its button", async () => {
    await show();
    const rename = () => screen.getByRole("button", { name: "Rename Desk" });
    expect(rename()).not.toHaveFocus();
    for (const close of ["Cancel", "Save"]) {
      await userEvent.click(rename());
      expect(screen.getByLabelText("New name for Desk")).toHaveFocus();
      await userEvent.click(screen.getByRole("button", { name: close }));
      await waitFor(() => expect(rename()).toHaveFocus());
    }
  });

  const confirmDelete = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Delete Desk" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete booth" }));
  };

  it("never shows a rejected delete's own message", async () => {
    actions.deleteBoothAction.mockRejectedValue(new Error("secret detail"));
    await show();
    await confirmDelete();
    expect(
      await screen.findByText("Could not delete the booth. Try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("secret detail")).not.toBeInTheDocument();
  });

  it.each([
    ["redirect", () => redirect("/mfa")],
    ["404", () => notFound()],
  ])("hands a %s from delete to Next's boundary", async (_case, thrown) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    actions.deleteBoothAction.mockImplementation(async () => thrown());
    const caught = vi.fn();
    render(<Boundary onError={caught}>{await AdminBenchPage()}</Boundary>);
    await confirmDelete();
    await waitFor(() => expect(caught).toHaveBeenCalled());
    expect(caught.mock.calls[0][0]).toHaveProperty(
      "digest",
      expect.stringMatching(/^NEXT_/),
    );
  });

  it("has a loading state", () => {
    render(<AdminBenchLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });
});
