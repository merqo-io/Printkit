// @vitest-environment jsdom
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
    action.mockResolvedValue({ ok: true });
  }
});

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
    finish({ ok: false, error: "Could not create the booth. Try again." });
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
      ok: false,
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

  it("has a loading state", () => {
    render(<AdminBenchLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });
});
