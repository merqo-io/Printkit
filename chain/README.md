# Print chain test

One integration test of the whole path on a real local Supabase with every
migration applied: intake (`POST /api/v1/print-jobs`) -> claim -> label image ->
result -> kit callback. It calls the route handlers in process. Only Next's
`after()` and the outbound kit callback are faked. No printer is needed, so
Bluetooth is not covered.

`pnpm test` does not collect it (`vitest.chain.config.ts`).

## Run it

Needs Docker. From the repository root:

```bash
pnpm exec supabase start -x studio,mailpit,imgproxy,edge-runtime,logflare,vector,realtime,storage-api,postgres-meta,supavisor
eval "$(pnpm exec supabase status -o env | grep '^[A-Z_]*=')"
export NEXT_PUBLIC_SUPABASE_URL="$API_URL"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export SUPABASE_SECRET_KEY="$SECRET_KEY"
pnpm test:chain
pnpm exec supabase stop
```

| Variable                               | From `supabase status -o env` |
| -------------------------------------- | ----------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | `API_URL`                     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY`             |
| `SUPABASE_SECRET_KEY`                  | `SECRET_KEY`                  |

The run fails if a variable is missing, or if the URL is not `localhost` or
`127.0.0.1`: it writes with the secret key, so it never touches a hosted
project. It seeds its own rows under random ids and removes them, so it can be
run again on the same stack.

If another project already holds the default ports, copy `supabase/` to a
temporary folder, change `project_id` and the ports in its `config.toml`, and
pass `--workdir <folder>` to `start`, `status` and `stop`.
