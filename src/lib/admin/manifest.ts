import { defineAdmin, type AdminLegacyAction } from "@merqo/ui";

export const admin = defineAdmin({
  kit: "printkit",
  sections: [
    { id: "support", label: "Support", href: "/admin/support" },
    { id: "bench", label: "Bench booths", href: "/admin/bench" },
    {
      id: "virtual-printer",
      label: "Virtual printer",
      href: "/admin/virtual-printer",
    },
  ],
  capabilities: {
    "printkit.job.reprint": {
      label: "Reprint print job",
      risk: "high",
      strictAudit: true,
    },
    "printkit.job.cancel": {
      label: "Cancel print job",
      risk: "high",
      strictAudit: true,
    },
    "printkit.bench_booth.create": {
      label: "Create bench booth",
      risk: "low",
      strictAudit: true,
    },
    "printkit.bench_booth.rename": {
      label: "Rename bench booth",
      risk: "low",
      strictAudit: true,
    },
    "printkit.bench_booth.delete": {
      label: "Delete bench booth",
      risk: "medium",
      strictAudit: true,
    },
    "printkit.virtual_printer.start": {
      label: "Start virtual printer",
      risk: "low",
      strictAudit: true,
    },
    "printkit.test_print.send": {
      label: "Send test print",
      risk: "low",
      strictAudit: true,
    },
  },
});

/**
 * Names in the audit log that no staff capability covers: what vendors and
 * devices write, and the older names historical staff rows carry. Dropping one
 * hides it from the Activity filter.
 */
export const LEGACY_ACTIONS: AdminLegacyAction[] = [
  { name: "bench_booth_created", label: "Bench booth created" },
  { name: "bench_booth_renamed", label: "Bench booth renamed" },
  { name: "bench_booth_deleted", label: "Bench booth deleted" },
  { name: "virtual_printer_started", label: "Virtual printer started" },
  { name: "printer_paired", label: "Printer paired" },
  { name: "bridge_disconnected", label: "Bridge disconnected" },
  { name: "manual_reprint_triggered", label: "Manual reprint" },
  { name: "manual_reprint_all", label: "Reprint all failed" },
  { name: "printer_removed", label: "Printer removed" },
  { name: "test_print_sent", label: "Test print sent" },
  { name: "cloudprnt_mac_mismatch", label: "Printer MAC mismatch" },
];
