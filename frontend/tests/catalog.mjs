import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const pages = process.argv[2] === "pages";
const root = new URL(
  pages ? "../dist/" : "../../backend/public/site/",
  import.meta.url,
);
const base = pages
  ? "https://library.test/project_library/"
  : "https://library.test/site/";
const site = base + (pages ? "#/" : "");
const books = Array.from({ length: 36 }, (_, i) => ({
  id: "B" + i,
  title: "Сборник " + String(i).padStart(2, "0"),
  author: i < 30 ? "Писатель" : "Автор",
  year: 1920 + i,
  udk: "82",
  copies: 1,
  available: ["B" + i],
  rating: null,
  votes: 0,
  weekly_reservations: 0,
  added_at: null,
}));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: pages ? 360 : 1280, height: 800 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  let account = "first";
  let offline = false;
  await p.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/api/v1/")) {
      const api = u.pathname.slice(8);
      const headers = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      };
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ status: 204, headers });
      const user = {
        role: "reader",
        reader_id: account,
        full_name: "Тест",
        login: account,
      };
      if (api === "auth/logout" && offline) return route.abort();
      const json =
        api === "catalog"
          ? { items: books }
          : api === "auth/login"
            ? { ...user, token: "test-" + account }
            : api === "auth/me"
              ? user
              : api === "reader/library"
                ? { favorites: [account === "first" ? "B1" : "B2"], loans: [] }
                : { items: [] };
      return route.fulfill({ headers, json });
    }
    if (!u.href.startsWith(base)) return route.abort();
    const file = new URL(
      u.pathname.includes("/assets/")
        ? "assets/" + u.pathname.split("/").pop()
        : "index.html",
      root,
    );
    assert(file.href.startsWith(root.href));
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await p.goto(site + "catalog");
  const rows = p.locator(".shelf article");
  const query = p.getByLabel("Поиск по каталогу");
  const share = p.getByRole("button", { name: "Поделиться подборкой" });
  const author = p.getByLabel("Все авторы");
  const sort = p.getByLabel("Сортировка");
  await rows.first().waitFor();
  await query.fill("1".repeat(32));
  await share.click();
  assert.equal(await p.getByLabel("Ссылка на подборку").count(), 0);
  await p.keyboard.press("Escape");
  await query.fill("Сборник");
  await p.locator(".advanced").click();
  await author.selectOption({ label: "Писатель" });
  await sort.selectOption("year");
  await p.locator(".layout-mode").click();
  await p.getByLabel("Только в наличии").check();
  assert.equal(await rows.count(), 30);
  await share.click();
  const link = await p.getByLabel("Ссылка на подборку").inputValue();
  assert(link.includes("author=") && link.includes("stock=1"));
  assert.equal(new URL(link).search, "");
  await p.keyboard.press("Escape");
  await p.goto(site);
  await p.goto(link + "&personal=private&favorites=1&token=discard");
  await p.reload();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 30);
  assert.equal(await query.inputValue(), "Сборник");
  assert.equal(await sort.inputValue(), "year");
  assert.equal(await p.locator(".shelf.list-view").count(), 1);
  assert.equal(await p.locator(".liked").getAttribute("aria-pressed"), "false");
  await share.click();
  assert.equal(await p.getByLabel("Ссылка на подборку").inputValue(), link);
  await p.keyboard.press("Escape");
  for (const [i, back] of [
    [15, "page"],
    [22, "browser"],
  ]) {
    const entry = rows.nth(i).locator("h3 a");
    const href = await entry.getAttribute("href");
    await entry.evaluate((el) => {
      el.scrollIntoView({ block: "center" });
      el.focus({ preventScroll: true });
    });
    const top = await p.evaluate(() => scrollY);
    assert(top > 500);
    await entry.press("Enter");
    await p.locator(".book-info h1").waitFor();
    assert(
      !JSON.stringify(await p.evaluate(() => history.state)).includes(
        "Сборник",
      ),
    );
    if (back === "page") await p.locator(".back").click();
    else await p.goBack();
    await p.locator(".shelf h3 a:focus").waitFor();
    assert.equal(
      await p.locator(".shelf h3 a:focus").getAttribute("href"),
      href,
    );
    await p.waitForFunction((y) => Math.abs(scrollY - y) < 5, top);
    assert.equal(await rows.count(), 30);
  }
  async function login() {
    await p.locator("header .account").click();
    await p.locator('dialog[open] [name="login"]').fill(account);
    await p.locator('dialog[open] [name="password"]').fill("mock-account");
    await p.locator("dialog[open] form .primary").click();
    await p.getByRole("button", { name: "Выйти", exact: true }).waitFor();
  }
  await login();
  await p.locator(".liked").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /Сборник 01/);
  await share.click();
  assert.equal(await p.getByLabel("Ссылка на подборку").count(), 0);
  await p.keyboard.press("Escape");
  await query.fill("Сборник 01");
  await rows.first().locator("h3 a").click();
  await p.locator(".book-info h1").waitFor();
  await p.evaluate(() => localStorage.removeItem("bibliouchet:recent:guest"));
  offline = true;
  await p.getByRole("button", { name: "Выйти", exact: true }).click();
  await p.getByText(/Сервер не подтвердил завершение сеанса/).waitFor();
  assert.equal(
    await p.evaluate(() => localStorage.getItem("bibliouchet:recent:guest")),
    null,
  );
  await p.goBack();
  await query.waitFor();
  assert.equal(await query.inputValue(), "");
  assert.equal(await p.locator(".liked").getAttribute("aria-pressed"), "false");
  assert.equal(await rows.count(), 36);
  account = "second";
  offline = false;
  await login();
  await p.locator(".liked").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /Сборник 02/);
  assert.deepEqual(errors, []);
  console.log(
    "OK",
    pages ? "Pages" : "Vercel",
    "shared selection, back/keyboard focus, scroll, offline logout, account separation",
  );
} finally {
  await browser.close();
}
