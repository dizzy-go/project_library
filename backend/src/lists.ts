import { z } from "zod";
import { pool, today, check, str } from "./db.js";
import { page, paginate } from "./reports.js";
import { userFields } from "./users.js";
import { stringify } from "csv-stringify/sync";
const registry = `select l.*,r.fio,r.group_name,b.title,b.author,b.udk,greatest(0,coalesce(l.return_date::date,$1::date)-l.due_date::date) days_overdue from loan l join reader r using(reader_id) join book b using(book_code)`;
const sources = {
  books: [
    "select b.*,l.reader_id,l.loan_id,r.fio from book b left join loan l on l.book_code=b.book_code and l.return_date is null left join reader r using(reader_id)",
    "book_code title author udk status",
  ],
  readers: [
    "select r.*,count(l.loan_id)::int active_count,count(*) filter(where l.status='overdue')::int overdue_count from reader r left join loan l on l.reader_id=r.reader_id and l.return_date is null group by r.reader_id",
    "reader_id fio group_name status",
  ],
  loans: [
    registry,
    "loan_id external_loan_id reader_id book_code status issue_date due_date days_overdue",
  ],
  users: [
    "select " + userFields + " from app_user",
    "user_id login full_name role",
  ],
  audit: ["select * from audit", "id at user_id action result object"],
  errors: [
    "select e.*,b.file_name from import_error e join import_batch b using(batch_id) where batch_id=$1",
    "line field id",
  ],
};
export async function list(
  key: keyof typeof sources,
  input: unknown,
  head: boolean,
  batch?: number,
) {
  const [sql, allowed] = sources[key],
    fields = allowed.split(" ");
  const filters = Object.fromEntries(fields.map((f) => [f, str().optional()]));
  const q: any = z
    .object({
      ...filters,
      ...page,
      q: str().optional(),
      sort: str().default(fields[0]),
    })
    .strict()
    .parse(input);
  check(fields.includes(q.sort), "SORT", "Неизвестное поле сортировки", 422);
  if (q.format === "csv")
    check(
      key === "errors" || head,
      "FORBIDDEN",
      "Экспорт выборки недоступен",
      403,
    );
  const values: any[] = key === "loans" ? [today()] : batch ? [batch] : [];
  const where: string[] = [];
  // Детерминированный поиск по кириллице также в кластере с locale C.
  const fold = (f: string) =>
    "translate(lower(" +
    f +
    "::text),'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ','абвгдеёжзийклмнопрстуфхцчшщъыьэюя')";
  if (q.q) {
    const n = values.push(q.q.toLowerCase());
    where.push(
      "(" +
        fields.map((f) => "strpos(" + fold(f) + ",$" + n + ")>0").join(" or ") +
        ")",
    );
  }
  for (const f of fields)
    if (q[f]) {
      const n = values.push(q[f].toLowerCase());
      where.push(
        ["title", "author", "fio", "full_name"].includes(f)
          ? "strpos(" + fold(f) + ",$" + n + ")>0"
          : fold(f) + "=$" + n,
      );
    }
  const rows = (
    await pool.query(
      "select * from (" +
        sql +
        ") t " +
        (where.length ? "where " + where.join(" and ") : "") +
        " order by " +
        q.sort +
        " " +
        q.order +
        "," +
        fields[0],
      values,
    )
  ).rows;
  if (q.format === "csv")
    return stringify(rows, {
      delimiter: ";",
      header: true,
      columns: rows.length
        ? Object.keys(rows[0])
        : key === "errors"
          ? ["batch_id", "id", "line", "field", "reason", "hint", "file_name"]
          : fields,
    });
  return paginate(rows, q);
}
export async function card(book: boolean, id: string) {
  const [table, pk] = book ? ["book", "book_code"] : ["reader", "reader_id"];
  const item = (
    await pool.query("select * from " + table + " where " + pk + "=$1", [id])
  ).rows[0];
  check(item, "NOT_FOUND", "Запись не найдена", 404);
  const history = (
    await pool.query(
      registry + " where l." + pk + "=$2 order by issue_date desc,loan_id desc",
      [today(), id],
    )
  ).rows;
  const active = history.filter((x) => !x.return_date),
    days = history.map((x) => x.days_overdue).filter(Boolean);
  return book
    ? { ...item, current: active[0] ?? null, history }
    : {
        ...item,
        active,
        history,
        active_count: active.length,
        overdue_count: days.length,
        total_days: days.reduce((a, b) => a + b, 0),
        max_days: Math.max(0, ...days),
      };
}
