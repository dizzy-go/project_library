import { savedBooks } from "./library.js";
import { freeCopy } from "./stock.js";
import { activeQueue, waitingForReturn } from "./queue.js";
import { randomBytes } from "node:crypto";
import { pool, check, today, Problem, tx } from "./db.js";
import { cancel, catalogue } from "./reservations.js";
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
  [
    { text: "Сроки сегодня", callback_data: "today" },
    { text: "Найти книгу", callback_data: "search" },
  ],
  [
    { text: "Избранное", callback_data: "favorites" },
    { text: "Открыть каталог", url: site + "catalog" },
  ],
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
  if (!m || (!q && !m.text)) return;
  const id = m.chat.id;
  const send = (text: string, buttons: object[][] = menu) =>
    telegram("sendMessage", {
      chat_id: id,
      text,
      reply_markup: { inline_keyboard: buttons },
    });
  const cmd = q?.data ?? m.text?.trim() ?? "";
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
  if (cmd === "/help")
    return send(
      "Напишите название или автора, например «Пушкин». Можно искать по коду из каталога.\n/today — что забрать и вернуть сегодня, просрочки\n/list — брони и выдачи\n/favorites — избранное на сайте\n/waiting — очередь\n/stop — отключить уведомления",
    );
  const search = !q && (cmd.startsWith("/search ") || !cmd.startsWith("/"));
  if (cmd === "search" || cmd === "/search" || search) {
    const query = search ? cmd.replace(/^\/search +/, "").trim() : "";
    if (query.length < 2 || query.length > 120)
      return send(
        "Введите от 2 до 120 символов, например «Капитанская дочка» или /search Пушкин.",
      );
    const normalize = (s: string) => s.toLowerCase().replaceAll("ё", "е");
    const words = normalize(query).split(/\s+/);
    const { items } = await catalogue();
    const matches = items
      .filter((b) => {
        const text = normalize([b.title, b.author, b.udk, b.id].join(" "));
        return words.every((w) => text.includes(w));
      })
      .sort(
        (a, b) =>
          Number(!!b.available.length) - Number(!!a.available.length) ||
          a.title.localeCompare(b.title, "ru"),
      );
    if (!matches.length)
      return send(
        "Книг не нашлось. Проверьте написание или укажите только фамилию автора.",
      );
    const first = matches.slice(0, 5);
    const lines = first.map(
      (b, i) =>
        i +
        1 +
        ". «" +
        b.title.slice(0, 140) +
        "» · " +
        b.author.slice(0, 100) +
        "\n" +
        (b.available.length
          ? "В наличии — " + b.available.length
          : "Все экземпляры заняты"),
    );
    const links = first.map((b, i) => [
      {
        text: i + 1 + ". " + b.title.slice(0, 48),
        url: site + "books/" + encodeURIComponent(b.id),
      },
    ]);
    return send(
      [
        "Найдено книг — " + matches.length,
        ...lines,
        matches.length > 5
          ? "Показаны первые пять. Уточните название или автора."
          : "Откройте книгу для бронирования или записи в очередь.",
      ].join("\n\n"),
      [...links, ...menu],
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
  const more = q && /^(waiting|favorites):(\d{1,6})$/.exec(cmd);
  const favorites =
    cmd === "favorites" ||
    cmd === "/favorites" ||
    (more && more[1] === "favorites");
  if (cmd === "waiting" || cmd === "/waiting" || favorites || more) {
    const offset = more ? Number(more[2]) : 0;
    const kind = favorites ? "favorites:" : "waiting:";
    let rows: {
      book_code: string;
      title: string;
      available: boolean;
      position?: string;
    }[];
    if (favorites) {
      const ids = await savedBooks(user.reader_id);
      const books = ids.length ? (await catalogue()).items : [];
      const byId = new Map(books.map((b) => [b.id, b]));
      rows = ids
        .flatMap((id) => {
          const book = byId.get(id);
          return book
            ? [
                {
                  book_code: id,
                  title: book.title,
                  available: book.available.length > 0,
                },
              ]
            : [];
        })
        .sort((a, b) => Number(b.available) - Number(a.available))
        .slice(offset, offset + 6);
    } else {
      rows = (
        await pool.query(
          `select b.title,w.book_code,(select count(*) from ${activeQueue} x where x.book_code=w.book_code and x.id<=w.id) position,
       exists(select from edition_copy e join book b using(book_code) left join live_hold h using(book_code)
          where e.edition=w.book_code and ${freeCopy}) available
       from waiting w join book b using(book_code) where w.reader_id=$1 order by available desc,w.id limit 6 offset $2`,
          [user.reader_id, offset],
        )
      ).rows;
    }
    if (!rows.length && offset)
      return send(
        favorites
          ? "Список изменился. Откройте избранное заново."
          : "Очередь изменилась. Откройте лист ожидания заново.",
      );
    if (!rows.length)
      return send(
        favorites
          ? "В избранном пока нет книг. Войдите на сайт и нажмите сердечко в каталоге."
          : "Лист ожидания пуст. Если все экземпляры заняты, откройте книгу в каталоге и встаньте в очередь.",
      );
    const entries = rows.slice(0, 5);
    const lines = entries.map(
      (w, i) =>
        offset +
        i +
        1 +
        ". «" +
        w.title.slice(0, 150) +
        "» — " +
        (w.available
          ? "можно забронировать"
          : favorites
            ? "все экземпляры заняты"
            : "позиция " + w.position),
    );
    const links = entries.map((w, i) => [
      {
        text: offset + i + 1 + ". " + w.title.slice(0, 48),
        url: site + "books/" + encodeURIComponent(w.book_code),
      },
    ]);
    const pages = [];
    if (offset)
      pages.push({
        text: "← Назад",
        callback_data: kind + Math.max(0, offset - 5),
      });
    if (rows.length > 5)
      pages.push({ text: "Далее →", callback_data: kind + (offset + 5) });
    return send(
      [
        favorites ? "Избранное на сайте" : "Лист ожидания",
        ...lines,
        "Откройте книгу, чтобы проверить наличие.",
      ].join("\n"),
      [
        ...links,
        ...(pages.length ? [pages] : []),
        [{ text: "Кабинет", url: site + "reservations" }],
        ...menu,
      ],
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
  const urgent = cmd === "/today" || (!!q && cmd === "today");
  const date = today();
  if (!urgent && !["list", "/list", "/start"].includes(cmd))
    return send("Команда не найдена. Список команд — /help.");
  // Issued reservations are already in loan. Reading the two sets in one
  // snapshot avoids both duplicates and missed checkouts during handover.
  const { rows: active } = await pool.query(
    `select * from (select b.title,h.id,h.expires_at,null::int loan_id,null::timestamp due_date,false renewed,false waiting_for_return,
      (h.expires_at - interval '1 microsecond') at time zone 'Europe/Moscow' deadline
      from live_hold h join book b using(book_code) where h.reader_id=$1
      union all
      select b.title,null,null,l.loan_id,l.due_date,l.renewed,${waitingForReturn},l.due_date
      from loan l join book b using(book_code) left join edition_copy e using(book_code) where l.reader_id=$1 and l.return_date is null
      ) items where not $2::boolean or deadline::date <= $3::date
      order by deadline, title, id, loan_id limit 20`,
    [user.reader_id, urgent, date],
  );
  if (!active.length)
    return send(
      urgent
        ? "На сегодня нет броней к получению, возвратов или просрочек."
        : "Сейчас нет действующих броней и выдач.",
    );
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
          : (overdue
              ? "Срок истёк "
              : h.due_date.slice(0, 10) === date
                ? "Вернуть сегодня, "
                : "Вернуть до ") +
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
  if (local.toISOString().endsWith("T00:00:00.000Z"))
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
  const eligible = `with events as (
 select l.reader_id,'due:'||l.loan_id||':'||l.due_date as event,
 'Верните «'||title||'» до '||to_char(l.due_date,'DD.MM.YYYY') as msg,
 null::timestamptz expires_at,null::text edition
 from loan l join book using(book_code) where l.return_date is null and l.due_date::date between $1::date and $1::date+1
 union all select w.reader_id,'wait:'||w.id,'В библиотеке доступна книга «'||b.title||'». Проверьте наличие в каталоге.', null,w.book_code
 from waiting w join book b using(book_code) where exists(
 select from edition_copy e join book b using(book_code) left join live_hold h using(book_code)
 where e.edition=w.book_code and ${freeCopy})
 union all select h.reader_id,'hold:'||h.id,'Бронь №'||h.id||' оформлена. Книга «'||b.title||'» ждёт вас.', h.expires_at,null
 from live_hold h join book b using(book_code) join bot_link t using(reader_id) where h.created_at>=t.linked_at)
 select e.*,chat_id from events e join bot_link using(reader_id) join app_user using(reader_id) join reader using(reader_id)
 left join bot_delivery d using(reader_id,event)
 where role='reader' and is_active and status='active' and chat_id is not null and d.event is null`;
  const { rows } = await pool.query(
    `${eligible} order by expires_at nulls last,event,reader_id limit 40`,
    [today()],
  );
  for (const { reader_id, event, chat_id } of rows) {
    // A previous send can take seconds. Re-read the event, recipient and permission
    // in the same statement that claims the delivery, before contacting Telegram.
    const claim = await pool.query(
      `with current_event as (
       ${eligible} and e.reader_id=$2 and e.event=$3 and chat_id=$4
    ), claimed as (
       insert into bot_delivery(reader_id,event) select reader_id,event from current_event
       on conflict do nothing returning reader_id,event,sent_at::text as receipt
    ) select * from current_event join claimed using(reader_id,event)`,
      [today(), reader_id, event, chat_id],
    );
    if (!claim.rowCount) continue;
    const { msg, expires_at, edition, receipt } = claim.rows[0];
    const buttons = edition
      ? [
          [
            {
              text: "Открыть книгу",
              url: site + "books/" + encodeURIComponent(edition),
            },
          ],
          ...menu,
        ]
      : menu;
    try {
      await telegram("sendMessage", {
        chat_id,
        text: expires_at ? msg + " " + pickup(expires_at) : msg,
        reply_markup: { inline_keyboard: buttons },
      });
    } catch {
      await pool.query(
        "delete from bot_delivery where reader_id=$1 and event=$2 and sent_at=$3::timestamptz",
        [reader_id, event, receipt],
      );
    }
  }
}
