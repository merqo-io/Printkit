import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const getUser = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => Promise.resolve({ auth: { getUser } }),
}));
const checkLegalAcceptance = vi.fn();
vi.mock("@/lib/legal-gate", () => ({
  checkLegalAcceptance: (email: string) => checkLegalAcceptance(email),
  requireCurrentLegalAcceptance: vi.fn(),
}));

import { GET } from "./route";
import { updateSession } from "@/lib/supabase/middleware";

const URL_PLAIN = "http://localhost/api/bridge/session";
const plain = () => GET(new Request(URL_PLAIN));
const gated = () => GET(new Request(`${URL_PLAIN}?gate=1`));
const vendor = { id: "u1", email: "vendor@test.dev" };

describe("GET /api/bridge/session", () => {
  beforeEach(() => {
    getUser.mockReset();
    checkLegalAcceptance.mockReset().mockResolvedValue(true);
  });

  it.each([
    [{ id: "u1" }, null, 204],
    [null, null, 401],
    [null, { name: "AuthApiError", status: 403 }, 401],
    [null, { name: "AuthRetryableFetchError", status: 0 }, 503],
    [null, { name: "AuthApiError", status: 500 }, 503],
  ])("answers for user %o and error %o", async (user, error, status) => {
    getUser.mockResolvedValue({ data: { user }, error });
    expect((await plain()).status).toBe(status);
    expect((await gated()).status).toBe(status);
  });

  it("does not check terms on the plain probe", async () => {
    getUser.mockResolvedValue({ data: { user: vendor }, error: null });
    checkLegalAcceptance.mockResolvedValue(false);
    expect((await plain()).status).toBe(204);
    expect(checkLegalAcceptance).not.toHaveBeenCalled();
  });

  it("answers 204 on the gated probe when terms are current", async () => {
    getUser.mockResolvedValue({ data: { user: vendor }, error: null });
    expect((await gated()).status).toBe(204);
    expect(checkLegalAcceptance).toHaveBeenCalledWith(vendor.email);
  });

  it("answers 403 on the gated probe when terms are not current", async () => {
    getUser.mockResolvedValue({ data: { user: vendor }, error: null });
    checkLegalAcceptance.mockResolvedValue(false);
    expect((await gated()).status).toBe(403);
  });

  it("does not answer ok when the terms check throws", async () => {
    getUser.mockResolvedValue({ data: { user: vendor }, error: null });
    checkLegalAcceptance.mockRejectedValue(new Error("boom"));
    expect((await gated()).status).toBe(503);
  });

  it("lets a user with no email through, as the layout does", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect((await gated()).status).toBe(204);
    expect(checkLegalAcceptance).not.toHaveBeenCalled();
  });

  it("is not redirected by the proxy when signed out", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const response = await updateSession(new NextRequest(URL_PLAIN));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    vi.unstubAllEnvs();
  });
});
