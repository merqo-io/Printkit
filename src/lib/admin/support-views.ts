export const SUPPORT_VIEWS = [
  "failed",
  "stuck",
  "unrouted",
  "offline",
] as const;

export type SupportView = (typeof SUPPORT_VIEWS)[number];

export const supportView = (value: unknown): SupportView =>
  SUPPORT_VIEWS.find((view) => view === value) ?? "failed";

export function supportHref(
  view: SupportView,
  { vendor, page = 1 }: { vendor?: string; page?: number } = {},
) {
  const params = new URLSearchParams({ view });
  if (vendor) params.set("vendor", vendor);
  if (page > 1) params.set("page", String(page));
  return `/admin/support?${params}`;
}
