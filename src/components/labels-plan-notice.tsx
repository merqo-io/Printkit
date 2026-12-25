import { AlertDescription } from "@merqo/ui/primitives";
import { LabelsUpgradeMessage } from "@/components/labels-upgrade-message";
import { WarningNotice } from "@/components/warning-notice";
import { merqoUpgradeUrl } from "@/lib/upgrade-url";
import {
  LABELS_UPGRADE_MESSAGE,
  vendorHasLabelAccess,
} from "@/lib/vendor-entitlement";

/**
 * Tells a vendor before the first print that labels are blocked. It only warns,
 * and a failed lookup shows nothing rather than telling a paying vendor to
 * upgrade. Pages call it inside their `Promise.all` so the lookup runs beside
 * their other reads.
 */
export async function LabelsPlanNotice({ vendorId }: { vendorId: string }) {
  if ((await vendorHasLabelAccess(vendorId)) !== false) return null;

  return (
    <WarningNotice>
      <AlertDescription>
        <p>
          <LabelsUpgradeMessage
            message={LABELS_UPGRADE_MESSAGE}
            upgradeUrl={merqoUpgradeUrl()}
          />
        </p>
      </AlertDescription>
    </WarningNotice>
  );
}
