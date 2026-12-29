import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

// By default no external requests. Optional read-only smoke tests for both publications.
const target = process.argv[2] ?? "local";
const base = {
  local: "https://library.test/site/",
  pages: "https://dizzy-go.github.io/project_library/",
  vercel: "https://bibliouchet-api.vercel.app/site/",
}[target];
assert.ok(base);
const local = target === "local";
const home = base + (target === "pages" ? "#/" : "");
const root = new URL("../../backend/public/site/", import.meta.url);
const read = (name) => readFile(new URL("../" + name, import.meta.url), "utf8");
const ref = JSON.parse(await read("bindings.json"));
const demos = JSON.parse(await read("alternatives.json"));
const books = [];
const expected = new Map();
for (const [, author, title, key, source] of (
  await read("editions.ts")
).matchAll(
  /"([^"\n]+)\|([^"]+)",\s*{\s*isbn: "([^"]+)",\s*source:\s*"([^"]+)"/g,
)) {
  const id = "TEST" + books.length;
  books.push({
    id,
    title,
    author,
    udk: "82",
    year: 1900,
    copies: 1,
    available: [id],
    votes: 0,
    rating: null,
    weekly_reservations: 0,
    added_at: null,
  });
  const m = demos[key] ?? { ...ref[key], source, isbn: key };
  expected.set(m.isbn, { ...m, title });
}
assert.equal(expected.size, 48);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1024, height: 900 },
  });
  page.setDefaultTimeout(local ? 6000 : 18000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (local)
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === "https://cdn.eksmo.ru")
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" height="600" width="100"/>',
        });
      if (url.origin !== new URL(base).origin) return route.abort();
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({
          json: { items: url.pathname.endsWith("/catalog") ? books : [] },
        });
      const file = new URL(
        url.pathname.startsWith("/site/assets/")
          ? url.pathname.slice(6)
          : "index.html",
        root,
      );
      assert.ok(file.href.startsWith(root.href));
      return route.fulfill({ path: fileURLToPath(file) });
    });
  await page.goto(home + "catalog", { waitUntil: "domcontentloaded" });
  await page.locator(".shelf article").first().waitFor();
  const cards = await page.locator(".shelf article").evaluateAll((rows) =>
    rows.map((row) => {
      const img = row.querySelector(".cover img");
      return {
        isbn: img.dataset.isbn,
        src: img.src,
        href: row.querySelector("h3 a").href,
        title: row.querySelector("h3").textContent,
      };
    }),
  );
  assert.equal(new Set(cards.map((c) => c.isbn)).size, 48);
  assert.equal(cards.length, 48);
  await page.keyboard.press("Control+k");
  const quick = page.locator(".commands input");
  await quick.fill("ibytkm");
  await page.getByRole("option", { name: /Шинель/ }).waitFor();
  await quick.fill("а");
  await quick.press("ArrowUp");
  const last = page.locator('.commands [aria-selected="true"]');
  assert.match(await last.textContent(), /Показать все результаты/);
  const total = Number((await last.textContent()).split("·")[1]);
  await quick.press("Enter");
  const search = page.locator(".search input").first();
  assert.equal(await search.inputValue(), "а");
  assert.equal(await page.locator(".shelf article").count(), total);
  await search.fill("ujujkm");
  await page.locator(".shelf h3 a").first().waitFor();
  assert(
    (await page.locator(".shelf .details p").allTextContents()).some((s) =>
      s.includes("Гоголь"),
    ),
  );
  for (const c of cards) {
    const record = expected.get(c.isbn);
    assert.equal(record.title, c.title);
    if (record.front) assert.equal(c.src, record.front);
    else assert.ok(c.src.includes(c.isbn.replaceAll("-", "")));
    await search.fill(c.isbn);
    await page.waitForFunction(
      (src) =>
        document.querySelectorAll(".shelf article").length === 1 &&
        document.querySelector(".shelf article img")?.src === src,
      c.src,
    );
  }
  await page.goto(home, { waitUntil: "domcontentloaded" });
  const spine = page.locator(".spines button");
  await spine.first().waitFor();
  assert.equal(await spine.count(), 48);
  const byHref = new Map(cards.map((c) => [c.href, c.src]));
  const visited = new Set();
  for (let n = 0; n < cards.length; n++) {
    await spine.nth(n).evaluate((el) => el.click());
    await page.waitForFunction(
      (i) =>
        document
          .querySelectorAll(".spines button")
          [i].getAttribute("aria-pressed") === "true",
      n,
    );
    const [href, src] = await page
      .locator(".shelf-feature")
      .evaluate((el) => [el.href, el.querySelector("img").src]);
    assert.equal(src, byHref.get(href));
    visited.add(href);
  }
  assert.equal(visited.size, 48);
  console.log(target, "48 covers, ISBN search and interactive shelf OK");
  for (const [i, c] of cards.entries()) {
    const m = expected.get(c.isbn);
    await page.setViewportSize({
      width: [320, 390, 768, 1024, 1440][i % 5],
      height: 960,
    });
    await page.goto(c.href, { waitUntil: "domcontentloaded" });
    await page.locator(".turntable").waitFor();
    const urls = await page
      .locator(".publisher-print")
      .evaluateAll(async (images) =>
        Promise.all(
          images.map(async (img) => {
            await img.decode();
            return img.src;
          }),
        ),
      );
    assert.deepEqual(urls, [c.src, m.back, m.spine], c.title);
    for (const selector of [".binding-caption", ".edition-credit"]) {
      const label = page.locator(selector);
      assert((await label.textContent()).includes(c.isbn));
      assert.equal(await label.locator("a").getAttribute("href"), m.source);
    }
    await page.locator(".turntable").press("End");
    await page.locator(".binding-caption button").click();
    assert.equal(
      await page.locator(".display-cover img").getAttribute("src"),
      c.src,
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    target,
    "48 matching fronts, backs, spines, ISBN credits and 2D views OK",
  );
} finally {
  await browser.close();
}
