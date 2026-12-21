import "dotenv/config";
import pg, { type PoolClient } from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
if (!process.env.DATABASE_URL) throw Error("DATABASE_URL");
pg.types.setTypeParser(1114, (x) => x.replace(" ", "T"));
pg.types.setTypeParser(1082, (x) => x);
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ...(process.env.VERCEL ? { max: 3, connectionTimeoutMillis: 10000 } : {}),
});
export const today = () =>
  process.env.DEMO === "true"
    ? "2026-12-01"
    : new Intl.DateTimeFormat("sv-SE", {
        timeZone: process.env.LIBRARY_TZ || "Europe/Moscow",
      }).format(new Date());
export function localTime() {
  const clock = new Intl.DateTimeFormat("sv-SE", {
    timeZone: process.env.LIBRARY_TZ || "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
  return today() + "T" + clock;
}
export const date = z.string().date();
export const stamp = z
  .union([
    date,
    z
      .string()
      .regex(/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/)
      .refine((x) => date.safeParse(x.slice(0, 10)).success),
  ])
  .transform((x) => (x.length === 10 ? x + "T00:00:00" : x));
export const str = (n = 150) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^\x00-\x1f]+$/);
export const code = str(24);
export const book = z.object({
  book_code: code,
  title: str(),
  author: str(),
  year: z.number().int().min(1900).max(2100),
  udk: str(32).regex(/^\d+(?:[.:/+\-]\d+)*$/),
});
export const reader = z.object({
  reader_id: code,
  fio: str(),
  group_name: str(),
});
export class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown = [],
  ) {
    super(message);
  }
}
export function check(
  ok: unknown,
  code: string,
  message: string,
  status = 409,
): asserts ok {
  if (!ok) throw new Problem(status, code, message);
}
export async function tx<T>(
  actor: number | null,
  event: string,
  fn: (c: PoolClient) => Promise<T>,
) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(
      "select set_config('app.actor',$1,true),set_config('app.event',$2,true)",
      [actor ?? "", event],
    );
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export async function audit(
  c: PoolClient | pg.Pool,
  id: number | null,
  action: string,
  obj: string,
  result = "ok",
) {
  await c.query(
    "insert into audit(user_id,action,object,result) values($1,$2,$3,$4)",
    [id, action, obj, result],
  );
}
export async function migrate() {
  await tx(null, "schema", async (c) => {
    await c.query(
      "select pg_advisory_xact_lock(8081);create table if not exists schema_version(name text primary key)",
    );
    for (const f of readdirSync("migrations")
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      if (
        !(await c.query("select 1 from schema_version where name=$1", [f]))
          .rowCount
      ) {
        await c.query(readFileSync("migrations/" + f, "utf8"));
        await c.query("insert into schema_version values($1)", [f]);
      }
    }
  });
}
