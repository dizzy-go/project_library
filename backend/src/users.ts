import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { PoolClient } from "pg";
import {
  pool,
  check,
  str,
  audit,
  tx,
  book,
  reader,
  date,
  Problem,
} from "./db.js";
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
type SessionUser = {
  user_id: number;
  login: string;
  full_name: string;
  role: string;
  reader_id: string | null;
};
function profile(u: SessionUser) {
  return {
    user_id: u.user_id,
    login: u.login,
    role: u.role,
    ...(u.reader_id ? { reader_id: u.reader_id } : {}),
    full_name: u.full_name,
    actions: actions[roles.parse(u.role)],
  };
}
const phone = str(32)
  .regex(/^\+?[0-9 ()-]+$/)
  .transform((value) => {
    const digits = value.replace(/[ ()-]/g, "");
    if (/^\d{10}$/.test(digits)) return "+7" + digits;
    if (/^[78]\d{10}$/.test(digits)) return "+7" + digits.slice(1);
    return digits;
  })
  .pipe(z.string().regex(/^\+(?:7\d{10}|[1-689]\d{7,14})$/));
const registration = z
  .object({
    fio: str()
      .transform((s) => s.replace(/ +/g, " "))
      .pipe(
        z
          .string()
          .regex(/^[\p{L}][\p{L}\p{M}’'.-]*(?: [\p{L}][\p{L}\p{M}’'.-]*)+$/u),
      ),
    phone: phone.pipe(z.string().regex(/^\+7\d{10}$/)),
    email: str(254).email().toLowerCase(),
    password: z
      .string()
      .min(6)
      .max(25)
      .regex(/^[!-~А-Яа-яЁё№]+$/),
  })
  .strict();

async function startSession(c: PoolClient, u: SessionUser) {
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
}

export async function register(body: unknown) {
  const parsed = registration.safeParse(body);
  if (!parsed.success) {
    const messages: Record<string, string> = {
      fio: "Укажите фамилию и имя, отчество — при наличии.",
      phone: "Введите номер с кодом +7 и десятью цифрами.",
      email: "Проверьте адрес электронной почты.",
      password:
        "Пароль должен содержать от 6 до 25 символов. Допустимы русские и латинские буквы, цифры и знаки клавиатуры без пробелов.",
    };
    const field = parsed.error.issues[0].path[0];
    throw new Problem(
      422,
      "VALIDATION",
      messages[String(field)] ?? "Проверьте поля регистрации",
    );
  }
  const input = parsed.data;
  const passwordHash = await hash(input.password);
  // Separate namespace from imported R… tickets. A client cannot claim an existing card.
  const ticket = "WEB" + randomBytes(6).toString("hex").toUpperCase();
  try {
    return await tx(null, "register", async (c) => {
      await c.query("select pg_advisory_xact_lock_shared(8082)");
      await c.query(
        "insert into reader(reader_id,fio,group_name,registered_at) values($1,$2,'Без группы',current_date)",
        [ticket, input.fio],
      );
      const {
        rows: [user],
      } = await c.query(
        `insert into app_user(login,role,full_name,reader_id,phone,email,password_hash)
         values($1,'reader',$2,$1,$3,$4,$5)
         returning user_id,login,full_name,role,reader_id`,
        [ticket, input.fio, input.phone, input.email, passwordHash],
      );
      await audit(c, user.user_id, "register", "readers/" + ticket);
      return startSession(c, user);
    });
  } catch (e) {
    if (
      e instanceof Error &&
      "constraint" in e &&
      (e.constraint === "app_user_phone_key" ||
        e.constraint === "app_user_email_key")
    )
      throw new Problem(
        409,
        "CONTACT_IN_USE",
        "Телефон или почта уже используются. Войдите в свой аккаунт.",
      );
    throw e;
  }
}

export async function signIn(body: unknown) {
  const input = z
    .object({ login: str(254), password: z.string().max(128) })
    .strict()
    .parse(body);
  return tx(null, "login", async (c) => {
    const number = phone.safeParse(input.login);
    const u = (
      await c.query(
        `select user_id,login,role,full_name,reader_id,password_hash,is_active
       from app_user where login=$1 or email=$2 or phone=$3
       order by (login=$1) desc limit 1 for share`,
        [
          input.login,
          input.login.toLowerCase(),
          number.success ? number.data : null,
        ],
      )
    ).rows[0];
    const h = await hash(input.password, u?.password_hash.split(":")[0]);
    check(
      u?.is_active &&
        timingSafeEqual(Buffer.from(h), Buffer.from(u.password_hash)),
      "INVALID_LOGIN",
      "Неверные учётные данные",
      401,
    );
    return startSession(c, u);
  });
}
export async function auth(header?: string, passive = false) {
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
      // Background reads must not turn an unattended tab into an endless session.
      passive
        ? "select u.user_id,u.login,u.full_name,u.role,u.reader_id from sessions s join app_user u using(user_id) where s.id=$1 and u.is_active and s.last_seen>now()-interval '8 hours'"
        : "update sessions s set last_seen=clock_timestamp() from app_user u where s.id=$1 and s.user_id=u.user_id and u.is_active and last_seen>now()-interval '8 hours' returning u.user_id,u.login,u.full_name,u.role,u.reader_id",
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
        b?.status !== "on_loan" &&
          !(
            await c.query(
              "select from loan where book_code=$1 and return_date is null",
              [id],
            )
          ).rowCount,
        "BOOK_ALREADY_ON_LOAN",
        "Сначала верните книгу",
      );
    }

    let ticket: string | null = null;
    if (key === "users") {
      if (id) {
        const prev = (
          await c.query(
            "select role,reader_id from app_user where user_id=$1 for update",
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
        ticket = prev?.reader_id;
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
    if (id && key === "readers" && data.status === "blocked") {
      ticket = id;
      // The short-lived QR code is tied to the session and expires with it.
      await c.query(
        "delete from sessions using app_user u where sessions.user_id=u.user_id and u.reader_id=$1",
        [ticket],
      );
    }
    const suspended = data.is_active === false || data.status === "blocked";
    if (ticket && (suspended || data.password_hash))
      await c.query("delete from bot_link where reader_id=$1", [ticket]);
    if (ticket && suspended)
      await c.query("delete from waiting where reader_id=$1", [ticket]);
    await audit(c, actor, id ? "update" : "create", key + "/" + row[pk]);
    return row;
  });
}
