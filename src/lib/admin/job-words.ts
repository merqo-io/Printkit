export const STATUS_NAMES: Record<string, string> = {
  queued: "Waiting",
  sent: "Sent to printer",
  printed: "Printed",
  failed: "Failed",
};

// The dashboard's wording for these reasons tells the vendor what to press, so
// staff get only what happened.
const FAILURE_WORDS: Record<string, string> = {
  expired: "The printer did not pick this print job up within 30 minutes.",
  printer_offline: "The printer was offline.",
  driver_error: "The printer could not take this print job.",
  device_reported_error:
    "The printer did not confirm this print job. It may have printed.",
  cancelled: "Cancelled.",
  unrouted: "No booth matched this order.",
};

export const failureWords = (reason: string | null) =>
  FAILURE_WORDS[reason ?? ""] ?? "This print job did not print.";

const printJobs = (n: number) => `${n} print ${n === 1 ? "job" : "jobs"}`;

/** Why jobs need a look, by the Support view that lists them. */
export const ATTENTION_WORDS = {
  failed: (n: number) => `${printJobs(n)} failed in the last 24 hours`,
  stuck: (n: number) => `${printJobs(n)} stuck waiting to print right now`,
  unrouted: (n: number) =>
    `${printJobs(n)} waiting with no matching booth right now`,
};
