import { activeQueue, waitingForReturn } from "./queue.js";
import { randomBytes } from "node:crypto";
import { pool, check, today, Problem, tx } from "./db.js";
import { cancel } from "./reservations.js";
import { renew } from "./reading.js";
import { z } from "zod";

export async function telegram(method: string, body: object) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  check(
    token && process.env.TELEGRAM_WEBHOOK_SECRET,
    "BOT_DISABLED",
    "Telegram пока не подключён",
    503,
  );
  const r = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4500),
  });
  const data = (await r.json()) as { ok: boolean; result: any };
  check(
    r.ok && data.ok,
    "BOT_FAILED",
    "Telegram недоступен. Повторите позже.",
    503,
  );
  return data.result;
}
export async function link(reader: string, detach: boolean, sid: string) {
  if (detach) {
    await pool.query("delete from bot_link where reader_id=$1", [reader]);
    return { linked: false };
  }
  const { username } = await telegram("getMe", {});
  const token = randomBytes(24).toString("base64url");
  // Telegram may respond after an employee revoked the session.
  return tx(null, "telegram", async (c) => {
    const active = await c.query(
      `select from app_user u join reader r using(reader_id)
       where reader_id=$1 and u.role='reader' and u.is_active and r.status='active'
       for share of u,r`,
      [reader],
    );
    check(active.rowCount, "READER_BLOCKED", "Билет заблокирован", 403);
    const session = await c.query(
      "select from sessions s join app_user using(user_id) where s.id=$1 and reader_id=$2 for share of s",
      [sid, reader],
    );
    check(session.rowCount, "UNAUTHORIZED", "Сессия истекла", 401);
    const result = await c.query(
      `insert into bot_link(reader_id,link_code,expires_at) values($1,$2,now()+interval '10 minutes')
 on conflict(reader_id) do update set link_code=$2,expires_at=excluded.expires_at where bot_link.chat_id is null`,
      [reader, token],
    );
    check(result.rowCount, "ALREADY_LINKED", "Telegram уже подключён");
    return { url: "https://t.me/" + username + "?start=" + token };
  });
}
const site = "https://bibliouchet-api.vercel.app/site/";
const menu = [
  [
    { text: "Брони и выдачи", callback_data: "list" },
    { text: "Лист ожидания", callback_data: "waiting" },
  ],
  [{ text: "Открыть каталог", url: site + "catalog" }],
];
const chat = z.object({
  id: z.number().int().positive(),
  type: z.literal("private"),
});
const message = z.object({ chat, text: z.string().optional() });
export async function webhook(header: string | undefined, body: unknown) {
  check(
    process.env.TELEGRAM_WEBHOOK_SECRET &&
      header === process.env.TELEGRAM_WEBHOOK_SECRET,
    "FORBIDDEN",
    "Нет доступа",
    403,
  );
  const parsed = z
    .object({
      message: message.optional(),
      callback_query: z
        .object({ id: z.string(), message, data: z.string() })
        .optional(),
    })
    .safeParse(body);
  if (!parsed.success) return;
  const q = parsed.data.callback_query;
  const m = q?.message ?? parsed.data.message;
  if (!m) return;
  const id = m.chat.id;
  const send = (text: string, buttons: object[][] = menu) =>
    telegram("sendMessage", {
      chat_id: id,
      text,
      reply_markup: { inline_keyboard: buttons },
    });
  const cmd = q?.data ?? m.text ?? "";
  if (q)
    await telegram("answerCallbackQuery", { callback_query_id: q.id }).catch(
      () => {},
    );
  if (cmd === "/stop") {
    await pool.query("delete from bot_link where chat_id=$1", [id]);
    return send("Уведомления отключены.", []);
  }
  if (/^\/start [\w-]{32}$/.test(cmd)) {
    const linked = await pool.query(
      "update bot_link set chat_id=$1,linked_at=now(),link_code=null,expires_at=null where link_code=$2 and expires_at>now() and chat_id is null and not exists(select from bot_link where chat_id=$1) and exists(select from reader r join app_user u using(reader_id) where r.reader_id=bot_link.reader_id and u.is_active and r.status='active')",
      [id, cmd.slice(7)],
    );
    if (!linked.rowCount)
      return send(
        "Ссылка истекла или чат уже подключён. Для отключения введите /stop.",
        [],
      );
    return send(
      "Билет подключён. Здесь появятся уведомления о бронях и сроках возврата. Отключить их можно командой /stop.",
    );
  }
  const user = (
    await pool.query(
      `select reader_id,user_id from bot_link join app_user using(reader_id) join reader using(reader_id)
 where chat_id=$1 and role='reader' and is_active and status='active'`,
      [id],
    )
  ).rows[0];
  if (!user)
    return send("Откройте кабинет на сайте и нажмите «Подключить Telegram».", [
      [{ text: "Кабинет", url: site + "reservations" }],
    ]);
  if (cmd === "waiting" || cmd === "/waiting") {
    const { rows } = await pool.query(
      `select b.title,w.book_code,(select count(*) from ${activeQueue} x where x.book_code=w.book_code and x.id<=w.id) position,
       exists(select from edition_copy e join book c using(book_code) left join live_hold h using(book_code)
          where e.edition=w.book_code and c.status='available' and h.id is null) available
       from waiting w join book b using(book_code) where w.reader_id=$1 order by available desc,w.id limit 6`,
      [user.reader_id],
    );
    if (!rows.length)
      return send(
        "Лист ожидания пуст. Если все экземпляры заняты, откройте книгу в каталоге и встаньте в очередь.",
      );
    const entries = rows.slice(0, 5);
    const lines = entries.map(
      (w, i) =>
        i +
        1 +
        ". «" +
        w.title.slice(0, 150) +
        "» — " +
        (w.available ? "можно забронировать" : "позиция " + w.position),
    );
    const links = entries.map((w, i) => [
      {
        text: i + 1 + ". " + w.title.slice(0, 48),
        url: site + "books/" + encodeURIComponent(w.book_code),
      },
    ]);
    return send(
      [
        "Лист ожидания",
        ...lines,
        rows.length > 5
          ? "Весь список доступен в кабинете."
          : "Откройте книгу, чтобы проверить наличие.",
      ].join("\n"),
      [...links, [{ text: "Кабинет", url: site + "reservations" }], ...menu],
    );
  }
  const match = /^(ask|cancel|renew):(\d{1,9})$/.exec(cmd);
  if (match && q) {
    const num = Number(match[2]);
    if (match[1] === "ask")
      return send("Отменить бронь №" + num + "?", [
        [
          { text: "Да, отменить", callback_data: "cancel:" + num },
          { text: "Оставить", callback_data: "list" },
        ],
      ]);
    try {
      if (match[1] === "cancel") {
        await cancel(user.user_id, user.reader_id, num);
        await reminders().catch(() => {});
        return send("Бронь №" + num + " отменена.");
      }
      const l = await renew(user.user_id, user.reader_id, num);
      return send("Новый срок возврата — " + format(l.due_date));
    } catch (e) {
      if (e instanceof Problem) return send(e.message);
      throw e;
    }
  }
  // Issued reservations are already in loan. Reading the two sets in one
  // snapshot avoids both duplicates and missed checkouts during handover.
  const { rows: active } = await pool.query(
    `select b.title,h.id,h.expires_at,null::int loan_id,null::timestamp due_date,false renewed,false waiting_for_return,
      h.expires_at at time zone 'Europe/Moscow' deadline
      from live_hold h join book b using(book_code) where h.reader_id=$1
      union all
      select b.title,null,null,l.loan_id,l.due_date,l.renewed,${waitingForReturn},l.due_date
      from loan l join book b using(book_code) left join edition_copy e using(book_code) where l.reader_id=$1 and l.return_date is null
      order by deadline, title limit 20`,
    [user.reader_id],
  );
  const date = today();
  if (!active.length) return send("Сейчас нет действующих броней и выдач.");
  for (const h of active) {
    const held = h.id !== null;
    const overdue = !held && h.due_date.slice(0, 10) < date;
    const actions = held
      ? [{ text: "Отменить бронь", callback_data: "ask:" + h.id }]
      : overdue || h.renewed || h.waiting_for_return
        ? []
        : [{ text: "Продлить на 7 дней", callback_data: "renew:" + h.loan_id }];
    await send(
      "«" +
        h.title +
        "»\n" +
        (held
          ? "Бронь №" + h.id + " · " + pickup(h.expires_at)
          : (overdue ? "Срок истёк " : "Вернуть до ") +
            format(h.due_date) +
            (h.renewed
              ? " · срок уже продлён"
              : !overdue && h.waiting_for_return
                ? " · книгу ждёт другой читатель, продлить нельзя"
                : "")),
      actions.length ? [actions, ...menu] : menu,
    );
  }
}
function pickup(value: Date) {
  const end = new Date(value);
  const local = new Date(end.getTime() + 3 * 3600000);
  if (local.toISOString().slice(11) === "00:00:00.000")
    return (
      "Заберите до конца дня " +
      format(new Date(local.getTime() - 1).toISOString()) +
      " (МСК)"
    );
  return (
    "Заберите до " +
    end.toLocaleString("ru-RU", {
      timeZone: "Europe/Moscow",
      dateStyle: "short",
      timeStyle: "short",
    }) +
    " (МСК)"
  );
}
function format(d: string) {
  return d.slice(0, 10).split("-").reverse().join(".");
}
// Both the daily job and a return can find the same edition. Claim each event once.
export async function reminders() {
  if (!process.env.TELEGRAM_BOT_TOKEN) return;
  const { rows } = await pool.query(
    `with events as (
 select l.reader_id,'due:'||l.loan_id||':'||l.due_date as event,
 'Верните «'||title||'» до '||to_char(l.due_date,'DD.MM.YYYY') as msg, null::timestamptz expires_at
 from loan l join book using(book_code) where l.return_date is null and l.due_date::date between $1::date and $1::date+1
 union all select w.reader_id,'wait:'||w.id,'В библиотеке доступна книга «'||b.title||'». Проверьте наличие в каталоге.', null
 from waiting w join book b using(book_code) where exists(
 select from edition_copy e join book x using(book_code) left join live_hold h using(book_code)
 where e.edition=w.book_code and x.status='available' and h.id is null)
 union all select h.reader_id,'hold:'||h.id,'Бронь №'||h.id||' оформлена. Книга «'||b.title||'» ждёт вас.', h.expires_at
 from live_hold h join book b using(book_code) join bot_link t using(reader_id) where h.created_at>=t.linked_at)
 select e.*,chat_id from events e join bot_link using(reader_id) join app_user using(reader_id) join reader using(reader_id)
 left join bot_delivery d using(reader_id,event) where is_active and status='active' and chat_id is not null and d.event is null limit 40`,
    [today()],
  );
  for (const { reader_id, event, msg, chat_id, expires_at } of rows) {
    const claim = await pool.query(
      "insert into bot_delivery(reader_id,event) select reader_id,$2 from bot_link where reader_id=$1 and chat_id=$3 on conflict do nothing",
      [reader_id, event, chat_id],
    );
    if (!claim.rowCount) continue;
    try {
      await telegram("sendMessage", {
        chat_id,
        text: expires_at ? msg + " " + pickup(expires_at) : msg,
        reply_markup: { inline_keyboard: menu },
      });
    } catch {
      await pool.query(
        "delete from bot_delivery where reader_id=$1 and event=$2",
        [reader_id, event],
      );
    }
  }
}
