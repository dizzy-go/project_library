import { z } from "zod";
import { pool } from "./db.js";
import { activeQueue } from "./queue.js";

// The same physical copy must never appear as both on loan and reservable.
export const freeCopy = `b.status='available' and h.id is null and not exists
  (select from loan current_loan where current_loan.book_code=b.book_code and current_loan.return_date is null)`;

// Inventory and 1C use the same classification, including quarantined copies.
const copies = `with copies as (
 select b.book_code,b.title,b.author,b.inventory_no,e.edition,
 coalesce(l.due_date::date,((h.expires_at-interval '1 microsecond') at time zone 'Europe/Moscow')::date) deadline,
 case when (b.status='on_loan')<>(l.loan_id is not null)
        or (h.id is not null and b.status<>'available') then 'conflict'
      when b.status='written_off' then 'written_off'
      when l.loan_id is not null then 'issued'
      when h.id is not null then 'held'
      else 'free' end as state
 from book b left join loan l on l.book_code=b.book_code and l.return_date is null
 left join live_hold h on h.book_code=b.book_code
 left join edition_copy e on e.book_code=b.book_code
 )`;

export async function inventory() {
  const {
    rows: [snapshot],
  } = await pool.query(`
    ${copies}
    select statement_timestamp() as taken_at,
      coalesce(json_agg(item order by item.book_code),'[]') items
    from (select book_code,inventory_no,title,author,state from copies) item`);
  return snapshot;
}

// A single snapshot for desk counts and exceptions. No reader identifiers.
export async function stock(input: unknown) {
  const { lookup } = z
    .object({ lookup: z.string().trim().min(1).max(64).optional() })
    .strict()
    .parse(input);
  const {
    rows: [result],
  } = await pool.query(
    `
 ${copies}, demand as (
 select edition,min(title) title,count(*)::int copies,count(*) filter(where state='free')::int free,
 (select count(*)::int from ${activeQueue} w where w.book_code=c.edition) waiting
 from copies c where edition is not null group by edition
 ), week as (
 select (statement_timestamp() at time zone 'Europe/Moscow')::date+n as day from generate_series(0,6) n
 ), schedule as (
 select day,count(*) filter(where state='held') pickups,count(*) filter(where state='issued') returns
 from week left join copies on deadline=day group by day
 )
 select count(*)::int total,
 (select json_agg(s order by day) from schedule s) schedule,
 count(*) filter(where state='free')::int free,
 count(*) filter(where state='held')::int held,
 count(*) filter(where state='issued')::int issued,
 count(*) filter(where state='written_off')::int written_off,
 count(*) filter(where state='conflict')::int conflicts,
 coalesce((select json_agg(book_code) from
    (select book_code from copies where state='conflict' order by book_code limit 10) x),'[]') examples,
 coalesce((select json_agg(d) from
    (select * from demand where waiting>free order by waiting-free desc,edition limit 5) d),'[]') shortages,
 coalesce((select json_agg(m) from
    (select book_code,inventory_no,title,author,state from copies
     where book_code=$1 or inventory_no=$1 order by book_code) m),'[]') matches
 from copies`,
    [lookup ?? null],
  );
  return result;
}
