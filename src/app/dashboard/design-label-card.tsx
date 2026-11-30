import Link from "next/link";
import { Button } from "@merqo/ui/primitives";
import { Panel } from "@/components/panel";

/** Next step once a booth has a printer but no label design yet. */
export function DesignLabelCard({ locationId }: { locationId: string }) {
  return (
    <Panel as="section" aria-labelledby="design-label-heading">
      <h2 id="design-label-heading" className="text-base font-semibold">
        Design your label
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">
        Choose what goes on each sticker, like your logo and the order details,
        and see a preview before anything prints.
      </p>
      <Button asChild className="mt-4">
        <Link
          href={`/dashboard/printers/designer?location=${encodeURIComponent(locationId)}`}
        >
          Design your label
        </Link>
      </Button>
    </Panel>
  );
}
