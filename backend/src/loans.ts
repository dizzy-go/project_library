import { ticketOwner } from "./library.js";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { pool, check, code, stamp, tx, today, audit, localTime } from "./db.js";
export async function refresh() {
  await pool.query(
    "update loan set status=case when due_date::date<$1 then 'overdue' else 'active' end where return_date is null and (status='overdue')<>(due_date::date<$1)",
    [today()],
  );
}
export async function operate(
  actor: number,
  body: unknown,
  id?: number,
  reservationId?: number,
  ticket?: string,
) {
  const now = today();
  const operationTime = z.preprocess(
    (value) => (value === now || value === undefined ? localTime() : value),
    stamp,
  );
  const ret = id
    ? z
        .object({ return_date: operationTime })
        .strict()
        .parse(body ?? {}).return_date
    : null;
  const issue = id
    ? null
    : z
        .object({
          book_code: code,
          reader_id: code,
          issue_date: operationTime,
        })
        .strict()
        .parse(body);
  check(
    (ret ?? issue!.issue_date).slice(0, 10) <= now,
    "FUTURE_DATE",
    "Дата позже текущей",
    422,
  );
  return tx(actor, id ? "return" : "issue", async (c) => {
    await c.query("select pg_advisory_xact_lock_shared(8082)");
    const keys =
      issue ??
      (await c.query("select * from loan where loan_id=$1", [id])).rows[0];
    check(keys, "NOT_FOUND", "Выдача не найдена", 404);
    const { reader_id: r, book_code: b } = keys;
    const reader = (
      await c.query("select * from reader where reader_id=$1 for update", [r])
    ).rows[0];
    const book = (
      await c.query("select * from book where book_code=$1 for update", [b])
    ).rows[0];
    check(reader && book, "NOT_FOUND", "Читатель или экземпляр не найден", 404);
    let row;
    if (issue) {
      if (ticket) {
        const owner = await ticketOwner(ticket, c);
        check(
          owner.reader_id === r,
          "TICKET_MISMATCH",
          "Бронь принадлежит другому читателю",
          409,
        );
      }
      check(
        reader.status === "active",
        "READER_BLOCKED",
        "Читатель заблокирован",
      );
      check(book.status !== "written_off", "BOOK_WRITTEN_OFF", "Книга списана");
      check(
        book.status === "available",
        "BOOK_ALREADY_ON_LOAN",
        "Книга уже выдана",
      );
      const hold = (
        await c.query(
          "select id,reader_id,requested_due_date from reservation where book_code=$1 and state='held' and expires_at>clock_timestamp() for update",
          [b],
        )
      ).rows[0];
      if (reservationId)
        check(
          hold?.id === reservationId && hold.reader_id === r,
          "NOT_HELD",
          "Бронь истекла или уже обработана",
        );
      else
        check(
          !hold,
          "RESERVED",
          "Экземпляр забронирован. Выдайте по номеру брони",
        );
      const p = (await c.query("select * from policy_setting for share"))
        .rows[0];
      check(
        Number(
          (
            await c.query(
              "select (select count(*) from loan where reader_id=$1 and return_date is null)+(select count(*) from live_hold where reader_id=$1 and id<>$2) as count",
              [r, reservationId ?? 0],
            )
          ).rows[0].count,
        ) < p.max_active_loans,
        "LOAN_LIMIT",
        "Достигнут лимит выдач",
      );
      check(
        !(
          await c.query(
            "select 1 from loan where book_code=$1 and (return_date is null or return_date>$2)",
            [b, issue.issue_date],
          )
        ).rowCount,
        "OVERLAP",
        "Выдача пересекается с предыдущей",
      );
      check(
        !hold?.requested_due_date ||
          hold.requested_due_date >= issue.issue_date.slice(0, 10),
        "NOT_HELD",
        "Выбранная дата возврата уже прошла",
      );
      row = (
        await c.query(
          `insert into loan(external_loan_id,reader_id,book_code,issue_date,due_date,status,issued_by)
select $1,$2,$3,$4::timestamp,d,case when d<$6::date then 'overdue' else 'active' end,$7 from (select coalesce($8::date,$4::timestamp::date+$5::int) d) t returning *`,
          [
            "W" + randomBytes(11).toString("hex"),
            r,
            b,
            issue.issue_date,
            p.loan_days,
            now,
            actor,
            hold?.requested_due_date,
          ],
        )
      ).rows[0];
      // A staff member can hand out another copy directly at the desk.
      await c.query(
        "delete from waiting where reader_id=$1 and book_code=(select edition from edition_copy where book_code=$2)",
        [r, b],
      );
      if (reservationId) {
        await c.query(
          "update reservation set state='issued',loan_id=$1 where id=$2",
          [row.loan_id, reservationId],
        );
        await audit(c, actor, "fulfill", "reservation/" + reservationId);
      }
    } else {
      const old = (
        await c.query("select * from loan where loan_id=$1 for update", [id])
      ).rows[0];
      check(!old.return_date, "ALREADY_RETURNED", "Возврат уже оформлен");
      check(
        ret! >= old.issue_date,
        "EARLY_RETURN",
        "Возврат раньше выдачи",
        422,
      );
      row = (
        await c.query(
          "update loan set return_date=$1,status='returned' where loan_id=$2 returning *",
          [ret, id],
        )
      ).rows[0];
    }
    await c.query("update book set status=$1 where book_code=$2", [
      id ? "available" : "on_loan",
      b,
    ]);
    await audit(c, actor, id ? "return" : "issue", "loan/" + row.loan_id);
    return (
      await c.query(
        "select *,greatest(0,coalesce(return_date::date,$2::date)-due_date::date) days_overdue from loan where loan_id=$1",
        [row.loan_id, now],
      )
    ).rows[0];
  });
}
