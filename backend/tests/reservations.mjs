import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { isolated } from "./db.mjs";
process.env.JWT_SECRET = randomUUID();
await isolated(async () => {
  const { migrate, pool } = await import("../dist/db.js");
  await migrate();
  const { write } = await import("../dist/users.js");
  // A monorepo function may start in the checkout root, outside backend.
  const cwd = process.cwd();
  process.chdir("..");
  const { app } = await import("../dist/app.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function call(path, token, body, status = 200) {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    const data = response.status === 204 ? {} : await response.json();
    if (status)
      assert.equal(
        response.status,
        status,
        path + " " + JSON.stringify(data).slice(0, 120),
      );
    return { ...data, http: response.status };
  }
  try {
    await pool.query(
      "insert into reader(reader_id,fio,group_name) values ('a','Анна','01'),('b','Борис','02');insert into book(book_code,title,author,year,udk) values ('i','Тест','Автор',2000,'82'),('j','Тест','Автор',2000,'82')",
    );
    if (existsSync(new URL("../public/site/index.html", import.meta.url))) {
      for (const [path, status] of [
        ["", 200],
        ["catalog", 200],
        ["reservations", 200],
        ["books/i", 200],
        ["books/unknown", 404],
        ["books/", 404],
        ["missing", 404],
      ]) {
        const page = await fetch(new URL("/site/" + path, url));
        assert.equal(page.status, status, path);
        assert.match(await page.text(), /id="root"/);
      }
      const spec = await fetch(new URL("/openapi.json", url));
      assert.equal(spec.status, 200);
      assert.ok((await spec.json()).paths["/reader/library"]);
      const html = await (await fetch(new URL("/site/", url))).text();
      const assets = [
        ...html.matchAll(/(?:src|href)="(\/site\/assets\/[^"]+\.(?:js|css))"/g),
      ];
      assert.ok(assets.length >= 2);
      for (const [, asset] of assets) {
        const file = await fetch(new URL(asset, url));
        assert.equal(file.status, 200);
        assert.match(file.headers.get("content-type"), /css|javascript/);
      }
      console.log(
        "OK: monorepo entry point, JS, CSS, OpenAPI, book links and HTML 404",
      );
    }
    process.chdir(cwd);
    async function login(login, role = "reader") {
      const password = randomUUID();
      await write(null, "users", {
        login,
        full_name: login,
        role,
        password,
        ...(role === "reader" ? { reader_id: login } : {}),
      });
      return (await call("auth/login", null, { login, password })).token;
    }
    const a = await login("a"),
      b = await login("b"),
      staff = await login("staff", "librarian");
    const background = (path) =>
      fetch(url + path, {
        headers: { Authorization: "Bearer " + a, "X-Biblio-Background": "1" },
      });
    const lastSeen = async () =>
      (
        await pool.query(
          "select last_seen::text as seen from sessions join app_user using(user_id) where login='a'",
        )
      ).rows[0].seen;
    await pool.query(
      "update sessions set last_seen=now()-interval '1 hour' where user_id=(select user_id from app_user where login='a')",
    );
    const prior = await lastSeen();
    for (const path of ["auth/me", "reservations", "reader/library"]) {
      const res = await background(path);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      await res.json();
    }
    assert.equal(await lastSeen(), prior);
    assert.equal((await background("staff/history")).status, 403);
    await call("auth/me", a);
    assert.notEqual(await lastSeen(), prior);
    console.log(
      "OK: passive refresh preserves inactivity timeout and permissions",
    );
    await call("readers", a, undefined, 403);
    const stock = (query = {}) => call("staff/stock", staff, query);
    await call("staff/stock", a, {}, 403);
    await call("staff/stock", staff, { lookup: " " }, 422);
    await call("staff/stock", staff, { lookup: "x".repeat(65) }, 422);
    assert.equal((await stock()).free, 2);
    await pool.query(
      "update book set inventory_no='INV-09' where book_code='j'",
    );
    assert.equal(
      (await stock({ lookup: " INV-09 " })).matches[0].book_code,
      "j",
    );
    assert.deepEqual((await stock({ lookup: "%" })).matches, []);
    const inventory = () => call("staff/inventory", staff);
    await call("staff/inventory", null, undefined, 401);
    await call("staff/inventory", a, undefined, 403);
    await call(
      "staff/inventory",
      await login("inventory-admin", "admin"),
      undefined,
      403,
    );
    const stockSnapshot = await call(
      "staff/inventory",
      await login("inventory-head", "head"),
    );
    assert.ok(Date.parse(stockSnapshot.taken_at));
    assert.deepEqual(stockSnapshot.items, [
      {
        book_code: "i",
        inventory_no: null,
        title: "Тест",
        author: "Автор",
        state: "free",
      },
      {
        book_code: "j",
        inventory_no: "INV-09",
        title: "Тест",
        author: "Автор",
        state: "free",
      },
    ]);
    assert.deepEqual((await inventory()).items, stockSnapshot.items);
    console.log(
      "OK: staff inventory snapshot, roles, codes and field allowlist",
    );
    await call("reservations", a, { reader_id: "b", book_code: "i" }, 422);
    for (const days of [0, -1, 31, 1.5, "7", null])
      await call("reservations", a, { book_code: "i", days }, 422);
    function checkDuration(hold, days) {
      assert.equal(
        Date.parse(hold.expires_at) - Date.parse(hold.created_at),
        days * 86400000,
      );
    }
    const short = await call(
      "reservations",
      a,
      { book_code: "i", days: 1 },
      201,
    );
    checkDuration(short, 1);
    const heldStock = await stock({ lookup: "i" });
    assert.equal(
      (await inventory()).items.find((b) => b.book_code === "i").state,
      "held",
    );
    assert.equal(heldStock.held, 1);
    assert.equal(heldStock.matches[0].state, "held");
    assert.ok(!JSON.stringify(heldStock).includes("reader_id"));
    await call("reservations/" + short.id + "/cancel", a, {});
    const pair = await Promise.all(
      [a, b].map((t) => call("reservations", t, { book_code: "i" }, 0)),
    );
    assert.deepEqual(pair.map((x) => x.http).sort(), [201, 409]);
    const idx = pair.findIndex((x) => x.http === 201),
      owner = [a, b][idx],
      other = [a, b][1 - idx];
    const path = "reservations/" + pair[idx].id;
    checkDuration(pair[idx], 2);
    assert.deepEqual((await call("catalog")).items[0].available, ["j"]);
    assert.equal((await call("reservations", other)).items.length, 0);
    await call(path + "/cancel", other, {}, 409);
    await call(path + "/issue", owner, {}, 403);
    await call("reservations", owner, { book_code: "j" }, 409);
    await call("loans", staff, { reader_id: "b", book_code: "i" }, 409);
    const sync = "sync/reservation-loans";
    await call(sync, owner, undefined, 403);
    assert.deepEqual((await call(sync, staff)).items, []);
    await call("reader/library", staff, undefined, 403);
    await call("reader/ticket", staff, {}, 403);
    await call(
      "reader/favorites",
      owner,
      { book_code: "i", saved: true, reader_id: "b" },
      422,
    );
    for (let i = 0; i < 2; i++)
      assert.deepEqual(
        (await call("reader/favorites", owner, { book_code: "i", saved: true }))
          .favorites,
        ["i"],
      );
    assert.deepEqual((await call("reader/library", other)).favorites, []);
    assert.deepEqual(
      (await call("reader/favorites", owner, { book_code: "i", saved: false }))
        .favorites,
      [],
    );
    const first = (await call("reader/ticket", owner, {})).code;
    const ticket = (await call("reader/ticket", owner, {})).code;
    const wrong = (await call("reader/ticket", other, {})).code;
    await call("staff/scan", owner, { ticket }, 403);
    await call("staff/scan", staff, { ticket: first }, 409);
    await call("staff/scan", staff, { ticket: "bad" }, 422);
    assert.equal(
      (await call("staff/scan", staff, { ticket })).reader_id,
      pair[idx].reader_id,
    );
    await call(path + "/issue", staff, { ticket: wrong }, 409);
    await pool.query(
      "update pickup_ticket set expires_at=now() where code=$1",
      [wrong],
    );
    await call("staff/scan", staff, { ticket: wrong }, 409);
    assert.equal((await call("catalog")).items[0].weekly_reservations, 1);
    const issue = await call(path + "/issue", staff, { ticket }, 201);
    assert.equal(
      (await call("reader/library", owner)).loans[0].loan_id,
      issue.loan_id,
    );
    assert.equal((await call("reader/library", other)).loans.length, 0);
    console.log(
      "OK: favorites, history isolation, weekly ranking, staff scan, expiry and QR issue",
    );
    assert.equal(issue.due_date.slice(0, 10), "2026-12-15");
    const reading = (token, body, status = 204) =>
      call("reader/reading", token, body, status);
    const review = {
      kind: "review",
      book_code: "i",
      stars: 5,
      body: "Прочитано",
    };
    await call("reservations", owner, { book_code: "j" }, 409);
    await reading(owner, review, 403);
    await reading(staff, review, 403);
    await reading(owner, { kind: "profile", avatar: 3, goal: 15 });
    await reading(owner, {
      kind: "shelf",
      book_code: "i",
      shelf: "reading",
      progress: 63,
    });
    const profile = (await call("reader/library", owner)).reading;
    assert.equal(profile.goal, 15);
    assert.equal(profile.shelves[0].progress, 63);
    assert.equal(
      (await call("reader/library", other)).reading.shelves.length,
      0,
    );
    const extension = "reader/loans/" + issue.loan_id + "/renew";
    await call(extension, other, {}, 404);
    await call(extension, staff, {}, 403);
    const wait = { kind: "wait", book_code: "i", join: true };
    await reading(other, wait, 409);
    await pool.query("update book set status='on_loan' where book_code='j'");
    await Promise.all([reading(other, wait), reading(other, wait)]);
    assert.equal(
      (await call("reader/library", other)).reading.waiting.length,
      1,
    );
    assert.equal(
      (await call("reservations", staff)).items.find(
        (h) => h.id === pair[idx].id,
      ).waiting_count,
      1,
    );
    assert.equal(
      (await call("reservations", owner)).items.find(
        (h) => h.id === pair[idx].id,
      ).waiting_count,
      null,
    );
    assert.equal(
      (await call("reader/library", owner)).loans[0].waiting_for_return,
      true,
    );
    await call(extension, owner, {}, 409);
    await reading(other, { ...wait, join: false });
    await pool.query("update book set status='available' where book_code='j'");
    const race = await Promise.all(
      [1, 2].map(() => call(extension, owner, {}, 0)),
    );
    assert.deepEqual(race.map((r) => r.http).sort(), [200, 409]);
    assert.equal(
      race.find((r) => r.http === 200).due_date.slice(0, 10),
      "2026-12-22",
    );
    await call("staff/history", owner, undefined, 403);
    const snapshot = (await call(sync, staff)).items;
    assert.equal(snapshot.length, 1);
    assert.equal(snapshot[0].external_loan_id, issue.external_loan_id);
    assert.equal(snapshot[0].reservation_id, pair[idx].id);
    assert.equal(snapshot[0].return_date, null);
    await call(path + "/issue", staff, {}, 409);
    assert.equal((await call("reservations", owner)).items[0].state, "issued");
    // Return an older loan after a newer cancellation.
    const newer = await call("reservations", other, { book_code: "j" }, 201);
    await call("reservations/" + newer.id + "/cancel", other, {});
    const back = await call("loans/" + issue.loan_id + "/return", staff, {});
    assert.equal(
      (await call("staff/history", staff)).items[0].id,
      pair[idx].id,
    );
    await reading(owner, review);
    assert.equal((await call("reviews/i")).items[0].body, review.body);
    assert.equal((await call("catalog")).items[0].rating, 5);
    assert.equal(
      (await call("staff/history", staff)).items.find(
        (x) => x.id === pair[idx].id,
      ).state,
      "returned",
    );
    await reading(owner, { ...review, stars: 0 });
    assert.equal((await call("reviews/i")).items.length, 0);
    await call("telegram", owner, {}, 403);
    await call("reminders", owner, undefined, 403);
    const { webhook, reminders } = await import("../dist/bot.js");
    const realFetch = globalThis.fetch;
    try {
      let beforeGetMe, beforeSend;
      let buttons;
      const messages = [];
      globalThis.fetch = async (url, init) => {
        if (!String(url).startsWith("https://api.telegram.org/"))
          return realFetch(url, init);
        if (String(url).endsWith("/getMe")) await beforeGetMe?.();
        const data = JSON.parse(init.body);
        if (data.text) {
          await beforeSend?.(data);
          messages.push(data.text);
          buttons = data.reply_markup?.inline_keyboard.flat();
        }
        return Response.json({ ok: true, result: { username: "test_bot" } });
      };
      process.env.TELEGRAM_BOT_TOKEN = "test";
      const key = (process.env.TELEGRAM_WEBHOOK_SECRET = randomUUID());
      const binding = await call("reader/telegram", owner, { detach: false });
      const start = "/start " + new URL(binding.url).searchParams.get("start");
      const msg = (text, id = 345) =>
        webhook(key, { message: { chat: { id, type: "private" }, text } });
      await msg("/help", 346);
      for (const command of [
        "/search",
        "/list",
        "/today",
        "/favorites",
        "/waiting",
        "/stop",
      ])
        assert.ok(messages.at(-1).includes(command), command);
      await msg("/search", 346);
      assert.match(messages.at(-1), /от 2 до 120/);
      for (const gap of [" ", "\n", "\t", "\u00a0"]) {
        await msg("/search" + gap + "автор ТЕСТ", 346);
        assert.match(messages.at(-1), /Найдено книг — 1.*В наличии/s);
        assert.ok(
          buttons.some(
            (b) => b.url === "https://bibliouchet-api.vercel.app/site/books/i",
          ),
        );
      }
      await msg("/searching автор", 346);
      assert.doesNotMatch(messages.at(-1), /Найдено книг/);
      await msg("несуществующая", 346);
      assert.match(messages.at(-1), /не нашлось/);
      await msg("/today", 346);
      assert.match(messages.at(-1), /Подключить/);
      await msg("/favorites", 346);
      assert.match(messages.at(-1), /Подключить/);
      await msg("/waiting", 346);
      assert.match(messages.at(-1), /Подключить/);
      await msg(start);
      assert((await call("reader/library", owner)).reading.linked);
      await msg(start, 346);
      assert.match(messages.at(-1), /истекла/);
      const h = await call("reservations", owner, { book_code: "i" }, 201);
      await Promise.all([reminders(), reminders()]);
      assert.match(
        messages.find((x) => x.startsWith("Бронь №")),
        /Заберите.*МСК/,
      );
      assert.equal(messages.filter((x) => x.startsWith("Бронь №")).length, 1);
      const oldDemo = process.env.DEMO;
      try {
        process.env.DEMO = "false";
        await msg("/today");
        assert.match(messages.at(-1), /На сегодня нет/);
        await pool.query(
          "update reservation set expires_at=((now() at time zone 'Europe/Moscow')::date + 1)::timestamp at time zone 'Europe/Moscow' where id=$1",
          [h.id],
        );
        await msg(" /today ");
        assert.match(messages.at(-1), /Заберите до конца дня .*МСК/);
        assert.ok(buttons.some((b) => b.callback_data === "ask:" + h.id));
      } finally {
        if (oldDemo === undefined) delete process.env.DEMO;
        else process.env.DEMO = oldDemo;
      }
      await webhook(key, {
        callback_query: {
          id: "q",
          data: "cancel:" + h.id,
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /отменена/);
      await pool.query(`insert into book(book_code,title,author,year,udk)
        select 'p'||i,'Повесть '||i,'А',2000,'82' from generate_series(1,6) i`);
      await pool.query(
        "insert into waiting(reader_id,book_code) select $1,'p'||i from generate_series(1,6) i order by i",
        [pair[idx].reader_id],
      );
      await msg("/favorites");
      assert.match(messages.at(-1), /пока нет книг/);
      await pool.query(
        "insert into favorite(reader_id,book_code) select $1,'p'||i from generate_series(1,6) i",
        [pair[idx].reader_id],
      );
      await pool.query("update book set status='on_loan' where book_code='p1'");
      await msg("/favorites");
      assert.match(messages.at(-1), /Избранное на сайте/);
      assert.ok(!messages.at(-1).includes("Повесть 1"));
      assert.ok(buttons.some((b) => b.callback_data === "favorites:5"));
      await webhook(key, {
        callback_query: {
          id: "favorites",
          data: "favorites:5",
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /Повесть 1.*заняты/);
      assert.ok(buttons.some((b) => b.url?.endsWith("/books/p1")));
      assert.ok(buttons.some((b) => b.callback_data === "favorites:0"));
      await pool.query("delete from favorite where book_code like 'p%'");
      await pool.query(
        "update book set status='available' where book_code='p1'",
      );
      console.log("OK: private Telegram favorites and available-first paging");
      await msg("/waiting");
      assert.ok(buttons.some((b) => b.callback_data === "waiting:5"));
      await webhook(key, {
        callback_query: {
          id: "next",
          data: "waiting:5",
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /6\. «Повесть 6»/);
      assert.ok(buttons.some((b) => b.callback_data === "waiting:0"));
      // Simulate availability changing while Telegram is sending the first item.
      const deliveries = messages.length;
      beforeSend = async () => {
        beforeSend = undefined;
        await pool.query(
          "update book set status='on_loan' where book_code like 'p%'",
        );
      };
      await reminders();
      assert.equal(messages.length, deliveries + 1);
      const firstLink = buttons.find((b) => b.text === "Открыть книгу");
      assert.ok(firstLink?.url.includes("/books/p"));
      await pool.query(
        "update book set status='available' where book_code like 'p%'",
      );
      beforeSend = async () => {
        beforeSend = undefined;
        throw Error("mock network failure");
      };
      await reminders();
      assert.equal(messages.length, deliveries + 5);
      await Promise.all([reminders(), reminders()]);
      assert.equal(new Set(messages.slice(deliveries)).size, 6);
      assert.equal(messages.length, deliveries + 6);
      console.log(
        "OK: stale Telegram batches, retry after outage and concurrent delivery",
      );
      await pool.query("delete from waiting where book_code like 'p%'");
      await pool.query("delete from book where book_code like 'p%'");
      await webhook(key, {
        callback_query: {
          id: "stale",
          data: "waiting:5",
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /Очередь изменилась/);
      // A regular desk checkout bypasses reservations. Resolve the wait for
      // any copy of this edition and offer renewal once, just as on the site.
      await pool.query(
        "insert into waiting(reader_id,book_code) values($1,'i')",
        [pair[idx].reader_id],
      );
      await msg("/waiting");
      assert.match(messages.at(-1), /Тест.*можно забронировать/);
      assert.ok(buttons.some((b) => b.url?.endsWith("/books/i")));
      await pool.query(
        "update book set status='on_loan' where book_code in ('i','j')",
      );
      await msg("/waiting");
      assert.match(messages.at(-1), /Тест.*позиция 1/);
      const shortage = await stock();
      assert.equal(shortage.conflicts, 2);
      assert.deepEqual(shortage.examples, ["i", "j"]);
      assert.equal(shortage.shortages[0].waiting, 1);
      await pool.query(
        "update book set status='available' where book_code in ('i','j')",
      );
      const deskIssue = await call(
        "loans",
        staff,
        { reader_id: pair[idx].reader_id, book_code: "j" },
        201,
      );
      assert.deepEqual(
        (await call("reader/library", owner)).reading.waiting,
        [],
      );
      await msg("/waiting");
      assert.match(messages.at(-1), /Лист ожидания пуст/);
      await pool.query(
        "update book set status='available' where book_code='j'",
      );
      const conflict = await stock({ lookup: "j" });
      assert.equal(
        (await inventory()).items.find((b) => b.book_code === "j").state,
        "conflict",
      );
      assert.equal(conflict.matches[0].state, "conflict");
      await assert.rejects(
        write(null, "books", { status: "written_off" }, "j"),
        /Сначала верните книгу/,
      );
      assert.deepEqual((await call("catalog")).items[0].available, ["i"]);
      await call("reservations", other, { book_code: "j" }, 409);
      await pool.query("update book set status='on_loan' where book_code='j'");
      assert.equal((await stock()).issued, 1);
      console.log("OK: staff stock, demand, inventory lookup and quarantine");
      const {
        rows: [original],
      } = await pool.query(
        "select issue_date,due_date from loan where loan_id=$1",
        [deskIssue.loan_id],
      );
      await pool.query(
        "update loan set issue_date='2026-11-27', due_date='2026-12-01' where loan_id=$1",
        [deskIssue.loan_id],
      );
      await webhook(key, {
        callback_query: {
          id: "today",
          data: "today",
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /Вернуть сегодня, 01.12.2026/);
      await pool.query(
        "update loan set due_date='2026-11-30' where loan_id=$1",
        [deskIssue.loan_id],
      );
      await msg("/today");
      assert.match(messages.at(-1), /Срок истёк 30.11.2026/);
      assert.ok(!buttons.some((b) => b.callback_data?.startsWith("renew:")));
      await pool.query(
        "update loan set issue_date=$2,due_date=$3 where loan_id=$1",
        [deskIssue.loan_id, original.issue_date, original.due_date],
      );
      await msg("/start");
      assert.match(messages.at(-1), /Тест.*\nВернуть до/);
      await msg("/list");
      assert.equal(messages.at(-1), messages.at(-2));
      await pool.query(
        "insert into waiting(reader_id,book_code) values($1,'i')",
        [pair[idx].reader_id === "a" ? "b" : "a"],
      );
      await msg("/start");
      assert.match(messages.at(-1), /ждёт другой читатель/);
      assert.ok(!buttons.some((b) => b.callback_data?.startsWith("renew:")));
      await reading(other, { ...wait, join: false });
      await msg("/start");
      const renewButton = buttons.find(
        (b) => b.callback_data === "renew:" + deskIssue.loan_id,
      );
      assert.ok(renewButton);
      await webhook(key, {
        callback_query: {
          id: "extend",
          data: renewButton.callback_data,
          message: { chat: { id: 345, type: "private" } },
        },
      });
      assert.match(messages.at(-1), /Новый срок возврата/);
      await msg("/start");
      assert.match(messages.at(-1), /уже продлён/);
      assert(!buttons.some((b) => b.callback_data?.startsWith("renew:")));
      await call("loans/" + deskIssue.loan_id + "/return", staff, {});
      await msg("/start");
      assert.match(messages.at(-1), /нет действующих/);
      await msg("/stop");
      assert(!(await call("reader/library", owner)).reading.linked);

      await write(null, "readers", {
        reader_id: "guard",
        fio: "Сверка",
        group_name: "03",
      });
      let guard = await login("guard");
      const user = String((await call("auth/me", guard)).user_id);
      const oldQR = (await call("reader/ticket", guard, {})).code;
      const bind = async () =>
        "/start " +
        new URL(
          (await call("reader/telegram", guard, { detach: false })).url,
        ).searchParams.get("start");
      const oldLink = await bind();
      await write(null, "readers", { status: "blocked" }, "guard");
      await call("reader/library", guard, undefined, 401);
      await write(null, "readers", { status: "active" }, "guard");
      await call("staff/scan", staff, { ticket: oldQR }, 409);
      await msg(oldLink, 347);
      assert.match(messages.at(-1), /истекла/);
      const password = randomUUID();
      await write(null, "users", { password }, user);
      const relogin = async () =>
        (await call("auth/login", null, { login: "guard", password })).token;
      guard = await relogin();
      const lastLink = await bind();
      await msg(lastLink, 347);
      assert((await call("reader/library", guard)).reading.linked);
      await pool.query(
        "insert into waiting(reader_id,book_code) values('guard','i')",
      );
      await write(null, "users", { is_active: false }, user);
      await call("auth/me", guard, undefined, 401);
      await write(null, "users", { is_active: true }, user);
      guard = await relogin();
      const after = (await call("reader/library", guard)).reading;
      assert(!after.linked);
      assert.deepEqual(after.waiting, []);
      await msg(await bind(), 347);
      beforeGetMe = () =>
        write(null, "users", { password: randomUUID() }, user);
      await call("reader/telegram", guard, { detach: false }, 401);
      assert.equal(
        (await pool.query("select from bot_link where reader_id='guard'"))
          .rowCount,
        0,
      );
      console.log(
        "OK: QR, Telegram and queue revocation across reader and account changes",
      );
    } finally {
      globalThis.fetch = realFetch;
      delete process.env.TELEGRAM_BOT_TOKEN;
      delete process.env.TELEGRAM_WEBHOOK_SECRET;
    }
    console.log(
      "OK: reading, concurrent renew, queue, reviews, staff history, Telegram mock",
    );
    const history = await call("staff/history", staff);
    assert.equal(history.items[0].state, "cancelled");
    assert.ok(Date.parse(history.items[0].closed_at));
    const closed = [{ ...snapshot[0], return_date: back.return_date }];
    assert.deepEqual((await call(sync, staff)).items, closed);
    assert.deepEqual((await call(sync, staff)).items, closed);
    assert.equal(
      (await call("reservations", owner)).items.find(
        (x) => x.id === pair[idx].id,
      ).state,
      "returned",
    );
    const next = await call("reservations", other, { book_code: "i" }, 201);
    await pool.query(
      "update reservation set created_at=now()-interval '49 hours',expires_at=now()-interval '1 hour' where id=$1",
      [next.id],
    );
    await call("reservations/" + next.id + "/issue", staff, {}, 409);
    const last = await call("reservations", owner, { book_code: "i" }, 201);
    await call("reservations/" + last.id + "/cancel", owner, {});
    assert.deepEqual((await call("catalog")).items[0].available, ["i", "j"]);
    await pool.query("update reader set status='blocked' where reader_id='a'");
    await call("reservations", a, { book_code: "i" }, 403);
    const readerCount = async () =>
      (await pool.query("select count(*)::int n from reader")).rows[0].n;
    const beforeRegistration = await readerCount();
    const form = {
      fio: "Петров Пётр Сергеевич",
      email: "Reader@Example.org",
      phone: "8 (900) 000-00-01",
      password: "ЯёZ9!№",
    };
    for (const invalid of [
      { role: "admin" },
      { reader_id: "a" },
      { email: "bad" },
      { phone: "123" },
      { phone: "+375291234567" },
      { phone: "+7900123456" },
      { phone: "+790012345678" },
      { fio: "1" },
      { password: "short" },
      { password: "x".repeat(26) },
      { password: "пар оль" },
      { password: "hello🙂" },
    ]) {
      await call("auth/register", null, { ...form, ...invalid }, 422);
    }
    const attempts = await Promise.all(
      [1, 2].map(() => call("auth/register", null, form, 0)),
    );
    assert.deepEqual(attempts.map((r) => r.http).sort(), [201, 409]);
    const account = attempts.find((r) => r.http === 201);
    assert.equal(account.role, "reader");
    assert.match(account.reader_id, /^WEB[A-F0-9]{12}$/);
    await call(
      "auth/register",
      null,
      {
        ...form,
        password: "x".repeat(25),
        phone: "+79000000002",
        email: "reader@example.org",
      },
      409,
    );
    await call(
      "auth/register",
      null,
      { ...form, email: "other@example.org", phone: "+79000000001" },
      409,
    );
    assert.equal(await readerCount(), beforeRegistration + 1);
    for (const login of [
      "reader@example.org",
      "9000000001",
      "+7 (900) 000-00-01",
    ]) {
      const session = await call("auth/login", null, {
        login,
        password: form.password,
      });
      assert.equal(session.reader_id, account.reader_id);
    }
    await call(
      "auth/login",
      null,
      { login: form.email, password: "incorrect" },
      401,
    );
    await call(sync, account.token, undefined, 403);
    const readers = (await call(sync, staff)).readers;
    assert.deepEqual(readers, [
      {
        reader_id: account.reader_id,
        fio: form.fio,
        phone: "+79000000001",
        email: "reader@example.org",
        group_name: "Без группы",
      },
    ]);
    // Calendar dates use actual library time, independently of historical fixtures.
    process.env.DEMO = "false";
    const { today } = await import("../dist/db.js");
    const base = Date.parse(today());
    const day = (offset) =>
      new Date(base + offset * 86400000).toISOString().slice(0, 10);
    for (const due_date of [day(-1), day(31), "2026-02-29", null]) {
      await call(
        "reservations",
        account.token,
        { book_code: "j", due_date },
        422,
      );
    }
    const sameDay = await call(
      "reservations",
      account.token,
      { book_code: "j", due_date: day(0), days: 30 },
      201,
    );
    assert.equal(sameDay.requested_due_date, day(0));
    const week = (await stock()).schedule;
    assert.deepEqual(
      week.map((s) => s.day),
      Array.from({ length: 7 }, (_, i) => day(i)),
    );
    assert.equal(week[0].pickups, 1);
    assert.equal(week[1].pickups, 0);
    assert.equal(
      (await call("reservations", staff)).items.find((x) => x.id === sameDay.id)
        .deadline_days,
      0,
    );
    const zone = process.env.LIBRARY_TZ || "Europe/Moscow";
    const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
    assert.equal(localDate.format(Date.parse(sameDay.expires_at) - 1), day(0));
    assert.equal(localDate.format(Date.parse(sameDay.expires_at)), day(1));
    await call("reservations/" + sameDay.id + "/cancel", account.token, {});
    assert.equal((await stock()).schedule[0].pickups, 0);
    await pool.query(
      "insert into book(book_code,title,author,year,udk) values('week','Неделя','Автор',2000,'82')",
    );
    const edge = await call(
      "reservations",
      account.token,
      { book_code: "week", due_date: day(6) },
      201,
    );
    assert.equal((await stock()).schedule[6].pickups, 1);
    const edgeLoan = await call(
      "reservations/" + edge.id + "/issue",
      staff,
      {},
      201,
    );
    const issuedDay = (await stock()).schedule[6];
    assert.equal(issuedDay.returns, 1);
    assert.equal(issuedDay.pickups, 0);
    await call("loans/" + edgeLoan.loan_id + "/return", staff, {});
    assert.equal((await stock()).schedule[6].returns, 0);
    console.log(
      "OK: Moscow schedule, day 0 to day 6, pickup, issue and return",
    );
    assert.equal(
      (await call("reservations", account.token)).items.find(
        (x) => x.id === sameDay.id,
      ).deadline_days,
      null,
    );
    const hold = await call(
      "reservations",
      account.token,
      { book_code: "j", due_date: day(30) },
      201,
    );
    assert.equal(localDate.format(Date.parse(hold.expires_at) - 1), day(30));
    assert.equal(localDate.format(Date.parse(hold.expires_at)), day(31));
    assert.equal(
      (await call("reservations", account.token)).items[0].requested_due_date,
      day(30),
    );
    assert.equal(hold.reader_id, account.reader_id);
    const issued = await call(
      "reservations/" + hold.id + "/issue",
      staff,
      {},
      201,
    );
    const synced = await call(sync, staff);
    assert.equal(issued.due_date.slice(0, 10), day(30));
    assert.equal(
      (await call("reservations", staff)).items.find((x) => x.id === hold.id)
        .deadline_days,
      30,
    );
    assert.ok(
      synced.items.some(
        (item) =>
          item.reader_id === account.reader_id &&
          item.reservation_id === hold.id &&
          item.due_date === issued.due_date,
      ),
    );
    await call("loans/" + issued.loan_id + "/return", staff, {});
    assert.equal(
      (await call("reservations", account.token)).items[0].state,
      "returned",
    );
    process.env.DEMO = "true";
    const { reservationLoans } = await import("../dist/reservations.js");
    // Either participant can win the race at the start of this test.
    await write(null, "readers", { status: "active" }, "a");
    const direct = await call(
      "loans",
      staff,
      {
        book_code: "i",
        reader_id: other === a ? "a" : "b",
      },
      201,
    );
    const local = await reservationLoans(true);
    assert.equal(local.readers.length, beforeRegistration + 1);
    assert.equal(local.items.length, synced.items.length + 2);
    const findDirect = (data) =>
      data.items.find(
        (row) => row.external_loan_id === direct.external_loan_id,
      );
    assert.equal(findDirect(local).reservation_id, null);
    assert.equal(findDirect(await reservationLoans()), undefined);
    await call("loans/" + direct.loan_id + "/return", staff, {});
    assert.ok(findDirect(await reservationLoans(true)).return_date);
    await pool.query(`insert into loan(external_loan_id,reader_id,book_code,
        issue_date,due_date,return_date,status)
      values ('archive','a','i','2020-01-01','2020-01-15','2020-01-02','returned')`);
    assert.equal(
      (await reservationLoans(true)).items.length,
      local.items.length,
    );
    await call("staff/history", owner, { q: "Анна" }, 403);
    await call("staff/history", staff, { page: 0 }, 422);
    await call("staff/history", staff, { q: "a".repeat(181) }, 422);
    await pool.query(`insert into reservation(reader_id,book_code,created_at,expires_at,state)
      select 'a','j','2021-01-01'::timestamptz, '2021-02-01'::timestamptz + i*interval '1 minute','expired'
      from generate_series(1,205) i`);
    const query = "01.02.2021  ИСТЕКЛА Анна автор";
    const archivePage = await call("staff/history", staff, { q: query });
    assert.equal(archivePage.items.length, 200);
    assert.equal(archivePage.has_more, true);
    const older = await call("staff/history", staff, { q: query, page: 2 });
    assert.equal(older.items.length, 5);
    assert.equal(older.has_more, false);
    const sorted = [...archivePage.items, ...older.items].map((r) =>
      Date.parse(r.closed_at),
    );
    assert.deepEqual(
      sorted,
      [...sorted].sort((a, b) => b - a),
    );
    const pastEnd = await call("staff/history", staff, { q: query, page: 3 });
    assert.deepEqual(pastEnd.items, []);
    assert.equal(pastEnd.has_more, false);
    assert.equal(
      new Set([...archivePage.items, ...older.items].map((r) => r.id)).size,
      205,
    );
    assert.equal(
      (await call("staff/history", staff, { q: "01.02.2021 03:01" })).items
        .length,
      1,
    );
    assert.equal(
      (await call("staff/history", staff, { q: "%" })).items.length,
      0,
    );
    console.log("OK: archive permissions, 205 records, dates and paging");
    await pool.query(
      "update sessions set last_seen=now()-interval '9 hours' where user_id=(select user_id from app_user where login='a')",
    );
    assert.equal((await background("auth/me")).status, 401);
    const revocable = (await call("reader/ticket", account.token, {})).code;
    const goodbye = await fetch(url + "auth/logout", {
      method: "POST",
      headers: { Authorization: "Bearer " + account.token },
    });
    assert.equal(goodbye.status, 204);
    await call("staff/scan", staff, { ticket: revocable }, 409);
    console.log(
      "OK: signup, contact uniqueness, rollback, both logins, reader sync and loan",
    );
    console.log(
      "OK: reservation race, access, duplicate, issue, return, expiry, cancellation, blocked reader",
    );
  } finally {
    server.close();
  }
});
