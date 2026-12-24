import { describe, it, expect, vi, beforeEach } from "vitest";

const afterMock = vi.fn();
vi.mock("next/server", () => ({
  after: (task: unknown) => afterMock(task),
}));

import { runAfterResponse } from "./after-response";

beforeEach(() => {
  afterMock.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("runAfterResponse", () => {
  it("hands the task to after() instead of starting it", async () => {
    const task = vi.fn().mockResolvedValue(undefined);

    runAfterResponse("job", task);

    expect(task).not.toHaveBeenCalled();
    await (afterMock.mock.calls[0][0] as () => Promise<void>)();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("starts the task straight away outside a request scope", () => {
    afterMock.mockImplementation(() => {
      throw new Error("`after` was called outside a request scope.");
    });
    const task = vi.fn().mockResolvedValue(undefined);

    runAfterResponse("job", task);

    expect(task).toHaveBeenCalledTimes(1);
  });

  it("logs a failing task rather than rejecting", async () => {
    runAfterResponse("job", () => Promise.reject(new Error("boom")));

    await expect(
      (afterMock.mock.calls[0][0] as () => Promise<void>)(),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith("job failed", expect.any(Error));
  });
});
