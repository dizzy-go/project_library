import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Use only the production bundle and a simulated API, never a live account.
const root = new URL("../../backend/public/site/", import.meta.url);
const site = "http://127.0.0.1/site/";
const publicSite = "https://library.test/site/";
const books = ["Шинель", "Ревизор", "Мёртвые души"].map((title, i) => ({
  id: "B" + i,
  title,
  author: "Николай Гоголь",
  year: 1842,
  udk: "82",
  copies: 1,
  available: i ? ["B" + i] : [],
  rating: null,
  votes: 0,
  weekly_reservations: 0,
  added_at: null,
}));
const bindings = JSON.parse(
  await readFile(new URL("../bindings.json", import.meta.url), "utf8"),
);
const editions = await readFile(
  new URL("../editions.ts", import.meta.url),
  "utf8",
);
const sources = new Map(
  [...editions.matchAll(/isbn: "([\d-]+)",\s*source:\s*"([^"]+)"/g)].map(
    ([, isbn, source]) => [isbn, source],
  ),
);
assert.equal(sources.size, 48);
assert.deepEqual(Object.keys(bindings).sort(), [...sources.keys()].sort());
const coversDoc = await readFile(
  new URL("../EDITIONS.md", import.meta.url),
  "utf8",
);
const credits = (
  await readFile(new URL("../SHOWCASE.md", import.meta.url), "utf8")
).split("\n");
for (const [isbn, binding] of Object.entries(bindings)) {
  assert(
    binding.width > 0 && binding.height > binding.width && binding.pages > 0,
    isbn,
  );
  assert(
    binding.depth === null ||
      (binding.depth > 0 && binding.depth < binding.width),
    isbn,
  );
  if (binding.backSource) {
    assert.equal(isbn, "978-5-389-24527-3");
    assert.equal(binding.backSource, "https://fantlab.ru/edition409527");
    assert.equal(
      binding.back,
      "https://fantlab.ru/images/editions/plus/big/409527_1?r=1707239768",
    );
  } else if (binding.back)
    assert.match(
      binding.back,
      /^https:\/\/cdn\.(ast|eksmo)\.ru\/v2\/\w+\/COVER\/cover4__w410\.jpg$/,
    );
  if (binding.spine)
    assert.equal(
      binding.spine,
      binding.back.replace("cover4__w410", "spine__h600"),
    );
}
const alternatives = JSON.parse(
  await readFile(new URL("../alternatives.json", import.meta.url), "utf8"),
);
const complete = new Set();
for (const [key, base] of Object.entries(bindings)) {
  const model = alternatives[key] ?? base;
  const isbn = model.isbn ?? key;
  const source = model.source ?? sources.get(key);
  assert.ok(coversDoc.includes("[" + key + "](" + sources.get(key) + ")"), key);
  assert.ok(
    credits.some(
      (line) =>
        line.includes("](" + source + ")") && line.includes("| " + isbn + " |"),
    ),
    isbn,
  );
  const localCover = new URL(
    "../covers/" + key.replaceAll("-", "") + ".jpg",
    import.meta.url,
  );
  assert.ok((await readFile(localCover)).length > 0, key);
  const id = source.match(/^https:\/\/eksmo\.ru\/book\/[\w-]+-ITD(\d+)\/$/);
  assert.ok(
    id && model.back.includes("/ITD" + id[1].padStart(15, "0") + "/"),
    isbn,
  );
  const code = isbn.replaceAll("-", "");
  assert.match(code, /^97[89]\d{10}$/);
  assert.equal(
    [...code].reduce((n, c, i) => n + Number(c) * (i % 2 ? 3 : 1), 0) % 10,
    0,
    isbn,
  );
  assert.ok(
    model.width > 0 &&
      model.depth > 0 &&
      model.height > model.width &&
      model.pages > 0,
  );
  assert.equal(model.spine, model.back.replace("cover4__w410", "spine__h600"));
  if (model.front) {
    assert.equal(
      model.front,
      model.back.replace("cover4__w410", "cover1__w820"),
    );
    assert.ok(!base.spine);
  }
  complete.add(isbn);
}
assert.equal(complete.size, 48);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 820 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const passiveReads = [];
  let catalog = 0;
  let missingSpine = false;
  let holds = [],
    loans = [],
    waiting = [],
    waitTest = false;
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin === "https://cdn.eksmo.ru") {
      if (missingSpine && u.pathname.includes("/spine")) return route.abort();
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="52"></svg>',
      });
    }
    if (
      u.origin !== new URL(site).origin &&
      u.origin !== new URL(publicSite).origin
    )
      return route.abort();
    if (u.pathname.startsWith("/site/")) {
      const file = u.pathname.startsWith("/site/assets/")
        ? u.pathname.slice(6)
        : "index.html";
      const url = new URL(file, root);
      assert(url.href.startsWith(root.href));
      return route.fulfill({ path: fileURLToPath(url) });
    }
    const api = u.pathname.slice("/api/v1/".length);
    if (route.request().headers()["x-biblio-background"] === "1")
      passiveReads.push(api);
    if (api === "catalog") {
      catalog++;
      return route.fulfill({ json: { items: books } });
    }
    if (api === "auth/login")
      return route.fulfill({
        json: {
          token: "local-test",
          reader_id: "R1",
          role: "reader",
          full_name: "Тест чтения",
        },
      });
    if (api === "auth/me")
      return route.fulfill({
        json: { reader_id: "R1", role: "reader", full_name: "Тест чтения" },
      });
    if (api === "reservations")
      return route.fulfill({ json: { items: holds } });
    if (api === "reader/telegram")
      return route.fulfill({ json: { url: "https://t.me/test?start=local" } });
    if (api === "reader/library")
      return route.fulfill({
        json: {
          favorites: [],
          loans,
          reading: {
            shelves: books.map((b) => ({
              id: b.id,
              progress: 15,
              shelf: b.id === "B2" ? "done" : "reading",
            })),
            telegram: true,
            goal: 12,
            avatar: 0,
            reviews: [],
            waiting,
          },
        },
      });
    if (api === "reader/reading") {
      if (waitTest) {
        assert.deepEqual(route.request().postDataJSON(), {
          kind: "wait",
          book_code: "B0",
          join: true,
        });
        waiting = [{ id: "B0", position: 1 }];
        return waitTest === "lost"
          ? route.abort("connectionreset")
          : route.fulfill({ status: 204 });
      }
      books[0].available = ["B0"];
      return route.fulfill({
        status: 409,
        json: { message: "Экземпляр снова доступен" },
      });
    }
    if (api === "reader/ticket")
      return route.fulfill({
        status: 401,
        json: { message: "Сессия истекла" },
      });
    return route.fulfill({ json: { items: [] } });
  });
  const el = (s) => page.locator(s).first();
  await page.goto(site);
  const spines = page.locator(".spines button");
  await spines.first().focus();
  await page.keyboard.press("End");
  assert.equal(await spines.last().getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('.spines [tabindex="0"]').count(), 1);
  await page.keyboard.press("Home");
  await el(".shelf-feature").click();
  await el(".turntable").waitFor();
  await page
    .getByRole("region", { name: "Можно взять сейчас" })
    .getByText("Ревизор")
    .waitFor();
  assert.equal(catalog, 1);
  assert.match(await el(".binding-caption").innerText(), /112 × 165 × 4 мм/);
  assert.equal(await page.locator(".publisher-print").count(), 3);
  assert.equal(await page.locator(".publisher-print:visible").count(), 3);
  assert.equal(
    await el(".turntable").evaluate((el) => getComputedStyle(el).touchAction),
    "pan-y pinch-zoom",
  );
  await page.evaluate(() =>
    history.replaceState(
      null,
      "",
      location.pathname + "?private=example#discard",
    ),
  );
  const share = page.getByRole("button", { name: "Поделиться" });
  await share.click();
  const link = page.getByLabel("Ссылка на карточку");
  assert.equal(await link.inputValue(), site + "books/B0");
  assert.equal(await page.locator(".share-book>svg").count(), 0);
  assert.equal(await page.locator(".print-label").count(), 0);
  const copy = page.getByRole("button", { name: "Скопировать ссылку" });
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    }),
  );
  await copy.click();
  await page.getByText("Скопируйте выделенную ссылку вручную.").waitFor();
  assert.ok(
    await link.evaluate(
      (input) =>
        document.activeElement === input &&
        input.selectionStart === 0 &&
        input.selectionEnd === input.value.length,
    ),
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText(value) {
          window.copiedUrl = value;
        },
      },
    }),
  );
  await copy.click();
  await page.getByText("Ссылка скопирована").waitFor();
  assert.equal(await page.evaluate(() => window.copiedUrl), site + "books/B0");
  await page.evaluate(() => delete navigator.clipboard);
  await page.keyboard.press("Escape");
  assert.ok(await share.evaluate((b) => b === document.activeElement));
  await page.evaluate(() => history.replaceState(null, "", location.pathname));
  await el(".turntable").press("+");
  await el(".turntable").press("+");
  assert(await el('[aria-label="Увеличить"]').isDisabled());
  await el(".turntable").press("Home");
  await el(".turntable").press("End");
  assert.match(await el(".model-status").textContent(), /Оборот/);
  await el('[aria-label="Показать обложку"]').tap();
  assert.match(await el(".model-status").textContent(), /Обложка/);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  await page.evaluate(() => sessionStorage.setItem("ticket", "local-test"));
  await page.reload();
  await el(".organize").waitFor();
  assert.equal(
    await page
      .getByRole("region", { name: "Можно взять сейчас" })
      .getByText("Мёртвые души")
      .count(),
    0,
  );
  await el(".pickup .reserve").click();
  await page
    .getByRole("button", { name: "Забронировать", exact: true })
    .first()
    .waitFor();
  assert.equal(catalog, 3);
  await el("input[name=percent]").fill("92");
  await el('main a[href$="books/B1"]').click();
  await page.waitForURL(site + "books/B1");
  assert.equal(await el("input[name=percent]").inputValue(), "15");
  await page.goto(site + "reservations");
  await el(".ticket button").waitFor();
  const recovered = page.waitForResponse(
    (r) =>
      r.url().endsWith("/reader/library") &&
      r.request().headers()["x-biblio-background"] === "1",
  );
  const before = catalog;
  await page.evaluate(() => {
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("focus"));
  });
  await recovered;
  assert.equal(catalog, before + 1);
  assert.deepEqual([...new Set(passiveReads)].sort(), [
    "auth/me",
    "reader/library",
    "reservations",
  ]);
  await el(".ticket button").click();
  await el("[role=alert]").waitFor();
  assert.equal(await page.locator(".ticket").count(), 0);
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("ticket")),
    null,
  );
  await page.getByRole("button", { name: "Войти снова" }).click();
  await el("dialog[open] input[name=login]").waitFor();
  await page.keyboard.press("Escape");
  books[0].available = [];
  for (const response of ["normal", "lost"]) {
    waitTest = response;
    waiting = [];
    await page.evaluate(() => sessionStorage.removeItem("ticket"));
    await page.goto(site + "books/B0");
    await el(".pickup .reserve").click();
    await el("input[name=login]").fill("reader");
    await el("input[name=password]").fill("example-test");
    await el("dialog[open] .primary").click();
    await page.getByRole("button", { name: "Встать в очередь" }).click();
    await el(".waiting").waitFor();
    await page.getByText("Вы в листе ожидания", { exact: true }).waitFor();
  }
  books[0].available = ["B0"];
  await page.reload();
  await el(".waiting .primary").waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  await el(".waiting .primary").click();
  await el(".calendar").waitFor();
  await page.keyboard.press("Escape");
  waiting = [];

  // The server can finish a write even when its reply never reaches the browser.
  let writes = 0;
  let offline = false;
  let differentCopy = false;
  const recovery = async (route) => {
    const req = route.request();
    if (req.method() === "POST") writes++;
    if (offline) return route.abort();
    if (req.method() !== "POST") return route.fallback();
    if (req.url().endsWith("/reservations")) {
      const { book_code, due_date } = req.postDataJSON();
      assert.equal(book_code, "COPY-17");
      holds = [
        {
          id: 76,
          title: books[1].title,
          author: books[1].author,
          state: "held",
          book_code,
          requested_due_date: due_date,
          expires_at: "2099-12-01T21:00:00Z",
        },
      ];
      if (differentCopy) holds[0].book_code = "COPY-18";
      books[1].available = [differentCopy ? "COPY-17" : "COPY-18"];
    } else if (req.url().endsWith("/reservations/76/cancel")) {
      holds[0].state = "cancelled";
      offline = true;
    } else {
      assert.deepEqual(req.postDataJSON(), {
        kind: "wait",
        book_code: "B1",
        join: true,
      });
      waiting = [{ id: "B1", position: 2 }];
      return route.fulfill({ status: 502, body: "Bad Gateway" });
    }
    return route.abort("connectionreset");
  };
  await page.route("**/api/v1/**", recovery);
  books[1].available = ["COPY-17", "COPY-18"];
  await page.goto(site + "books/B1");
  await el(".organize").waitFor();
  await el(".pickup .reserve").click();
  await el("dialog[open] .primary").press("Enter");
  await page.getByText(/Бронь №76 оформлена/).waitFor();
  await page.getByRole("button", { name: "Отменить бронь" }).click();
  await el("dialog[open] .primary").click();
  const check = page.getByRole("button", { name: "Проверить статус" });
  await check.press("Enter");
  await check.waitFor();
  await page.getByText(/Когда связь восстановится/).waitFor();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  assert.equal(writes, 2);
  offline = false;
  await check.click();
  await page.getByText(/Бронь №76 отменена/).waitFor();
  assert.equal(writes, 2);
  books[1].available = [];
  await page.goto(site + "books/B1");
  await el(".organize").waitFor();
  await el(".pickup .reserve").click();
  await el(".pickup .reserve:has-text('Выйти из очереди')").waitFor();
  await page.getByText("Вы в листе ожидания", { exact: true }).waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(writes, 3);
  // A different copy or date must never confirm the attempted booking.
  differentCopy = true;
  books[1].available = ["COPY-17"];
  waiting = [];
  await page.reload();
  await el(".organize").waitFor();
  await el(".pickup .reserve").click();
  await el("dialog[open] .primary").click();
  await check.waitFor();
  await page.getByText(/В кабинете пока нет подтверждения/).waitFor();
  holds[0].book_code = "COPY-17";
  holds[0].requested_due_date = "2001-01-01";
  await check.click();
  await check.waitFor();
  assert.equal(writes, 4);
  assert.equal(await page.locator(".notice").count(), 0);
  await page.route(
    "**/api/v1/auth/me",
    (r) => r.fulfill({ status: 401, json: {} }),
    { times: 1 },
  );
  await check.click();
  await page.getByRole("button", { name: "Войти снова" }).waitFor();
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.equal(writes, 4);
  await page.evaluate(() => sessionStorage.setItem("ticket", "local-test"));
  await page.unroute("**/api/v1/**", recovery);
  holds = [];
  waiting = [];
  books[1].available = ["B1"];
  loans = [
    {
      loan_id: 22,
      edition: "B0",
      book_code: "B0",
      title: "Шинель",
      author: "Николай Гоголь",
      issue_date: "2026-01-01",
      due_date: "2099-01-20",
      return_date: null,
      reservation_id: null,
      renewed: false,
    },
  ];
  await page.goto(site + "books/B0");
  await el(".pickup .reserve:has-text('На руках')").click();
  await el(".row .status").waitFor();
  assert.equal(await page.locator("nav b").textContent(), "1");
  await page.getByRole("button", { name: "Продлить на 7 дней" }).waitFor();
  loans[0].waiting_for_return = true;
  loans[0].title =
    "Проверка, заголовок; " + "Книга ".repeat(15) + "\nEND:VEVENT";
  loans.push(
    {
      ...loans[0],
      title: '=Формула; "Книга"',
      loan_id: 23,
      return_date: "2026-01-02",
    },
    { ...loans[0], loan_id: 24, due_date: "2001-01-01" },
  );
  await page.reload();
  await page.getByText(/Книгу ждёт другой читатель/).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Продлить на 7 дней" }).count(),
    0,
  );
  await el(".calendar-export summary").click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  const file = page.waitForEvent("download");
  await el(".calendar-export button").click();
  const download = await file;
  const calendar = await readFile(await download.path(), "utf8");
  assert.ok(calendar.includes("DTSTART;VALUE=DATE:20990120\r\n"));
  assert.equal(calendar.split("\r\nEND:VEVENT").length, 2);
  assert.ok(calendar.includes("Проверка\\, заголовок\\;"));
  assert.ok(calendar.split("\r\n").every((s) => Buffer.byteLength(s) <= 75));
  assert.ok(!calendar.includes("Тест чтения"));
  await download.delete();
  await page.getByRole("button", { name: /История выдач/ }).click();
  await el(".return-chart summary").click();
  await page.getByRole("button", { name: "Янв 2026, возвратов 1" }).click();
  assert.equal(await page.locator(".row").count(), 1);
  const eventCSV = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Скачать CSV · 1", exact: true })
    .click();
  const csvFile = await eventCSV;
  const csvText = await readFile(await csvFile.path(), "utf8");
  assert.ok(csvText.includes(`"'=Формула; ""Книга"""`));
  assert.ok(!csvText.includes("Тест чтения"));
  assert.equal(csvText.trim().split("\r\n").length, 2);
  await csvFile.delete();
  await page.getByRole("button", { name: /Возвраты за 01.2026/ }).click();
  await el(".record-filters input").fill("02.01.2026 ГОГОЛЬ");
  assert.equal(await page.locator(".row").count(), 1);
  await el(".record-filters select").selectOption({ label: "Просрочена" });
  await page.getByText("Ничего не найдено").waitFor();
  await el(".record-filters button").click();
  assert.equal(await page.locator(".row").count(), 3);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
    0,
  );
  holds = [
    {
      ...loans[0],
      id: 401,
      state: "expired",
      expires_at: "2026-02-01T22:00:00Z",
    },
    { ...loans[1], id: 402, state: "returned" },
    { ...loans[0], id: 403, state: "cancelled" },
  ];
  loans.push(
    ...Array.from({ length: 20 }, (_, i) => ({
      ...loans[1],
      loan_id: 100 + i,
      issue_date: "2025-11-03",
      due_date: "2025-12-15",
      return_date: i === 0 ? "2025-12-16" : "2025-12-15",
    })),
  );
  await page.reload();
  await page.getByRole("button", { name: /История выдач/ }).click();
  await page.getByRole("button", { name: /Показать ещё/ }).waitFor();
  assert.equal(await page.locator(".row").count(), 20);
  const allCSV = page.waitForEvent("download");
  await page.getByRole("button", { name: "Скачать CSV · 23" }).click();
  const allFile = await allCSV;
  assert.equal(
    (await readFile(await allFile.path(), "utf8")).trim().split("\r\n").length,
    24,
  );
  await allFile.delete();
  await el(".return-chart summary").click();
  await page.getByLabel("Год возврата").selectOption("2025");
  await page.getByText("В срок — 19 из 20").waitFor();
  await page.getByRole("button", { name: "Дек 2025, возвратов 20" }).click();
  await page.getByRole("button", { name: "Скачать CSV · 20" }).waitFor();
  await page.getByLabel("Год возврата").selectOption("2026");
  await page.getByRole("button", { name: "Скачать CSV · 23" }).waitFor();
  await page.getByRole("button", { name: /Показать ещё/ }).click();
  assert.equal(await page.locator(".row").count(), 23);
  await page.getByRole("button", { name: /Архив · 3/ }).click();
  await el(".record-filters input").fill("02.02.2026 №401");
  await page.getByText("Истекла 02.02.2026").waitFor();
  assert.equal(await page.locator(".row").count(), 1);
  await el(".record-filters input").fill("02.01.2026");
  await page.getByText("Возвращена 02.01.2026").waitFor();
  await el(".record-filters input").clear();
  await el(".record-filters select").selectOption({ label: "Отменена" });
  assert.equal(await page.locator(".row").count(), 1);
  await page.getByText(/Бронь №403/).waitFor();
  holds = [
    {
      ...loans[0],
      id: 501,
      title: books[0].title,
      state: "held",
      expires_at: "2099-01-31T21:00:00Z",
      requested_due_date: "2099-01-31",
    },
    {
      ...loans[0],
      id: 502,
      state: "held",
      expires_at: "2099-02-02T09:30:00Z",
      requested_due_date: null,
    },
  ];
  loans = [];
  await page.reload();
  await page.getByText("Заберите 31.01.2099 до конца дня (МСК)").waitFor();
  await page.getByText("Заберите 02.02.2099 до 12:30 (МСК)").waitFor();
  await el(".calendar-export summary").click();
  const pickupFile = page.waitForEvent("download");
  await el(".calendar-export button").click();
  const pickupDownload = await pickupFile;
  const pickupICS = (
    await readFile(await pickupDownload.path(), "utf8")
  ).replaceAll("\r\n ", "");
  assert.ok(pickupICS.includes("DTSTART;VALUE=DATE:20990131\r\n"));
  assert.ok(pickupICS.includes("до 12:30 (МСК)"));
  assert.equal(pickupICS.split("\r\nEND:VEVENT").length, 3);
  assert.ok(!pickupICS.includes("\r\nEND:VEVENT»"));
  await pickupDownload.delete();
  await el(".profile summary").click();
  await page.clock.install();
  await page.getByRole("button", { name: "Подключить Telegram" }).click();
  await el(".link-bot a").waitFor();
  await page.clock.fastForward(601000);
  await el(".link-bot a").waitFor({ state: "detached" });

  {
    // Simulate denied and delayed clipboard access, without touching the real clipboard.
    const ticket = page.locator(".qr-ticket");
    const now = await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async () => {
            if (window.delayCopy)
              await new Promise((resolve) => (window.finishCopy = resolve));
            throw Error("denied");
          },
        },
      });
      return Date.now();
    });
    let issued = 0;
    await page.route("**/api/v1/reader/ticket", (r) =>
      r.fulfill({
        json: {
          code: String(++issued).repeat(32),
          expires_at: new Date(now + issued * 300000).toISOString(),
        },
      }),
    );
    await el(".ticket button").click();
    const copy = ticket.getByRole("button", { name: "Скопировать код" });
    await copy.click();
    await ticket.getByText(/Код для ручного ввода/).waitFor();
    await page.clock.fastForward(301000);
    await ticket.getByText(/Срок действия кода истёк/).waitFor();
    assert.equal(await ticket.getByText(/Код для ручного ввода/).count(), 0);
    assert.equal(await copy.count(), 0);
    const refreshTicket = ticket.getByRole("button", { name: "Обновить код" });
    await refreshTicket.click();
    await page.evaluate(() => (window.delayCopy = true));
    await copy.click();
    await refreshTicket.click();
    await copy.waitFor();
    await page.evaluate(() => window.finishCopy());
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await ticket.getByText(/Код для ручного ввода/).count(), 0);
    assert.equal(issued, 3);
    await page.keyboard.press("Escape");
  }
  await page.goto(site + "catalog");
  await el(".advanced").click();
  const personal = page.getByRole("combobox", { name: "Мои книги" });
  await personal.selectOption({ label: "В брони" });
  assert.equal(await page.locator(".shelf article").count(), 1);
  await el(".shelf h3 a:has-text('Шинель')").waitFor();
  await personal.selectOption({ label: "Прочитано" });
  assert.equal(await page.locator(".shelf article").count(), 1);
  await el(".shelf h3 a:has-text('Мёртвые души')").waitFor();
  await personal.selectOption({ label: "Читаю" });
  assert.equal(await page.locator(".shelf article").count(), 2);
  await el(".advanced").click();
  await el(".active-filters button:has-text('Читаю')").click();
  assert.equal(await page.locator(".shelf article").count(), 3);
  await el(".advanced").click();
  await personal.selectOption({ label: "В очереди" });
  assert.equal(await page.locator(".shelf article").count(), 0);
  await el("#extra-filters button").click();
  assert.equal(await page.locator(".shelf article").count(), 3);
  await page.evaluate(() => sessionStorage.clear());
  await page.goto(site + "catalog");
  assert.equal(await page.getByLabel("Мои книги").count(), 0);
  await el(".search input").fill("ISBN 9785699941681");
  await el(".shelf h3 a").waitFor();
  assert.equal(await page.locator(".shelf article").count(), 1);
  await el(".search input").fill("978-5-04-111303-2");
  await el('a[href$="books/B2"]').waitFor();
  await el(".advanced").click();
  const view = page.getByLabel("Все издания в 3D");
  await view.selectOption({ label: "Мягкая обложка" });
  assert.equal(await page.locator(".shelf article").count(), 0);
  await view.selectOption({ label: "Твёрдый переплёт" });
  assert.equal(await page.locator(".shelf article").count(), 1);
  await page.goto(site + "books/B2");
  await el(".binding-caption").waitFor();
  const sameFront = await el(".jacket img").getAttribute("src");
  assert.match(await el(".binding-caption").innerText(), /978-5-04-111303-2/);
  assert.match(await el(".edition-credit").innerText(), /978-5-04-111303-2/);
  await el(".binding-caption button").click();
  assert.equal(await el(".display-cover img").getAttribute("src"), sameFront);
  await el(".display-cover button:focus").click();
  await el(".turntable").waitFor();
  await el(".turntable:focus").waitFor();
  missingSpine = true;
  await page.reload();
  await page.waitForLoadState("networkidle");
  await el(".display-cover").waitFor();
  assert.equal(await el(".display-cover img").getAttribute("src"), sameFront);
  assert.equal(await page.locator(".turntable").count(), 0);
  missingSpine = false;
  await page
    .getByRole("button", { name: "Повторить загрузку 3D" })
    .press("Enter");
  await el(".turntable:focus").waitFor();
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: { saveData: true },
    }),
  );
  await page.reload();
  const enable = page.getByRole("button", { name: "Загрузить 3D" });
  await enable.waitFor();
  await el(".display-cover img").waitFor();
  assert.equal(await page.locator(".publisher-print").count(), 0);
  const more = el(".strip .cover");
  await more.waitFor({ state: "attached" });
  assert.equal(await more.locator("img").count(), 0);
  await more.scrollIntoViewIfNeeded();
  await more.locator("img").waitFor();
  assert.equal(await el(".display-cover img").getAttribute("src"), sameFront);
  await enable.press("Enter");
  await el(".turntable:focus").waitFor();
  await page.route("**/BookModel-*.js", (r) => r.abort());
  await page.goto(site + "books/B1");
  await enable.click();
  await page.getByText("Для просмотра в 3D обновите страницу.").waitFor();
  await page.waitForLoadState("networkidle");
  await el(".display-cover").waitFor();
  await el(".pickup .reserve").click();
  await el("dialog[open] input").waitFor();
  await page.goto(publicSite + "books/B2?omit=yes");
  await share.click();
  await page.locator(".share-book > svg").waitFor();
  await page.evaluate(() => {
    window.print = () => {
      window.printRequested = true;
    };
  });
  await page.getByRole("button", { name: "Печать для полки" }).click();
  assert.ok(await page.evaluate(() => window.printRequested));
  await page.evaluate(() => (document.documentElement.dataset.theme = "cyber"));
  await page.emulateMedia({ media: "print" });
  assert.equal(
    await page
      .locator(".book-label small")
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(0, 0, 0)",
  );
  assert.ok(await page.locator("#root").isHidden());
  await page.locator(".book-label svg").waitFor();
  assert.equal(
    await page.locator(".book-label small").textContent(),
    publicSite + "books/B2",
  );
  assert.equal(
    await page.locator(".book-label strong").textContent(),
    books[2].title,
  );
  await page.emulateMedia({ media: "screen" });
  await page.keyboard.press("Escape");
  await page.locator(".book-label").waitFor({ state: "detached" });
  let release;
  const delayed = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/v1/catalog",
    async (route) => {
      await delayed;
      await route.fulfill({ status: 503, json: { message: "offline" } });
    },
    { times: 1 },
  );
  const pendingCatalog = page.waitForRequest("**/api/v1/catalog");
  await page.goto(publicSite, { waitUntil: "domcontentloaded" });
  await pendingCatalog;
  await page.keyboard.press("Control+k");
  const quick = el(".commands input");
  await quick.fill("ibytkm");
  await el(".commands [role=status]").waitFor();
  assert.match(await el(".commands [role=status]").textContent(), /Загружаем/);
  release();
  await el(".commands [role=alert] button").click();
  await el(".commands [role=option]").waitFor();
  assert.equal(await quick.inputValue(), "ibytkm");
  await quick.press("Enter");
  await page.waitForURL(publicSite + "books/B0");
  assert.deepEqual(errors, []);
  console.log(
    "OK: sharing, shelf label, shelf, 3D, offline model fallback, reservation, 409 refresh, lost booking/cancel/waitlist responses, independent drafts, session expiry, guest waitlist, pickup and direct loans",
  );
} finally {
  await browser.close();
}
