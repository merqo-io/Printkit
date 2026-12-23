import { describe, it, expect, vi } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => Promise.resolve({ auth: { getUser } }),
}));

import { GET } from "./route";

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
});
