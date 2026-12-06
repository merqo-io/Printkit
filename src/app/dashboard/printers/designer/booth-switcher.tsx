"use client";

import { useRouter } from "next/navigation";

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
      onChange={(event) =>
        router.push(
          `/dashboard/printers/designer?location=${encodeURIComponent(event.target.value)}`,
        )
      }
      className="border-input bg-background max-w-48 truncate rounded-md border px-2 py-1.5 text-sm font-medium pointer-coarse:min-h-11"
    >
      {booths.map((booth) => (
        <option key={booth.id} value={booth.id}>
          {booth.label}
        </option>
      ))}
    </select>
  );
}
