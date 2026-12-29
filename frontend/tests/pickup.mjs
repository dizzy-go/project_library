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
    await page
      .context()
      .route("**/*", (route) =>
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
    // A duplicated tab inherits this synthetic session and opens the cancel dialog.
    const opened = page.waitForEvent("popup");
    await page.evaluate(() => {
      window.open("/site/reservations", "_blank");
    });
    const second = await opened;
    second.setDefaultTimeout(7500);
    second.on("pageerror", (e) => errors.push(e.message));
    let cancels = 0;
    second.on("request", (r) => {
      if (r.url().endsWith("/cancel")) cancels++;
    });
    await second.getByRole("button", { name: "Отменить бронь" }).click();
    await second.getByRole("button", { name: "Да, отменить" }).waitFor();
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
    await second.bringToFront();
    await second.evaluate(() => window.dispatchEvent(new Event("online")));
    await second.locator(".row").getByText("На руках").waitFor();
    const stale = second.locator("dialog[open]");
    await stale.getByText(/Книга уже выдана/).waitFor();
    await stale.getByRole("button", { name: "Понятно" }).press("Enter");
    await stale.waitFor({ state: "detached" });
    assert.equal(cancels, 0);

    const tabs = [page, second];
    const renew = (t) => t.getByRole("button", { name: "Продлить на 7 дней" });
    const results = tabs.map((t) =>
      t.waitForResponse((r) => r.url().endsWith("/renew")),
    );
    await Promise.all(tabs.map((t) => renew(t).click()));
    const statuses = (await Promise.all(results)).map((r) => r.status());
    assert.deepEqual([...statuses].sort(), [200, 409]);
    const extended = new Date(Date.parse(selected) + 7 * 86400000)
      .toISOString()
      .slice(0, 10)
      .split("-")
      .reverse()
      .join(".");
    await tabs[statuses.indexOf(409)]
      .getByText("Срок уже продлён до " + extended)
      .waitFor();
    for (const tab of tabs) {
      await tab.locator(".row").getByText("Срок продлён").waitFor();
      await tab.getByText("Верните до " + extended).waitFor();
      assert.equal(await renew(tab).count(), 0);
    }
    await post("loans/" + loan.loan_id + "/return", {}, token);
    await refresh.click();
    await page.getByText("Нет активных броней и выдач").waitFor();
    assert.deepEqual(await catalog(), ["A1", "A2"]);
    await page.goto(origin + "/site/books/A1");
    await page.locator(".organize").waitFor();

    // Drop the reply after a real local write, then drop a request before it reaches the server.
    let favoritePosts = 0;
    const favoritePath = api + "reader/favorites";
    await page.route(favoritePath, async (route) => {
      favoritePosts++;
      if (favoritePosts !== 2) {
        const response = await route.fetch({ maxRetries: 0 });
        assert.equal(response.status(), 200);
      }
      await route.abort("connectionreset");
    });
    const favorite = page.locator(".book-info .favorite");
    await favorite.click();
    await page
      .locator(".book-info .favorite[aria-pressed=true]:enabled")
      .waitFor();
    await favorite.click();
    await page.getByText(/Изменение не подтверждено/).waitFor();
    assert.equal(await favorite.getAttribute("aria-pressed"), "true");
    await favorite.click();
    await page
      .locator(".book-info .favorite[aria-pressed=false]:enabled")
      .waitFor();
    assert.equal(favoritePosts, 3);
    await page.unroute(favoritePath);

    // Cancel a new reservation in one tab while its confirmation is open in both.
    await page.locator(".pickup .reserve").click();
    await modal.getByRole("button", { name: "+7 дней" }).click();
    await modal.getByRole("button", { name: "Подтвердить бронь" }).click();
    await page.locator(".notice").waitFor();
    await second.reload();
    for (const tab of tabs) {
      await tab.getByRole("button", { name: "Отменить бронь" }).click();
    }
    await modal.getByRole("button", { name: "Да, отменить" }).click();
    await page.getByText(/Бронь №\d+ отменена/).waitFor();
    await second.bringToFront();
    await second.evaluate(() => window.dispatchEvent(new Event("online")));
    await stale.getByText(/Бронь уже отменена/).waitFor();
    await stale.getByRole("button", { name: "Понятно" }).press("Enter");
    assert.equal(cancels, 0);
    const logout = page.waitForResponse((r) => r.url() === api + "auth/logout");
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await logout;
    await page.waitForURL(origin + "/site/catalog");
    await second.bringToFront();
    await second.evaluate(() => window.dispatchEvent(new Event("online")));
    await second.getByRole("button", { name: "Войти снова" }).waitFor();
    assert.equal(
      await second.locator(".ticket, .row, dialog[open]").count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log(
      "OK local PostgreSQL: catalog, registration, Moscow dates, booking A1, QR scan, issue, return, A2 untouched, two-tab renew/cancel/logout, lost favorite responses",
    );
  } finally {
    await browser?.close();
    server.close();
    await once(server, "close");
  }
});
