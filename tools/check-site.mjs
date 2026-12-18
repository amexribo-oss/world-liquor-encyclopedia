// できあがったサイト（docs/）を点検する
//   使い方:  node tools/check-site.mjs
// ・サイト内リンクの切れ（ページ・画像・CSS・ページ内の #出典番号）
// ・各ページの title / description / canonical / h1 が1つずつあるか
// ・構造化データ（JSON-LD）が壊れていないか
// ・sitemap.xml のURLがすべて実在するか
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";
import { ROOT } from "../lib/data.mjs";

const DOCS = join(ROOT, "docs");
const config = JSON.parse(readFileSync(join(ROOT, "site.config.json"), "utf8"));
const SITE_URL = config.siteUrl.endsWith("/") ? config.siteUrl : config.siteUrl + "/";

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(DOCS).filter((f) => f.endsWith(".html"));
const problems = [];
const descs = new Map();
const titles = new Map();

function targetExists(fromFile, link) {
  const [pathPart] = link.split("#");
  if (!pathPart) return true;
  let p = resolve(dirname(fromFile), decodeURIComponent(pathPart.split("?")[0]));
  if (link.split("#")[0].endsWith("/") || (existsSync(p) && statSync(p).isDirectory())) p = join(p, "index.html");
  return existsSync(p) && p.startsWith(DOCS);
}

for (const f of files) {
  const rel = relative(DOCS, f).split(sep).join("/");
  const h = readFileSync(f, "utf8");
  const is404 = rel === "404.html";
  const t = /<title>([^<]*)<\/title>/.exec(h)?.[1];
  const d = /<meta name="description" content="([^"]*)"/.exec(h)?.[1];
  if (!t) problems.push(`${rel}: title がありません`);
  if (!d) problems.push(`${rel}: description がありません`);
  if (!is404 && !/<link rel="canonical" href="[^"]+"/.test(h)) problems.push(`${rel}: canonical がありません`);
  const h1 = (h.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) problems.push(`${rel}: h1 が ${h1} 個あります`);
  // リンクの中にリンクを入れると、ブラウザがリンクを途中で切ってしまう（カードが押せなくなる）
  {
    let depth = 0, nested = 0;
    for (const m of h.matchAll(/<(\/?)a\b[^>]*>/gi)) {
      depth += m[1] ? -1 : 1;
      if (depth > 1) nested++;
    }
    if (nested) problems.push(`${rel}: リンクの中にリンクがあります（${nested}か所）`);
  }
  // 画像の代替テキスト（alt）の付け忘れ
  for (const m of h.matchAll(/<img\b[^>]*>/gi)) if (!/\salt="/.test(m[0])) problems.push(`${rel}: alt の無い画像があります`);
  if (!is404) {
    if (t) titles.set(t, [...(titles.get(t) || []), rel]);
    if (d) descs.set(d, [...(descs.get(d) || []), rel]);
    if (d && d.length > 170) problems.push(`${rel}: description が長すぎます（${d.length}字）`);
  }
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch { problems.push(`${rel}: JSON-LD が壊れています`); }
  }
  const ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of h.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const link = m[1].replaceAll("&amp;", "&");
    if (/^(https?:|mailto:|data:|javascript:)/.test(link)) {
      if (is404 && link.startsWith(SITE_URL)) {
        const local = link.slice(SITE_URL.length);
        if (!targetExists(join(DOCS, "index.html"), local)) problems.push(`${rel}: リンク切れ ${link}`);
      }
      continue;
    }
    if (link.startsWith("#")) {
      if (link.length > 1 && !ids.has(link.slice(1))) problems.push(`${rel}: ページ内リンク ${link} の行き先がありません`);
      continue;
    }
    if (!targetExists(f, link)) problems.push(`${rel}: リンク切れ ${link}`);
  }
}
for (const [t, list] of titles) if (list.length > 1) problems.push(`title が重複：「${t}」 ${list.join(", ")}`);
for (const [d, list] of descs) if (list.length > 1) problems.push(`description が重複：${list.join(", ")}`);

const sm = readFileSync(join(DOCS, "sitemap.xml"), "utf8");
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
for (const u of locs) {
  if (!u.startsWith(SITE_URL)) { problems.push(`sitemap: 公開先以外のURL ${u}`); continue; }
  if (!targetExists(join(DOCS, "index.html"), u.slice(SITE_URL.length) || "./")) problems.push(`sitemap: 実在しないURL ${u}`);
}

console.log(`HTML ${files.length} ファイル・sitemap ${locs.length} URL を点検しました。`);
if (problems.length) {
  console.log(`問題 ${problems.length} 件：`);
  for (const p of problems) console.log("  ・" + p);
  process.exit(1);
}
console.log("問題は見つかりませんでした。");
