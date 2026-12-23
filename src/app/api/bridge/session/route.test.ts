import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => Promise.resolve({ auth: { getUser } }),
}));

import { GET } from "./route";
import { updateSession } from "@/lib/supabase/middleware";

describe("GET /api/bridge/session", () => {
  it.each([
    [{ id: "u1" }, null, 204],
    [null, null, 401],
    [null, { name: "AuthApiError", status: 403 }, 401],
    [null, { name: "AuthRetryableFetchError", status: 0 }, 503],
    [null, { name: "AuthApiError", status: 500 }, 503],
  ])("answers for user %o and error %o", async (user, error, status) => {
    getUser.mockResolvedValue({ data: { user }, error });
    expect((await GET()).status).toBe(status);
  });

  it("is not redirected by the proxy when signed out", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const response = await updateSession(
      new NextRequest("http://localhost/api/bridge/session"),
    );
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    vi.unstubAllEnvs();
  });
});
