import { z } from "zod";

const KEY = "printkit.virtual-printer";

const storedSchema = z.object({
  token: z.string().min(1),
  locationId: z.string().min(1),
});

export type StoredSession = z.infer<typeof storedSchema>;

/** Survives a reload but not a closed tab, so a stale token cannot linger. */
export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = storedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Storage can be blocked; the printer then simply will not survive a reload.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
