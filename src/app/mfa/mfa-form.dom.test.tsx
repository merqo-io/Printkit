// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

type FormProps = {
  hasFactor: boolean;
  onEnrol: () => Promise<unknown>;
  onVerify: (code: string, context: { factorId?: string }) => unknown;
  mapError: (raw: string) => string;
};

const { mfa, replace, refresh, props } = vi.hoisted(() => ({
  mfa: {
    unenroll: vi.fn(),
    enroll: vi.fn(),
    challengeAndVerify: vi.fn(),
  },
  replace: vi.fn(),
  refresh: vi.fn(),
  props: {} as { current?: unknown },
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { mfa } }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));
vi.mock("@merqo/ui", () => ({
  navigatingAway: vi.fn(),
  MfaForm: (p: FormProps) => {
    props.current = p;
    return null;
  },
}));

import { MfaForm } from "./mfa-form";

function mount(verifiedFactorId: string | null, stale: string[] = []) {
  render(
    <MfaForm verifiedFactorId={verifiedFactorId} staleFactorIds={stale} />,
  );
  return props.current as FormProps;
}

beforeEach(() => vi.clearAllMocks());

describe("MfaForm", () => {
  it("clears half-finished factors, then enrols", async () => {
    mfa.enroll.mockResolvedValue({
      data: { id: "f2", totp: { qr_code: "qr", secret: "s" } },
      error: null,
    });
    const form = mount(null, ["old"]);
    expect(form.hasFactor).toBe(false);
    expect(await form.onEnrol()).toEqual({
      qr: "qr",
      secret: "s",
      factorId: "f2",
    });
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "old" });
  });

  it("explains a failed setup", async () => {
    mfa.enroll.mockResolvedValueOnce({ data: null, error: {} });
    mfa.enroll.mockRejectedValueOnce(new Error("offline"));
    const form = mount(null);
    for (let attempt = 0; attempt < 2; attempt++) {
      expect(form.mapError((await form.onEnrol()) as string)).toBe(
        "Could not start setup. Try again.",
      );
    }
  });

  it("moves to /admin after a good code", async () => {
    mfa.challengeAndVerify.mockResolvedValue({ error: null });
    await mount("f1").onVerify("123456", {});
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({
      factorId: "f1",
      code: "123456",
    });
    expect(replace).toHaveBeenCalledWith("/admin");
  });

  it("stays put on a bad code, a thrown call or no factor", async () => {
    mfa.challengeAndVerify.mockResolvedValueOnce({ error: {} });
    mfa.challengeAndVerify.mockRejectedValueOnce(new Error("offline"));
    const form = mount("f1");
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = (await form.onVerify("000000", {})) as string;
      expect(form.mapError(raw)).toMatch(/did not work/);
    }
    const none = (await mount(null).onVerify("000000", {})) as string;
    expect(form.mapError(none)).toMatch(/6-digit/);
    expect(form.mapError("anything else")).toMatch(/did not work/);
    expect(replace).not.toHaveBeenCalled();
  });
});
