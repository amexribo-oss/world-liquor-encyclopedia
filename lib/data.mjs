// データの読み込みとチェック（build.mjs と admin.mjs の両方から使います）
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = join(ROOT, "data");
export const BRANDS_DIR = join(DATA, "brands");

const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));

export const GROUPS = ["醸造酒", "蒸留酒", "混成酒"];
export const GROUP_NOTE = {
  醸造酒: "原料を発酵させてつくるお酒",
  蒸留酒: "発酵させたものを蒸留してつくるお酒",
  混成酒: "お酒に果実・香草・糖類などを加えてつくるお酒",
};

export const REGIONS = [
  { id: "asia", name: "アジア", nameEn: "Asia" },
  { id: "europe", name: "ヨーロッパ", nameEn: "Europe" },
  { id: "north-america", name: "北アメリカ", nameEn: "North America" },
  { id: "latin-america", name: "中南米・カリブ", nameEn: "Latin America & Caribbean" },
  { id: "oceania", name: "オセアニア", nameEn: "Oceania" },
  { id: "africa", name: "アフリカ", nameEn: "Africa" },
];

// 出典の「何を裏づけているか」に使う項目名
export const SUPPORT_FIELDS = {
  summary: "概要",
  definition: "定義",
  history: "歴史",
  production: "製造方法",
  taste: "味わい",
  abv: "度数",
  abvNote: "度数",
  founded: "創業・誕生",
  area: "産地",
  maker: "製造元",
  publicNote: "注記",
  products: "主な商品",
  owners: "所有の移り変わり",
};

// マニア向けの「スペック」の項目（銘柄の specs に { key, value, product } で入れる）。
// 出典の supports には "spec.<key>" の形で書く（例: "spec.polishing"）。並び順はこの順。
export const SPEC_KEYS = {
  classification: "区分・特定名称",
  appellation: "原産地呼称・地理的表示",
  style: "スタイル",
  ingredients: "原料",
  rice: "使用米",
  polishing: "精米歩合",
  grapes: "ブドウ品種",
  mashbill: "穀物の配合（マッシュビル）",
  malt: "麦芽",
  hops: "ホップ",
  agave: "アガベの品種",
  botanicals: "ボタニカル",
  koji: "麹",
  yeast: "酵母",
  water: "仕込み水",
  cooking: "原料の加熱",
  fermentation: "発酵",
  distillation: "蒸留の方式・回数",
  still: "蒸留器",
  cask: "樽・熟成の容器",
  age: "熟成",
  peat: "ピート",
  filtration: "ろ過・着色",
  sakeMeter: "日本酒度",
  acidity: "酸度",
  ibu: "IBU（苦味の値）",
  nom: "NOM（蒸留所の登録番号）",
  owner: "所有会社",
};
for (const [k, label] of Object.entries(SPEC_KEYS)) SUPPORT_FIELDS[`spec.${k}`] = `スペック（${label}）`;

// 本文の項目のうち「出典が必要なもの」
const BRAND_SOURCED = ["summary", "history", "production", "taste", "abv", "founded", "area", "maker", "publicNote"];
const TYPE_SOURCED = ["summary", "definition", "history", "production", "abvNote", "publicNote"];

export function licenseAllowed(name) {
  const t = String(name || "").trim().toLowerCase();
  if (/^(cc0( 1\.0)?|public domain|pd|pd-[a-z0-9-]+)$/.test(t)) return true;
  return /^cc[- ]by(-sa)?( \d(\.\d)?)?( [a-z]{2}(-[a-z]+)?)?$/.test(t);
}

export function loadAll() {
  const types = readJSON(join(DATA, "types.json"));
  const countries = readJSON(join(DATA, "countries.json"));
  const brands = existsSync(BRANDS_DIR)
    ? readdirSync(BRANDS_DIR)
        .filter((f) => f.endsWith(".json"))
        .map((f) => ({ ...readJSON(join(BRANDS_DIR, f)), _file: f }))
    : [];
  const glossaryFile = join(DATA, "glossary.json");
  const glossary = existsSync(glossaryFile) ? readJSON(glossaryFile) : [];
  return { types, countries, brands, glossary };
}

const isFilled = (v) => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "");
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https?:\/\/\S+$/;

function checkSources(where, item, fields, errors) {
  if (!Array.isArray(item.sources) || item.sources.length === 0) {
    errors.push(`${where}: 出典（sources）が1件もありません`);
    return;
  }
  item.sources.forEach((s, i) => {
    const n = `${where} の出典${i + 1}`;
    if (!isFilled(s.title)) errors.push(`${n}: ページ名（title）がありません`);
    if (!URL_RE.test(s.url || "")) errors.push(`${n}: URL が正しくありません`);
    if (!DATE_RE.test(s.accessed || "")) errors.push(`${n}: 参照日（accessed）は 2026-12-14 の形で入れてください`);
  });
  const supported = new Set(item.sources.flatMap((s) => s.supports || []));
  for (const f of fields) {
    if (isFilled(item[f]) && !supported.has(f)) {
      errors.push(`${where}: 「${SUPPORT_FIELDS[f]}」を裏づける出典が指定されていません（出典の「この出典で確かめた項目」にチェックを入れてください）`);
    }
  }
}

function checkImage(where, img, errors) {
  if (!img) return;
  if (!URL_RE.test(img.thumb || "")) errors.push(`${where}: 画像のURL（thumb）が正しくありません`);
  if (!URL_RE.test(img.page || "")) errors.push(`${where}: 画像の説明ページ（page）が正しくありません`);
  if (!isFilled(img.author)) errors.push(`${where}: 画像の作者（author）がありません`);
  if (!licenseAllowed(img.license)) errors.push(`${where}: 画像のライセンス「${img.license || "なし"}」は使えません（CC0・パブリックドメイン・CC BY・CC BY-SA のみ）`);
}

export function validateType(t, ctx = {}) {
  const errors = [];
  const where = `分類「${t.name || t.id || "?"}」`;
  if (!ID_RE.test(t.id || "")) errors.push(`${where}: ID は半角英小文字・数字・ハイフンで入れてください`);
  if (!isFilled(t.name)) errors.push(`${where}: 名前がありません`);
  if (!GROUPS.includes(t.group)) errors.push(`${where}: 大分類（group）は ${GROUPS.join("・")} のどれかにしてください`);
  if (!isFilled(t.summary)) errors.push(`${where}: 一言紹介（summary）がありません`);
  for (const c of t.origins || []) if (ctx.countryIds && !ctx.countryIds.has(c)) errors.push(`${where}: 国ID「${c}」が国の一覧にありません`);
  checkSources(where, t, TYPE_SOURCED, errors);
  checkImage(where, t.image, errors);
  return errors;
}

export function validateBrand(b, ctx = {}) {
  const errors = [];
  const where = `銘柄「${b.name || b.id || "?"}」`;
  if (!ID_RE.test(b.id || "")) errors.push(`${where}: ID は半角英小文字・数字・ハイフンで入れてください`);
  if (b._file && b._file !== `${b.id}.json`) errors.push(`${where}: ファイル名 ${b._file} と ID が合っていません`);
  if (!isFilled(b.name)) errors.push(`${where}: 名前がありません`);
  if (ctx.typeIds && !ctx.typeIds.has(b.type)) errors.push(`${where}: 分類ID「${b.type}」が分類の一覧にありません`);
  if (ctx.countryIds && !ctx.countryIds.has(b.country)) errors.push(`${where}: 国ID「${b.country}」が国の一覧にありません`);
  if (!isFilled(b.summary)) errors.push(`${where}: 一言紹介（summary）がありません`);
  if (b.abv && !isFilled(b.abv.value)) errors.push(`${where}: 度数の値がありません`);
  if (b.founded && !(Number.isInteger(b.founded.year) && isFilled(b.founded.what)))
    errors.push(`${where}: 創業・誕生は「年（数字）」と「何の年か」の両方を入れてください`);
  checkSources(where, b, BRAND_SOURCED, errors);
  checkDetails(where, b, errors);
  checkImage(where, b.image, errors);
  return errors;
}

// スペック・主な商品・所有の移り変わり（どれも任意。入れたら出典の裏づけが必要）
function checkDetails(where, b, errors) {
  const supported = new Set((b.sources || []).flatMap((s) => s.supports || []));
  const need = (f, label) => {
    if (!supported.has(f)) errors.push(`${where}: 「${label}」を裏づける出典が指定されていません（出典の supports に "${f}" を入れてください）`);
  };
  if (b.specs != null) {
    if (!Array.isArray(b.specs)) errors.push(`${where}: スペック（specs）は配列にしてください`);
    else
      b.specs.forEach((s, i) => {
        const n = `${where} のスペック${i + 1}`;
        if (!SPEC_KEYS[s?.key]) errors.push(`${n}: 項目名「${s?.key}」は使えません（${Object.keys(SPEC_KEYS).join(", ")}）`);
        else need(`spec.${s.key}`, `スペック（${SPEC_KEYS[s.key]}）`);
        if (!isFilled(s?.value)) errors.push(`${n}: 内容（value）がありません`);
      });
  }
  if (b.products != null) {
    if (!Array.isArray(b.products)) errors.push(`${where}: 主な商品（products）は配列にしてください`);
    else {
      b.products.forEach((p, i) => {
        if (!isFilled(p?.name)) errors.push(`${where} の主な商品${i + 1}: 商品名（name）がありません`);
      });
      if (b.products.length) need("products", "主な商品");
    }
  }
  if (b.owners != null) {
    if (!Array.isArray(b.owners)) errors.push(`${where}: 所有の移り変わり（owners）は配列にしてください`);
    else {
      b.owners.forEach((o, i) => {
        if (!Number.isInteger(o?.year) || !isFilled(o?.what)) errors.push(`${where} の所有の移り変わり${i + 1}: 「年（数字）」と「出来事」の両方を入れてください`);
      });
      if (b.owners.length) need("owners", "所有の移り変わり");
    }
  }
}

export function validateCountry(c) {
  const errors = [];
  const where = `国「${c.name || c.id || "?"}」`;
  if (!/^[a-z]{2}$/.test(c.id || "")) errors.push(`${where}: ID は ISO の2文字（例: jp）で入れてください`);
  if (!isFilled(c.name)) errors.push(`${where}: 名前がありません`);
  if (!REGIONS.some((r) => r.id === c.region)) errors.push(`${where}: 地域（region）が正しくありません`);
  return errors;
}

export function validateAll(all) {
  const errors = [];
  const countryIds = new Set(all.countries.map((c) => c.id));
  const typeIds = new Set(all.types.map((t) => t.id));
  const seen = new Set();
  for (const c of all.countries) errors.push(...validateCountry(c));
  for (const t of all.types) errors.push(...validateType(t, { countryIds }));
  for (const b of all.brands) {
    if (seen.has(b.id)) errors.push(`銘柄ID「${b.id}」が重複しています`);
    seen.add(b.id);
    errors.push(...validateBrand(b, { typeIds, countryIds }));
  }
  const termIds = new Set();
  for (const g of all.glossary || []) {
    const where = `用語「${g.term || g.id || "?"}」`;
    if (!ID_RE.test(g.id || "")) errors.push(`${where}: ID は半角英小文字・数字・ハイフンで入れてください`);
    if (termIds.has(g.id)) errors.push(`${where}: ID が重複しています`);
    termIds.add(g.id);
    if (!isFilled(g.term)) errors.push(`${where}: 用語（term）がありません`);
    if (!isFilled(g.definition)) errors.push(`${where}: 説明（definition）がありません`);
    for (const t of g.types || []) if (!typeIds.has(t)) errors.push(`${where}: 分類ID「${t}」が分類の一覧にありません`);
    checkSources(where, { ...g, sources: (g.sources || []).map((s) => ({ ...s, supports: ["definition"] })) }, ["definition"], errors);
  }
  return errors;
}

// 検索用：単語ごとにそろえて空白でつないだもの（英字の検索語を単語の先頭で一致させるため）
export function words(s) {
  return String(s || "")
    .split(/[\s・·'’`\-‐_.,、。&!！?？()（）「」『』\/／〈〉]+/)
    .map(normalize)
    .filter(Boolean)
    .join(" ");
}

// 検索用の文字そろえ（全角半角・カタカナ/ひらがな・大文字小文字・記号の違いを吸収）
export function normalize(s) {
  return String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    // 小さい「ぁぃぅぇぉゎ」は大きい字として扱う（ウォッカ＝ウオッカ、ウィスキー＝ウイスキー）
    .replace(/[ぁぃぅぇぉゎ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 1))
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .replace(/[\s・·'’`\-‐_.,、。&!！?？()（）「」『』]/g, "");
}
