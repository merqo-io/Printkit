import type { ReactNode } from "react";
import { Button } from "@merqo/ui/primitives";
import { signOutAction } from "@/app/actions/auth";
import { requireAdmin } from "@/lib/admin/access";
import { AdminFrame } from "./admin-frame";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAdmin();

  return (
    <AdminFrame
      actions={
        <form action={signOutAction}>
          <Button type="submit" variant="outline" className="min-h-11">
            Sign out
          </Button>
        </form>
      }
    >
      {children}
    </AdminFrame>
  );
}
