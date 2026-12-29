import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// The chain test needs a running local Supabase, which the `pnpm test` job does
// not have, so it has its own config and folder (chain/README.md).
export default defineConfig({
  envDir: false,
  resolve: {
    alias: { "@": path.resolve(rootDir, "src") },
  },
  test: {
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 60_000,
    server: { deps: { inline: [/@merqo\/ui/] } },
    setupFiles: ["./chain/require-local-stack.ts"],
    include: ["chain/**/*.test.ts"],
  },
});
