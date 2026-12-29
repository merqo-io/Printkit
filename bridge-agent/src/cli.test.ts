import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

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

describe("printkit-bridge and a running service", () => {
  const argv = process.argv;
  let lines: string[] = [];

  async function runCli(args: string[]) {
    lines = [];
    vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    process.argv = ["node", "printkit-bridge", ...args];
    await import("./cli");
  }

  const config = {
    baseUrl: "https://printkit.test",
    token: "t".repeat(43),
    printer: { name: "B1-H123", model: "B1" },
  };

  beforeEach(() => {
    vi.doMock("./config.js", () => ({
      readConfig: async () => config,
      writeConfig: async () => undefined,
      configPath: () => "config.json",
    }));
  });

  afterEach(() => {
    process.argv = argv;
    vi.doUnmock("./config.js");
    vi.doUnmock("./loop.js");
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("says to restart it after choosing a printer", async () => {
    await runCli(["use", "B1-H999"]);

    await vi.waitFor(() => {
      expect(lines.join("")).toContain("sudo systemctl restart");
    });
  });

  it("says to restart it after pairing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ token: config.token }),
    );

    await runCli(["pair", "ABCD-2345"]);

    await vi.waitFor(() => {
      expect(lines.join("")).toContain("sudo systemctl restart");
    });
  });

  it.each(["SIGTERM", "SIGINT"])(
    "asks the loop to stop on %s, then exits 0",
    async (name) => {
      const handlers = new Map<string | symbol, () => void>();
      vi.spyOn(process, "once").mockImplementation((event, handler) => {
        handlers.set(event, handler as () => void);
        return process;
      });
      vi.doMock("./loop.js", () => ({
        runLoop: async (deps: { stop: AbortSignal }) => {
          handlers.get(name)?.();
          return deps.stop.aborted ? "stopped" : "unpaired";
        },
      }));
      const exit = vi
        .spyOn(process, "exit")
        .mockImplementation((() => undefined) as never);

      await runCli(["run"]);

      await vi.waitFor(() => {
        expect(exit).toHaveBeenCalledWith(0);
      });
    },
  );

  it("exits with the code systemd does not restart once unpaired", async () => {
    vi.doMock("./loop.js", () => ({ runLoop: async () => "unpaired" }));
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);

    await runCli(["run"]);

    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(78);
    });
  });
});
