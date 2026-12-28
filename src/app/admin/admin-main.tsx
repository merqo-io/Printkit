import type { ReactNode } from "react";

// The layout the package's admin templates give their own <main>, for the pages
// that are not built from a template.
export function AdminMain({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <main className={`mx-auto w-full max-w-screen-2xl px-5 py-7 ${className}`}>
      {children}
    </main>
  );
}
