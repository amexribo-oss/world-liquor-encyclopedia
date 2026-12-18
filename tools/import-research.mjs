// 調査の記録（research/*.json）をサイトのデータ（data/）に取り込む（最初の取り込みに使ったもの）
//   使い方:  node tools/import-research.mjs
// research/ の evidence（出典の抜き書き）は監査用なので、data/ には入れずに research/ に残します。
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, DATA, BRANDS_DIR, SPEC_KEYS } from "../lib/data.mjs";

// いまのデータを上書きするので、--overwrite を付けたときだけ動く
if (!process.argv.includes("--overwrite") && existsSync(BRANDS_DIR) && readdirSync(BRANDS_DIR).some((f) => f.endsWith(".json"))) {
  console.error("data/ にデータがあります。このスクリプトは data/ を調査の記録で上書きします。");
  console.error("本当に上書きするときだけ  node tools/import-research.mjs --overwrite  と実行してください。");
  process.exit(1);
}

const R = join(ROOT, "research");
const read = (f) => JSON.parse(readFileSync(join(R, f), "utf8"));
const files = readdirSync(R).filter((f) => f.endsWith(".json"));

// 種類ごとの並び順・よみ・発祥の国（発祥の国は、定義の出典で確認できたものだけ）
const TYPE_META = JSON.parse(readFileSync(join(ROOT, "tools", "type-meta.json"), "utf8"));

const TYPE_KEYS = ["id", "name", "nameEn", "nameLocal", "kana", "group", "order", "origins", "summary", "definition", "history", "production", "abvNote", "publicNote", "image", "sources", "note", "updated"];
const BRAND_KEYS = ["id", "name", "nameEn", "nameLocal", "kana", "type", "country", "area", "maker", "founded", "abv", "summary", "history", "production", "taste", "publicNote", "specs", "products", "owners", "image", "sources", "note", "updated"];
const TYPE_SUP = new Set(["summary", "definition", "history", "production", "abvNote", "publicNote"]);
const BRAND_SUP = new Set(["summary", "history", "production", "taste", "abv", "founded", "area", "maker", "publicNote", "products", "owners", ...Object.keys(SPEC_KEYS).map((k) => `spec.${k}`)]);

const pick = (o, keys) => {
  const out = {};
  for (const k of keys) if (o[k] !== undefined && o[k] !== null && o[k] !== "") out[k] = o[k];
  return out;
};
const cleanSources = (sources, allowed, alias = {}) =>
  (sources || []).map((s) => ({
    title: s.title,
    ...(s.publisher ? { publisher: s.publisher } : {}),
    url: s.url,
    accessed: s.accessed || "2026-12-14",
    supports: [...new Set((s.supports || []).map((k) => alias[k] || k).filter((k) => allowed.has(k)))],
  }));
const latest = (sources) => (sources || []).map((s) => s.accessed).filter(Boolean).sort().pop();

// 種類
const types = files.filter((f) => f.startsWith("types-")).flatMap(read);
const typeOut = types.map((t) => {
  const meta = TYPE_META[t.id] || {};
  const o = pick({ ...t, ...meta }, TYPE_KEYS);
  o.sources = cleanSources(t.sources, TYPE_SUP, { abv: "abvNote" });
  o.updated = latest(o.sources);
  return o;
});
writeFileSync(join(DATA, "types.json"), JSON.stringify(typeOut, null, 2) + "\n");

// 銘柄
mkdirSync(BRANDS_DIR, { recursive: true });
const brands = files.filter((f) => f.startsWith("brands-")).flatMap(read);
// 既にある銘柄に、あとから調べた詳しい情報（スペック・主な商品・所有の移り変わり）を足す。
// research/details-*.json に { id, specs, products, owners, sources } で記録。
// 出典は、同じURLが既にあれば確かめた項目（supports）を足し、無ければ末尾に加える。
const details = new Map();
for (const d of files.filter((f) => f.startsWith("details-")).flatMap(read)) {
  if (details.has(d.id)) throw new Error(`details に ${d.id} が2回あります`);
  details.set(d.id, d);
}
const missingDetails = [...details.keys()].filter((id) => !brands.some((b) => b.id === id));
if (missingDetails.length) throw new Error(`details の銘柄が見つかりません：${missingDetails.join(", ")}`);
for (const b of brands) {
  const o = pick(b, BRAND_KEYS);
  o.sources = cleanSources(b.sources, BRAND_SUP);
  const d = details.get(b.id);
  if (d) {
    for (const k of ["specs", "products", "owners"]) if (Array.isArray(d[k]) && d[k].length) o[k] = d[k];
    for (const s of cleanSources(d.sources, BRAND_SUP)) {
      const same = o.sources.find((x) => x.url === s.url);
      if (same) {
        same.supports = [...new Set([...same.supports, ...s.supports])];
        if (s.accessed > same.accessed) same.accessed = s.accessed; // 足した項目を確かめた日にそろえる
      }
      else o.sources.push(s);
    }
  }
  o.updated = latest(o.sources);
  writeFileSync(join(BRANDS_DIR, `${o.id}.json`), JSON.stringify(o, null, 2) + "\n");
}
if (details.size) console.log(`詳しい情報を ${details.size} 銘柄に足しました。`);

// 用語集（照合で直す点は research/glossary.json を直接直す）
if (existsSync(join(R, "glossary.json"))) {
  const terms = read("glossary.json").map((g) => ({
    ...pick(g, ["id", "term", "kana", "en", "types", "definition"]),
    sources: (g.sources || []).map((x) => pick(x, ["title", "publisher", "url", "accessed"])),
  }));
  writeFileSync(join(DATA, "glossary.json"), JSON.stringify(terms, null, 2) + "\n");
  console.log(`用語集：${terms.length} 語`);
}

// 酒類の広告の自主基準の記録
if (existsSync(join(R, "ad-standard.json"))) writeFileSync(join(DATA, "ad-standard.json"), JSON.stringify(read("ad-standard.json"), null, 2) + "\n");

console.log(`取り込みました：種類 ${typeOut.length}・銘柄 ${brands.length}`);

// 検証・編集で決めた修正（research/editorial-fixes.json）を当てる
await import("./apply-fixes.mjs");
