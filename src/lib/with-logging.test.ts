import { NextRequest, NextResponse } from "next/server";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { withLogging } from "./with-logging";

const request = () =>
  new NextRequest("http://localhost/api/thing?token=secret-query", {
    method: "POST",
    headers: { authorization: "Bearer secret-header" },
    body: "secret-body",
  });

describe("withLogging", () => {
  let log: MockInstance;
  beforeEach(() => {
    log = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });
  afterEach(() => log.mockRestore());

  const logged = () => JSON.parse(log.mock.calls[0][0] as string);

  it("logs method, path, status, duration and request id only", async () => {
    const handler = withLogging(async () =>
      NextResponse.json({}, { status: 201 }),
    );

    const response = await handler(request());

    expect(response.status).toBe(201);
    expect(logged()).toEqual({
      requestId: expect.any(String),
      method: "POST",
      path: "/api/thing",
      status: 201,
      durationMs: expect.any(Number),
    });
    expect(log.mock.calls[0][0]).not.toContain("secret");
  });

  it("logs a 500 and rethrows when the handler throws", async () => {
    const handler = withLogging(async () => {
      throw new Error("secret-detail");
    });

    await expect(handler(request())).rejects.toThrow("secret-detail");
    expect(logged()).toMatchObject({ path: "/api/thing", status: 500 });
    expect(log.mock.calls[0][0]).not.toContain("secret");
  });
});
