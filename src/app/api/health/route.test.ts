import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { GET } from "./route";

it("answers a bare liveness body and logs no query string", async () => {
  const log = vi.spyOn(process.stdout, "write").mockImplementation(() => true);

  const response = await GET(new NextRequest("http://x/api/health?t=hidden"));
  const line = String(log.mock.calls[0][0]);
  log.mockRestore();

  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toEqual({ status: "ok", timestamp: expect.any(String) });
  expect(line).toContain('"path":"/api/health","status":200');
  expect(line).not.toContain("hidden");
});
