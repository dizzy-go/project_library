import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  tx,
  today,
  book,
  reader,
  stamp,
  code,
  pool,
  audit,
  Problem,
} from "./db.js";
export const entities = z.enum(["books", "readers", "loans"]);
type Kind = z.infer<typeof entities>;
const columns = {
  books: "book_code,title,author,year,udk",
  readers: "reader_id,fio,group",
  loans: "loan_id,reader_id,book_code,issue_date,due_date,return_date",
};
const selects = {
  books: "select book_code,title,author,year,udk from book",
  readers: 'select reader_id,fio,group_name as "group" from reader',
  loans:
    "select external_loan_id loan_id,reader_id,book_code,issue_date,due_date,return_date from loan",
};
export async function exchange(k: Kind) {
  return stringify((await pool.query(selects[k] + " order by 1")).rows, {
    header: true,
    columns: columns[k].split(","),
  });
}
const loan = z.object({
  loan_id: code,
  reader_id: code,
  book_code: code,
  issue_date: stamp,
  due_date: stamp,
  return_date: stamp.nullable(),
});
export async function ingest(
  k: Kind,
  file: Buffer,
  user: number | null,
  preview = false,
  demo = false,
  filename?: string,
) {
  const fields = columns[k].split(","),
    name = filename ?? k + ".csv",
    now = today();
  if (file.length > 10 * 1024 * 1024)
    throw new Problem(413, "FILE_TOO_LARGE", "Лимит файла 10 МБ");
  let total = 0,
    line = 1;
  const errors: {
    line: number;
    field: string;
    reason: string;
    hint: string;
  }[] = [];
  const fail = (
    field: string,
    reason: string,
    hint = "Исправьте значение по описанию формата CSV",
  ) => errors.push({ line, field, reason, hint });
  async function save(
    c: import("pg").PoolClient,
    status: string,
    ok: number,
    skip: number,
  ) {
    const batch = (
      await c.query(
        "insert into import_batch(file_name,entity_type,uploaded_by,rows_total,rows_ok,rows_failed,rows_skipped,status,note) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *",
        [
          name,
          k,
          user,
          total,
          ok,
          status === "failed" ? total : errors.length,
          skip,
          status,
          demo && k === "books"
            ? "Демо 1С, год от 1000 до текущего, сохранены годы до 1900"
            : null,
        ],
      )
    ).rows[0];
    await c.query(
      "insert into import_error(batch_id,line,field,reason,hint) select $1,* from json_to_recordset($2) as e(line int,field text,reason text,hint text)",
      [batch.batch_id, JSON.stringify(errors)],
    );
    await audit(
      c,
      user,
      preview ? "preview" : "import",
      name + "/" + batch.batch_id,
      status,
    );
    return { ...batch, errors };
  }
  try {
    return await tx(user, "CSV " + name, async (c) => {
      await c.query("select pg_advisory_xact_lock(8082)");
      let lines: string[];
      try {
        lines = new TextDecoder("utf-8", { fatal: true })
          .decode(file)
          .split(/\r?\n/);
      } catch {
        fail("file", "Неверная кодировка", "Сохраните в UTF-8");
        return save(c, "failed", 0, 0);
      }
      if (lines.at(-1) === "") lines.pop();
      total = Math.max(0, lines.length - 1);
      const split = (s: string): string[] =>
        parse(s, { relax_column_count: true })[0] ?? [];
      let header: string[] = [];
      try {
        header = split(lines[0] || "");
      } catch {}
      if (JSON.stringify(header) !== JSON.stringify(fields) || !total) {
        fail("header", "Неверный заголовок или пустой файл", columns[k]);
        return save(c, "failed", 0, 0);
      }
      const existing = new Map(
        (await c.query(selects[k])).rows.map((r) => [r[fields[0]], r]),
      );
      const books = new Map(
        (await c.query("select book_code,status from book")).rows.map((r) => [
          r.book_code,
          r.status,
        ]),
      );
      const readers = new Map(
        (await c.query("select reader_id,status from reader")).rows.map((r) => [
          r.reader_id,
          r.status,
        ]),
      );
      const seen = new Set(),
        periods = new Map<string, any[]>();
      function add(r: any) {
        const a = periods.get(r.book_code) ?? [];
        a.push(r);
        periods.set(r.book_code, a);
      }
      if (k === "loans") existing.forEach(add);
      const openCounts = new Map<string, number>();
      const inc = (id: string) =>
        openCounts.set(id, (openCounts.get(id) ?? 0) + 1);
      if (k === "loans")
        existing.forEach((r) => {
          if (!r.return_date) inc(r.reader_id);
        });
      const limit = (
        await c.query("select max_active_loans from policy_setting for share")
      ).rows[0].max_active_loans;
      const valid: any[] = [];
      let skip = 0;
      const held = new Set<string>();
      if (k === "loans") {
        for (const h of (
          await c.query("select book_code,reader_id from live_hold")
        ).rows) {
          held.add(h.book_code);
          inc(h.reader_id);
        }
      }
      for (line = 2; line <= lines.length; line++) {
        let parts: string[];
        try {
          parts = split(lines[line - 1]);
        } catch {
          fail("csv", "Ошибка кавычек");
          continue;
        }
        if (parts.length !== fields.length) {
          fail("csv", "Неверное число колонок", columns[k]);
          continue;
        }
        const key = parts[0].trim();
        if (key && seen.has(key)) {
          fail(fields[0], "Дубликат в файле", "Оставьте одну строку");
          continue;
        }
        seen.add(key);
        const raw = Object.fromEntries(fields.map((f, i) => [f, parts[i]]));
        const parsed =
          k === "books"
            ? (demo
                ? book.extend({
                    year: z.number().int().min(1000).max(+now.slice(0, 4)),
                  })
                : book
              ).safeParse({
                ...raw,
                year: /^\d{4}$/.test(raw.year) ? +raw.year : NaN,
              })
            : k === "readers"
              ? reader.safeParse({ ...raw, group_name: raw.group })
              : loan.safeParse({
                  ...raw,
                  return_date: raw.return_date || null,
                });
        if (!parsed.success) {
          const f = String(parsed.error.issues[0].path[0]);
          fail(
            f === "group_name" ? "group" : f,
            "Недопустимое или пустое значение",
            f === "year"
              ? "Укажите четыре цифры, 1900–2100"
              : f.endsWith("_date")
                ? "Укажите ГГГГ-ММ-ДД или локальное время ISO"
                : "Проверьте длину и формат поля",
          );
          continue;
        }
        const r: any = parsed.data;
        if (k === "readers") r.group = r.group_name;
        const old = existing.get(key);
        if (old) {
          if (fields.every((f) => old[f] === r[f])) skip++;
          else
            fail(
              fields[0],
              "Ключ занят другой записью",
              "Сверьте исходную запись",
            );
          continue;
        }
        if (k === "loans") {
          const {
            reader_id: a,
            book_code: b,
            issue_date: i,
            due_date: d,
            return_date: t,
          } = r;
          if (!readers.has(a) || (!t && readers.get(a) === "blocked")) {
            fail(
              "reader_id",
              "Читатель отсутствует или заблокирован",
              "Проверьте справочник читателей",
            );
            continue;
          }
          if (!t && held.has(b)) {
            fail(
              "book_code",
              "Экземпляр забронирован",
              "Оформите выдачу через список броней",
            );
            continue;
          }
          if (!books.has(b) || (!t && books.get(b) === "written_off")) {
            fail(
              "book_code",
              "Экземпляр отсутствует или списан",
              "Проверьте каталог",
            );
            continue;
          }
          if (i.slice(0, 10) > d.slice(0, 10)) {
            fail("due_date", "Срок раньше выдачи");
            continue;
          }
          if (t && t < i) {
            fail("return_date", "Возврат раньше выдачи");
            continue;
          }
          if (
            (periods.get(b) ?? []).some(
              (x) =>
                (x.reader_id === a && x.issue_date === i) ||
                ((!x.return_date || x.return_date > i) &&
                  (!t || t > x.issue_date)),
            )
          ) {
            fail(
              "issue_date",
              "Пересечение выдач",
              "Проверьте время предыдущего возврата",
            );
            continue;
          }
          if (!t) {
            if ((openCounts.get(a) ?? 0) >= limit) {
              fail(
                "reader_id",
                "Достигнут лимит открытых выдач",
                "Проверьте возвраты",
              );
              continue;
            }
            inc(a);
          }
          add(r);
        }
        valid.push(r);
      }
      if (!preview && valid.length) {
        const data = JSON.stringify(valid);
        if (k === "books")
          await c.query(
            "insert into book(book_code,title,author,year,udk,demo) select *,$2 from json_to_recordset($1) as r(book_code text,title text,author text,year int,udk text)",
            [data, demo],
          );
        if (k === "readers")
          await c.query(
            "insert into reader(reader_id,fio,group_name) select * from json_to_recordset($1) as r(reader_id text,fio text,group_name text)",
            [data],
          );
        if (k === "loans") {
          await c.query(
            `insert into loan(external_loan_id,reader_id,book_code,issue_date,due_date,return_date,status)
select *,case when return_date is not null then 'returned' when due_date::date<$2 then 'overdue' else 'active' end from json_to_recordset($1) as r(loan_id text,reader_id text,book_code text,issue_date timestamp,due_date timestamp,return_date timestamp)`,
            [data, now],
          );
          await c.query(
            "update book set status='on_loan' where status='available' and book_code in (select book_code from loan where return_date is null)",
          );
        }
      }
      return save(
        c,
        preview
          ? "preview"
          : errors.length
            ? "errors"
            : skip === total
              ? "repeat"
              : "completed",
        valid.length,
        skip,
      );
    });
  } catch (e) {
    line = 0;
    fail("file", "Партия отменена", "Проверьте данные и доступность БД");
    const batch = await tx(user, "rollback", (c) => save(c, "failed", 0, 0));
    throw new Problem(500, "IMPORT_FAILED", "Партия отменена", batch.batch_id);
  }
}
export async function demo() {
  for (const k of entities.options) {
    const { errors, ...b } = await ingest(
      k,
      readFileSync(
        (process.env.DEMO_DIR || "../docs/release/demo-2026-12-01") +
          "/" +
          k +
          ".csv",
      ),
      null,
      false,
      true,
    );
    console.log(
      k,
      b.rows_ok,
      b.rows_skipped,
      b.rows_failed,
      b.status,
      errors.slice(0, 2),
    );
    if (errors.length) throw Error("Ошибка демоданных");
  }
}
