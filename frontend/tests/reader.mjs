import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Use only the production bundle and a simulated API, never a live account.
const root = new URL("../../backend/public/site/", import.meta.url);
const site = "http://127.0.0.1/site/";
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
const catalogue = [...editions.matchAll(/isbn: "([\d-]+)"/g)].map((m) => m[1]);
assert.deepEqual(Object.keys(bindings).sort(), catalogue.sort());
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
  if (binding.back)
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
  let catalog = 0;
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== new URL(site).origin) return route.abort();
    if (u.pathname.startsWith("/site/")) {
      const file = u.pathname.startsWith("/site/assets/")
        ? u.pathname.slice(6)
        : "index.html";
      const url = new URL(file, root);
      assert(url.href.startsWith(root.href));
      return route.fulfill({ path: fileURLToPath(url) });
    }
    const api = u.pathname.slice("/api/v1/".length);
    if (api === "catalog") {
      catalog++;
      return route.fulfill({ json: { items: books } });
    }
    if (api === "auth/me")
      return route.fulfill({
        json: { reader_id: "R1", role: "reader", full_name: "Тест чтения" },
      });
    if (api === "reader/library")
      return route.fulfill({
        json: {
          favorites: [],
          loans: [],
          reading: {
            shelves: books.map((b) => ({
              id: b.id,
              progress: 15,
              shelf: "reading",
            })),
            goal: 12,
            avatar: 0,
            reviews: [],
            waiting: [],
          },
        },
      });
    if (api === "reader/reading") {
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
  assert.equal(catalog, 1);
  assert.match(await el(".binding-caption").innerText(), /112 × 165 × 4 мм/);
  assert.equal(await page.locator(".publisher-print").count(), 2);
  assert.equal(await page.locator(".publisher-print:visible").count(), 0);
  assert.equal(
    await el(".turntable").evaluate((el) => getComputedStyle(el).touchAction),
    "pan-y pinch-zoom",
  );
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
  await el(".ticket button").click();
  await el("[role=alert]").waitFor();
  assert.equal(await page.locator(".ticket").count(), 0);
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("ticket")),
    null,
  );
  await page.route("**/BookModel-*.js", (r) => r.abort());
  await page.goto(site + "books/B1");
  await page.waitForLoadState("networkidle");
  await el(".display-cover").waitFor();
  await el(".pickup .reserve").click();
  await el("dialog[open] input").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "OK: shelf, 3D, offline model fallback, reservation, 409 refresh, independent drafts and session expiry",
  );
} finally {
  await browser.close();
}
