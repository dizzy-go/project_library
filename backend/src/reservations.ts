import { freeCopy } from "./stock.js";
import { activeQueue } from "./queue.js";
import { pool, check, tx, audit, code, date } from "./db.js";
import { z } from "zod";

// No reader identities or loan history in the public catalogue.
export async function catalogue() {
  const { rows } = await pool.query(`
 select c.*,coalesce(stats.votes,0) votes,stats.rating from (
 select title,author,year,udk,min(b.book_code) as id,
 count(*)::int as copies, case when count(b.added_at)=count(*) then min(b.added_at) end as added_at,
 coalesce(sum(recent.n),0)::int as weekly_reservations,
 coalesce(array_agg(b.book_code order by b.book_code) filter(where ${freeCopy}),'{}') as available
 from book b left join live_hold h using(book_code)
 left join (select book_code,count(*) n from reservation
            where created_at>=now()-interval '7 days' and state in ('held','issued')
              and (state='issued' or expires_at>now()) group by book_code) recent using(book_code)
 where b.status<>'written_off' group by title,author,year,udk) c left join (select book_code,count(*)::int votes,round(avg(stars),1)::float rating from book_review group by book_code) stats on stats.book_code=c.id order by c.id`);
  return { items: rows };
}
export async function reserve(actor: number, reader: string, body: unknown) {
  const {
    book_code: b,
    days,
    due_date,
  } = z
    .object({
      book_code: code,
      days: z.number().int().min(1).max(30).optional(),
      due_date: date.optional(),
    })
    .strict()
    .parse(body);
  return tx(actor, "reserve", async (c) => {
    await c.query("select pg_advisory_xact_lock_shared(8082)");
    const r = (
      await c.query("select * from reader where reader_id=$1 for update", [
        reader,
      ])
    ).rows[0];
    check(r?.status === "active", "READER_BLOCKED", "Билет заблокирован", 403);
    const book = (
      await c.query("select * from book where book_code=$1 for update", [b])
    ).rows[0];
    check(book, "NOT_FOUND", "Экземпляр не найден", 404);
    check(book.status === "available", "UNAVAILABLE", "Экземпляр недоступен");
    check(
      !(
        await c.query(
          "select from loan where book_code=$1 and return_date is null",
          [b],
        )
      ).rowCount,
      "UNAVAILABLE",
      "Экземпляр числится на руках. Выберите другой.",
    );
    await c.query(
      "update reservation set state='expired' where book_code=$1 and state='held' and expires_at<=clock_timestamp()",
      [b],
    );
    check(
      !(await c.query("select 1 from live_hold where book_code=$1", [b]))
        .rowCount,
      "RESERVED",
      "Экземпляр уже забронирован",
    );
    check(
      !(
        await c.query(
          "select 1 from live_hold join book using(book_code) where reader_id=$1 and title=$2 and author=$3",
          [reader, book.title, book.author],
        )
      ).rowCount,
      "DUPLICATE_HOLD",
      "У вас уже есть бронь на это произведение",
    );
    check(
      !(
        await c.query(
          `select from loan l join edition_copy e using(book_code)
          where l.reader_id=$1 and l.return_date is null
          and e.edition=(select edition from edition_copy where book_code=$2)`,
          [reader, b],
        )
      ).rowCount,
      "ALREADY_HAVE",
      "Это издание уже у вас. Проверьте срок возврата в кабинете.",
    );
    const p = (
      await c.query("select max_active_loans from policy_setting for share")
    ).rows[0];
    const used = (
      await c.query(
        "select (select count(*) from live_hold where reader_id=$1)+(select count(*) from loan where reader_id=$1 and return_date is null) n",
        [reader],
      )
    ).rows[0];
    check(
      +used.n < p.max_active_loans,
      "LIMIT",
      "Достигнут лимит выдач и броней",
    );
    // The site sends only due_date. Legacy clients without a date get 48 hours.
    // PostgreSQL LEAST ignores NULL when just one deadline is supplied.
    const pickupDays = days ?? (due_date ? null : 2);
    const row = (
      await c.query(
        `insert into reservation(reader_id,book_code,expires_at,requested_due_date)
         select $1,$2,least(now()+$3::int*interval '24 hours',
                  ($4::date+1)::timestamp at time zone $5),$4::date
         from (select (now() at time zone $5)::date as today) calendar
         where $4::date is null or $4::date between today and today+30
         returning *`,
        [
          reader,
          b,
          pickupDays,
          due_date,
          process.env.LIBRARY_TZ || "Europe/Moscow",
        ],
      )
    ).rows[0];
    check(
      row,
      "INVALID_DUE_DATE",
      "Выберите дату возврата от сегодняшнего дня до 30 дней вперёд.",
      422,
    );
    await c.query(
      "delete from waiting where reader_id=$1 and book_code=(select edition from edition_copy where book_code=$2)",
      [reader, b],
    );
    await audit(c, actor, "reserve", "reservation/" + row.id);
    return row;
  });
}
// A replayable snapshot also includes returns that have left the staff queue.
export async function reservationLoans(localExchange = false) {
  // Only the local Docker job includes direct issues. Imported CSV history
  // has no issuing employee and is never replayed into the operational base.
  const { rows } = await pool.query(
    `
    select h.id as reservation_id, l.external_loan_id, l.reader_id, l.book_code,
           l.issue_date, l.due_date, l.return_date
    from loan l left join reservation h on l.loan_id=h.loan_id
    where h.state='issued' or ($1 and h.id is null and l.issued_by is not null)
    order by l.issue_date,l.loan_id`,
    [localExchange],
  );
  // Read after loans so every new loan's reader is included, even on first sync.
  const readers = await pool.query(
    `
    select r.reader_id,r.fio,r.group_name,u.phone,u.email
    from reader r left join app_user u using(reader_id)
    where $1 or (u.role='reader' and u.phone is not null) order by r.reader_id`,
    [localExchange],
  );
  return { items: rows, readers: readers.rows };
}
export async function reservations(reader: string | null, byDue = false) {
  const { rows } = await pool.query(
    `select h.id,h.book_code,h.reader_id,r.fio,b.title,b.author,h.loan_id,h.expires_at,h.requested_due_date,l.due_date,l.return_date,
 case when $1::varchar is null then (
   select count(*)::int from edition_copy e join ${activeQueue} w on w.book_code=e.edition
   where e.book_code=h.book_code and w.reader_id<>h.reader_id
 ) end waiting_count,
 case when h.state='held' and h.expires_at>statement_timestamp()
        then ((h.expires_at - interval '1 microsecond') at time zone 'Europe/Moscow')::date
      when h.state='issued' and l.return_date is null then l.due_date::date
 end - (statement_timestamp() at time zone 'Europe/Moscow')::date as deadline_days,
 coalesce(l.renewed,false) renewed,
 coalesce(l.return_date is null and l.due_date::date < (now() at time zone 'Europe/Moscow')::date,false) overdue,
 case when l.return_date is not null then 'returned' when h.state='held' and h.expires_at<=statement_timestamp() then 'expired' else h.state end as state
 from reservation h join book b using(book_code) join reader r using(reader_id) left join loan l on l.loan_id=h.loan_id
 where (h.reader_id=$1 or ($1 is null and ((h.state='held' and h.expires_at>statement_timestamp()) or (h.state='issued' and l.return_date is null))))
 order by case when $2 then coalesce(l.due_date,h.expires_at at time zone 'Europe/Moscow') end,h.id desc`,
    [reader, byDue],
  );
  return { items: rows };
}
export async function cancel(actor: number, reader: string | null, id: number) {
  return tx(actor, "cancel", async (c) => {
    const result = await c.query(
      "update reservation set state='cancelled' where id=$1 and ($2::varchar is null or reader_id=$2) and state='held' and expires_at>clock_timestamp() returning id,state",
      [id, reader],
    );
    check(result.rowCount, "NOT_HELD", "Нет доступной для отмены брони");
    await audit(c, actor, "cancel", "reservation/" + id);
    return result.rows[0];
  });
}
