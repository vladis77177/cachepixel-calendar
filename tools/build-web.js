// Copies the static site into www/ so Capacitor can package it.
// Usage: node tools/build-web.js
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "www");

const FILES = [
  "index.html",
  "styles.css",
  "decor.css",
  "app.mobile.css",
  "core.js",
  "sign.js",
  "i18n.js",
  "i18n/ru.js",
  "i18n/en.js",
  "theme.js",
  "themes/builtin.js",
  "themes/template.json",
  "boot.js",
  "app.js",
  "update.js",
  "sync.js",
  "series-stats.js",
  "notifications.js",
  "haptics.js",
  "widget.html",
  "widget.css",
  "widget-night.css",
  "widget.js",
  "sw.js",
  "manifest.webmanifest",
  "favicon.svg"
];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

for (const file of FILES) {
  const target = path.join(OUT, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(ROOT, file), target);
}

// Кэш service worker привязан к версии пакета: иначе CACHE_NAME бампали руками
// и он расходился с релизом, а старый кэш продолжал отдавать прошлые файлы.
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const swPath = path.join(OUT, "sw.js");
const swSource = fs.readFileSync(swPath, "utf8");
const swBuilt = swSource.replace(
  /const CACHE_NAME = "cachepixel-v\d+";/,
  `const CACHE_NAME = "cachepixel-v${version}";`
);if (swBuilt === swSource) {
  throw new Error("sw.js: не нашёл CACHE_NAME — привязка кэша к версии сломана");
}
fs.writeFileSync(swPath, swBuilt);

// Build info: commit hash and date are baked into www/index.html so the settings
// dialog can show exactly which build is installed on the phone.
const sha = (process.env.GITHUB_SHA || "").slice(0, 7);
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const buildInfo = JSON.stringify({
  version: pkg.version,
  commit: sha || "dev",
  date: new Date().toISOString().slice(0, 10)
});

const builtIndex = path.join(OUT, "index.html");
const html = fs.readFileSync(builtIndex, "utf8").replace(
  "<!--BUILD_INFO-->",
  '<script src="build-info.js"></script>'
);
fs.writeFileSync(builtIndex, html);
// Отдельный файл вместо inline-скрипта: CSP разрешает только свои скрипты.
fs.writeFileSync(path.join(OUT, "build-info.js"), `window.__BUILD_INFO__ = ${buildInfo};\n`);

// Картинки для README и поста (assets/screenshots, assets/demo.gif) в сборку не
// кладём: они весят мегабайты и нужны только репозиторию и Pages. Исключение —
// og.png: на него смотрит og:image в index.html и демо на GitHub Pages.
const ASSET_SKIP = new Set(["demo.gif"]);
fs.cpSync(path.join(ROOT, "assets"), path.join(OUT, "assets"), {
  recursive: true,
  filter: (source) => {
    const rel = path.relative(path.join(ROOT, "assets"), source).split(path.sep).join("/");
    if (rel === "") return true;
    if (ASSET_SKIP.has(path.basename(source))) return false;
    if (rel.startsWith("screenshots/") && rel !== "screenshots" && rel !== "screenshots/og.png") return false;
    return true;
  }
});

console.log(`Web build ready: ${OUT}`);
