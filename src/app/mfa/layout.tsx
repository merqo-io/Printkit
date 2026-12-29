import type { ReactNode } from "react";
import { requireAdminMember } from "@/lib/admin/access";

// Gates above loading.tsx, so a non-admin gets a real 404 status rather than a
// streamed skeleton with 200.
export default async function MfaLayout({ children }: { children: ReactNode }) {
  await requireAdminMember();
  return children;
}
