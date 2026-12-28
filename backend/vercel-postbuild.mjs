import { existsSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

// Git checks out both packages. CLI deployments already include public/site.
if (process.env.VERCEL === "1") {
  if (existsSync("../frontend/package-lock.json")) {
    execFileSync(process.execPath, [process.env.npm_execpath, "run", "site"], {
      stdio: "inherit",
    });
  }
  if (!existsSync("public/site/index.html")) throw Error("Нет сборки сайта");
  copyFileSync("openapi.json", "public/openapi.json");
  if (process.env.REGISTER_TELEGRAM_BOT) {
    if (process.env.VERCEL_ENV !== "production")
      throw Error("Требуется Production");
    await import("./setup-telegram.mjs");
  }
}
