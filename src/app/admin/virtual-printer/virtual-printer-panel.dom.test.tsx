// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VirtualPrinterPanel } from "./virtual-printer-panel";

const startVirtualPrinterMock = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({
  startVirtualPrinter: (...args: unknown[]) => startVirtualPrinterMock(...args),
}));

const toastErrorMock = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: { error: toastErrorMock, success: vi.fn() },
}));

const own = {
  key: "admin-1",
  label: "Your booths",
  showcase: false,
  locations: [{ id: "loc-1", label: "Kopitiam Cart" }],
};
const demo = {
  key: "vendor-2",
  label: "Demo cart",
  showcase: true,
  locations: [{ id: "loc-2", label: "Demo booth" }],
};
const GROUPS = [own];
const WARNING = /real orders will print here/i;

function mockFetchSequence(jobReady: boolean) {
  const calls: Array<{ url: string; method: string }> = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });

      if (init?.method === "POST") {
        return new Response(
          JSON.stringify(
            jobReady
              ? { jobReady: true, jobToken: "job-1", mediaTypes: ["image/png"] }
              : { jobReady: false },
          ),
          { headers: { "content-type": "application/json" } },
        );
      }
      if (init?.method === "DELETE") return new Response("{}");
      return new Response(new Blob([new Uint8Array([1, 2, 3])]));
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  startVirtualPrinterMock.mockReset().mockResolvedValue({
    success: true,
    token: "tok",
    printerId: "printer-1",
  });
  toastErrorMock.mockReset();
  let previewId = 0;
  vi.stubGlobal("URL", {
    ...URL,
    createObjectURL: vi.fn(() => "blob:label-" + ++previewId),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  sessionStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("VirtualPrinterPanel", () => {
  it("waits for a job once started", async () => {
    mockFetchSequence(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<VirtualPrinterPanel groups={GROUPS} />);
    await user.click(screen.getByRole("button", { name: /start virtual/i }));

    expect(await screen.findByText(/waiting for a job/i)).toBeInTheDocument();
  });

  it("shows the label it received and confirms the job", async () => {
    const calls = mockFetchSequence(true);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<VirtualPrinterPanel groups={GROUPS} />);
    await user.click(screen.getByRole("button", { name: /start virtual/i }));

    await waitFor(() => {
      expect(screen.getByAltText(/label for job job-1/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/^\d{1,2}:\d{2} (am|pm)$/)).toBeInTheDocument();
    await waitFor(() => {
      expect(calls.some((call) => call.method === "DELETE")).toBe(true);
    });
  });

  it("reports an error instead of starting", async () => {
    startVirtualPrinterMock.mockResolvedValue({
      success: false,
      error: "That booth already has a real printer set up.",
    });
    mockFetchSequence(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<VirtualPrinterPanel groups={GROUPS} />);
    await user.click(screen.getByRole("button", { name: /start virtual/i }));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        "That booth already has a real printer set up.",
      );
    });
  });
});

it("allows retry after the start action rejects", async () => {
  startVirtualPrinterMock.mockRejectedValueOnce(new Error("offline"));
  mockFetchSequence(false);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<VirtualPrinterPanel groups={GROUPS} />);
  const button = screen.getByRole("button", { name: /start virtual/i });
  await user.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(toastErrorMock).toHaveBeenCalledWith(
    "Could not start the virtual printer. Please try again.",
  );
  await user.click(button);
  expect(await screen.findByText(/waiting for a job/i)).toBeInTheDocument();
});

it("bounds previews and releases discarded and retained object URLs", async () => {
  mockFetchSequence(true);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { unmount } = render(<VirtualPrinterPanel groups={GROUPS} />);
  await user.click(screen.getByRole("button", { name: /start virtual/i }));
  await act(async () => vi.advanceTimersByTimeAsync(60_100));
  expect(screen.getAllByRole("img")).toHaveLength(20);
  expect(URL.createObjectURL).toHaveBeenCalledTimes(21);
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:label-1");
  unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(21);
  const released = vi
    .mocked(URL.revokeObjectURL)
    .mock.calls.map(([url]) => url);
  expect(new Set(released).size).toBe(21);
});

it("does not create a preview or confirm an in-flight download after unmount", async () => {
  let finishDownload: (response: Response) => void = () => {};
  const download = new Promise<Response>((resolve) => {
    finishDownload = resolve;
  });
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ jobReady: true, jobToken: "job-1" })),
    )
    .mockReturnValueOnce(download);
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { unmount } = render(<VirtualPrinterPanel groups={GROUPS} />);
  await user.click(screen.getByRole("button", { name: /start virtual/i }));
  await act(async () => vi.advanceTimersByTimeAsync(3100));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  unmount();
  await act(async () => {
    finishDownload(new Response(new Blob(["label"])));
  });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("logs a failed poll and keeps polling instead of throwing", async () => {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
  vi.stubGlobal("fetch", fetchMock);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  render(<VirtualPrinterPanel groups={GROUPS} />);
  await user.click(screen.getByRole("button", { name: /start virtual/i }));
  await act(async () => vi.advanceTimersByTimeAsync(6100));
  expect(errorSpy).toHaveBeenCalledWith(
    "virtual printer poll failed",
    expect.any(Error),
  );
  expect(fetchMock.mock.calls.length).toBeGreaterThan(1);
  errorSpy.mockRestore();
});

describe("persistence and stop", () => {
  afterEach(() => sessionStorage.clear());

  it("resumes polling after a reload from the stored token", async () => {
    sessionStorage.setItem(
      "printkit.virtual-printer",
      JSON.stringify({ token: "saved-tok", locationId: "loc-1" }),
    );
    const calls = mockFetchSequence(false);
    render(<VirtualPrinterPanel groups={GROUPS} />);

    expect(await screen.findByText(/online, polling/i)).toBeInTheDocument();
    expect(calls[0]?.url).toBe("/api/cloudprnt/saved-tok");
    expect(startVirtualPrinterMock).not.toHaveBeenCalled();
  });

  it("stops polling and forgets the token", async () => {
    const calls = mockFetchSequence(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<VirtualPrinterPanel groups={GROUPS} />);
    await user.click(screen.getByRole("button", { name: /start virtual/i }));
    await screen.findByText(/online, polling/i);

    await user.click(screen.getByRole("button", { name: /^stop$/i }));
    const before = calls.length;
    await act(async () => vi.advanceTimersByTimeAsync(9000));

    expect(calls).toHaveLength(before);
    expect(sessionStorage.getItem("printkit.virtual-printer")).toBeNull();
    expect(
      screen.getByRole("button", { name: /start virtual/i }),
    ).toBeInTheDocument();
  });

  it("ignores a poll that finishes after Stop", async () => {
    sessionStorage.setItem(
      "printkit.virtual-printer",
      JSON.stringify({ token: "tok", locationId: "loc-1" }),
    );
    let finish: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<VirtualPrinterPanel groups={GROUPS} />);
    await user.click(await screen.findByRole("button", { name: /^stop$/i }));

    await act(async () => {
      finish(new Response("{}", { status: 401 }));
    });

    expect(toastErrorMock).not.toHaveBeenCalled();
    expect(screen.queryByText(/online, polling/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/last poll/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /start virtual/i }),
    ).toBeInTheDocument();
  });

  it("drops a stored token the server rejects", async () => {
    sessionStorage.setItem(
      "printkit.virtual-printer",
      JSON.stringify({ token: "old", locationId: "loc-1" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    render(<VirtualPrinterPanel groups={GROUPS} />);

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /start virtual/i }),
      ).toBeInTheDocument(),
    );
    expect(sessionStorage.getItem("printkit.virtual-printer")).toBeNull();
  });
});

describe("booth groups", () => {
  beforeEach(() => {
    // Radix Select needs these, and jsdom has neither.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  const open = async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(screen.getByRole("combobox"));
    return user;
  };

  it("shows no heading and no warning for only one's own booths", async () => {
    render(<VirtualPrinterPanel groups={[own]} />);
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
    await open();
    expect(
      screen.getByRole("option", { name: "Kopitiam Cart" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your booths")).not.toBeInTheDocument();
  });

  it("groups own booths first and warns once a showcase booth is picked", async () => {
    render(<VirtualPrinterPanel groups={[own, demo]} />);
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument();
    const user = await open();
    expect(screen.getByRole("group", { name: "Your booths" })).toBeVisible();
    expect(screen.getByRole("group", { name: "Demo cart" })).toBeVisible();
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Kopitiam Cart",
      "Demo booth",
    ]);
    await user.click(screen.getByRole("option", { name: "Demo booth" }));
    expect(screen.getByText(WARNING)).toBeInTheDocument();
  });

  it("preselects and starts a showcase booth when there are no own booths", async () => {
    mockFetchSequence(false);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<VirtualPrinterPanel groups={[demo]} />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Demo booth");
    await user.click(screen.getByRole("button", { name: /start virtual/i }));
    expect(startVirtualPrinterMock).toHaveBeenCalledWith("loc-2");
    expect(await screen.findByText(/waiting for a job/i)).toBeInTheDocument();
    expect(screen.getByText(WARNING)).toBeInTheDocument();
  });

  it("locks the booth while a start is in flight", async () => {
    startVirtualPrinterMock.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<VirtualPrinterPanel groups={[own, demo]} />);
    expect(screen.getByRole("combobox")).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /start virtual/i }));
    expect(screen.getByRole("combobox")).toBeDisabled();
  });
});
