import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";

const pages = process.argv[2] === "pages";
assert.ok(pages || process.argv[2] === "vercel", "Укажите pages или vercel");
const site = pages
  ? "https://dizzy-go.github.io/project_library/"
  : "https://bibliouchet-api.vercel.app/site/";
const root = new URL(
  pages ? "../../frontend/dist/" : "../public/site/",
  import.meta.url,
);
const expected = await readFile(new URL("index.html", root), "utf8");
const assets = [
  ...expected.matchAll(/(?:src|href)="([^"]+\.(?:css|js))"/g),
].map((m) => m[1]);
assert.ok(
  assets.some((s) => s.endsWith(".js")) &&
    assets.some((s) => s.endsWith(".css")),
);
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(14000) });
  assert.equal(r.status, 200, "HTTP " + r.status + " для " + url);
  return r;
}
async function inspect() {
  const html = await (
    await get(site + "?release=" + (process.env.GITHUB_SHA || Date.now()))
  ).text();
  for (const path of assets) {
    assert.ok(html.includes(path), "Ожидается новая сборка " + path);
    const remote = new URL(path, site);
    assert.ok(remote.href.startsWith(site + "assets/"));
    const file = await get(remote);
    assert.match(
      file.headers.get("content-type") || "",
      path.endsWith(".js") ? /javascript/ : /css/,
    );
  }
  const api = "https://bibliouchet-api.vercel.app";
  assert.equal((await (await get(api + "/health")).json()).status, "ok");
  const { items } = await (await get(api + "/api/v1/catalog")).json();
  assert.ok(
    items.length > 0 &&
      items.every(
        (b) => Array.isArray(b.available) && Number.isInteger(b.votes),
      ),
  );
  const spec = await get(api + "/openapi.json");
  assert.ok((await spec.json()).paths["/reader/library"]);
  const reviews = await get(
    api + "/api/v1/reviews/" + encodeURIComponent(items[0].id),
  );
  assert.ok(Array.isArray((await reviews.json()).items));
  console.log(site, assets.join(" "), items.length, "изданий");
}
for (let n = 0; ; n++) {
  try {
    await inspect();
    break;
  } catch (err) {
    if (n >= 14) throw err;
    console.warn(err.message);
    await pause(6000);
  }
}
