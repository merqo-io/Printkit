// An in-memory stand-in for the service client that really applies the filters,
// so a test can show which rows a query reaches.
export type Row = Record<string, unknown>;
type Failure = { message: string; code?: string };

const read = (row: Row, column: string) =>
  column
    .split(/->>|\./)
    .reduce<unknown>((value, key) => (value as Row | null)?.[key], row) as
    string | null;

// `alias:column->key` in a select adds the value under the alias with its JSON
// type; `->>` adds it as text.
function project(rows: Row[], columns: string) {
  for (const item of columns.split(",")) {
    const [alias, path = ""] = item.trim().split(":");
    const [column, key] = path.split(/->>?/);
    if (!key) continue;
    for (const row of rows) {
      const value = (row[column] as Row | null | undefined)?.[key] ?? null;
      const text = path.includes("->>") && value !== null;
      row[alias] = text ? String(value) : value;
    }
  }
}

// The `or()` grammar of PostgREST, as far as the app uses it. Anything else
// throws, so a mistyped filter cannot pass for a match.
function split(list: string) {
  const terms: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (list[i] === "," && depth === 0) {
      terms.push(list.slice(start, i));
      start = i + 1;
    }
  }
  return [...terms, list.slice(start)];
}

const OPERATORS: Record<string, (value: string, raw: string) => boolean> = {
  eq: (value, raw) => value === raw,
  neq: (value, raw) => value !== raw,
  lt: (value, raw) => value < raw,
  in: (value, raw) =>
    split(raw.slice(1, -1))
      .map((item) => item.replace(/^"(.*)"$/, "$1"))
      .includes(value),
};

function matcher(term: string): (row: Row) => boolean {
  const group = /^(and|or)\((.*)\)$/.exec(term);
  if (group) {
    const parts = split(group[2]).map(matcher);
    return group[1] === "and"
      ? (row) => parts.every((keep) => keep(row))
      : (row) => parts.some((keep) => keep(row));
  }
  const leaf = /^([^.()]+)\.(not\.)?(eq|neq|lt|is|in)\.(.*)$/.exec(term);
  if (!leaf) throw new Error(`fake db cannot read the filter ${term}`);
  const [, column, not, op, raw] = leaf;
  if (op === "is" && raw !== "null") throw new Error(`fake db: is.${raw}`);
  return (row) => {
    const value = read(row, column) ?? null;
    if (op === "is") return (value === null) !== Boolean(not);
    // As in SQL, a comparison with null is never true, negated or not.
    if (value === null) return false;
    return OPERATORS[op](String(value), raw) !== Boolean(not);
  };
}

export function fakeDb(
  tables: Record<string, Row[]>,
  failures: Record<string, Failure> = {},
) {
  const log: string[] = [];
  const selects: string[] = [];
  const ors: string[] = [];

  function from(table: string) {
    const filters: ((row: Row) => boolean)[] = [];
    let op = "select";
    let values: Row = {};
    let head = false;
    let one = false;
    let columns = "";
    let max = Infinity;
    let start = 0;
    let ranged = false;
    const sorts: [string, number][] = [];

    function run() {
      log.push(`${table}.${op}`);
      const error = failures[`${table}.${op}`];
      if (error) return { data: null, count: null, error };
      const rows = (tables[table] ??= []);
      if (op === "insert") {
        // Hands back the new rows, with an id where the database would add one.
        const added = [values].flat().map((row) => {
          rows.push(row);
          row.id ??= `${table}-${rows.length}`;
          return row;
        });
        return { data: one ? added[0] : added, count: null, error: null };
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
      if (ranged && start > 0 && start >= hits.length) {
        const past = { message: "range not satisfiable", code: "PGRST103" };
        return { data: null, count: null, error: past };
      }
      // PostgREST hands back at most 1000 rows, whatever is asked for.
      const page = sorted.slice(start, start + Math.min(max, 1000));
      project(page, columns);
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
        selects.push(`${table}: ${selected}`);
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
      gt: (c: string, v: string) => where((row) => (read(row, c) ?? "") > v),
      lt: (c: string, v: string) => where((row) => (read(row, c) ?? "~") < v),
      not: (c: string, op: string, raw: unknown) =>
        where(matcher(`${c}.not.${op}.${raw}`)),
      or: (list: string) => {
        ors.push(list);
        return where(matcher(`or(${list})`));
      },
      order: (c: string, options?: { ascending?: boolean }) => {
        sorts.push([c, options?.ascending === false ? -1 : 1]);
        return query;
      },
      limit: (n: number) => ((max = n), query),
      range: (first: number, last: number) => {
        ranged = true;
        start = first;
        max = last - first + 1;
        return query;
      },
      maybeSingle: () => ((one = true), query),
      single: () => ((one = true), query),
      then: (ok: (value: ReturnType<typeof run>) => unknown) =>
        Promise.resolve(run()).then(ok),
    };
    return query;
  }

  return { client: { from }, tables, log, selects, ors };
}
