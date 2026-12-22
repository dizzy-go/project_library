import { pool, migrate, today } from "./db.js";
import { demo } from "./import.js";
import { write } from "./users.js";
import { app } from "./app.js";
import { refresh } from "./loans.js";
import { reservationLoans } from "./reservations.js";
const [, , cmd, role, login, full_name] = process.argv;
try {
  if (cmd === "migrate") await migrate();
  else if (cmd === "demo") await demo();
  else if (cmd === "sync-local") {
    const db = new URL(process.env.DATABASE_URL!);
    if (db.hostname !== "db" || db.pathname !== "/biblioweb")
      throw Error("Local portal database required");
    const snapshot = await reservationLoans(true);
    process.stdout.write(JSON.stringify({ version: 1, ...snapshot }));
  } else if (cmd === "user")
    await write(null, "users", {
      login,
      role,
      full_name,
      ...(role === "reader" ? { reader_id: process.argv[6] } : {}),
      password: process.env.USER_PASSWORD,
    });
  else if (!cmd) {
    if ((process.env.JWT_SECRET?.length ?? 0) < 32) throw Error("JWT_SECRET");
    await refresh();
    let last = today();
    setInterval(async () => {
      const d = today();
      if (last !== d)
        try {
          await refresh();
          last = d;
        } catch {
          console.error("Ошибка пересчёта");
        }
    }, 60000).unref();
    app.listen(
      Number(process.env.PORT || 3000),
      process.env.HOST || "127.0.0.1",
      () => console.log("БиблиоУчёт API", today()),
    );
  } else throw Error("command");
} catch (e: any) {
  console.error(
    "Не удалось выполнить команду",
    e.code ?? e.name,
    e.details ?? "",
  );
  process.exitCode = 1;
} finally {
  if (cmd || process.exitCode) await pool.end();
}
