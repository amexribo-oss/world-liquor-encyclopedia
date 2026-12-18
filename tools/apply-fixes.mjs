// 検証・編集で決めた修正を data/ に当てる
// tools/import-research.mjs --overwrite の最後に自動で呼ばれます（単独では動きません。二重に当たるのを防ぐため）。
// 修正の一覧と理由は research/editorial-fixes.json に記録してあります（あとから経緯を確かめられるように）。
//   { "target": "brands/the-macallan" または "types/whisky",
//     "set": { "項目": 値 }        … 値を入れる／書きかえる（"founded": null のように null で項目を消す）
//     "sources": { "remove": [番号], "supportsRemove": { "番号": ["項目"] }, "supportsAdd": { "番号": ["項目"] }, "add": [出典] }
//                                 … 出典の整理（番号は1から。remove より先に supportsAdd/supportsRemove を当てる）
//     "reason": "なぜ直したか" }
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, DATA, BRANDS_DIR } from "../lib/data.mjs";

if (/apply-fixes\.mjs$/.test(process.argv[1] || "")) {
  console.error("このスクリプトは単独では動きません。node tools/import-research.mjs --overwrite を使ってください。");
  process.exit(1);
}

const fixes = JSON.parse(readFileSync(join(ROOT, "research", "editorial-fixes.json"), "utf8"));
const typesFile = join(DATA, "types.json");
const types = JSON.parse(readFileSync(typesFile, "utf8"));
let n = 0;
const problems = [];

function applyTo(item, fx) {
  for (const [k, v] of Object.entries(fx.set || {})) {
    if (v === null) delete item[k];
    else item[k] = v;
  }
  if (fx.sources) {
    const sup = fx.sources.supportsRemove || {};
    for (const [i, fields] of Object.entries(sup)) {
      const s = item.sources[Number(i) - 1];
      if (!s) { problems.push(`${fx.target}: 出典${i} がありません`); continue; }
      s.supports = (s.supports || []).filter((f) => !fields.includes(f));
    }
    for (const [i, fields] of Object.entries(fx.sources.supportsAdd || {})) {
      const s = item.sources[Number(i) - 1];
      if (!s) { problems.push(`${fx.target}: 出典${i} がありません`); continue; }
      s.supports = [...new Set([...(s.supports || []), ...fields])];
    }
    const rm = new Set((fx.sources.remove || []).map(Number));
    if (rm.size) item.sources = item.sources.filter((_, i) => !rm.has(i + 1));
    if (fx.sources.add) item.sources.push(...fx.sources.add);
  }
}

for (const fx of fixes) {
  const [kind, id] = fx.target.split("/");
  if (kind === "brands") {
    const file = join(BRANDS_DIR, `${id}.json`);
    if (!existsSync(file)) { problems.push(`${fx.target}: 見つかりません`); continue; }
    if (fx.delete) {
      // 銘柄ごと載せない（理由は editorial-fixes.json に記録）
      const { renameSync, mkdirSync } = await import("node:fs");
      mkdirSync(join(DATA, "_trash"), { recursive: true });
      renameSync(file, join(DATA, "_trash", `${id}-removed.json`));
      n++;
      continue;
    }
    const item = JSON.parse(readFileSync(file, "utf8"));
    applyTo(item, fx);
    writeFileSync(file, JSON.stringify(item, null, 2) + "\n");
    n++;
  } else if (kind === "types") {
    const item = types.find((t) => t.id === id);
    if (!item) { problems.push(`${fx.target}: 見つかりません`); continue; }
    applyTo(item, fx);
    n++;
  } else problems.push(`${fx.target}: 対象の書き方が正しくありません`);
}
// 写真の説明（何が写っているか）。research/image-captions.json に { target, page, caption } で記録。
// 写真が差しかわっていたら（page が違えば）当てずに知らせる。
const capFile = join(ROOT, "research", "image-captions.json");
const capWarn = [];
let capN = 0;
if (existsSync(capFile)) {
  for (const c of JSON.parse(readFileSync(capFile, "utf8"))) {
    const [kind, id] = c.target.split("/");
    let item, file;
    if (kind === "types") item = types.find((t) => t.id === id);
    else if (kind === "brands" && existsSync((file = join(BRANDS_DIR, `${id}.json`)))) item = JSON.parse(readFileSync(file, "utf8"));
    if (!item) { capWarn.push(`${c.target}: 見つかりません`); continue; }
    if (!item.image || item.image.page !== c.page) { capWarn.push(`${c.target}: 写真が記録と違うため、説明を当てませんでした`); continue; }
    item.image.caption = c.caption;
    if (file) writeFileSync(file, JSON.stringify(item, null, 2) + "\n");
    capN++;
  }
}
writeFileSync(typesFile, JSON.stringify(types, null, 2) + "\n");
console.log(`修正を ${n} 件当てました。写真の説明を ${capN} 件入れました。`);
if (capWarn.length) console.log("写真の説明の注意：\n  ・" + capWarn.join("\n  ・"));
if (problems.length) {
  console.log("当てられなかったもの：\n  ・" + problems.join("\n  ・"));
  process.exit(1);
}
