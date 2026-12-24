"use client";

import { useRouter } from "next/navigation";
import { confirmLeave } from "./leave-confirm";

export type Booth = { id: string; label: string };

/** A compact picker instead of one button per booth, so many booths stay one line. */
export function BoothSwitcher({
  booths,
  currentId,
}: {
  booths: Booth[];
  currentId: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label="Booth"
      value={currentId}
      onChange={(event) => {
        if (!confirmLeave()) return;
        router.push(
          `/dashboard/printers/designer?location=${encodeURIComponent(event.target.value)}`,
        );
      }}
      className="border-input bg-background h-9 max-w-48 truncate rounded-md border px-2 text-sm font-medium pointer-coarse:min-h-11"
    >
      {booths.map((booth) => (
        <option key={booth.id} value={booth.id}>
          {booth.label}
        </option>
      ))}
    </select>
  );
}
