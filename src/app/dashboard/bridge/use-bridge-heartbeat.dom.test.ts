// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { checkSession, bridgeHeartbeat } = vi.hoisted(() => ({
  checkSession: vi.fn(),
  bridgeHeartbeat: vi.fn().mockResolvedValue("ok"),
}));
vi.mock("./bridge-helpers", () => ({ checkSession }));
vi.mock("./actions", () => ({ bridgeHeartbeat }));

import { useBridgeHeartbeat } from "./use-bridge-heartbeat";

it("reports a pause that starts while the session probe is still slow", async () => {
  let answer: (value: string) => void = () => {};
  checkSession.mockReturnValue(
    new Promise<string>((resolve) => {
      answer = resolve;
    }),
  );
  let paired = true;
  const options = {
    locationId: "loc-1",
    isPaired: () => paired,
    onBeat: vi.fn(),
    onRefused: vi.fn(),
    setProblem: vi.fn(),
  };
  const { unmount } = renderHook(() => useBridgeHeartbeat(options));

  paired = false;
  await act(async () => answer("ok"));

  expect(bridgeHeartbeat).toHaveBeenCalledWith("loc-1", false);
  unmount();
});
