import { describe, it, expect, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Fraunces: () => ({ variable: "--font-fraunces" }),
  Inter: () => ({ variable: "--font-inter" }),
  JetBrains_Mono: () => ({ variable: "--font-jetbrains-mono" }),
}));

const { metadata } = await import("./layout");

describe("root layout metadata", () => {
  it("titles every page through a PrintKit template", () => {
    expect(metadata.title).toEqual({
      default: "PrintKit",
      template: "PrintKit | %s",
    });
  });

  it("keeps the whole site out of search indexes", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("describes PrintKit as the print companion for QKit booths", () => {
    expect(metadata.description).toMatch(/for QKit booths/);
  });
});
