// Вставляет в статику логотип шапки и знак CachePixel из sign.js: favicon.svg и
// разметку логотипа в index.html между маркерами SIGN_LOGO_START/END.
// Usage: node tools/build-sign.js [--check]
// В шапке — постоянный знак бренда (без даты). Дата живёт в знаке-иконке:
// favicon и значок APK рисует sign.js, поэтому они не разъезжаются.
const fs = require("fs");
const path = require("path");
const PixelSign = require(path.join(__dirname, "..", "sign.js"));

const ROOT = path.join(__dirname, "..");
const START = "<!-- SIGN_LOGO_START -->";
const END = "<!-- SIGN_LOGO_END -->";

// Знак шапки, вариант B, живёт в sign.js (один источник для index.html и виджета).
const HEADER_RECTS = PixelSign.headerRects();

function logoMarkup(indent) {
  const pad = indent === undefined ? " " : indent;
  return `${START}\n${pad}${PixelSign.headerSvg()}\n${pad}${END}`;
}

function writeFavicon(check) {
  const file = path.join(ROOT, "favicon.svg");
  // Знак без числа: favicon живёт в 16 px, где цифра не читается.
  const svg = PixelSign.signSvg(null);
  const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  if (current === svg) return false;
  if (!check) fs.writeFileSync(file, svg, "utf8");
  return true;
}

function writeIndexMarkup(check) {
  const file = path.join(ROOT, "index.html");
  return writeMarkupFile(file, check, "index.html");
}

// Виджет несёт тот же знак: если не синхронизировать, он отстанет от index.html.
function writeWidgetMarkup(check) {
  const file = path.join(ROOT, "widget.html");
  return writeMarkupFile(file, check, "widget.html");
}

function writeMarkupFile(file, check, label) {
  const html = fs.readFileSync(file, "utf8");
  const start = html.indexOf(START);
  const end = html.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`В ${label} нет маркеров SIGN_LOGO_START/SIGN_LOGO_END`);
  }
  // Отступ берём из самого файла, чтобы отформатированная разметка не «поплыла».
  const indent = (html.slice(0, start).match(/(^|\n)([ \t]*)$/) || ["", "", ""])[2];
  const next = html.slice(0, start) + logoMarkup(indent) + html.slice(end + END.length);
  if (next === html) return false;
  if (!check) fs.writeFileSync(file, next, "utf8");
  return true;
}

function main() {
  const check = process.argv.includes("--check");
  const faviconChanged = writeFavicon(check);
  const indexChanged = writeIndexMarkup(check);
  const widgetChanged = writeWidgetMarkup(check);
  if (check) {
    if (faviconChanged || indexChanged || widgetChanged) {
      console.error("Знак в статике отстал от sign.js — запустите node tools/build-sign.js");
      process.exit(1);
    }
    console.log("Знак в статике совпадает с sign.js (favicon, логотип, виджет).");
    return;
  }
  console.log(
    `Знак обновлён: favicon ${faviconChanged ? "переписан" : "уже актуален"}, логотип ${indexChanged ? "переписан" : "уже актуален"}, виджет ${widgetChanged ? "переписан" : "уже актуален"}`
  );
}

if (require.main === module) main();

module.exports = { logoMarkup, START, END };
