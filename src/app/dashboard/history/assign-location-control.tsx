"use client";

import { useId, useState } from "react";
import { useAsyncAction } from "@merqo/ui";
import { toast } from "sonner";
import { Button } from "@merqo/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@merqo/ui/primitives";
import { assignPrintLocation } from "./actions";

/**
 * Inline control for giving a job that has no booth a booth. One click when
 * there's a single active location; a select-and-confirm when there are
 * several. Renders nothing when the vendor has no active locations at all.
 */
export function AssignLocationControl({
  jobId,
  locations,
}: {
  jobId: string;
  locations: { id: string; label: string }[];
}) {
  const { pending, run } = useAsyncAction((fn: () => Promise<void>) => fn());
  const [selected, setSelected] = useState("");
  const selectId = useId();

  const assign = (locationId: string) =>
    run(async () => {
      const result = await assignPrintLocation(jobId, locationId);
      if (result.ok) {
        toast.success(
          "Booth assigned. The label is being sent to that booth's printer.",
        );
      } else toast.error(result.error);
    }).catch(() =>
      toast.error("Could not assign the booth. Please try again."),
    );

  if (locations.length === 0) return null;

  if (locations.length === 1) {
    const [only] = locations;
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => assign(only.id)}
      >
        {pending ? "Assigning…" : `Assign to ${only.label}`}
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={selectId} className="sr-only">
        Booth for this label
      </label>
      <Select value={selected} onValueChange={setSelected}>
        <SelectTrigger size="sm" className="w-36" id={selectId}>
          <SelectValue placeholder="Choose a booth" />
        </SelectTrigger>
        <SelectContent>
          {locations.map((loc) => (
            <SelectItem key={loc.id} value={loc.id}>
              {loc.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        size="sm"
        variant="outline"
        disabled={pending || !selected}
        onClick={() => assign(selected)}
      >
        {pending ? "Assigning…" : "Assign"}
      </Button>
    </div>
  );
}
