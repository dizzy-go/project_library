import { waitUntil } from "@vercel/functions";
import { reading, reviews, change, renew, staffHistory } from "./reading.js";
import { webhook, link, reminders } from "./bot.js";
import { inventory, stock } from "./stock.js";
import {
  library,
  favorite,
  makeTicket,
  ticketOwner,
  ticketCode,
} from "./library.js";
import express, {
  type Request,
  type Response,
  type ErrorRequestHandler,
} from "express";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import { z } from "zod";
import { pool, check, audit, Problem, today } from "./db.js";
import { auth, signIn, register, logout, write } from "./users.js";
import {
  reserve,
  cancel,
  catalogue,
  reservations,
  reservationLoans,
} from "./reservations.js";
import { refresh, operate } from "./loans.js";
import { report } from "./reports.js";
import { ingest, exchange, entities } from "./import.js";
import { card, list } from "./lists.js";
export const app = express(),
  api = express.Router();
app.disable("x-powered-by");
// Both src/app.ts (Vercel) and dist/app.js (local builds) live one level
// below the package root. The process directory can instead be the repo root.
const publicRoot = fileURLToPath(new URL("../public/", import.meta.url));
const entry = fileURLToPath(
  new URL("../public/site/index.html", import.meta.url),
);
app.use(express.static(publicRoot));
// Serve the React entry point for bookmarks and refreshes, including our 404 page.
app.get(/^\/site\/.*$/, async (req, res, next) => {
  if (!existsSync(entry) || req.path.startsWith("/site/assets/")) return next();
  const path = req.path.replace(/\/$/, "");
  let status = 404;
  if (path === "/site/catalog" || path === "/site/reservations") status = 200;
  else if (/^\/site\/books\/[^/]+$/.test(path)) {
    try {
      const id = decodeURIComponent(path.slice("/site/books/".length));
      const { items } = await catalogue();
      if (items.some((book) => book.id === id)) status = 200;
    } catch (error) {
      // On database failure the client offers a retry instead of a missing book.
      if (!(error instanceof URIError)) status = 503;
    }
  }
  res.set("Cache-Control", "no-store").status(status).sendFile(entry);
});
app.get("/", (_, res) => {
  if (process.env.VERCEL || existsSync(entry)) return res.redirect("/site/");
  res.type("html").send(`<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>БиблиоУчёт · REST API</title>
<style>body{margin:12vh auto;padding:0 6%;max-width:680px;color:#143754;font:18px/1.6 system-ui}
h1{font-size:clamp(34px,8vw,64px);margin:0}a{color:#196bb2}code{font-size:16px}</style>
<main><b>REST API / v1</b><h1>БиблиоУчёт</h1>
<p>Сервер библиотеки для поиска книг, оформления выдач и проверки просрочек.</p>
<p>Для работы с данными войдите через <code>POST /api/v1/auth/login</code>.</p>
<a href="/health">Проверить подключение к базе</a> · <a href="/openapi.json">Описание API</a></main></html>`);
});
app.get("/openapi.json", (_, res) => {
  res
    .type("json")
    .send(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
});
app.get("/health", async (_, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await pool.query("SELECT 1 FROM loan LIMIT 1");
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "unavailable" });
  }
});
app.use(
  cors({
    origin: [
      process.env.WEB_ORIGIN || "http://localhost:5173",
      ...(process.env.VERCEL ? ["https://dizzy-go.github.io"] : []),
    ],
  }),
);
app.use("/api/v1", api);
api.use(express.json({ limit: "64kb" }));
api.use((_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
api.get("/catalog", async (_, res) => res.json(await catalogue()));
api.get("/reviews/:book", async (req, res) =>
  res.json(await reviews(req.params.book)),
);
api.post("/telegram", async (req, res) => {
  await webhook(req.header("X-Telegram-Bot-Api-Secret-Token"), req.body);
  res.sendStatus(204);
});
api.get("/reminders", async (req, res) => {
  check(
    process.env.CRON_SECRET &&
      req.headers.authorization === "Bearer " + process.env.CRON_SECRET,
    "FORBIDDEN",
    "Нет доступа",
    403,
  );
  await reminders();
  res.sendStatus(204);
});
api.post("/auth/register", async (req, res) =>
  res.status(201).json(await register(req.body)),
);
api.post("/auth/login", async (req, res) => res.json(await signIn(req.body)));
api.use(async (req, res, next) => {
  const passive =
    req.method === "GET" && req.get("X-Biblio-Background") === "1";
  const { sid, me } = await auth(req.headers.authorization, passive);
  res.locals = { sid, me, id: me.user_id, head: me.role === "head" };
  next();
});
function allow(action: string) {
  return (_: Request, res: Response, next: express.NextFunction) => {
    check(
      res.locals.me.actions.includes(action),
      "FORBIDDEN",
      "Недостаточно прав",
      403,
    );
    next();
  };
}
const admin = allow("admin"),
  ops = allow("operate");
const id = z.coerce.number().int().positive().max(2147483647);
async function send(req: Request, res: Response, data: unknown) {
  if (typeof data === "string") {
    await audit(pool, res.locals.id, "export", req.path);
    res.attachment("export.csv").type("text/csv").send(data);
  } else res.json(data);
}
api.get("/auth/me", (_, res) => res.json({ ...res.locals.me, today: today() }));
api.post("/auth/logout", async (_, res) => {
  await logout(res.locals.id, res.locals.sid);
  res.sendStatus(204);
});
api.get("/staff/inventory", ops, async (_, res) => res.json(await inventory()));
api.post("/staff/stock", ops, async (req, res) =>
  res.json(await stock(req.body)),
);
api.get("/staff/history", ops, async (_, res) =>
  res.json(await staffHistory()),
);
// Keep reader names and ticket numbers out of query strings and access logs.
api.post("/staff/history", ops, async (req, res) =>
  res.json(await staffHistory(req.body)),
);
api.post("/reader/reading", allow("reserve"), async (req, res) => {
  await change(res.locals.me.reader_id, req.body);
  res.sendStatus(204);
});
api.post("/reader/telegram", allow("reserve"), async (req, res) => {
  const { detach } = z.object({ detach: z.boolean() }).strict().parse(req.body);
  res.json(await link(res.locals.me.reader_id, detach, res.locals.sid));
});
api.post("/reader/loans/:id/renew", allow("reserve"), async (req, res) => {
  res.json(
    await renew(
      res.locals.id,
      res.locals.me.reader_id,
      id.parse(req.params.id),
    ),
  );
});
api.get("/reader/library", allow("reserve"), async (_, res) =>
  res.json({
    ...(await library(res.locals.me.reader_id)),
    reading: await reading(res.locals.me.reader_id),
  }),
);
api.post("/reader/favorites", allow("reserve"), async (req, res) =>
  res.json(await favorite(res.locals.me.reader_id, req.body)),
);
api.post("/reader/ticket", allow("reserve"), async (_, res) =>
  res.json(await makeTicket(res.locals.sid, res.locals.id)),
);
api.post("/staff/scan", ops, async (req, res) => {
  const { ticket } = z.object({ ticket: ticketCode }).strict().parse(req.body);
  res.json(await ticketOwner(ticket));
});
function notifyReaders() {
  const run = reminders().catch(() => console.warn("Ошибка уведомлений"));
  if (process.env.VERCEL) {
    waitUntil(run);
    return;
  }
  return run;
}
api.post("/reservations", allow("reserve"), async (req, res) => {
  const result = await reserve(
    res.locals.id,
    res.locals.me.reader_id,
    req.body,
  );
  await notifyReaders();
  res.status(201).json(result);
});
api.get("/reservations", async (req, res) => {
  const me = res.locals.me;
  check(
    me.reader_id || me.actions.includes("operate"),
    "FORBIDDEN",
    "Нет доступа",
    403,
  );
  res.json(await reservations(me.reader_id ?? null, req.query.sort === "due"));
});
api.post("/reservations/:id/cancel", async (req, res) => {
  const me = res.locals.me;
  check(
    me.reader_id || me.actions.includes("operate"),
    "FORBIDDEN",
    "Нет доступа",
    403,
  );
  const result = await cancel(
    me.user_id,
    me.reader_id ?? null,
    id.parse(req.params.id),
  );
  await notifyReaders();
  res.json(result);
});
api.use(allow("read"));
api.get("/sync/reservation-loans", ops, async (_, res) => {
  res.json(await reservationLoans());
});
api.post("/reservations/:id/issue", ops, async (req, res) => {
  const rid = id.parse(req.params.id);
  const row = (
    await pool.query(
      "select reader_id,book_code from reservation where id=$1",
      [rid],
    )
  ).rows[0];
  check(row, "NOT_FOUND", "Бронь не найдена", 404);
  const { ticket } = z
    .object({ ticket: ticketCode.optional() })
    .strict()
    .parse(req.body ?? {});
  res
    .status(201)
    .json(await operate(res.locals.id, row, undefined, rid, ticket));
});
for (const key of ["books", "readers", "loans", "audit", "users"] as const) {
  const restricted = key === "users" || key === "audit";
  api.get("/" + key, allow(restricted ? "admin" : "read"), async (req, res) => {
    if (!restricted) await refresh();
    await send(req, res, await list(key, req.query, res.locals.head));
  });
}
for (const key of ["books", "readers", "users"] as const) {
  if (key !== "users")
    api.get("/" + key + "/:key", async (req, res) => {
      await refresh();
      res.json(await card(key === "books", String(req.params.key)));
    });
  api.post("/" + key, admin, async (req, res) =>
    res.status(201).json(await write(res.locals.id, key, req.body)),
  );
  api.patch("/" + key + "/:key", admin, async (req, res) =>
    res.json(
      await write(
        res.locals.id,
        key,
        req.body,
        String(key === "users" ? id.parse(req.params.key) : req.params.key),
      ),
    ),
  );
}
api.post("/loans", ops, async (req, res) =>
  res.status(201).json(await operate(res.locals.id, req.body)),
);
api.post("/loans/:id/return", ops, async (req, res) => {
  await refresh();
  const result = await operate(
    res.locals.id,
    req.body,
    id.parse(req.params.id),
  );
  await notifyReaders();
  res.json(result);
});
for (const key of ["overdue", "kpi"])
  api.get(
    "/reports/" + key,
    allow(key === "kpi" ? "analytics" : "report"),
    async (req, res) => {
      if (!req.query.as_of) await refresh();
      await send(
        req,
        res,
        await report(req.query, key === "kpi", res.locals.head),
      );
    },
  );
api.get("/settings/policy", admin, async (_, res) =>
  res.json((await pool.query("select * from policy_setting")).rows[0]),
);
api.patch("/settings/policy", admin, async (req, res) =>
  res.json(await write(res.locals.id, "policy", req.body, "1")),
);
api.get("/exports/:entity", admin, async (req, res) =>
  send(req, res, await exchange(entities.parse(req.params.entity))),
);
for (const path of ["/imports", "/imports/preview"])
  api.post(
    path,
    admin,
    express.raw({ type: "text/csv", limit: "10mb" }),
    async (req, res) => {
      check(
        Buffer.isBuffer(req.body),
        "CSV_REQUIRED",
        "Передайте один файл text/csv",
        400,
      );
      res.json(
        await ingest(
          entities.parse(req.query.entity),
          req.body,
          res.locals.id,
          path.endsWith("preview"),
          false,
          z
            .string()
            .regex(/^[\p{L}\p{N}_. -]{1,120}\.csv$/iu)
            .optional()
            .parse(req.query.filename),
        ),
      );
    },
  );
api.get(["/imports/:id", "/imports/:id/errors"], admin, async (req, res) => {
  const n = id.parse(req.params.id);
  const batch = (
    await pool.query("select * from import_batch where batch_id=$1", [n])
  ).rows[0];
  check(batch, "NOT_FOUND", "Партия не найдена", 404);
  await send(
    req,
    res,
    req.path.endsWith("/errors")
      ? await list("errors", req.query, false, n)
      : batch,
  );
});
app.use(() => {
  throw new Problem(404, "NOT_FOUND", "Маршрут не найден");
});
const handle: ErrorRequestHandler = async (e, req, res, _next) => {
  const err =
    e instanceof Problem
      ? e
      : e instanceof z.ZodError
        ? new Problem(
            422,
            "VALIDATION",
            "Проверьте поля",
            e.issues.map((i) => ({ field: i.path.join("."), reason: i.code })),
          )
        : e.code === "23505"
          ? new Problem(409, "DUPLICATE", "Запись уже существует")
          : e.status === 400 || e.status === 413
            ? new Problem(
                e.status,
                "BAD_BODY",
                "Неверное тело или размер запроса",
              )
            : new Problem(500, "INTERNAL", "Ошибка сервера");
  try {
    await audit(
      pool,
      res.locals.id ?? null,
      req.method,
      req.path.split("?")[0],
      String(err.status) + " " + err.code,
    );
  } catch {
    console.error("Ошибка аудита");
  }
  res
    .status(err.status)
    .json({ code: err.code, message: err.message, details: err.details });
};
app.use(handle);
export default app;
