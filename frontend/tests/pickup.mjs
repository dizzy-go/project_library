import { once } from "node:events";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { isolated } from "../../backend/tests/db.mjs";

// Run from backend after building the API and the /site/ bundle.
const database = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname),
  "Для проверки получения книги нужен локальный PostgreSQL.",
);
process.env.JWT_SECRET = randomUUID();
process.env.TELEGRAM_BOT_TOKEN = "";
process.env.TELEGRAM_WEBHOOK_SECRET = "";
process.env.LIBRARY_TZ = "Europe/Moscow";

await isolated(async () => {
  const { migrate, pool } = await import("../../backend/dist/db.js");
  await migrate();
  await pool.query(`insert into book(book_code, title, author, year, udk)
    values ('A1','Шинель','Николай Гоголь',2000,'82'), ('A2','Шинель','Николай Гоголь',2000,'82')`);
  const { write } = await import("../../backend/dist/users.js");
  const password = randomUUID();
  await write(null, "users", {
    login: "staff",
    full_name: "Библиотекарь",
    role: "librarian",
    password,
  });
  const { app } = await import("../../backend/dist/app.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const api = origin + "/api/v1/";
  let browser;
  try {
    browser = await chromium.launch({ channel: "chrome" });
    const page = await browser.newPage({
      viewport: { width: 320, height: 780 },
      reducedMotion: "reduce",
      timezoneId: "America/Los_Angeles",
    });
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin + "/site/catalog");
    await page.getByLabel("Поиск по каталогу").fill("Шинель");
    await page.locator(".shelf h3 a").press("Enter");
    await page.locator(".pickup .reserve").click();
    const modal = page.locator("dialog[open]");
    await modal.locator(".switch-mode").click();
    await modal.locator("[name=fio]").fill("Тестовый Читатель");
    await modal.locator("[name=phone]").fill("9000000001");
    await modal.locator("[name=email]").fill("reader@example.org");
    await modal.locator("[name=password]").fill(randomUUID().slice(0, 16));
    await modal.locator(".primary").click();
    await modal.getByText(/вернуть книгу нужно сегодня/).waitFor();
    const due = modal.locator("[name=due_date]");
    const today = Date.parse(await due.inputValue());
    assert.equal(
      await due.inputValue(),
      new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" }),
    );
    for (const days of [30, 0, 7, 14]) {
      const shortcut = modal.getByRole("button", {
        name: days ? "+" + days + " дней" : "Сегодня",
      });
      await shortcut.press("Enter");
      const date = new Date(today + days * 86400000).toISOString().slice(0, 10);
      await modal.locator('time[datetime="' + date + '"]').waitFor();
      assert.equal(await due.inputValue(), date);
      assert.equal(await shortcut.getAttribute("aria-pressed"), "true");
      assert.equal(
        await modal.locator(".month-days [aria-pressed=true]").count(),
        1,
      );
      assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth));
    }
    const selected = await due.inputValue();
    const booking = page.waitForResponse(
      (r) =>
        r.url() === api + "reservations" && r.request().method() === "POST",
    );
    await modal
      .getByRole("button", { name: "Подтвердить бронь" })
      .press("Enter");
    const response = await booking;
    assert.equal(response.status(), 201);
    const hold = await response.json();
    assert.equal(hold.book_code, "A1");
    assert.equal(hold.requested_due_date, selected);
    await page.locator(".notice").waitFor();
    await page
      .getByText("Дата возврата — " + selected.split("-").reverse().join("."))
      .waitFor();
    const qr = page.waitForResponse((r) => r.url() === api + "reader/ticket");
    await page.getByRole("button", { name: "Показать QR-билет" }).click();
    await page.locator(".qr-ticket > svg").waitFor();
    const { code: ticket } = await (await qr).json();
    await page.keyboard.press("Escape");
    async function post(path, body, token, status = 200) {
      const res = await fetch(api + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, status, path);
      return res.json();
    }
    const { token } = await post("auth/login", { login: "staff", password });
    const owner = await post("staff/scan", { ticket }, token);
    assert.equal(owner.reader_id, hold.reader_id);
    const loan = await post(
      "reservations/" + hold.id + "/issue",
      { ticket },
      token,
      201,
    );
    assert.equal(loan.due_date.slice(0, 10), selected);
    const refresh = page.getByRole("button", { name: "Обновить", exact: true });
    await refresh.click();
    await page.locator(".row").getByText("На руках").waitFor();
    const catalog = async () =>
      (await (await fetch(api + "catalog")).json()).items[0].available;
    assert.deepEqual(await catalog(), ["A2"]);
    await post("loans/" + loan.loan_id + "/return", {}, token);
    await refresh.click();
    await page.getByText("Нет активных броней и выдач").waitFor();
    assert.deepEqual(await catalog(), ["A1", "A2"]);
    assert.deepEqual(errors, []);
    console.log(
      "OK local PostgreSQL: catalog, registration, Moscow dates, booking A1, QR scan, issue, return, A2 untouched",
    );
  } finally {
    await browser?.close();
    server.close();
    await once(server, "close");
  }
});
