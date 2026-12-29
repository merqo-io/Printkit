import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ reportPrintResult: vi.fn() }));

import { checkSession } from "./bridge-helpers";

const fetchMock = vi.fn();

describe("checkSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  const answer = (status: number) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", fetchMock);
  };

  it("asks the plain probe by default", async () => {
    answer(204);
    expect(await checkSession()).toBe("ok");
    expect(fetchMock).toHaveBeenCalledWith("/api/bridge/session", {
      cache: "no-store",
    });
  });

  it("asks the gated probe for a gated check", async () => {
    answer(204);
    await checkSession({ gate: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/bridge/session?gate=1", {
      cache: "no-store",
    });
  });

  it.each([
    [403, "unknown"],
    [401, "signed-out"],
    [503, "unknown"],
  ])("reads status %i as %s", async (status, expected) => {
    answer(status);
    expect(await checkSession({ gate: true })).toBe(expected);
  });

  it("reads a network error as unknown", async () => {
    fetchMock.mockRejectedValue(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkSession()).toBe("unknown");
  });
});
