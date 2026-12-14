import { z } from "zod";
import { pool, today, date, str, check } from "./db.js";
import { stringify } from "csv-stringify/sync";
export const page = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  order: z.enum(["asc", "desc"]).default("asc"),
  format: z.enum(["csv", "json"]).default("json"),
};
export function paginate(rows: any[], q: { page: number; limit: number }) {
  return {
    items: rows.slice((q.page - 1) * q.limit, q.page * q.limit),
    page: q.page,
    limit: q.limit,
    total: rows.length,
  };
}
const days = z.coerce.number().int().nonnegative();
export async function report(query: unknown, kpi: boolean, head: boolean) {
  const q = z
    .object({
      ...page,
      sort: z.literal("days_overdue").optional(),
      order: z.enum(["asc", "desc"]).default("desc"),
      as_of: date.default(today()),
      from: date.optional(),
      to: date.optional(),
      group: str().optional(),
      author: str().optional(),
      udk: str(32).optional(),
      mode: z.enum(["all", "active"]).default("all"),
      min_days: days.default(1),
      max_days: days.optional(),
    })
    .strict()
    .parse(query);
  check(
    head || (!kpi && !q.from && !q.to && q.as_of === today()),
    "FORBIDDEN",
    "Требуются права заведующего",
    403,
  );
  check(
    (!q.from || !q.to || q.from <= q.to) &&
      q.min_days <= (q.max_days ?? Infinity),
    "RANGE",
    "Неверные границы",
    422,
  );
  const rows = (
    await pool.query(
      `with snapshot as (
select reader_id,fio,group_name "group",book_code,title,issue_date,due_date,case when return_date::date<=$1 then return_date end return_date,author,work_id,external_loan_id
from loan join reader using(reader_id) join (select *,min(book_code) over(partition by title,author) work_id from book) b using(book_code)
where issue_date::date<=$1 and ($2::date is null or issue_date::date>=$2) and ($3::date is null or issue_date::date<=$3)
and ($4::text is null or group_name=$4) and ($5::text is null or author=$5) and ($6::text is null or udk=$6))
select *,greatest(0,coalesce(return_date::date,$1::date)-due_date::date) days_overdue from snapshot order by days_overdue ${q.order},reader_id,book_code,external_loan_id`,
      [q.as_of, q.from, q.to, q.group, q.author, q.udk],
    )
  ).rows;
  const selected = (x: any) =>
    x.days_overdue > 0 &&
    x.days_overdue >= q.min_days &&
    x.days_overdue <= (q.max_days ?? Infinity) &&
    (q.mode === "all" || !x.return_date);
  const details = rows.filter(selected);
  function metrics(list: any[]) {
    const open = list.filter((r) => !r.return_date),
      late = open.filter((r) => r.days_overdue > 0).length;
    const d = list.filter(selected).map((r) => r.days_overdue),
      n = d.length,
      sum = d.reduce((a, b) => a + b, 0);
    return {
      active: open.length,
      active_overdue: late,
      share: open.length
        ? Math.round((late * 10000) / open.length) / 100
        : null,
      count: n,
      total_days: sum,
      average: n ? Math.round((sum * 100) / n) / 100 : null,
      median: n
        ? (d[Math.floor(n / 2)] + d[Math.floor((n - 1) / 2)]) / 2
        : null,
    };
  }
  const summary = metrics(rows);
  if (!kpi) {
    const items = details.map(
      ({ author, work_id, external_loan_id, ...r }) => r,
    );
    if (q.format === "csv")
      return stringify(items, {
        header: true,
        delimiter: ";",
        columns:
          "reader_id,fio,group,book_code,title,issue_date,due_date,return_date,days_overdue".split(
            ",",
          ),
      });
    return {
      ...paginate(items, q),
      as_of: q.as_of,
      total_days: summary.total_days,
    };
  }
  function top(books: boolean) {
    const m = new Map<string, any>();
    for (const r of details) {
      const item = books
        ? { title: r.title, author: r.author }
        : { reader_id: r.reader_id, fio: r.fio };
      const key = JSON.stringify(item);
      const v = m.get(key) ?? {
        ...item,
        total_days: 0,
        tie: books ? r.work_id : r.reader_id,
      };

      v.total_days += r.days_overdue;
      m.set(key, v);
    }
    return [...m.values()]
      .sort((a, b) => b.total_days - a.total_days || a.tie.localeCompare(b.tie))
      .slice(0, 5)
      .map(({ tie, ...r }) => r);
  }
  const groups = [...new Set(rows.map((r) => r.group))].sort().map((group) => ({
    group,
    ...metrics(rows.filter((r) => r.group === group)),
  }));
  const top_readers = top(false),
    top_books = top(true);
  if (q.format === "csv")
    return stringify(
      [
        { section: "total", ...summary },
        ...groups.map((r) => ({ section: "group", ...r })),
        ...top_readers.map((r) => ({ section: "reader", ...r })),
        ...top_books.map((r) => ({ section: "book", ...r })),
      ],
      {
        header: true,
        delimiter: ";",
        columns: [
          "section",
          "group",
          "reader_id",
          "fio",
          "title",
          "author",
          ...Object.keys(summary),
        ],
      },
    );
  return { as_of: q.as_of, ...summary, groups, top_readers, top_books };
}
