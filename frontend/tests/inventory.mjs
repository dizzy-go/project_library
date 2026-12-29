import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const root = new URL("../../backend/public/site/", import.meta.url);
const items = Array.from({ length: 14 }, (_, i) => ({
  title: i === 0 ? "=1+1" : "Шинель",
  author: "Николай Гоголь",
  book_code: "B" + i,
  inventory_no: ["INV-A", "INV-B", "B3", "B2", null][i] ?? null,
  state: ["free", "issued", "held", "conflict", "written_off"][i] ?? "free",
}));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
  page.setDefaultTimeout(5000);
  const calls = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let deny = true;
  await page.route("**/*", (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin !== "https://library.test") return route.abort();
    if (u.pathname.startsWith("/site/")) {
      const file = new URL(
        u.pathname.startsWith("/site/assets/")
          ? u.pathname.slice(6)
          : "index.html",
        root,
      );
      assert(file.href.startsWith(root.href));
      return route.fulfill({ path: fileURLToPath(file) });
    }
    const path = u.pathname.slice(8);
    if (path === "catalog") return route.fulfill({ json: { items: [] } });
    calls.push(path);
    if (path === "auth/login")
      return route.fulfill({ json: { token: "fixture" } });
    assert.equal(req.headers().authorization, "Bearer fixture");
    if (path === "auth/logout") return route.fulfill({ status: 204 });
    assert.equal(path, "staff/inventory");
    if (deny)
      return route.fulfill({ status: 403, json: { message: "Нет доступа" } });
    return route.fulfill({ json: { items, taken_at: "2026-01-01T22:30:00Z" } });
  });
  await page.goto("https://library.test/site/#inventory");
  const panel = page.locator(".stocktake");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  async function login() {
    await panel.getByLabel("Логин сотрудника").fill("mock");
    await panel.getByLabel("Пароль").fill("fixture");
    await button("Начать сверку").click();
  }
  await login();
  await panel.getByText("Нужны права библиотекаря или заведующего.").waitFor();
  assert.equal(await panel.locator(".stock-item").count(), 0);
  deny = false;
  await login();
  const input = panel.getByLabel("Код экземпляра или инвентарный номер");
  await input.waitFor();
  await page.waitForLoadState("networkidle");
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("ticket")),
    null,
  );
  assert(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await button("Далее").click();
  assert.equal(await panel.locator(".stock-item").count(), 4);
  await button("Назад").click();
  async function scan(code, notice) {
    await input.fill(code);
    await input.press("Enter");
    assert.match(
      await panel.locator("[role=status]").first().textContent(),
      notice,
    );
  }
  await scan("INV-A", /Найден/);
  await scan("B0", /Уже отмечен/);
  await scan("B2", /Совпали номера/);
  await scan("https://library.test/site/books/B0", /Нет в фонде/);
  await scan("INV-B", /Проверить на полке/);
  assert.equal(await panel.locator("input:checked").count(), 2);
  assert.ok(await button("Этикетка B2").isDisabled());
  const search = panel.getByLabel("Поиск по фонду");
  const result = panel.getByLabel("Результат сверки");
  const state = panel.getByLabel("Статус экземпляра");
  await search.fill("гоголь    INV-B шинель");
  assert.equal(await panel.locator(".stock-item").count(), 1);
  await button("Этикетка B1").waitFor();
  await state.selectOption("free");
  await result.selectOption("missing");
  await panel.getByText("Нет подходящих экземпляров.").waitFor();
  assert.ok(await button("CSV · 0").isDisabled());
  await button("Сбросить фильтры").press("Enter");
  assert.equal(await search.inputValue(), "");
  assert.equal(await state.inputValue(), "");
  assert.equal(await result.inputValue(), "");
  assert.equal(await panel.locator("input:checked").count(), 2);
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await result.selectOption("attention");
  assert.equal(await panel.locator(".stock-item").count(), 2);
  await result.selectOption("missing");
  assert.equal(await panel.locator(".stock-item").count(), 9);
  await result.selectOption("seen");
  const download = page.waitForEvent("download");
  await button("CSV · 2").click();
  const report = await download;
  assert.equal(report.suggestedFilename(), "bibliouchet-stock-2026-01-02.csv");
  const csv = await readFile(await report.path(), "utf8");
  assert.match(csv, /"'=1\+1"/);
  assert.match(csv, /02\.01\.2026, 01:30/);
  assert.equal(csv.trim().split("\n").length, 3);
  assert(!csv.includes("B2"));
  await page.evaluate(
    () =>
      (window.print = () => {
        window.printed = document.querySelectorAll(".stock-labels svg").length;
      }),
  );
  await button("Этикетки страницы · 2").click();
  assert.equal(await page.evaluate(() => window.printed), 2);
  await panel.locator(".scan-list summary").click();
  const field = panel.locator(".scan-list textarea");
  await field.fill("B6\n".repeat(501));
  await button("Проверить список").click();
  await panel.getByText(/Вставьте от 1 до 500/).waitFor();
  await field.fill(
    [
      "INV-A",
      "B4",
      "B4",
      "B13",
      "B2",
      "unknown",
      "9".repeat(32),
      "https://library.test/site/books/B13",
    ].join("\n"),
  );
  await button("Проверить список").click();
  const summary = await panel.locator(".scan-list [role=status]").innerText();
  assert.match(summary, /Новых отметок · 2. Повторных · 2/);
  assert.match(summary, /Строки · 6, 7, 8/);
  assert.match(summary, /Строки · 5/);
  assert.equal(await panel.locator("input:checked").count(), 2);
  await field.fill("B4\nB13");
  assert.equal(await panel.locator(".scan-list .primary").count(), 0);
  await button("Проверить список").click();
  await button("Отметить найденные · 2").click();
  await button("CSV · 4").waitFor();
  assert.equal(await field.inputValue(), "");
  await button("Отменить последний список").click();
  await button("CSV · 2").waitFor();
  await panel.locator(".scan-list summary").click();
  await page.keyboard.press("Escape");
  await button("Закрыть и удалить").click();
  await panel.waitFor({ state: "detached" });
  assert.deepEqual(
    calls,
    Array(2).fill(["auth/login", "staff/inventory", "auth/logout"]).flat(),
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK: staff access, logout, duplicate and ambiguous scans, filters, CSV, labels, no stock writes",
  );
} finally {
  await browser.close();
}
