import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { withLogging } from "./with-logging";

it("logs a 500 and rethrows when the handler throws", async () => {
  const log = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const handler = withLogging(async () => Promise.reject(new Error("boom")));

  await expect(handler(new NextRequest("http://x/a"))).rejects.toThrow("boom");
  expect(String(log.mock.calls[0][0])).toContain('"status":500');
  log.mockRestore();
});
