// An in-memory stand-in for the service client that really applies the filters,
// so a test can show which rows a query reaches.
export type Row = Record<string, unknown>;
type Failure = { message: string };

export function fakeDb(
  tables: Record<string, Row[]>,
  failures: Record<string, Failure> = {},
) {
  const log: string[] = [];

  const read = (row: Row, column: string) =>
    column
      .split(".")
      .reduce<unknown>((value, key) => (value as Row | null)?.[key], row) as
      string | null;

  function from(table: string) {
    const filters: ((row: Row) => boolean)[] = [];
    let op = "select";
    let values: Row = {};
    let head = false;
    let one = false;

    function run() {
      log.push(`${table}.${op}`);
      const error = failures[`${table}.${op}`];
      if (error) return { data: null, count: null, error };
      const rows = (tables[table] ??= []);
      if (op === "insert") {
        rows.push(values);
        return { data: null, count: null, error: null };
      }
      const hits = rows.filter((row) => filters.every((keep) => keep(row)));
      if (op === "update") hits.forEach((row) => Object.assign(row, values));
      if (op === "delete") {
        tables[table] = rows.filter((row) => !hits.includes(row));
      }
      const found = one ? (hits[0] ?? null) : hits;
      return {
        data: head ? null : found,
        count: hits.length,
        error: null,
      };
    }

    const where = (keep: (row: Row) => boolean) => {
      filters.push(keep);
      return query;
    };
    const query = {
      select: (_columns?: string, options?: { head?: boolean }) => {
        head = Boolean(options?.head);
        return query;
      },
      insert: (row: Row) => ((op = "insert"), (values = row), query),
      update: (row: Row) => ((op = "update"), (values = row), query),
      delete: () => ((op = "delete"), query),
      eq: (c: string, v: unknown) => where((row) => read(row, c) === v),
      neq: (c: string, v: unknown) => where((row) => read(row, c) !== v),
      is: (c: string, v: unknown) => where((row) => read(row, c) === v),
      in: (c: string, v: unknown[]) => where((row) => v.includes(read(row, c))),
      gte: (c: string, v: string) => where((row) => (read(row, c) ?? "") >= v),
      lt: (c: string, v: string) => where((row) => (read(row, c) ?? "~") < v),
      not: () => query,
      or: () => query,
      order: () => query,
      limit: () => query,
      range: () => query,
      maybeSingle: () => ((one = true), query),
      then: (ok: (value: ReturnType<typeof run>) => unknown) =>
        Promise.resolve(run()).then(ok),
    };
    return query;
  }

  return { client: { from }, tables, log };
}
