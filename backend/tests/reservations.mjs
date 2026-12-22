import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { isolated } from "./db.mjs";
process.env.JWT_SECRET = randomUUID();
await isolated(async () => {
  const { migrate, pool } = await import("../dist/db.js");
  await migrate();
  const { write } = await import("../dist/users.js");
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
    const data = await response.json();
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
    await call("readers", a, undefined, 403);
    await call("reservations", a, { reader_id: "b", book_code: "i" }, 422);
    const pair = await Promise.all(
      [a, b].map((t) => call("reservations", t, { book_code: "i" }, 0)),
    );
    assert.deepEqual(pair.map((x) => x.http).sort(), [201, 409]);
    const idx = pair.findIndex((x) => x.http === 201),
      owner = [a, b][idx],
      other = [a, b][1 - idx];
    const path = "reservations/" + pair[idx].id;
    assert.deepEqual((await call("catalog")).items[0].available, ["j"]);
    assert.equal((await call("reservations", other)).items.length, 0);
    await call(path + "/cancel", other, {}, 409);
    await call(path + "/issue", owner, {}, 403);
    await call("reservations", owner, { book_code: "j" }, 409);
    await call("loans", staff, { reader_id: "b", book_code: "i" }, 409);
    const sync = "sync/reservation-loans";
    await call(sync, owner, undefined, 403);
    assert.deepEqual((await call(sync, staff)).items, []);
    const issue = await call(path + "/issue", staff, {}, 201);
    const snapshot = (await call(sync, staff)).items;
    assert.equal(snapshot.length, 1);
    assert.equal(snapshot[0].external_loan_id, issue.external_loan_id);
    assert.equal(snapshot[0].reservation_id, pair[idx].id);
    assert.equal(snapshot[0].return_date, null);
    await call(path + "/issue", staff, {}, 409);
    assert.equal((await call("reservations", owner)).items[0].state, "issued");
    const back = await call("loans/" + issue.loan_id + "/return", staff, {});
    const closed = [{ ...snapshot[0], return_date: back.return_date }];
    assert.deepEqual((await call(sync, staff)).items, closed);
    assert.deepEqual((await call(sync, staff)).items, closed);
    assert.equal(
      (await call("reservations", owner)).items[0].state,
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
    console.log(
      "OK: reservation race, access, duplicate, issue, return, expiry, cancellation, blocked reader",
    );
  } finally {
    server.close();
  }
});
