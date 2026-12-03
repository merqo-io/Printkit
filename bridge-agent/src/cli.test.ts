import { describe, it, expect, vi, afterEach } from "vitest";

describe("printkit-bridge usage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("names the product as PrintKit in the pair help line", async () => {
    const lines: string[] = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    const argv = process.argv;
    process.argv = ["node", "printkit-bridge"];
    try {
      await import("./cli");
      await vi.waitFor(() => {
        expect(lines.join("")).toContain("printkit-bridge <command>");
      });
    } finally {
      process.argv = argv;
    }
    expect(lines.join("")).toContain(
      "Pair this device with a printer in PrintKit",
    );
  });
});
