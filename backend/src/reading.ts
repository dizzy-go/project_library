import { freeCopy } from "./stock.js";
import { activeQueue } from "./queue.js";
import { z } from "zod";
import { pool, check, code, tx, audit, today } from "./db.js";

export async function reading(reader: string) {
  const {
    rows: [data],
  } = await pool.query(
    `
 select coalesce((select avatar from reading_profile where reader_id=$1),0) avatar,
 coalesce((select goal from reading_profile where reader_id=$1),12) goal,
 exists(select from bot_link where reader_id=$1 and chat_id is not null) linked,
 coalesce((select json_agg(json_build_object('id',book_code,'shelf',shelf,'progress',progress,'date',changed_at) order by changed_at desc) from bookshelf where reader_id=$1),'[]') shelves,
 coalesce((select json_agg(json_build_object('id',book_code,'stars',stars,'body',body)) from book_review where reader_id=$1),'[]') reviews,
 coalesce((select json_agg(json_build_object('id',w.book_code,'position',(select count(*) from ${activeQueue} x where x.book_code=w.book_code and x.id<=w.id)) order by id) from waiting w where w.reader_id=$1),'[]') waiting`,
    [reader],
  );
  return {
    ...data,
    telegram: Boolean(
      process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_WEBHOOK_SECRET,
    ),
  };
}
export async function reviews(value: unknown) {
  const id = code.parse(value);
  const { rows } = await pool.query(
    "select stars,body,changed_at from book_review where book_code=$1 and body<>'' order by changed_at desc limit 50",
    [id],
  );
  return { items: rows };
}
const book = { book_code: code };
const changes = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("profile"),
      avatar: z.number().int().min(0).max(5),
      goal: z.number().int().min(1).max(365),
    })
    .strict(),
  z
    .object({
      ...book,
      kind: z.literal("review"),
      stars: z.number().int().min(0).max(5),
      body: z
        .string()
        .trim()
        .max(1000)
        .regex(/^[^\x00-\x08\x0b-\x1f]*$/),
    })
    .strict(),
  z
    .object({
      ...book,
      kind: z.literal("shelf"),
      shelf: z.enum(["want", "reading", "done", "none"]),
      progress: z.number().int().min(0).max(100),
    })
    .strict(),
  z.object({ ...book, kind: z.literal("wait"), join: z.boolean() }).strict(),
]);
export async function change(reader: string, body: unknown) {
  const a = changes.parse(body);
  return tx(null, "reading", async (c) => {
    const r = (
      await c.query("select status from reader where reader_id=$1 for update", [
        reader,
      ])
    ).rows[0];
    check(r?.status === "active", "READER_BLOCKED", "Билет заблокирован", 403);
    if (a.kind === "wait" && a.join) {
      const account = await c.query(
        "select from app_user where reader_id=$1 and is_active for share",
        [reader],
      );
      check(account.rowCount, "READER_BLOCKED", "Билет заблокирован", 403);
    }
    if (a.kind === "profile") {
      await c.query(
        "insert into reading_profile values($1,$2,$3) on conflict(reader_id) do update set avatar=excluded.avatar,goal=excluded.goal",
        [reader, a.avatar, a.goal],
      );
      return;
    }
    const id = a.book_code;
    check(
      (
        await c.query(
          "select 1 from edition_copy where book_code=$1 and edition=$1",
          [id],
        )
      ).rowCount,
      "NOT_FOUND",
      "Издание недоступно",
      404,
    );
    const keys = [reader, id];
    if (a.kind === "shelf") {
      if (a.shelf === "none")
        await c.query(
          "delete from bookshelf where reader_id=$1 and book_code=$2",
          keys,
        );
      else
        await c.query(
          `insert into bookshelf(reader_id,book_code,shelf,progress) values($1,$2,$3,$4)
 on conflict(reader_id,book_code) do update set shelf=excluded.shelf,progress=excluded.progress,changed_at=now()
 where (bookshelf.shelf,bookshelf.progress) is distinct from (excluded.shelf,excluded.progress)`,
          [
            ...keys,
            a.shelf,
            a.shelf === "done"
              ? 100
              : a.shelf === "want"
                ? 0
                : Math.min(99, a.progress),
          ],
        );
    } else if (a.kind === "review") {
      if (!a.stars)
        await c.query(
          "delete from book_review where reader_id=$1 and book_code=$2",
          keys,
        );
      else {
        check(
          (
            await c.query(
              "select from loan join edition_copy using(book_code) where reader_id=$1 and edition=$2 and return_date is not null",
              keys,
            )
          ).rowCount,
          "NOT_READ",
          "Оценить книгу можно после возврата",
          403,
        );
        await c.query(
          `insert into book_review(reader_id,book_code,stars,body) values($1,$2,$3,$4)
 on conflict(reader_id,book_code) do update set stars=excluded.stars,body=excluded.body,changed_at=now()`,
          [...keys, a.stars, a.body],
        );
      }
    } else if (!a.join)
      await c.query(
        "delete from waiting where reader_id=$1 and book_code=$2",
        keys,
      );
    else {
      await c.query(
        "select book_code from book join edition_copy using(book_code) where edition=$1 order by book_code for update of book",
        [id],
      );
      check(
        !(
          await c.query(
            `select from edition_copy join book b using(book_code) left join live_hold h using(book_code) where edition=$1 and ${freeCopy}`,
            [id],
          )
        ).rowCount,
        "AVAILABLE",
        "Уже есть свободный экземпляр. Обновите каталог.",
      );
      check(
        !(
          await c.query(
            "select from edition_copy join loan using(book_code) where reader_id=$1 and edition=$2 and return_date is null union all select from edition_copy join live_hold using(book_code) where reader_id=$1 and edition=$2",
            keys,
          )
        ).rowCount,
        "ALREADY_HAVE",
        "У вас уже есть эта книга или бронь.",
      );
      await c.query(
        "insert into waiting(reader_id,book_code) values($1,$2) on conflict do nothing",
        keys,
      );
    }
  });
}
export async function renew(actor: number, reader: string, id: number) {
  return tx(actor, "renew", async (c) => {
    const r = (
      await c.query("select status from reader where reader_id=$1 for update", [
        reader,
      ])
    ).rows[0];
    check(r?.status === "active", "READER_BLOCKED", "Билет заблокирован", 403);
    const l = (
      await c.query(
        "select l.*,e.edition from loan l join edition_copy e using(book_code) join book b using(book_code) where loan_id=$1 and reader_id=$2 for update of l,b",
        [id, reader],
      )
    ).rows[0];
    check(l, "NOT_FOUND", "Выдача не найдена", 404);
    check(
      !l.return_date && !l.renewed && l.due_date.slice(0, 10) >= today(),
      "CANNOT_RENEW",
      "Продлить можно один раз до истечения срока.",
    );
    check(
      !(
        await c.query(
          `select from ${activeQueue} w where book_code=$1 and reader_id<>$2`,
          [l.edition, reader],
        )
      ).rowCount,
      "WAITING",
      "Книгу ждёт другой читатель.",
    );
    const {
      rows: [result],
    } = await c.query(
      "update loan set renewed=true,due_date=due_date+interval '7 days' where loan_id=$1 returning loan_id,due_date",
      [id],
    );
    await audit(c, actor, "renew", "loan/" + id);
    return result;
  });
}
export async function staffHistory(input: unknown = {}) {
  const { q, page } = z
    .object({
      q: z.string().trim().max(180).default(""),
      page: z.number().int().min(1).max(1000000).default(1),
    })
    .strict()
    .parse(input);
  const words = q
    .toLowerCase()
    .replaceAll("ё", "е")
    .split(/\s+/)
    .filter(Boolean);
  const size = 200;
  const { rows } = await pool.query(
    `with history as (select h.id,h.book_code,h.reader_id,r.fio,b.title,b.author,h.loan_id,h.expires_at,h.requested_due_date,l.due_date,l.return_date,
 case when l.return_date is not null then 'returned' when h.state='cancelled' then 'cancelled' else 'expired' end state,
 case when l.return_date is not null then coalesce(a.at,l.return_date at time zone 'Europe/Moscow')
      when h.state='cancelled' then a.at else h.expires_at end closed_at
 from reservation h join book b using(book_code) join reader r using(reader_id) left join loan l on l.loan_id=h.loan_id
 left join (select object,max(at) at from audit
            where action in ('cancel','return') and result='ok' group by object) a
 on a.object=case when h.state='cancelled' then 'reservation/'||h.id
                 when l.return_date is not null then 'loan/'||l.loan_id end
 where h.state in ('cancelled','expired') or (h.state='held' and h.expires_at<=now()) or l.return_date is not null
 )
 select * from history h
 where not exists(
   select from unnest($1::text[]) word
   where strpos(translate(lower(concat_ws(' ', '№'||id,reader_id,fio,book_code,title,author,
     case state when 'expired' then 'Истекла' when 'returned' then 'Возвращена' else 'Отменена' end,
     to_char(closed_at at time zone 'Europe/Moscow','DD.MM.YYYY HH24:MI'))),
     'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё','абвгдеежзийклмнопрстуфхцчшщъыьэюяе'),word)=0
 )
 order by closed_at desc nulls last,h.id desc limit $2 offset $3`,
    [words, size + 1, (page - 1) * size],
  );
  return { items: rows.slice(0, size), page, has_more: rows.length > size };
}
