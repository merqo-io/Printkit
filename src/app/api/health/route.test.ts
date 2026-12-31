import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

describe("GET /api/health", () => {
  it("answers 200 with a status and timestamp and nothing else", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    const response = await GET(new NextRequest("http://localhost/api/health"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      timestamp: expect.any(String),
    });
  });
});
