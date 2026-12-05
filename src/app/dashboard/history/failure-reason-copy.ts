/**
 * Plain-language text for print_jobs.failure_reason. Vendors never see the
 * raw code; an unknown or missing reason still gets a sentence that says what
 * to do next.
 */
const FAILURE_COPY: Record<string, string> = {
  expired:
    "The printer did not pick this label up within 30 minutes. Check that it is switched on and online, then use Print again.",
  printer_offline:
    "The printer was offline. Switch it on, check its Wi-Fi or Bluetooth connection, then use Print again.",
  driver_error:
    "The printer could not take this label. Check the paper and the lid, then use Print again.",
  device_reported_error:
    "The printer reported a problem, such as no paper or an open lid. Fix it, then use Print again.",
  cancelled: "You cancelled this label. Print it again if you still need it.",
  unrouted:
    "No booth matched this order, so it was never sent to a printer. Choose a booth on a waiting job and later orders from this booth will go there automatically.",
};

const FAILURE_FALLBACK =
  "This label did not print. Check the printer, then print again.";

export function failureReasonText(reason: string | null): string {
  return reason !== null && Object.hasOwn(FAILURE_COPY, reason)
    ? FAILURE_COPY[reason]
    : FAILURE_FALLBACK;
}
