import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { merqoBaseUrl } from "@merqo/ui/kit-api";
import { Button } from "@merqo/ui/primitives";
import { signOutAction } from "@/app/actions/auth";
import { requireAdmin } from "@/lib/admin/access";
import { AdminFrame } from "./admin-frame";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user } = await requireAdmin();

  return (
    <AdminFrame
      hubHref={`${merqoBaseUrl()}/admin`}
      account={
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-muted-foreground max-w-44 truncate text-sm">
            {user.email}
          </span>
          <form action={signOutAction}>
            <Button
              type="submit"
              variant="ghost"
              aria-label="Sign out"
              className="text-muted-foreground h-11 min-w-11"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </form>
        </div>
      }
    >
      {children}
    </AdminFrame>
  );
}
