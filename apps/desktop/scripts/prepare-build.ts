import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const webUrl = process.env.SETTERSAGA_WEB_URL?.trim();

if (process.env.ELECTROBUN_BUILD_ENV !== "dev" && !webUrl) {
  console.error(
    "Set SETTERSAGA_WEB_URL to the deployed web app's URL for canary and stable builds.",
  );
  process.exit(1);
}

if (webUrl) {
  const url = URL.parse(webUrl);
  if (!/^https?:\/\/[^/\\\s]/i.test(webUrl) || !url || url.username || url.password) {
    console.error("SETTERSAGA_WEB_URL must be a full HTTP or HTTPS address without credentials.");
    process.exit(1);
  }
}

if (process.platform === "darwin") {
  const mark = resolve(import.meta.dir, "../../web/public/game-assets/brand/settersaga-mark.png");
  const icons = resolve(import.meta.dir, "../.hutch/icon.iconset");
  mkdirSync(icons, { recursive: true });
  for (const name of ["icon_512x512.png", "icon_256x256@2x.png"]) {
    copyFileSync(mark, resolve(icons, name));
  }
}
