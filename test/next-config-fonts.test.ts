import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";

describe("next.config font tracing", () => {
  it.each(["/api/**/*", "/dashboard/**/*"])(
    "ships the label fonts with %s, where labels are rendered",
    (route) => {
      expect(nextConfig.outputFileTracingIncludes?.[route]).toContain(
        "./src/assets/fonts/**",
      );
    },
  );
});
