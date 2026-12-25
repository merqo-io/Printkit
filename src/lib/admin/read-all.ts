// Below PostgREST's 1000-row cap, so a short page always means the last one.
export const KEYSET_PAGE = 500;

// Sorts before every id.
const FIRST = "00000000-0000-0000-0000-000000000000";

type Page<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
}>;

/**
 * Every row of a query, by keyset on a unique id column. `page` returns the
 * rows whose key is greater than `after`, ordered by that key and limited to
 * `KEYSET_PAGE`. Throws rather than hand back part of the list.
 */
export async function readAll<K extends string, T extends Record<K, string>>(
  key: K,
  page: (after: string) => Page<T>,
): Promise<T[]> {
  const rows: T[] = [];
  let after = FIRST;
  for (;;) {
    const { data, error } = await page(after);
    if (error || !data) {
      throw new Error(error?.message ?? "no rows returned");
    }
    rows.push(...data);
    if (data.length < KEYSET_PAGE) return rows;
    after = data[data.length - 1][key];
  }
}
