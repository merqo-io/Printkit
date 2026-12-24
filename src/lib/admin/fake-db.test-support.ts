// An in-memory stand-in for the service client that really applies the filters,
// so a test can show which rows a query reaches.
export type Row = Record<string, unknown>;
type Failure = { message: string; code?: string };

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
    let columns = "";
    let max = Infinity;
    const sorts: [string, number][] = [];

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
      const sorted = [...hits].sort((a, b) => {
        for (const [c, direction] of sorts) {
          const order = String(read(a, c)).localeCompare(String(read(b, c)));
          if (order) return order * direction;
        }
        return 0;
      });
      const page = sorted.slice(0, max);
      const found = one ? (page[0] ?? null) : page;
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
      select: (selected = "", options?: { head?: boolean }) => {
        columns = selected;
        head = Boolean(options?.head);
        return query;
      },
      insert: (row: Row) => ((op = "insert"), (values = row), query),
      update: (row: Row) => ((op = "update"), (values = row), query),
      delete: () => ((op = "delete"), query),
      eq: (c: string, v: unknown) => where((row) => read(row, c) === v),
      // Without !inner, PostgREST filters only the embed, not the parent rows.
      neq: (c: string, v: unknown) => {
        const [embed, column] = c.split(".");
        const inner = new RegExp(`${embed}(![a-z_]+)*!inner\\(`);
        if (column && !inner.test(columns)) return query;
        return where((row) => read(row, c) !== v);
      },
      is: (c: string, v: unknown) => where((row) => read(row, c) === v),
      in: (c: string, v: unknown[]) => where((row) => v.includes(read(row, c))),
      gte: (c: string, v: string) => where((row) => (read(row, c) ?? "") >= v),
      lt: (c: string, v: string) => where((row) => (read(row, c) ?? "~") < v),
      not: () => query,
      or: () => query,
      order: (c: string, options?: { ascending?: boolean }) => {
        sorts.push([c, options?.ascending === false ? -1 : 1]);
        return query;
      },
      limit: (n: number) => ((max = n), query),
      range: () => query,
      maybeSingle: () => ((one = true), query),
      then: (ok: (value: ReturnType<typeof run>) => unknown) =>
        Promise.resolve(run()).then(ok),
    };
    return query;
  }

  return { client: { from }, tables, log };
}
