import { isolated } from "./db.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { once } from "node:events";
const root = "../docs/release/demo-2026-12-01/";
const csv = (s) => parse(s, { bom: true, columns: true, delimiter: ";" });
const keys = (a) =>
  a.map((x) => [x.reader_id, x.book_code, +x.days_overdue].join("/")).sort();
const pwd = randomBytes(16).toString("hex");
process.env.JWT_SECRET = randomBytes(32).toString("hex");
await isolated(async () => {
  const { pool, migrate } = await import("../dist/db.js");
  const { app } = await import("../dist/app.js");
  const { write } = await import("../dist/users.js");
  const { ingest } = await import("../dist/import.js");
  await migrate();
  await migrate();
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function request(
    path,
    token,
    body,
    status = 200,
    method = body === undefined ? "GET" : "POST",
  ) {
    const raw = typeof body === "string";
    const r = await fetch(url + path, {
      method,
      headers: {
        authorization: "Bearer " + token,
        "content-type": raw ? "text/csv" : "application/json",
      },
      body: raw ? body : JSON.stringify(body),
    });
    const text = await r.text();
    assert.equal(r.status, status, path + " " + text.slice(0, 200));
    return r.headers.get("content-type")?.includes("json")
      ? JSON.parse(text)
      : text;
  }
  async function account(role, login = role) {
    await write(null, "users", {
      login,
      role,
      full_name: login,
      password: pwd,
    });
    return (await request("auth/login", "", { login, password: pwd })).token;
  }
  try {
    const a = await account("admin"),
      h = await account("head"),
      l = await account("librarian");
    for (let i = 0; i < 2; i++) {
      for (const k of ["books", "readers", "loans"]) {
        const t = performance.now();
        const result =
          k === "books"
            ? await ingest(k, readFileSync(root + k + ".csv"), 1, false, true)
            : await request(
                "imports?entity=" + k,
                a,
                readFileSync(root + k + ".csv", "utf8"),
              );
        console.log(k, result.status, Math.round(performance.now() - t), "ms");
        const n = { books: 500, readers: 300, loans: 2000 }[k];
        assert.equal(result[i ? "rows_skipped" : "rows_ok"], n);
        assert.equal((await request(k, h)).total, n);
        if (k === "loans") assert.ok(performance.now() - t < 30000);
      }
    }
    assert.equal(
      (await pool.query("select count(*)::int n from book where year<1900"))
        .rows[0].n,
      400,
    );
    const badBooks = await request(
      "imports/preview?entity=books",
      a,
      readFileSync(root + "books.csv", "utf8"),
    );
    assert.equal(badBooks.rows_failed, 400);
    assert.equal(
      csv(
        await request("imports/" + badBooks.batch_id + "/errors?format=csv", a),
      ).length,
      400,
    );
    const variants = [
      "",
      "mode=active",
      "group=Учебная группа 03&from=2026-11-01&to=2026-11-30&max_days=7",
      "author=Лев Толстой",
    ];
    const html = readFileSync(root + "Отчёты.html", "utf8")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
    for (const [i, q] of variants.entries()) {
      const path = "reports/overdue?" + q;
      const k = await request("reports/kpi?" + q, h);
      console.log(
        i + 1,
        k.count,
        k.average,
        k.median,
        k.active_overdue,
        k.active,
        k.top_books.map((x) => x.title + " " + x.total_days),
      );
      const t = performance.now();
      const rows = csv(await request(path + "&format=csv", h));
      const ms = Math.round(performance.now() - t);
      console.log("export", ms, "ms");
      assert.ok(ms < 5000);
      assert.deepEqual(
        keys(rows),
        keys(csv(readFileSync(root + "Просрочки-0" + (i + 1) + ".csv"))),
      );
      const json = await request(path + "&limit=500", h);
      if (json.total > 500)
        json.items.push(
          ...(await request(path + "&limit=500&page=2", h)).items,
        );
      assert.deepEqual(
        rows,
        json.items.map((x) =>
          Object.fromEntries(
            Object.entries(x).map(([k, v]) => [k, String(v ?? "")]),
          ),
        ),
      );
      assert.deepEqual(
        [k.count, k.average, k.median, k.active_overdue, k.active],
        [
          [565, 5.33, 4, 80, 80],
          [80, 10.09, 10, 80, 80],
          [4, 3.5, 3.5, 5, 5],
          [42, 5.12, 4, 5, 5],
        ][i],
      );
      const section = html.split("ТОП-5 читателей и книг")[i + 1];
      const refs = [...section.matchAll(/\[([^\]]+)\] — (\d+)/g)];
      assert.deepEqual(
        k.top_readers.map((r) => [r.reader_id, r.total_days]),
        refs.filter((x) => x[1].startsWith("R")).map((x) => [x[1], +x[2]]),
      );
      assert.deepEqual(
        k.top_books.map((r) => r.total_days),
        refs.filter((x) => !x[1].startsWith("R")).map((x) => +x[2]),
      );
      for (const r of k.top_books) assert.ok(section.includes(r.title + " ["));
    }
    const tokens = [h];
    for (let i = 1; i < 10; i++) tokens.push(await account("head", "load" + i));
    for (const path of [
      "books?q=пушкин",
      "readers?q=авдеев",
      "loans?status=overdue",
      "reports/overdue",
      "reports/kpi",
    ]) {
      const times = [];
      await Promise.all(
        tokens.map(async (token) => {
          for (let i = 0; i < 5; i++) {
            const t = performance.now();
            const x = await request(path, token);
            assert.ok(x.total || x.count);
            times.push(performance.now() - t);
          }
        }),
      );
      const p95 = Math.ceil(times.sort((a, b) => a - b)[47]);
      console.log(path, "p95", p95);
      assert.ok(p95 <= 2000);
    }
    await request("settings/policy", l, undefined, 403);
    await request("reports/kpi", l, undefined, 403);
    await request("loans", a, {}, 403);
    assert.ok((await request("audit?q=403", a)).total >= 3);
    await request(
      "books",
      a,
      { book_code: "B", title: "Т", author: "А", year: 1899, udk: "1" },
      422,
    );
    for (const reader_id of ["0001", "0002"])
      await request(
        "readers",
        a,
        { reader_id, fio: "ФИО", group_name: "test" },
        201,
      );
    for (let i = 0; i < 10; i++)
      await request(
        "books",
        a,
        { book_code: "0" + i, title: "Т", author: "А", year: 1900, udk: "1" },
        201,
      );
    const issue = (i, status = 201, r = "0001", d = "2026-11-08") =>
      request(
        "loans",
        l,
        { reader_id: r, book_code: "0" + i, issue_date: d },
        status,
      );
    const patch = (p, b) => request(p, a, b, 200, "PATCH");
    await patch("readers/0001", { status: "blocked" });
    assert.equal((await issue(0, 409)).code, "READER_BLOCKED");
    await patch("readers/0001", { status: "active" });
    await patch("books/09", { status: "written_off" });
    assert.equal((await issue(9, 409)).code, "BOOK_WRITTEN_OFF");
    const first = await issue(0);
    assert.equal(first.days_overdue, 9);
    assert.equal((await issue(0, 409)).code, "BOOK_ALREADY_ON_LOAN");
    for (const [d, n] of [
      ["22", 0],
      ["23", 1],
    ]) {
      const x = await request("reports/kpi?group=test&as_of=2026-11-" + d, h);
      assert.equal(x.total_days, n);
      assert.equal(x.active, 1);
    }
    const ret = "loans/" + first.loan_id + "/return";
    await request(ret, l, { return_date: "2026-11-07" }, 422);
    assert.equal((await request(ret, l, {})).days_overdue, 9);
    await request(ret, l, {}, 409);
    assert.equal(
      (
        await pool.query(
          "select count(*)::int n from loan_status_history where loan_id=$1",
          [first.loan_id],
        )
      ).rows[0].n,
      2,
    );
    assert.equal(
      (await request("reports/kpi?group=test&as_of=2026-11-23", h)).active,
      1,
    );
    assert.equal((await request("reports/kpi?group=test", h)).share, null);
    await patch("settings/policy", { loan_days: 21 });
    assert.equal(
      (await request("books/00", l)).history[0].due_date,
      "2026-11-22T00:00:00",
    );
    assert.equal(
      (await issue(0, 201, "0001", "2026-12-01")).due_date,
      "2026-12-22T00:00:00",
    );
    async function race(pairs) {
      const results = await Promise.all(
        pairs.map(
          async ([r, b]) =>
            (
              await fetch(url + "loans", {
                method: "POST",
                headers: {
                  authorization: "Bearer " + l,
                  "content-type": "application/json",
                },
                body: JSON.stringify({ reader_id: r, book_code: b }),
              })
            ).status,
        ),
      );
      assert.deepEqual(results.sort(), [201, 409]);
    }
    await race([
      ["0002", "01"],
      ["0002", "01"],
    ]);
    for (let i = 2; i <= 4; i++) await issue(i);
    await race([
      ["0001", "05"],
      ["0001", "06"],
    ]);
    assert.equal((await issue(7, 409)).code, "LOAN_LIMIT");
    assert.equal((await request("readers/0001", l)).active_count, 5);
    const input = 'reader_id,fio,group\n0003,"Ф, И",03\n';
    assert.equal(
      (await request("imports/preview?entity=readers", a, input)).rows_ok,
      1,
    );
    await request("readers/0003", l, undefined, 404);
    await pool.query(
      "create function fail_test() returns trigger language plpgsql as $$begin raise exception 'test';end$$;create trigger fail after insert on reader for each row execute function fail_test()",
    );
    const err = await request("imports?entity=readers", a, input, 500);
    assert.equal((await request("imports/" + err.details, a)).status, "failed");
    await request("readers/0003", l, undefined, 404);
    await pool.query("drop trigger fail on reader");
    assert.equal(
      (await request("imports?entity=readers", a, input)).rows_ok,
      1,
    );
    for (const k of ["books", "readers", "loans"])
      assert.ok((await request("exports/" + k, a)).length > 500);
    const due = await issue(8, 201, "0002", "2026-11-10");
    assert.equal(due.days_overdue, 0);
    assert.equal(due.status, "active");
    const saveDemo = process.env.DEMO;
    process.env.DEMO = "false";
    process.env.LIBRARY_TZ = "Europe/Moscow";
    const { today } = await import("../dist/db.js");
    const realDate = Date;
    try {
      globalThis.Date = class extends realDate {
        constructor(...args) {
          if (args.length) super(...args);
          else super("2026-12-02T09:00:00Z");
        }
      };
      assert.equal(today(), "2026-12-02");
      for (let i = 0; i < 2; i++) {
        const x = (await request("books/08", h)).current;
        assert.equal(x.status, "overdue");
        assert.equal(x.days_overdue, 1);
      }
      assert.equal(
        (
          await pool.query(
            "select count(*)::int n from loan_status_history where loan_id=$1",
            [due.loan_id],
          )
        ).rows[0].n,
        2,
      );
    } finally {
      globalThis.Date = realDate;
      process.env.DEMO = saveDemo;
    }
    await request("auth/logout", l, {}, 204);
    await request("auth/me", l, undefined, 401);
    await pool.query("update sessions set last_seen=now()-interval '9 hours'");
    await request("auth/me", h, undefined, 401);
    console.log("HTTP operations, permissions, rollback OK");
  } finally {
    server.close();
  }
  // Регрессия на отдельной схеме той же одноразовой БД.
  await pool.query("create schema early");
  pool.on("connect", (client) => client.query("set search_path=early"));
  const clients = [];
  for (let i = 0; i < 10; i++) {
    const c = await pool.connect();
    await c.query("set search_path=early");
    clients.push(c);
  }
  clients.forEach((c) => c.release());
  await migrate();
  for (const k of ["books", "readers", "loans"]) {
    const b = await ingest(k, readFileSync("../data/T1/" + k + ".csv"), null);
    console.log("T1", k, b.rows_ok, b.rows_failed, b.errors.slice(0, 1));
    assert.equal(b.rows_failed, 0);
  }
  const { report } = await import("../dist/reports.js");
  const early = await report({ as_of: "2026-11-30", limit: 500 }, false, true);
  assert.deepEqual(
    keys(early.items),
    keys(
      parse(readFileSync("../data/golden/overdue-detail.csv"), {
        columns: true,
        bom: true,
      }),
    ),
  );
  const t2 = await ingest(
    "loans",
    readFileSync("../data/T2/loans-invalid.csv"),
    null,
  );
  assert.equal(t2.rows_failed, 8);
  const bad = Buffer.from(
    "loan_id,reader_id,book_code,issue_date,due_date,return_date\n" +
      Array.from(
        { length: 150 },
        (_, i) => "E" + i + ",MISSING,B0001,2026-10-01,2026-10-02,",
      ).join("\n"),
  );
  assert.equal((await ingest("loans", bad, null)).rows_failed, 150);
  console.log("T1 golden", early.total, "T2 8/8 + 150/150 OK");
});
