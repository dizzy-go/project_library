// Run from backend with TELEGRAM_BOT_TOKEN supplied by the deployment environment.
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
const hosted =
  process.env.VERCEL === "1" &&
  process.env.VERCEL_ENV === "production" &&
  !!process.env.REGISTER_TELEGRAM_BOT;
if (!hosted) {
  const project = JSON.parse(readFileSync(".vercel/project.json", "utf8"));
  if (project.projectName !== "bibliouchet-api")
    throw Error("Проверьте проект Vercel.");
}
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token || !/^\d+:[\w-]{25,}$/.test(token))
  throw Error("Укажите токен через TELEGRAM_BOT_TOKEN.");
const target = "https://bibliouchet-api.vercel.app/api/v1/telegram";
async function telegram(method, body = {}) {
  const response = await fetch(
    "https://api.telegram.org/bot" + token + "/" + method,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    },
  ).catch(() => null);
  if (!response?.ok) throw Error("Telegram не выполнил " + method);
  return (await response.json()).result;
}
function cli(args, input) {
  const env = { ...process.env };
  delete env.TELEGRAM_BOT_TOKEN;
  const result = spawnSync("npx", ["--yes", "vercel@69.10.0", ...args], {
    env,
    input,
    stdio: ["pipe", "pipe", "pipe"],
    shell: process.platform === "win32",
    windowsHide: true,
    encoding: "utf8",
  });
  if (result.status !== 0)
    throw Error(
      "Ошибка Vercel при выполнении " +
        args[0] +
        ". Проверьте проект и вход в CLI.",
    );
  return result.stdout;
}
const bot = await telegram("getMe");
const previous = await telegram("getWebhookInfo");
if (previous.url && previous.url !== target)
  throw Error("У бота уже настроен другой сервер.");
const expected = (
  hosted ? process.env.REGISTER_TELEGRAM_BOT : process.argv[2]
)?.replace(/^@/, "");
if (expected !== bot.username)
  throw Error(
    "Для подтверждения укажите ожидаемое имя бота первым аргументом.",
  );
const secret = hosted
  ? process.env.TELEGRAM_WEBHOOK_SECRET
  : randomBytes(32).toString("hex");
if (!secret || !/^[a-zA-Z0-9_-]{32,256}$/.test(secret))
  throw Error("Проверьте TELEGRAM_WEBHOOK_SECRET.");
if (!hosted) {
  for (const [name, value] of Object.entries({
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_WEBHOOK_SECRET: secret,
  })) {
    cli(
      [
        "env",
        "add",
        name,
        "--environment",
        "production",
        "--sensitive",
        "--force",
        "--yes",
      ],
      value,
    );
  }
  cli(["deploy", "--prod", "--yes"]);
}
await telegram("setWebhook", {
  url: target,
  secret_token: secret,
  allowed_updates: ["message", "callback_query"],
});
if ((await telegram("getWebhookInfo")).url !== target)
  throw Error("Проверьте адрес webhook.");
console.log("Telegram подключён: @" + bot.username);
