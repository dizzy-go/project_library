import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const secret = randomBytes(32).toString("hex");
Object.assign(process.env, {
  VERCEL: "1",
  VERCEL_ENV: "production",
  REGISTER_TELEGRAM_BOT: "Test_bot",
  TELEGRAM_BOT_TOKEN: "123456:" + randomBytes(24).toString("hex"),
  TELEGRAM_WEBHOOK_SECRET: secret,
});
let url = "",
  changes = 0;
globalThis.fetch = async (input, init) => {
  const method = input.split("/").pop();
  let result;
  if (method === "getMe") result = { username: "Test_bot" };
  else if (method === "getWebhookInfo") result = { url };
  else {
    assert.equal(method, "setWebhook");
    const body = JSON.parse(init.body);
    assert.equal(body.secret_token, secret);
    url = body.url;
    changes++;
    result = true;
  }
  return Response.json({ ok: true, result });
};
await import("../setup-telegram.mjs?valid");
assert.equal(url, "https://bibliouchet-api.vercel.app/api/v1/telegram");
url = "https://example.org/hook";
await assert.rejects(import("../setup-telegram.mjs?other"), /другой сервер/);
url = "";
process.env.REGISTER_TELEGRAM_BOT = "Other_bot";
await assert.rejects(import("../setup-telegram.mjs?wrong"), /имя бота/);
assert.equal(changes, 1);
console.log("OK: webhook target, secret and bot identity");
