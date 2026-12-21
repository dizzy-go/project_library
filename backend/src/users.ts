import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { pool, check, str, audit, tx, book, reader, date } from "./db.js";
const derive = promisify(scrypt);
async function hash(password: string, salt = randomBytes(16).toString("hex")) {
  return (
    salt + ":" + ((await derive(password, salt, 64)) as Buffer).toString("hex")
  );
}
const secret = () => z.string().min(32).parse(process.env.JWT_SECRET);
const roles = z.enum(["admin", "head", "librarian", "reader"]);
const login = str(64).regex(/^[\p{L}\d_.-]+$/u);
const account = z.object({
  login,
  full_name: str(),
  role: roles,
  reader_id: str(24).optional(),
  password: z.string().min(10).max(128),
  is_active: z.boolean().optional(),
});
const actions = {
  reader: ["reserve"],
  admin: ["read", "admin"],
  head: ["read", "operate", "report", "analytics"],
  librarian: ["read", "operate", "report"],
};
function profile(u: any) {
  return {
    user_id: u.user_id,
    login: u.login,
    role: u.role,
    ...(u.reader_id ? { reader_id: u.reader_id } : {}),
    full_name: u.full_name,
    actions: actions[roles.parse(u.role)],
  };
}
export async function signIn(body: unknown) {
  const input = z
    .object({ login, password: z.string().max(128) })
    .strict()
    .parse(body);
  return tx(null, "login", async (c) => {
    const u = (
      await c.query("select * from app_user where login=$1 for share", [
        input.login,
      ])
    ).rows[0];
    const h = await hash(input.password, u?.password_hash.split(":")[0]);
    check(
      u?.is_active &&
        timingSafeEqual(Buffer.from(h), Buffer.from(u.password_hash)),
      "INVALID_LOGIN",
      "Неверные учётные данные",
      401,
    );
    const sid = randomUUID();
    await c.query("insert into sessions(id,user_id) values($1,$2)", [
      sid,
      u.user_id,
    ]);
    await audit(c, u.user_id, "login", "session");
    return {
      ...profile(u),
      token: jwt.sign({ sid }, secret(), { algorithm: "HS256" }),
    };
  });
}
export async function auth(header?: string) {
  let sid;
  try {
    sid = (
      jwt.verify(header?.match(/^Bearer (.+)$/)?.[1] || "", secret(), {
        algorithms: ["HS256"],
      }) as jwt.JwtPayload
    ).sid;
  } catch {}
  check(sid, "UNAUTHORIZED", "Войдите в систему", 401);
  const u = (
    await pool.query(
      "update sessions s set last_seen=clock_timestamp() from app_user u where s.id=$1 and s.user_id=u.user_id and u.is_active and last_seen>now()-interval '8 hours' returning u.user_id,u.login,u.full_name,u.role,u.reader_id",
      [sid],
    )
  ).rows[0];
  check(u, "UNAUTHORIZED", "Сессия истекла", 401);
  return { sid, me: profile(u) };
}
export async function logout(id: number, sid: string) {
  return tx(id, "logout", async (c) => {
    await c.query("delete from sessions where id=$1", [sid]);
    await audit(c, id, "logout", "session");
  });
}
const books = book.extend({
  inventory_no: str(64).nullable().optional(),
  status: z.enum(["available", "written_off"]).optional(),
});
const readers = reader.extend({
  faculty: str().nullable().optional(),
  registered_at: date.nullable().optional(),
  status: z.enum(["active", "blocked"]).optional(),
});
const policy = z.object({
  loan_days: z.number().int().min(1).max(90),
  max_active_loans: z.number().int().min(1).max(20),
});
export const resources = {
  books: ["book", "book_code"],
  readers: ["reader", "reader_id"],
  users: ["app_user", "user_id"],
  policy: ["policy_setting", "setting_id"],
} as const;
export const userFields = "user_id,login,full_name,role,is_active";
export async function write(
  actor: number | null,
  key: keyof typeof resources,
  body: unknown,
  id?: string,
) {
  const [table, pk] = resources[key];
  const schema =
    key === "books"
      ? id
        ? books.omit({ book_code: true }).partial()
        : books
      : key === "readers"
        ? id
          ? readers.omit({ reader_id: true }).partial()
          : readers
        : key === "users"
          ? id
            ? account.partial()
            : account
          : policy.partial();
  const data: Record<string, any> = schema.strict().parse(body);
  check(Object.keys(data).length, "EMPTY", "Укажите поля", 422);
  if (data.year) data.demo = false;
  if (data.password) {
    data.password_hash = await hash(data.password);
    delete data.password;
  }
  if (key === "policy")
    Object.assign(data, { updated_by: actor, updated_at: new Date() });
  return tx(actor, "admin", async (c) => {
    await c.query("select pg_advisory_xact_lock_shared(8082)");
    if (id && key === "books" && data.status) {
      const b = (
        await c.query("select status from book where book_code=$1 for update", [
          id,
        ])
      ).rows[0];
      check(
        b?.status !== "on_loan",
        "BOOK_ALREADY_ON_LOAN",
        "Сначала верните книгу",
      );
    }

    if (key === "users") {
      if (id) {
        const prev = (
          await c.query(
            "select role from app_user where user_id=$1 for update",
            [id],
          )
        ).rows[0];
        check(
          !data.reader_id &&
            (!data.role ||
              (data.role === "reader") === (prev?.role === "reader")),
          "BAD_ROLE",
          "Привязку билета менять нельзя",
          422,
        );
      } else {
        check(
          (data.role === "reader") === !!data.reader_id,
          "BAD_ROLE",
          "Читателю требуется номер билета",
          422,
        );
        if (data.reader_id)
          check(
            (
              await c.query("select 1 from reader where reader_id=$1", [
                data.reader_id,
              ])
            ).rowCount,
            "NOT_FOUND",
            "Билет не найден",
            404,
          );
      }
    }
    if (key === "books" && id && data.status === "written_off")
      check(
        !(await c.query("select 1 from live_hold where book_code=$1", [id]))
          .rowCount,
        "RESERVED",
        "Сначала отмените бронь",
      );
    const fields = Object.keys(data),
      values = Object.values(data),
      params = fields.map((_, i) => "$" + (i + 1));
    const sql = id
      ? "update " +
        table +
        " set " +
        fields.map((x, i) => x + "=" + params[i]).join(",") +
        " where " +
        pk +
        "=$" +
        values.push(id)
      : "insert into " +
        table +
        "(" +
        fields.join(",") +
        ") values(" +
        params.join(",") +
        ")";
    const row = (
      await c.query(
        sql + " returning " + (key === "users" ? userFields : "*"),
        values,
      )
    ).rows[0];
    check(row, "NOT_FOUND", "Запись не найдена", 404);
    if (id && key === "users")
      await c.query("delete from sessions where user_id=$1", [id]);
    await audit(c, actor, id ? "update" : "create", key + "/" + row[pk]);
    return row;
  });
}
