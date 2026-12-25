import { DIFFERENT_PRINTER_ERROR } from "@/lib/printer-replace-copy";

// Shared by the actions and the provider, which tells a refusal to reconnect
// apart by its text. A "use server" file cannot export these.
export const OTHER_PRINTER_ERROR = DIFFERENT_PRINTER_ERROR;
export const NO_PRINTER_ERROR = "This booth has no Bluetooth printer set up.";
export const SIGNED_OUT_MESSAGE = "You are signed out, so nothing is printing.";
export const CHECK_FAILED_ERROR = "Could not check this booth. Try again.";

export const REFUSAL_MESSAGE = {
  refused:
    "This booth's printer was removed or changed, so this device disconnected.",
  "not-yours":
    "This booth belongs to a different account, so this device disconnected. Sign in with the account that owns it.",
} as const;
