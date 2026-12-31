import next from "eslint-config-next";
import {
  default as sonarjs,
  default as tcSonarjs,
} from "eslint-plugin-sonarjs";
import {
  merqoAdminAccess,
  merqoEslintPreset,
  merqoNoLocalCopies,
} from "@merqo/ui/eslint";

const tsPlugin = next.find((c) => c.plugins?.["@typescript-eslint"]).plugins[
  "@typescript-eslint"
];

const eslintConfig = [
  ...next,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "sonarjs/no-unused-vars": "off",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "supabase/**",
      "coverage/**",
      "test-results/**",
      "playwright-report/**",
      ".stryker-tmp/**",
      "reports/**",
      // Nested git worktrees (.claude/worktrees/<name>/) are separate
      // checkouts with their own node_modules/.next/etc — the globs above
      // are root-anchored (gitignore semantics) and don't reach into them.
      "**/.claude/worktrees/**",
      // Harness hooks and their base snapshot are not app code.
      ".claude/**",
    ],
  },
  sonarjs.configs.recommended,
  {
    // Generated shadcn primitives: not this repo's code to restructure.
    files: ["src/components/ui/**"],
    rules: { "sonarjs/prefer-read-only-props": "off" },
  },
  ...merqoEslintPreset({
    sonarjsPlugin: sonarjs.configs.recommended.plugins.sonarjs,
    tsPlugin,
  }),
  // Supabase, rate-limit, kit-auth, kit-callback and legal-gate wrap the
  // shared piece with printkit's schema, tables and env. brand-icon keeps the
  // magenta registration dot.
  ...merqoNoLocalCopies({
    allow: [
      "supabase-client",
      "supabase-server",
      "supabase-middleware",
      "rate-limit",
      "kit-auth",
      "kit-callback",
      "legal-gate",
      "brand-icon",
      // Renders inside the dashboard layout; the shared page is full-screen.
      "src/app/dashboard/error",
    ],
  }),
  // Every /admin page, layout and server action checks access before anything
  // else. adminMetadata checks membership but not aal2, so it is not a runner:
  // each generateMetadata that relies on it disables the rule with that reason.
  ...merqoAdminAccess({ runners: ["runAdminAction"] }),
  {
    // The service client bypasses RLS: keep it in lib helpers and bearer-gated
    // route handlers. A Server Action that needs it states why on the import.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/**", "src/app/api/**", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/server",
              importNames: ["createServiceClient"],
              message:
                "Service-role client bypasses RLS. Use it only in src/lib or src/app/api, or justify with an eslint-disable description.",
            },
          ],
        },
      ],
    },
  },
];

const tcBase = eslintConfig;

const tcConfig = [
  {
    ignores: [
      "scripts/{check-comments,duplicate-tests-ts,check-route-logging}.mjs",
    ],
  },
  ...[tcBase].flat(),
  { ignores: ["coverage/**"] },
  {
    plugins: { sonarjs: tcSonarjs.configs.recommended.plugins.sonarjs },
    rules: { "sonarjs/cognitive-complexity": ["error", 15] },
  },
];

export default tcConfig;
