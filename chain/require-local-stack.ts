// Runs before any application module is imported: the test writes with the
// secret key, so it must never be able to reach a hosted project.
const REQUIRED = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(
    `The chain test needs a local Supabase. Missing: ${missing.join(", ")}. See chain/README.md.`,
  );
}

const { hostname } = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
if (!LOCAL_HOSTS.has(hostname)) {
  throw new Error(
    `The chain test only runs against localhost or 127.0.0.1, not ${hostname}.`,
  );
}
