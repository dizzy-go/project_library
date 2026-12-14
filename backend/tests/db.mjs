import "dotenv/config";
import pg from "pg";
import { randomBytes } from "node:crypto";
export async function isolated(fn) {
  const url = new URL(process.env.DATABASE_URL);
  const name = "test_biblio_" + randomBytes(8).toString("hex");
  const c = new pg.Client({ connectionString: url.href });
  await c.connect();
  await c.query("create database " + name);
  url.pathname = "/" + name;
  process.env.DATABASE_URL = url.href;
  process.env.DEMO = "true";
  try {
    await fn();
  } finally {
    await (await import("../dist/db.js")).pool.end();
    await c.query("drop database " + name);
    await c.end();
  }
}
