/**
 * Plain-language text for print_jobs.failure_reason. Vendors never see the
 * raw code; an unknown or missing reason still gets a sentence that says what
 * to do next.
 */
type FailureCopy = { label: string; testPrint: string };

/** Test prints have no Reprint button, so their sentences point elsewhere. */
const FAILURE_COPY: Record<string, FailureCopy> = {
  expired: {
    label:
      "The printer did not pick this label up within 30 minutes. Check it is on and online, then press Reprint.",
    testPrint:
      "The printer did not pick this label up within 30 minutes. Check it is on and online. Send another test from Printers.",
  },
  printer_offline: {
    label:
      "The printer was offline. Switch it on, check its Wi-Fi or Bluetooth, then press Reprint.",
    testPrint:
      "The printer was offline. Switch it on and check its Wi-Fi or Bluetooth. Send another test from Printers.",
  },
  driver_error: {
    label:
      "The printer could not take this label. Check the paper and the lid, then press Reprint.",
    testPrint:
      "The printer could not take this label. Check the paper and the lid. Send another test from Printers.",
  },
  // A timed-out job lands here too, so the label may well have printed.
  device_reported_error: {
    label:
      "The printer did not confirm this label. It may have printed. Check the printer, then press Reprint if the label is missing.",
    testPrint:
      "The printer did not confirm this label. It may have printed. Check the printer. Send another test from Printers.",
  },
  cancelled: {
    label: "You cancelled this label. Press Reprint if you still need it.",
    testPrint: "You cancelled this label. Send another test from Printers.",
  },
  unrouted: {
    label:
      "No booth matched this order, so it was never sent to a printer. Choose a booth on a waiting job and later orders from this booth will go there automatically.",
    testPrint:
      "No booth matched this label, so it was never sent to a printer. Send another test from Printers.",
  },
};

const FAILURE_FALLBACK: FailureCopy = {
  label: "This label did not print. Check the printer, then press Reprint.",
  testPrint:
    "This label did not print. Check the printer. Send another test from Printers.",
};

export function failureReasonText(
  reason: string | null,
  testPrint = false,
): string {
  const copy =
    reason !== null && Object.hasOwn(FAILURE_COPY, reason)
      ? FAILURE_COPY[reason]
      : FAILURE_FALLBACK;
  return testPrint ? copy.testPrint : copy.label;
}
