"use client";

import { useState } from "react";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { SearchField } from "@merqo/ui";
import { Button } from "@merqo/ui/primitives";

/**
 * The History search box. Submitting is a GET to the same page, so the search
 * lives in the URL; a new search or a cleared one starts at the newest page.
 */
export function HistorySearch({
  search,
  filterQuery,
  clearHref,
}: {
  search: string;
  filterQuery: Record<string, string>;
  clearHref: string;
}) {
  const router = useRouter();
  const [field, setField] = useState({
    search,
    value: search,
    cleared: false,
  });
  // The URL can change without a remount (back button, filter link). After the
  // vendor cleared the box, whatever they have typed since is kept.
  if (field.search !== search) {
    setField({
      search,
      value: field.cleared && !search ? field.value : search,
      cleared: false,
    });
  }

  const change = (value: string) => {
    const clears = value === "" && field.value !== "" && search !== "";
    setField({ search, value, cleared: field.cleared || clears });
    if (clears) router.push(clearHref);
  };

  return (
    <Form action="/dashboard/history" role="search" className="mb-4 flex gap-2">
      {Object.entries(filterQuery).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SearchField
        name="q"
        aria-label="Search labels"
        placeholder="Name or order number"
        maxLength={64}
        value={field.value}
        onValueChange={change}
        wrapperClassName="min-w-0 flex-1"
        className="min-h-11"
      />
      <Button type="submit" variant="outline" className="min-h-11 shrink-0">
        Search
      </Button>
    </Form>
  );
}
