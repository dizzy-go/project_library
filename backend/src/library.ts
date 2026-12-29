import { waitingForReturn } from "./queue.js";
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { PoolClient } from "pg";
import { pool, check, code, tx } from "./db.js";

export async function savedBooks(reader: string) {
  const { rows } = await pool.query(
    `select min(b.book_code) as id
     from favorite f join book ref using(book_code)
     join book b on (ref.title,ref.author,ref.year,ref.udk)=(b.title,b.author,b.year,b.udk)
     where f.reader_id=$1 and b.status<>'written_off'
     group by b.title,b.author,b.year,b.udk order by max(f.saved_at) desc,min(b.book_code)`,
    [reader],
  );
  return rows.map((r) => r.id as string);
}

export async function library(reader: string) {
  const favorites = await savedBooks(reader);
  const { rows: loans } = await pool.query(
    `select e.edition,l.loan_id,l.renewed,l.book_code,b.title,b.author,l.issue_date,l.due_date,l.return_date,
      (l.return_date is null and ${waitingForReturn}) waiting_for_return,
      h.id as reservation_id from loan l join book b using(book_code) left join edition_copy e using(book_code)
      left join reservation h on h.loan_id=l.loan_id
      where l.reader_id=$1 order by l.issue_date desc,l.loan_id desc`,
    [reader],
  );
  return { favorites, loans };
}

export async function favorite(reader: string, body: unknown) {
  const { book_code, saved } = z
    .object({ book_code: code, saved: z.boolean() })
    .strict()
    .parse(body);
  if (saved) {
    const result = await pool.query(
      `insert into favorite(reader_id,book_code)
       select $1,book_code from book where book_code=$2 and status<>'written_off'
       on conflict (reader_id,book_code) do update set saved_at=favorite.saved_at`,
      [reader, book_code],
    );
    check(result.rowCount, "NOT_FOUND", "Книга недоступна", 404);
  } else {
    await pool.query(
      `delete from favorite f using book ref, book b
      where f.reader_id=$1 and f.book_code=ref.book_code and b.book_code=$2
      and (ref.title,ref.author,ref.year,ref.udk)=(b.title,b.author,b.year,b.udk)`,
      [reader, book_code],
    );
  }
  return { favorites: await savedBooks(reader) };
}

export async function makeTicket(sid: string, actor: number) {
  const digits = Array.from({ length: 4 }, () =>
    randomInt(10000000, 100000000),
  ).join("");
  return tx(actor, "ticket", async (c) => {
    await c.query("delete from pickup_ticket where expires_at<=now()");
    const { rows } = await c.query(
      `insert into pickup_ticket(session_id,code,expires_at)
      select s.id,$2,now()+interval '5 minutes' from sessions s
      join app_user u using(user_id) join reader r using(reader_id)
      where s.id=$1 and r.status='active' and u.is_active and u.role='reader'
      on conflict (session_id) do update set code=excluded.code,expires_at=excluded.expires_at
      returning code,expires_at`,
      [sid, digits],
    );
    check(
      rows[0],
      "READER_BLOCKED",
      "Билет недоступен. Обратитесь к библиотекарю.",
      403,
    );
    return rows[0];
  });
}
export const ticketCode = z.string().regex(/^[0-9]{32}$/);
export async function ticketOwner(
  value: unknown,
  connection: PoolClient | typeof pool = pool,
) {
  const { rows } = await connection.query(
    `select r.reader_id,r.fio from pickup_ticket t
    join sessions s on s.id=t.session_id join app_user u using(user_id)
    join reader r using(reader_id) where t.code=$1 and t.expires_at>clock_timestamp()
      and u.role='reader' and u.is_active and r.status='active'
    ${connection === pool ? "" : "for share of t"}`,
    [ticketCode.parse(value)],
  );
  check(
    rows[0],
    "INVALID_TICKET",
    "QR-билет недействителен. Попросите читателя обновить код.",
    409,
  );
  return rows[0];
}
