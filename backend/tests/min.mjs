import { isolated } from "./db.mjs";
import assert from "node:assert/strict";
await isolated(async () => {
  const { pool, migrate } = await import("../dist/db.js");
  const { demo } = await import("../dist/import.js");
  const { report } = await import("../dist/reports.js");
  const { operate } = await import("../dist/loans.js");
  await migrate();
  for (let i = 0; i < 2; i++) {
    await demo();
    for (const [table, n] of Object.entries({
      book: 500,
      reader: 300,
      loan: 2000,
    }))
      assert.equal(
        +(await pool.query("select count(*) from " + table)).rows[0].count,
        n,
      );
  }
  const k = await report({}, true, true);
  console.log(k.count, k.average, k.median, k.active_overdue, k.active);
  assert.equal(k.count, 565);
  await pool.query(
    "insert into app_user(login,role,full_name,password_hash) values('test','head','Тест','disabled')",
  );
  const row = await operate(1, {
    reader_id: "R0001",
    book_code: (
      await pool.query(
        "select book_code from book where status='available' limit 1",
      )
    ).rows[0].book_code,
  });
  assert.equal(row.status, "active");
  assert.equal((await operate(1, {}, row.loan_id)).status, "returned");
  console.log("OK issue and return");
});
