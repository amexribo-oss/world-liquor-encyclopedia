// 世界の酒類百科 — サイトを作り直すスクリプト
//   使い方:  node build.mjs
// data/ のデータを読んでチェックし、docs/ にサイト一式（全ページ・検索用データ・sitemap.xml）を作ります。
// データに不備があると、どこが悪いかを表示して止まります（そのときは docs/ は変わりません）。
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { ROOT, GROUPS, GROUP_NOTE, REGIONS, SUPPORT_FIELDS, SPEC_KEYS, loadAll, validateAll, normalize, words } from "./lib/data.mjs";

const OUT = join(ROOT, "docs");
const config = JSON.parse(readFileSync(join(ROOT, "site.config.json"), "utf8"));
const SITE = config.siteName;
const SITE_URL = config.siteUrl.endsWith("/") ? config.siteUrl : config.siteUrl + "/";

// ---------- 読み込みとチェック ----------
const all = loadAll();
const errors = validateAll(all);
if (errors.length) {
  console.error(`データに ${errors.length} 件の問題があります。直してからもう一度実行してください。\n`);
  for (const e of errors) console.error("  ・" + e);
  process.exit(1);
}

const jaSort = (a, b) => (a.kana || a.name).localeCompare(b.kana || b.name, "ja");
const types = [...all.types].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (a.order ?? 99) - (b.order ?? 99) || jaSort(a, b));
const brands = [...all.brands].sort(jaSort);
const countries = [...all.countries].sort(jaSort);
const typeById = new Map(types.map((t) => [t.id, t]));
const countryById = new Map(countries.map((c) => [c.id, c]));
const regionById = new Map(REGIONS.map((r) => [r.id, r]));
const brandsOfType = (id) => brands.filter((b) => b.type === id);
const glossary = [...(all.glossary || [])].sort((a, b) => (a.kana || a.term).localeCompare(b.kana || b.term, "ja"));
const termsOfType = (id) => glossary.filter((g) => (g.types || []).includes(id));
const brandsOfCountry = (id) => brands.filter((b) => b.country === id);
const typesOfCountry = (id) => types.filter((t) => (t.origins || []).includes(id));
const countryHasContent = (c) => brandsOfCountry(c.id).length > 0 || typesOfCountry(c.id).length > 0;
const liveCountries = countries.filter(countryHasContent);
const liveRegions = REGIONS.filter((r) => liveCountries.some((c) => c.region === r.id));
// 国のボタンに添える銘柄数（銘柄がまだ無く、種類の発祥国としてだけ載っている国には数字を出さない）
const chipCount = (id) => { const n = brandsOfCountry(id).length; return n ? `<small>${n}</small>` : ""; };

// ---------- 小さな道具 ----------
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const jaDate = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : esc(d);
};
const latestDate = (item) => item.updated || (item.sources || []).map((s) => s.accessed).sort().pop() || "";
const abvNumber = (b) => {
  const m = /(\d+(?:\.\d+)?)/.exec(b.abv?.value || "");
  return m ? Number(m[1]) : null;
};
const sourceCount = new Set([...types, ...brands].flatMap((x) => (x.sources || []).map((s) => s.url))).size;

// 出典番号の上付きリンク
function cite(item, field) {
  const nums = [];
  (item.sources || []).forEach((s, i) => {
    if ((s.supports || []).includes(field)) nums.push(i + 1);
  });
  if (!nums.length) return "";
  return `<sup class="cite">${nums.map((n) => `<a href="#src-${n}" aria-label="出典${n}">[${n}]</a>`).join("")}</sup>`;
}

function paragraphs(text) {
  return String(text)
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => esc(p));
}

// ---------- イラスト（写真が無いときの代わり） ----------
const SHAPES = {
  bottle: '<path d="M53 16h14v26c0 6 18 12 18 30v68c0 5-4 8-9 8H44c-5 0-9-3-9-8V72c0-18 18-24 18-30z"/><rect class="lb" x="41" y="86" width="38" height="34" rx="3"/>',
  tall: '<path d="M54 10h12v34c0 6 13 10 13 24v74c0 4-3 7-7 7H48c-4 0-7-3-7-7V68c0-14 13-18 13-24z"/><rect class="lb" x="45" y="92" width="30" height="30" rx="2"/>',
  square: '<path d="M54 18h12v22l18 10v90c0 4-3 7-7 7H43c-4 0-7-3-7-7V50l18-10z"/><rect class="lb" x="42" y="80" width="36" height="40" rx="2"/>',
  round: '<path d="M54 18h12v30c15 6 26 20 26 40 0 34-18 52-32 52S28 122 28 88c0-20 11-34 26-40z"/><circle class="lb" cx="60" cy="98" r="16"/>',
  jar: '<path d="M44 32h32v8c15 6 24 22 24 46 0 32-16 54-40 54S20 118 20 86c0-24 9-40 24-46z"/><rect class="lb" x="40" y="24" width="40" height="10" rx="3"/><rect class="lb" x="44" y="78" width="32" height="30" rx="2"/>',
  beer: '<path d="M38 44h44l-6 100H44z"/><path class="lb" d="M34 46c0-12 10-16 18-14 4-8 18-8 22 0 8-2 14 4 12 14z"/>',
  snifter: '<path d="M32 58c0-12 56-12 56 0 0 30-13 46-28 46S32 88 32 58z"/><rect x="57" y="103" width="6" height="28"/><rect x="42" y="130" width="36" height="6" rx="3"/><path class="lb" d="M35 74h50c-3 18-13 26-25 26s-22-8-25-26z"/>',
  bowl: '<path d="M22 84h76c0 28-17 46-38 46S22 112 22 84z"/><ellipse class="lb" cx="60" cy="84" rx="38" ry="8"/><rect x="46" y="128" width="28" height="6" rx="3"/>',
  wine: '<path d="M55 8h10v40c0 6 14 12 14 26v70c0 4-3 6-7 6H48c-4 0-7-2-7-6V74c0-14 14-20 14-26z"/><rect class="lb" x="45" y="96" width="30" height="28" rx="2"/>',
};
const ART = {
  sake: ["tall", "#2f6b4f"], shochu: ["bottle", "#6d5a3a"], awamori: ["jar", "#7a5130"],
  whisky: ["square", "#a0611e"], brandy: ["snifter", "#8a3d17"], wine: ["wine", "#6b1f2e"],
  beer: ["beer", "#c58a12"], rum: ["bottle", "#7b4a1c"], gin: ["tall", "#3d6f8c"],
  vodka: ["tall", "#5b6f80"], tequila: ["bottle", "#8c7a2b"], liqueur: ["round", "#8a2f5f"],
  baijiu: ["round", "#9b2a22"], huangjiu: ["jar", "#9a6a1e"], soju: ["bottle", "#2f7d5a"],
  makgeolli: ["bowl", "#8a8578"], cachaca: ["bottle", "#5e7d2f"], pisco: ["bottle", "#7d5a8c"],
  ouzo: ["tall", "#2d5f9a"], mezcal: ["bottle", "#6f7d3a"], grappa: ["tall", "#7d5f8f"],
  raki: ["tall", "#3f6f8f"], cider: ["wine", "#b5832a"],
  // 第3波で調べた種類（データに無い種類は使われない）
  mead: ["round", "#a8781a"], "fortified-wine": ["wine", "#7a2a1e"], vermouth: ["wine", "#8a4a2a"],
  akvavit: ["tall", "#4f7a8a"], genever: ["jar", "#7a6a4a"], poitin: ["bottle", "#6a7d8a"],
  palinka: ["round", "#a05a2a"], rakija: ["bottle", "#8a6a3a"], chacha: ["tall", "#5a7a5a"],
  absinthe: ["tall", "#4f8a3a"], pulque: ["bowl", "#9a9a7a"], sotol: ["bottle", "#7a6a3a"],
  singani: ["tall", "#6a5a8a"], aguardiente: ["tall", "#3a5a9a"], arak: ["tall", "#4a6a8a"],
  yakju: ["bottle", "#7a7a3a"], feni: ["round", "#9a6a2a"], lambanog: ["bottle", "#5a8a6a"],
  kumis: ["bowl", "#8a8a8a"], "palm-wine": ["jar", "#8a7a4a"], "sorghum-beer": ["bowl", "#9a6a3a"],
  mirin: ["tall", "#9a7a2a"], doburoku: ["bowl", "#a09a86"],
};
function art(typeId, label) {
  const [shape, color] = ART[typeId] || ["bottle", "#6b5b4b"];
  return `<svg class="art" viewBox="0 0 120 160" role="img" aria-label="${esc(label)}のイラスト"><rect width="120" height="160" rx="12" fill="${color}" opacity=".12"/><g fill="${color}">${SHAPES[shape]}</g></svg>`;
}

// Commons のサムネイルの幅を変える（カードや検索結果は小さい画像で足りるので、表示を軽くする）。
// 960px の縮小版のURLだけを置きかえる。元の画像が小さくて縮小版が無いものは、そのまま使う。
const sized = (url, w) => (url ? url.replace(/\/960px-([^/?]+)(\?|$)/, `/${w}px-$1$2`) : url);

// 写真のクレジット。links=false はカードの中（カード全体がリンクなので、リンクを入れ子にしない）
function credit(i, links) {
  if (!links) return `写真：${esc(i.author)}／${esc(i.license)}`;
  const lic = i.licenseUrl ? `<a href="${esc(i.licenseUrl)}" rel="license noopener" target="_blank">${esc(i.license)}</a>` : esc(i.license);
  return `写真：${esc(i.author)}／${lic}／<a href="${esc(i.page)}" rel="noopener" target="_blank">Wikimedia Commons</a>`;
}

function media(item, typeId, big = false) {
  if (item.image) {
    const i = item.image;
    if (!big) return `<figure class="media"><img src="${esc(sized(i.thumb, 500))}" alt="" loading="lazy" decoding="async"><figcaption class="credit">${credit(i, false)}</figcaption></figure>`;
    const alt = i.caption || `${item.name}の写真`;
    return `<figure class="media big"><img src="${esc(i.thumb)}" alt="${esc(alt)}" loading="eager" decoding="async"><figcaption>${i.caption ? `<span class="media-cap">${esc(i.caption)}</span>` : ""}${credit(i, true)}</figcaption></figure>`;
  }
  return `<figure class="media art-fig${big ? " big" : ""}">${art(typeId, item.name)}${big ? `<figcaption>イラスト（写真は利用条件を確認できたものだけを載せています）</figcaption>` : ""}</figure>`;
}

// ---------- ページの外枠 ----------
function layout({ path, title, description, body, crumbs = [], jsonld = [], ogImage, ogType = "website", extraScripts = "" }) {
  const depth = path === "" ? 0 : path.replace(/\/$/, "").split("/").length;
  const r = "../".repeat(depth);
  const url = SITE_URL + path;
  const fullTitle = path === "" ? `${SITE}｜世界のお酒を出典つきで調べる百科事典` : `${title}｜${SITE}`;
  const crumbList = [{ name: "ホーム", path: "" }, ...crumbs];
  const ld = [
    ...jsonld,
    crumbs.length
      ? {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: crumbList.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: SITE_URL + c.path })),
        }
      : null,
  ].filter(Boolean);
  const crumbHtml = crumbs.length
    ? `<nav class="crumbs" aria-label="パンくずリスト"><ol>${crumbList
        .map((c, i) => (i === crumbList.length - 1 ? `<li aria-current="page">${esc(c.name)}</li>` : `<li><a href="${r}${c.path}">${esc(c.name)}</a></li>`))
        .join("")}</ol></nav>`
    : "";
  return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="${ogType}">
<meta property="og:title" content="${esc(path === "" ? SITE : title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:site_name" content="${esc(SITE)}">
<meta property="og:locale" content="ja_JP">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">\n<meta name="twitter:card" content="summary_large_image">` : `<meta name="twitter:card" content="summary">`}
<meta name="theme-color" content="#5a1a26">
<link rel="icon" href="${r}assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${r}assets/style.css">
${ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">本文へ移動</a>
<p class="agebar">お酒は二十歳になってから。<span class="agebar-more">20歳未満の者の飲酒は法律で禁じられています。</span></p>
<header class="site-header">
  <div class="wrap head-row">
    <a class="logo" href="${r}"><span class="logo-mark" aria-hidden="true">酒</span><span>${esc(SITE)}</span></a>
    <form class="hsearch" action="${r}search/" method="get" role="search">
      <input type="search" name="q" placeholder="銘柄・種類・国で検索" aria-label="サイト内検索">
      <button type="submit">検索</button>
    </form>
  </div>
  <nav class="gnav" aria-label="メインメニュー"><div class="wrap">
    <a href="${r}types/">種類から探す</a><a href="${r}countries/">国・地域から探す</a><a href="${r}brands/">銘柄一覧</a><a href="${r}search/">くわしく検索</a><a href="${r}about/">このサイトについて</a>
  </div></nav>
</header>
<main id="main" class="wrap">
${crumbHtml}
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <div class="warn">
      <p><strong>お酒は二十歳になってから。</strong>20歳未満の者の飲酒は法律で禁じられています。</p>
      <p>飲酒運転は法律で禁止されています。</p>
      <p>妊娠中や授乳期の飲酒は、胎児・乳児の発育に悪影響を与えるおそれがあります。</p>
      <p>お酒は適量を。飲みすぎに注意しましょう。</p>
    </div>
    <nav class="fnav" aria-label="フッターメニュー"><a href="${r}types/">種類</a><a href="${r}countries/">国・地域</a><a href="${r}japan/">都道府県</a>${existsSync(join(ROOT, "data", "directory", "jp-sake.json")) ? `<a href="${r}makers/">蔵元名鑑</a>` : ""}<a href="${r}brands/">銘柄</a>${glossary.length ? `<a href="${r}glossary/">用語集</a>` : ""}${brands.some((b) => b.specs?.length) ? `<a href="${r}specs/">スペックから引く</a>` : ""}<a href="${r}compare/">比べる</a><a href="${r}timeline/">年表</a><a href="${r}stats/">統計</a><a href="${r}sources/">出典一覧</a><a href="${r}corrections/">訂正の記録</a><a href="${r}about/">このサイトについて・編集方針</a></nav>
    <p class="small">このサイトは特定の商品の購入をすすめるものではありません。記載内容は各ページの参照日時点で出典を確認したものです。写真は Wikimedia Commons などで利用条件を確認できたものだけを、作者とライセンスを明記して掲載しています。</p>
    <p class="small">© ${new Date().getFullYear()} ${esc(SITE)}</p>
  </div>
</footer>
<script src="${r}assets/site.js" defer></script>
${extraScripts.replaceAll("{r}", r)}
</body>
</html>
`;
}

function write(path, html) {
  const file = join(OUT, path, path.endsWith(".html") || path.endsWith(".xml") || path.endsWith(".txt") || path.endsWith(".js") ? "" : "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  pages.push(path);
}
const pages = [];

// ---------- 部品 ----------
const rFor = (path) => "../".repeat(path === "" ? 0 : path.replace(/\/$/, "").split("/").length);

function brandCard(b, r) {
  const t = typeById.get(b.type);
  const c = countryById.get(b.country);
  return `<li class="card"><a href="${r}brands/${b.id}/">${media(b, b.type)}<span class="card-body"><span class="card-title">${esc(b.name)}</span><span class="card-sub">${esc(b.nameLocal || b.nameEn || "")}</span><span class="card-meta">${esc(t?.name)}・${esc(c?.name)}${b.abv ? `・${esc(b.abv.value)}` : ""}</span></span></a></li>`;
}
// 写真のある銘柄を上に出す（同じ条件の中では元の並び順＝五十音順を保つ）
const photoFirst = (list) => [...list].sort((a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0));
const brandCards = (list, r) => (list.length ? `<ul class="cards">${photoFirst(list).map((b) => brandCard(b, r)).join("")}</ul>` :`<p class="empty">まだ登録された銘柄はありません。</p>`);

function typeTile(t, r) {
  const n = brandsOfType(t.id).length;
  return `<li><a class="tile" href="${r}types/${t.id}/">${art(t.id, t.name)}<span><strong>${esc(t.name)}</strong><small>${esc(t.nameEn || "")}</small><small>${n ? `${n}銘柄` : "銘柄はまだありません"}</small></span></a></li>`;
}

function sourcesSection(item) {
  return `<section class="sources" id="sources"><h2>出典</h2><ol>${item.sources
    .map((s, i) => {
      const sup = [...new Set((s.supports || []).map((f) => SUPPORT_FIELDS[f]).filter(Boolean))];
      return `<li id="src-${i + 1}"><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a>${s.publisher ? `（${esc(s.publisher)}）` : ""}<span class="src-meta">参照日：${jaDate(s.accessed)}${sup.length ? `／この出典で確認した項目：${sup.join("・")}` : ""}</span></li>`;
    })
    .join("")}</ol></section>`;
}

const citationLd = (item) => item.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url, ...(s.publisher ? { publisher: { "@type": "Organization", name: s.publisher } } : {}) }));

// ---------- マニア向けの詳しい情報（スペック・主な商品・所有の移り変わり） ----------
const SPEC_ORDER = Object.keys(SPEC_KEYS);
function specSection(b) {
  if (!b.specs?.length) return "";
  const order = (x, y) => SPEC_ORDER.indexOf(x.key) - SPEC_ORDER.indexOf(y.key);
  const general = b.specs.filter((s) => !s.product).sort(order);
  const per = b.specs.filter((s) => s.product);
  const prods = [...new Set(per.map((s) => s.product))];
  const keys = SPEC_ORDER.filter((k) => per.some((s) => s.key === k));
  const rowTable = (rows) =>
    `<table class="spec-table"><tbody>${rows
      .map((s) => `<tr><th scope="row">${esc(SPEC_KEYS[s.key])}</th><td>${esc(s.value)}${s.product ? `<small class="spec-product">（${esc(s.product)}）</small>` : ""}${cite(b, `spec.${s.key}`)}</td></tr>`)
      .join("")}</tbody></table>`;
  let html = general.length ? rowTable(general) : "";
  if (prods.length >= 2 && keys.length >= 2) {
    // 商品ごとの表（行＝商品、列＝項目）
    html += `<h3 class="spec-h">商品ごとのスペック</h3><div class="table-wrap"><table class="data-table spec-matrix"><thead><tr><th scope="col">商品</th>${keys
      .map((k) => `<th scope="col">${esc(SPEC_KEYS[k])}${cite(b, `spec.${k}`)}</th>`)
      .join("")}</tr></thead><tbody>${prods
      .map((p) => `<tr><th scope="row">${esc(p)}</th>${keys.map((k) => `<td>${per.filter((s) => s.product === p && s.key === k).map((s) => esc(s.value)).join("<br>") || '<span class="muted">—</span>'}</td>`).join("")}</tr>`)
      .join("")}</tbody></table></div><p class="note">「—」は、このサイトで出典を確かめられていない項目です。</p>`;
  } else if (per.length) html += rowTable([...per].sort(order));
  return `<section class="specs" id="specs"><h2>スペック</h2>${html}</section>`;
}
function productsSection(b) {
  if (!b.products?.length) return "";
  const cols = [["abv", "度数"], ["age", "熟成"], ["cask", "樽・容器"], ["note", "特徴"]].filter(([k]) => b.products.some((p) => p[k]));
  return `<section class="products" id="products"><h2>主な商品${cite(b, "products")}</h2><div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">商品名</th>${cols.map(([, l]) => `<th scope="col">${l}</th>`).join("")}</tr></thead><tbody>${b.products
    .map((p) => `<tr><th scope="row">${esc(p.name)}</th>${cols.map(([k]) => `<td>${esc(p[k] || "")}</td>`).join("")}</tr>`)
    .join("")}</tbody></table></div><p class="note">メーカーなどの出典にある商品の一部です。商品の内容は変わることがあります。</p></section>`;
}
function ownersSection(b) {
  if (!b.owners?.length) return "";
  const rows = [...b.owners].sort((x, y) => x.year - y.year);
  return `<section class="owners" id="owners"><h2>所有の移り変わり${cite(b, "owners")}</h2><ol class="timeline">${rows
    .map((o) => `<li><span class="tl-year">${o.year}年</span><span class="tl-what">${esc(o.what)}</span></li>`)
    .join("")}</ol></section>`;
}

function section(title, item, field, note = "") {
  if (!item[field]) return "";
  const ps = paragraphs(item[field]);
  return `<section><h2>${title}</h2>${note}${ps.map((p, i) => `<p>${p}${i === ps.length - 1 ? cite(item, field) : ""}</p>`).join("")}</section>`;
}

// ---------- 準備 ----------
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, "assets"), join(OUT, "assets"), { recursive: true });
// static/ に置いたファイル（Search Console の確認ファイルなど）は、そのまま公開フォルダの一番上へ
if (existsSync(join(ROOT, "static"))) cpSync(join(ROOT, "static"), OUT, { recursive: true, filter: (src) => !src.endsWith("README.txt") });
writeFileSync(join(OUT, ".nojekyll"), "");

// ---------- 銘柄ページ ----------
for (const b of brands) {
  const path = `brands/${b.id}/`;
  const r = rFor(path);
  const t = typeById.get(b.type);
  const c = countryById.get(b.country);
  const reg = regionById.get(c.region);
  const subName = [b.nameLocal, b.nameEn].filter((x) => x && x !== b.name).join(" ／ ");
  const facts = [
    ["種類", `<a href="${r}types/${t.id}/">${esc(t.name)}</a>`],
    ["国", `<a href="${r}countries/${c.id}/">${esc(c.name)}</a>（<a href="${r}regions/${reg.id}/">${esc(reg.name)}</a>）`],
    b.area && ["産地", esc(b.area) + cite(b, "area")],
    b.maker && ["製造元", esc(b.maker) + cite(b, "maker")],
    b.abv && ["度数", `${esc(b.abv.value)}${b.abv.product ? `<small>（${esc(b.abv.product)}）</small>` : ""}${cite(b, "abv")}`],
    b.founded && ["創業・誕生", `${b.founded.year}年<small>（${esc(b.founded.what)}）</small>${cite(b, "founded")}`],
  ].filter(Boolean);
  const related = brandsOfType(b.type).filter((x) => x.id !== b.id).slice(0, 8);
  const desc = `${b.name}（${[b.nameEn, t.name, c.name].filter(Boolean).join("・")}）の歴史・製造方法・味わい・度数を出典つきで紹介。${b.summary}`.slice(0, 160);
  const body = `<article class="entry">
<header class="entry-head">
  ${media(b, b.type, true)}
  <div class="entry-intro">
    <p class="eyebrow"><a href="${r}types/${t.id}/">${esc(t.name)}</a>　<a href="${r}countries/${c.id}/">${esc(c.name)}</a></p>
    <h1>${esc(b.name)}${subName ? `<span class="h1-sub">${esc(subName)}</span>` : ""}</h1>
    <p class="lead">${esc(b.summary)}${cite(b, "summary")}</p>
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <p class="compare-tools"><button type="button" class="compare-btn" data-compare="${b.id}" aria-pressed="false">比べるリストに入れる</button> <a href="${r}compare/" data-compare-count hidden></a></p>
  </div>
</header>
${specSection(b)}
${section("歴史", b, "history")}
${ownersSection(b)}
${section("製造方法の特徴", b, "production")}
${productsSection(b)}
${section("味わい", b, "taste", '<p class="note">メーカーなど出典元による説明をもとにしています。感じ方には個人差があります。</p>')}
${b.publicNote ? `<aside class="caveat"><strong>注記：</strong>${esc(b.publicNote)}${cite(b, "publicNote")}</aside>` : ""}
${sourcesSection(b)}
<p class="updated">最終確認日：${jaDate(latestDate(b))}　<a href="${r}about/#policy">編集方針</a></p>
</article>
${related.length ? `<section class="related"><h2>ほかの${esc(t.name)}</h2>${brandCards(related, r)}</section>` : ""}`;
  write(
    path,
    layout({
      path,
      title: `${b.name}${b.nameEn && b.nameEn !== b.name ? `（${b.nameEn}）` : ""}｜${t.name}`,
      description: desc,
      body,
      ogType: "article",
      ogImage: b.image?.thumb,
      extraScripts: `<script src="{r}assets/compare.js" defer></script>`,
      crumbs: [
        { name: "種類", path: "types/" },
        { name: t.name, path: `types/${t.id}/` },
        { name: b.name, path },
      ],
      jsonld: [
        {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: b.name,
          description: b.summary,
          url: SITE_URL + path,
          inLanguage: "ja",
          dateModified: latestDate(b),
          about: { "@type": "Brand", name: b.name, alternateName: [b.nameEn, b.nameLocal].filter(Boolean), ...(b.image ? { image: b.image.thumb } : {}) },
          citation: citationLd(b),
        },
      ],
    })
  );
}

// ---------- 種類ページ ----------
for (const t of types) {
  const path = `types/${t.id}/`;
  const r = rFor(path);
  const origins = (t.origins || []).map((id) => countryById.get(id)).filter(Boolean);
  const list = brandsOfType(t.id);
  const facts = [
    ["大分類", `${esc(t.group)}<small>（${esc(GROUP_NOTE[t.group])}）</small>`],
    origins.length && ["主な産地", origins.map((c) => `<a href="${r}countries/${c.id}/">${esc(c.name)}</a>`).join("・")],
    ["掲載銘柄", list.length ? `${list.length}銘柄` : "まだありません"],
  ].filter(Boolean);
  const body = `<article class="entry">
<header class="entry-head">
  ${media(t, t.id, true)}
  <div class="entry-intro">
    <p class="eyebrow">${esc(t.group)}</p>
    <h1>${esc(t.name)}${t.nameEn || t.nameLocal ? `<span class="h1-sub">${esc([t.nameLocal, t.nameEn].filter(Boolean).join(" ／ "))}</span>` : ""}</h1>
    <p class="lead">${esc(t.summary)}${cite(t, "summary")}</p>
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
  </div>
</header>
${section("定義（法令・公的な基準）", t, "definition")}
${section("歴史", t, "history")}
${section("つくり方", t, "production")}
${section("度数", t, "abvNote")}
${t.publicNote ? `<aside class="caveat"><strong>注記：</strong>${esc(t.publicNote)}${cite(t, "publicNote")}</aside>` : ""}
<section><h2>${esc(t.name)}の銘柄</h2>${brandCards(list, r)}</section>
${termsOfType(t.id).length ? `<section class="related-terms"><h2>関係する用語</h2><p class="chips">${termsOfType(t.id).map((g) => `<a href="${r}glossary/#${g.id}">${esc(g.term)}</a>`).join("")}</p></section>` : ""}
${sourcesSection(t)}
<p class="updated">最終確認日：${jaDate(latestDate(t))}　<a href="${r}about/#policy">編集方針</a></p>
</article>`;
  write(
    path,
    layout({
      path,
      title: `${t.name}とは｜定義・歴史・つくり方`,
      description: `${t.name}（${t.nameEn || ""}）とは？ 法令上の定義、歴史、つくり方、度数の決まりと主な銘柄を出典つきで解説。${t.summary}`.slice(0, 160),
      body,
      ogType: "article",
      ogImage: t.image?.thumb,
      crumbs: [
        { name: "種類", path: "types/" },
        { name: t.name, path },
      ],
      jsonld: [
        {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: `${t.name}とは`,
          url: SITE_URL + path,
          inLanguage: "ja",
          dateModified: latestDate(t),
          about: { "@type": "DefinedTerm", name: t.name, alternateName: t.nameEn, description: t.summary },
          citation: citationLd(t),
        },
      ],
    })
  );
}

// ---------- 種類の一覧 ----------
{
  const path = "types/";
  const r = rFor(path);
  const body = `<h1>種類から探す</h1>
<p class="lead">お酒はつくり方によって、大きく醸造酒・蒸留酒・混成酒に分けられます。それぞれの種類のページでは、法令や公的な基準での定義を出典つきで紹介しています。</p>
${GROUPS.map((g) => {
  const list = types.filter((t) => t.group === g);
  return list.length ? `<section><h2>${g}<small>　${GROUP_NOTE[g]}</small></h2><ul class="tiles">${list.map((t) => typeTile(t, r)).join("")}</ul></section>` : "";
}).join("")}`;
  write(path, layout({ path, title: "種類から探す", description: "日本酒・焼酎・泡盛・ウイスキー・ブランデー・ワイン・ビール・ラム・ジン・ウォッカ・テキーラ・リキュール・白酒・黄酒・ソジュ・マッコリなど、お酒の種類の一覧。", body, crumbs: [{ name: "種類", path }] }));
}

// ---------- 国ページ ----------
for (const c of liveCountries) {
  const path = `countries/${c.id}/`;
  const r = rFor(path);
  const reg = regionById.get(c.region);
  const ts = typesOfCountry(c.id);
  const bs = brandsOfCountry(c.id);
  const byType = types.map((t) => [t, bs.filter((b) => b.type === t.id)]).filter(([, l]) => l.length);
  const body = `<h1>${esc(c.name)}のお酒<span class="h1-sub">${esc(c.nameEn)}</span></h1>
<p class="lead">${esc(reg.name)}の${esc(c.name)}で生まれたお酒の種類と、${esc(c.name)}でつくられている銘柄の一覧です。（掲載 ${bs.length} 銘柄）</p>
${ts.length ? `<section><h2>${esc(c.name)}が発祥・主な産地の種類</h2><ul class="tiles">${ts.map((t) => typeTile(t, r)).join("")}</ul></section>` : ""}
${byType.map(([t, l]) => `<section><h2><a href="${r}types/${t.id}/">${esc(t.name)}</a></h2>${brandCards(l, r)}</section>`).join("")}`;
  write(
    path,
    layout({
      path,
      title: `${c.name}のお酒`,
      description: `${c.name}のお酒の種類と銘柄（${bs.slice(0, 6).map((b) => b.name).join("・")}など）を出典つきで紹介。`.slice(0, 160),
      body,
      crumbs: [
        { name: "国・地域", path: "countries/" },
        { name: reg.name, path: `regions/${reg.id}/` },
        { name: c.name, path },
      ],
    })
  );
}

// ---------- 地域ページ ----------
for (const reg of liveRegions) {
  const path = `regions/${reg.id}/`;
  const r = rFor(path);
  const cs = liveCountries.filter((c) => c.region === reg.id);
  const bs = brands.filter((b) => countryById.get(b.country).region === reg.id);
  const body = `<h1>${esc(reg.name)}のお酒<span class="h1-sub">${esc(reg.nameEn)}</span></h1>
<p class="lead">${esc(reg.name)}の国々のお酒です。（${cs.length}か国・${bs.length}銘柄）</p>
<section><h2>国から探す</h2><ul class="chips">${cs.map((c) => `<li><a href="${r}countries/${c.id}/">${esc(c.name)}${chipCount(c.id)}</a></li>`).join("")}</ul></section>
<section><h2>${esc(reg.name)}の銘柄</h2>${brandCards(bs, r)}</section>`;
  write(path, layout({ path, title: `${reg.name}のお酒`, description: `${reg.name}（${cs.map((c) => c.name).join("・")}）のお酒の銘柄を出典つきで紹介。`.slice(0, 160), body, crumbs: [{ name: "国・地域", path: "countries/" }, { name: reg.name, path }] }));
}

// ---------- 国・地域の一覧 ----------
{
  const path = "countries/";
  const r = rFor(path);
  const body = `<h1>国・地域から探す</h1>
<p class="lead">お酒が生まれた国・つくられている国から探せます。数字は掲載している銘柄の数です。</p>
${liveRegions
  .map((reg) => {
    const cs = liveCountries.filter((c) => c.region === reg.id);
    return `<section><h2><a href="${r}regions/${reg.id}/">${esc(reg.name)}</a></h2><ul class="chips">${cs.map((c) => `<li><a href="${r}countries/${c.id}/">${esc(c.name)}${chipCount(c.id)}</a></li>`).join("")}</ul></section>`;
  })
  .join("")}`;
  write(path, layout({ path, title: "国・地域から探す", description: "アジア・ヨーロッパ・北アメリカ・中南米・オセアニアなど、国と地域から世界のお酒を探せます。", body, crumbs: [{ name: "国・地域", path }] }));
}

// ---------- 銘柄の一覧 ----------
{
  const path = "brands/";
  const r = rFor(path);
  const body = `<h1>銘柄一覧</h1>
<p class="lead">掲載しているすべての銘柄（${brands.length}件）を種類ごとに並べています。名前や国で絞り込むときは<a href="${r}search/">くわしく検索</a>をどうぞ。</p>
<nav class="jump" aria-label="種類へ移動">${types.filter((t) => brandsOfType(t.id).length).map((t) => `<a href="#t-${t.id}">${esc(t.name)}</a>`).join("")}</nav>
${types
  .filter((t) => brandsOfType(t.id).length)
  .map((t) => `<section id="t-${t.id}"><h2><a href="${r}types/${t.id}/">${esc(t.name)}</a><small>　${brandsOfType(t.id).length}銘柄</small></h2>${brandCards(brandsOfType(t.id), r)}</section>`)
  .join("")}`;
  write(path, layout({ path, title: "銘柄一覧", description: `世界のお酒の銘柄一覧（${brands.length}銘柄）。${brands.slice(0, 8).map((b) => b.name).join("・")}など。`.slice(0, 160), body, crumbs: [{ name: "銘柄", path }] }));
}

// ---------- 検索ページと検索用データ ----------
{
  const index = [
    ...brands.map((b) => {
      const t = typeById.get(b.type);
      const c = countryById.get(b.country);
      return {
        k: "b", id: b.id, n: b.name, e: b.nameEn || "", l: b.nameLocal || "", t: b.type, c: b.country, g: c.region,
        a: abvNumber(b), av: b.abv?.value || "", ap: b.abv?.product || "", m: b.maker || "", ar: b.area || "", y: b.founded?.year || null, yw: b.founded?.what || "", x: (b.specs || []).map((x) => [x.key, x.value, x.product || ""]), d: b.summary, i: sized(b.image?.thumb, 120) || "", ia: b.image?.author || "", il: b.image?.license || "",
        s: normalize([b.name, b.nameEn, b.nameLocal, b.kana, b.maker, b.area, t.name, t.nameEn, c.name, c.nameEn, c.kana, ...(b.specs || []).map((x) => x.value), ...(b.products || []).map((x) => x.name)].join(" ")),
        w: words([b.name, b.nameEn, b.nameLocal, b.maker, b.area, t.nameEn, c.nameEn].join(" ")),
      };
    }),
    ...types.map((t) => ({ k: "t", id: t.id, n: t.name, e: t.nameEn || "", t: t.id, d: t.summary, s: normalize([t.name, t.nameEn, t.nameLocal, t.kana, t.group].join(" ")), w: words(t.nameEn) })),
    ...liveCountries.map((c) => ({ k: "c", id: c.id, n: c.name, e: c.nameEn, c: c.id, g: c.region, d: `${regionById.get(c.region).name}の国`, s: normalize([c.name, c.nameEn, c.kana].join(" ")), w: words(c.nameEn) })),
  ];
  const meta = {
    types: types.map((t) => ({ id: t.id, n: t.name, g: t.group })),
    countries: liveCountries.map((c) => ({ id: c.id, n: c.name, g: c.region })),
    regions: liveRegions.map((r) => ({ id: r.id, n: r.name })),
    specs: SPEC_KEYS,
    specOrder: Object.keys(SPEC_KEYS),
  };
  writeFileSync(join(OUT, "assets", "search-index.js"), `window.SEARCH_INDEX=${JSON.stringify(index)};\nwindow.SEARCH_META=${JSON.stringify(meta)};\n`);

  const path = "search/";
  const r = rFor(path);
  const body = `<h1>くわしく検索</h1>
<form id="search-form" class="search-form" action="./" method="get" role="search">
  <div class="sf-q"><label for="q">キーワード</label><input id="q" type="search" name="q" placeholder="例：獺祭、スコッチ、ジン、メキシコ、Guinness" autocomplete="off"></div>
  <div class="sf-row">
    <label>種類<select name="type" id="f-type"><option value="">すべて</option>${GROUPS.map((g) => `<optgroup label="${g}">${types.filter((t) => t.group === g).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</optgroup>`).join("")}</select></label>
    <label>地域<select name="region" id="f-region"><option value="">すべて</option>${liveRegions.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select></label>
    <label>国<select name="country" id="f-country"><option value="">すべて</option>${liveCountries.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
    <label>度数<select name="abv" id="f-abv"><option value="">すべて</option><option value="0-10">10%未満</option><option value="10-20">10〜20%未満</option><option value="20-40">20〜40%未満</option><option value="40-100">40%以上</option></select></label>
    <label>創業・誕生<select name="era" id="f-era"><option value="">すべて</option><option value="0-1800">1800年より前</option><option value="1800-1900">1800年代</option><option value="1900-1950">1900〜1949年</option><option value="1950-2000">1950〜1999年</option><option value="2000-3000">2000年以降</option></select></label>
    <label>並べ替え<select name="sort" id="f-sort"><option value="">関連の高い順</option><option value="name">名前順</option><option value="abv-desc">度数の高い順</option><option value="abv-asc">度数の低い順</option><option value="year-asc">創業の古い順</option><option value="year-desc">創業の新しい順</option></select></label>
  </div>
  <div class="sf-row sf-checks"><label class="inline"><input type="checkbox" name="spec" value="1" id="f-spec"> スペック（精米歩合・樽・品種など）が載っている銘柄だけ</label></div>
  <p class="sf-hint">ひらがな・カタカナ・英字のどれでも探せます（例：「じん」「ジン」「gin」）。</p>
</form>
<p id="result-count" class="result-count" aria-live="polite"></p>
<p class="compare-link"><a href="${r}compare/" data-compare-count hidden></a></p>
<div id="results"></div>
<noscript><p>検索には JavaScript を使います。JavaScript が使えない場合は<a href="${r}brands/">銘柄一覧</a>・<a href="${r}types/">種類</a>・<a href="${r}countries/">国・地域</a>のページからたどってください。</p></noscript>`;
  write(
    path,
    layout({
      path,
      title: "くわしく検索",
      description: "銘柄名・お酒の種類・国・度数から、世界のお酒を検索できます。",
      body,
      crumbs: [{ name: "検索", path }],
      extraScripts: `<script src="{r}assets/search-index.js" defer></script>\n<script src="{r}assets/compare.js" defer></script>\n<script src="{r}assets/search.js" defer></script>`,
    })
  );
}

// ---------- 出典一覧 ----------
{
  const path = "sources/";
  const r = rFor(path);
  const map = new Map();
  for (const [kind, list] of [["types", types], ["brands", brands]])
    for (const item of list)
      for (const s of item.sources) {
        if (!map.has(s.url)) map.set(s.url, { ...s, users: [] });
        const u = map.get(s.url).users;
        if (!u.some((x) => x.id === item.id && x.kind === kind)) u.push({ kind, id: item.id, name: item.name });
      }
  const byPub = new Map();
  for (const s of map.values()) {
    const p = s.publisher || "（発行元の記載なし）";
    if (!byPub.has(p)) byPub.set(p, []);
    byPub.get(p).push(s);
  }
  const pubs = [...byPub.keys()].sort((a, b) => a.localeCompare(b, "ja"));
  const body = `<h1>出典一覧</h1>
<p class="lead">このサイトの記事で参照した出典（${map.size}件）を、発行元ごとにまとめています。各記事のページでは、どの項目をどの出典で確認したかを示しています。</p>
${pubs
  .map(
    (p) => `<section class="src-group"><h2>${esc(p)}</h2><ul>${byPub
      .get(p)
      .map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a><span class="src-meta">参照日：${jaDate(s.accessed)}／使用ページ：${s.users.map((u) => `<a href="${r}${u.kind}/${u.id}/">${esc(u.name)}</a>`).join("、")}</span></li>`)
      .join("")}</ul></section>`
  )
  .join("")}`;
  write(path, layout({ path, title: "出典一覧", description: "世界の酒類百科で参照した出典（公式サイト・法令・業界団体など）の一覧です。", body, crumbs: [{ name: "出典一覧", path }] }));
}

// ---------- 用語集 ----------
if (glossary.length) {
  const path = "glossary/";
  const r = rFor(path);
  const groupOf = (g) => {
    const gs = [...new Set((g.types || []).map((t) => typeById.get(t)?.group).filter(Boolean))];
    return gs.length === 1 ? gs[0] : "共通";
  };
  const sections = [...GROUPS, "共通"].map((grp) => [grp, glossary.filter((g) => groupOf(g) === grp)]).filter(([, l]) => l.length);
  const body = `<h1>用語集</h1>
<p class="lead">お酒の造り方・分類・表示に出てくる言葉を、法令・公的機関・業界団体などの出典にもとづいて説明しています（${glossary.length}語）。</p>
<nav class="jump" aria-label="分類へ移動">${sections.map(([grp]) => `<a href="#g-${encodeURIComponent(grp)}">${grp}</a>`).join("")}</nav>
${sections
  .map(
    ([grp, list]) => `<section id="g-${encodeURIComponent(grp)}"><h2>${grp}</h2><dl class="glossary">${list
      .map(
        (g) => `<div id="${g.id}"><dt>${esc(g.term)}${g.en ? `<small>　${esc(g.en)}</small>` : ""}</dt><dd><p>${esc(g.definition)}<sup class="cite">${g.sources.map((s, i) => `<a href="${esc(s.url)}" rel="noopener" target="_blank" title="${esc(s.title)}">[${i + 1}]</a>`).join("")}</sup></p>${
          (g.types || []).length ? `<p class="gl-types">${g.types.map((t) => `<a href="${r}types/${t}/">${esc(typeById.get(t).name)}</a>`).join("")}</p>` : ""
        }<p class="src-meta">出典：${g.sources.map((s) => `${esc(s.title)}${s.publisher ? `（${esc(s.publisher)}）` : ""}`).join("／")}（参照日：${jaDate(g.sources.map((s) => s.accessed).sort().pop())}）</p></dd></div>`
      )
      .join("")}</dl></section>`
  )
  .join("")}`;
  write(path, layout({ path, title: "用語集", description: "精米歩合・ソレラ・ポットスチルなど、お酒の造り方や分類の言葉を出典つきで説明します。", body, crumbs: [{ name: "用語集", path }] }));
}

// ---------- スペックから引く（原料・品種・樽・原産地呼称・所有会社など） ----------
const INDEX_KEYS = ["appellation", "classification", "rice", "koji", "grapes", "agave", "hops", "botanicals", "malt", "style"];
// 「カベルネ・ソーヴィニヨン 70%、メルロ 30%」→「カベルネ・ソーヴィニヨン」「メルロ」（文になっている値は索引に入れない）
const specTokens = (v) =>
  String(v)
    .split(/[、／\/;；]/)
    .map((x) => x.replace(/[（(][^）)]*[）)]?/g, "").replace(/[）)]/g, "").replace(/\s*[\d.]+\s*[%％].*$/, "").replace(/^(主に|おもに)/, "").replace(/など$/, "").trim())
    .filter((x) => x && x.length >= 2 && x.length <= 20 && !/[。が|を|は|で]$/.test(x) && !/[。]/.test(x));
const specIndex = new Map(); // key -> Map(token -> Set(brand))
for (const b of brands)
  for (const sp of b.specs || []) {
    if (!INDEX_KEYS.includes(sp.key)) continue;
    if (!specIndex.has(sp.key)) specIndex.set(sp.key, new Map());
    const m = specIndex.get(sp.key);
    for (const tok of specTokens(sp.value)) {
      if (!m.has(tok)) m.set(tok, new Set());
      m.get(tok).add(b);
    }
  }
if (specIndex.size) {
  const path = "specs/";
  const r = rFor(path);
  const keys = INDEX_KEYS.filter((k) => specIndex.has(k));
  const body = `<h1>スペックから引く</h1>
<p class="lead">銘柄のページに載せたスペック（出典で確かめた値）を、原料・品種・樽・原産地呼称・所有会社などの言葉ごとに集めました。値は商品ごとのことがあります。くわしくは各銘柄のページの出典をご覧ください。</p>
<nav class="jump" aria-label="項目へ移動">${keys.map((k) => `<a href="#${k}">${esc(SPEC_KEYS[k])}</a>`).join("")}</nav>
${keys
  .map((k) => {
    const rows = [...specIndex.get(k)].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0], "ja"));
    return `<section id="${k}"><h2>${esc(SPEC_KEYS[k])}</h2><dl class="spec-index">${rows
      .map(([tok, set]) => `<div><dt>${esc(tok)}<small>（${set.size}）</small></dt><dd>${[...set].sort(jaSort).map((b) => `<a href="${r}brands/${b.id}/">${esc(b.name)}</a>`).join("、")}</dd></div>`)
      .join("")}</dl></section>`;
  })
  .join("")}`;
  write(path, layout({ path, title: "スペックから引く｜原料・品種・樽・原産地呼称", description: "酒米・ブドウ品種・アガベ・樽・原産地呼称・所有会社などから、世界のお酒の銘柄を引けます。", body, crumbs: [{ name: "スペックから引く", path }] }));
}

// ---------- 比べる ----------
{
  const path = "compare/";
  const r = rFor(path);
  const body = `<h1>銘柄を比べる</h1>
<p class="lead">選んだ銘柄（4つまで）の種類・度数・創業の年・スペックを横に並べて見られます。選んだ内容はこのブラウザの中だけに保存され、どこにも送られません。</p>
<div id="compare-root" data-base="${r}"><noscript><p>比べる機能には JavaScript を使います。</p></noscript></div>`;
  write(path, layout({ path, title: "銘柄を比べる", description: "世界の酒類百科に収録した銘柄を、4つまで横に並べて比べられます。", body, crumbs: [{ name: "比べる", path }], extraScripts: `<script src="{r}assets/search-index.js" defer></script>\n<script src="{r}assets/compare.js" defer></script>` }));
}

// ---------- 年表（銘柄の創業・誕生の年から） ----------
{
  const path = "timeline/";
  const r = rFor(path);
  const list = brands.filter((b) => b.founded).sort((a, b) => a.founded.year - b.founded.year || jaSort(a, b));
  const eraOf = (y) => (y < 1500 ? "1500年より前" : y < 1800 ? `${Math.floor(y / 100) + 1}世紀` : `${Math.floor(y / 50) * 50}年代〜`);
  const eras = [];
  for (const b of list) {
    const e = eraOf(b.founded.year);
    if (!eras.length || eras[eras.length - 1].name !== e) eras.push({ name: e, items: [] });
    eras[eras.length - 1].items.push(b);
  }
  const body = `<h1>年表</h1>
<p class="lead">収録している銘柄のうち、創業・誕生の年を出典で確かめられた${list.length}銘柄を、年の順に並べました。「何の年か」は銘柄によって違います（蔵の創業、ブランドの誕生、会社の設立など）。</p>
<nav class="jump" aria-label="時代へ移動">${eras.map((e, i) => `<a href="#era-${i}">${esc(e.name)}</a>`).join("")}</nav>
${eras
  .map(
    (e, i) => `<section id="era-${i}"><h2>${esc(e.name)}</h2><ol class="timeline">${e.items
      .map((b) => {
        const t = typeById.get(b.type), c = countryById.get(b.country);
        return `<li><span class="tl-year">${b.founded.year}年</span><span class="tl-what"><a href="${r}brands/${b.id}/">${esc(b.name)}</a><small>（${esc(t.name)}・${esc(c.name)}）</small><br>${esc(b.founded.what)}</span></li>`;
      })
      .join("")}</ol></section>`
  )
  .join("")}`;
  write(path, layout({ path, title: "年表｜銘柄の創業・誕生の年", description: "世界のお酒の銘柄を、創業・誕生の年の順に並べた年表です。すべて出典で確かめた年です。", body, crumbs: [{ name: "年表", path }] }));
}

// ---------- 都道府県から探す（日本の銘柄を、産地 area の都道府県で分ける） ----------
if (brands.some((b) => b.country === "jp")) {
  const path = "japan/";
  const r = rFor(path);
  const PREF_GROUPS = [
    ["北海道・東北", "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県"],
    ["関東", "茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県"],
    ["中部", "新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県"],
    ["近畿", "三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県"],
    ["中国", "鳥取県 島根県 岡山県 広島県 山口県"],
    ["四国", "徳島県 香川県 愛媛県 高知県"],
    ["九州・沖縄", "福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県"],
  ].map(([name, s]) => [name, s.split(" ")]);
  const PREFS = PREF_GROUPS.flatMap(([, l]) => l);
  const prefOf = (b) => {
    let best = null, at = Infinity;
    for (const p of PREFS) {
      const i = (b.area || "").indexOf(p);
      if (i >= 0 && i < at) { best = p; at = i; }
    }
    return best;
  };
  const jp = brands.filter((b) => b.country === "jp").sort(jaSort);
  const byPref = new Map(PREFS.map((p) => [p, []]));
  const other = [];
  for (const b of jp) (byPref.get(prefOf(b)) || other).push(b);
  const listOf = (items) =>
    types
      .map((t) => [t, items.filter((b) => b.type === t.id)])
      .filter(([, l]) => l.length)
      .map(([t, l]) => `<p class="pref-row"><span class="pref-type">${esc(t.name)}</span>${l.map((b) => `<a href="${r}brands/${b.id}/">${esc(b.name)}</a>`).join("")}</p>`)
      .join("");
  const dirs = [["sake", "日本酒"], ["beer", "地ビール"], ["shochu", "焼酎・泡盛"], ["wine", "ワイン"], ["whisky", "ウイスキー"]]
    .map(([id, name]) => [id, name, join(ROOT, "data", "directory", `jp-${id}.json`)])
    .filter(([, , f]) => existsSync(f))
    .map(([id, name, f]) => [id, name, JSON.parse(readFileSync(f, "utf8"))]);
  const dirOf = (p) => {
    const l = dirs.map(([id, name, rows]) => [id, name, rows.filter((x) => x.pref === p).length]).filter((x) => x[2]);
    return l.length ? `<p class="pref-makers"><span class="pref-type">蔵元名鑑</span>${l.map(([id, name, n]) => `<a href="${r}makers/${id}/#${p}">${name} ${n}軒</a>`).join("")}</p>` : "";
  };
  const body = `<h1>都道府県から探す</h1>
<p class="lead">日本のお酒${jp.length}銘柄を、出典で確かめた産地の都道府県ごとに並べました。かっこの中は銘柄の数です。</p>
${PREF_GROUPS.map(([name, l]) => `<div class="pref-jump"><span>${name}</span>${l.map((p) => (byPref.get(p).length ? `<a href="#${p}">${p}（${byPref.get(p).length}）</a>` : `<span class="pref-none">${p}</span>`)).join("")}</div>`).join("\n")}
${PREFS.filter((p) => byPref.get(p).length).map((p) => `<section class="pref" id="${p}"><h2>${p}<small>　${byPref.get(p).length}銘柄</small></h2>${listOf(byPref.get(p))}${dirOf(p)}</section>`).join("\n")}
${other.length ? `<section class="pref"><h2>都道府県をひとつに決めていない銘柄<small>　${other.length}銘柄</small></h2><p class="note">産地が複数にまたがるものや、産地の町までは出典で確かめられなかったものです。</p>${listOf(other)}</section>` : ""}`;
  write(path, layout({ path, title: "都道府県から探す｜日本のお酒", description: "日本酒・焼酎・泡盛・ウイスキー・ワイン・ビールなど、日本のお酒の銘柄を47都道府県から探せます。", body, crumbs: [{ name: "都道府県から探す", path }] }));
}

// ---------- 蔵元名鑑（data/directory/jp-*.json。団体・官庁の名簿から、造り手を1行ずつ） ----------
{
  const DDIR = join(ROOT, "data", "directory");
  const KINDS = [
    { id: "sake", name: "日本酒", unit: "蔵", types: ["sake"] },
    { id: "beer", name: "地ビール", unit: "醸造所", types: ["beer"] },
    { id: "shochu", name: "焼酎・泡盛", unit: "蔵", types: ["shochu", "awamori"] },
    { id: "wine", name: "ワイン", unit: "ワイナリー", types: ["wine"] },
    { id: "whisky", name: "ウイスキー", unit: "蒸留所", types: ["whisky"] },
    { id: "world-whisky", name: "世界のウイスキー", unit: "蒸留所", types: ["whisky"], world: true },
  ]
    .map((k) => ({ ...k, file: join(DDIR, k.world ? `${k.id}.json` : `jp-${k.id}.json`) }))
    .filter((k) => existsSync(k.file))
    .map((k) => ({ ...k, rows: JSON.parse(readFileSync(k.file, "utf8")).map((x) => (k.world ? { ...x, pref: x.group } : x)) }));
  if (KINDS.length) {
    const PREFS = "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split(" ");
    const norm = (s) => String(s || "").normalize("NFKC").replace(/[\s「」『』・（）()]/g, "");
    for (const k of KINDS) {
      const groups = k.world ? [...new Set(k.rows.map((x) => x.pref))] : PREFS;
      const unitName = k.world ? "国・地域" : "都道府県";
      const path = `makers/${k.id}/`;
      const r = rFor(path);
      const pages_ = brands.filter((b) => b.country === "jp" && k.types.includes(b.type));
      const linkFor = (row, label) => {
        const n = norm(label);
        const hit = pages_.find((b) => (b.area || "").includes(row.pref) && norm(b.name) === n);
        return hit ? `<a href="${r}brands/${hit.id}/">${esc(label)}</a>` : esc(label);
      };
      const srcs = new Map();
      for (const x of k.rows) if (!srcs.has(x.source.publisher)) srcs.set(x.source.publisher, x.source);
      const byPref = new Map(groups.map((p) => [p, k.rows.filter((x) => x.pref === p).sort((a, b) => (a.city || "").localeCompare(b.city || "", "ja") || a.name.localeCompare(b.name, "ja"))]));
      const body = `<h1>蔵元名鑑：${k.name}</h1>
<p class="lead">団体や官庁が出している名簿から、${k.name}の造り手 ${k.rows.length.toLocaleString("ja-JP")}軒を${unitName}ごとに並べました。${["whisky", "beer", "wine"].includes(k.id) ? "名簿に無かった一部の${k.unit}は、造り手の公式サイトや自治体のページから補っています。" : ""}${k.world ? "いまあるのは、公的な名簿や業界団体の一覧を読めた国・地域だけです（オーストラリアはタスマニアだけ）。アイルランド、アメリカ、カナダ、インド、台湾などはまだ入っていません。" : "銘柄名に線が引いてあるものは、くわしいページがあります。"}</p>
<p class="note">名簿を読んだ時点の内容です。その後の休業・廃業は反映していないことがあり、ここに無い造り手が無いという意味でもありません。出典：${[...srcs.values()].map((s) => `${esc(s.publisher)}（${esc(s.accessed)}閲覧）`).join("、")}。各${unitName}の見出しの下から、元の名簿を開けます。</p>
<p class="makers-filter" hidden><label>しぼり込み <input type="search" id="makers-q" placeholder="蔵の名前・銘柄・市町村"></label> <span id="makers-n" aria-live="polite"></span></p>
<nav class="jump" aria-label="${unitName}へ移動">${groups.filter((p) => byPref.get(p).length).map((p) => `<a href="#${p}">${p}（${byPref.get(p).length}）</a>`).join("")}</nav>
${groups.filter((p) => byPref.get(p).length)
  .map((p) => {
    const rows = byPref.get(p);
    const list = [...new Map(rows.map((x) => [x.source.publisher, x.source])).values()];
    return `<section class="makers-pref" id="${p}"><h2>${p}<small>　${rows.length}${k.unit}</small></h2>
<p class="note">名簿：${list.map((s) => `<a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.publisher)}</a>`).join("・")}</p>
<div class="makers-wrap"><table class="makers"><thead><tr><th scope="col">造り手</th><th scope="col">${k.world ? "町・地方" : "市区町村"}</th><th scope="col">銘柄</th></tr></thead><tbody>${rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.city || "")}</td><td>${(x.brands || []).map((b) => linkFor(x, b)).join("、")}</td></tr>`).join("")}</tbody></table></div></section>`;
  })
  .join("\n")}`;
      write(path, layout({ path, title: `蔵元名鑑：${k.name}｜${k.world ? "" : "全国"}${k.rows.length}軒`, description: `${k.name}の造り手${k.rows.length}軒を、${unitName}ごとに一覧できます。団体や官庁の名簿が出典です。`, body, crumbs: [{ name: "蔵元名鑑", path: "makers/" }, { name: k.name, path }], extraScripts: `<script src="{r}assets/makers.js" defer></script>` }));
    }
    const path = "makers/";
    const r = rFor(path);
    writeFileSync(join(OUT, "assets", "makers-index.js"), `window.MAKERS_INDEX=${JSON.stringify({ kinds: Object.fromEntries(KINDS.map((k) => [k.id, k.name])), rows: KINDS.flatMap((k) => k.rows.map((x) => [k.id, x.name, x.pref, x.city || "", (x.brands || []).join("、")])) })};\n`);
    const body = `<h1>蔵元名鑑</h1>
<p class="lead">日本と世界のお酒の造り手を、団体や官庁の名簿から1行ずつ並べた一覧です。歴史や造り方まで読める<a href="${r}japan/">くわしい銘柄のページ</a>とは別に、「どこに、どんな造り手がいるか」を広く引くために作っています。</p>
<ul class="stat-tiles">${KINDS.map((k) => `<li><a href="${r}makers/${k.id}/"><span class="stat-num">${k.rows.length.toLocaleString("ja-JP")}</span><span class="stat-label">${k.name}</span></a></li>`).join("")}</ul>
<div class="makers-all" hidden><label for="makers-all-q"><strong>全部の名鑑からさがす</strong></label>
<input type="search" id="makers-all-q" placeholder="造り手の名前・銘柄・県・市町村（例：青森、田酒）">
<p class="note" id="makers-all-n" aria-live="polite"></p>
<div class="makers-wrap" hidden><table class="makers"><thead><tr><th scope="col">造り手</th><th scope="col">場所</th><th scope="col">銘柄</th><th scope="col">名鑑</th></tr></thead><tbody></tbody></table></div></div>`;
    write(path, layout({ path, title: "蔵元名鑑", description: "日本酒の蔵元をはじめ、日本と世界のお酒の造り手を一覧・検索できる名鑑です。", body, crumbs: [{ name: "蔵元名鑑", path }], extraScripts: `<script src="{r}assets/makers-index.js" defer></script>\n<script src="{r}assets/makers.js" defer></script>` }));
  }
}

// ---------- 統計 ----------
{
  const path = "stats/";
  const r = rFor(path);
  const bars = (rows, link) => {
    const max = Math.max(...rows.map((x) => x.n), 1);
    return `<ul class="bars">${rows
      .map((x) => `<li><span class="bar-label">${x.href ? `<a href="${r}${x.href}">${esc(x.name)}</a>` : esc(x.name)}</span><span class="bar-track" aria-hidden="true"><span class="bar" style="width:${((x.n / max) * 100).toFixed(1)}%"></span></span><span class="bar-num">${x.n}</span></li>`)
      .join("")}</ul>`;
  };
  const count = (arr, key) => arr.reduce((m, x) => m.set(key(x), (m.get(key(x)) || 0) + 1), new Map());
  const byType = count(brands, (b) => b.type);
  const byCountry = count(brands, (b) => b.country);
  const byRegion = count(brands, (b) => countryById.get(b.country).region);
  const centuryOf = (y) => (y < 1500 ? "1500年より前" : `${Math.floor(y / 100) + 1}世紀`);
  const centuries = [...count(brands.filter((b) => b.founded), (b) => centuryOf(b.founded.year))].sort((a, b) => (a[0] === "1500年より前" ? -1 : b[0] === "1500年より前" ? 1 : parseInt(a[0]) - parseInt(b[0])));
  const abvBands = [["10%未満", 0, 10], ["10〜20%未満", 10, 20], ["20〜40%未満", 20, 40], ["40%以上", 40, 101]];
  const withAbv = brands.map(abvNumber).filter((x) => x != null);
  // 照合（検証）の記録（research/ は公開リポジトリに入れないので、あるときだけ数える）
  const RDIR = join(ROOT, "research");
  let verified = null;
  if (existsSync(RDIR)) {
    const rows = readdirSync(RDIR).filter((f) => /^verify-.*\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(join(RDIR, f), "utf8")));
    verified = { total: rows.length, ok: rows.filter((x) => x.status === "ok").length };
  }
  const photos = [...types, ...brands].filter((x) => x.image).length;
  const tiles = [
    ["銘柄", brands.length],
    ["種類", types.length],
    ["国・地域", liveCountries.length],
    ["出典", sourceCount],
    ["写真", photos],
    ...(verified ? [["出典と照合した項目", verified.total]] : []),
  ];
  const body = `<h1>統計</h1>
<p class="lead">収録している銘柄・種類・出典の数をまとめました。数字はサイトを作り直すたびに自動で更新されます。</p>
<ul class="stat-tiles">${tiles.map(([k, v]) => `<li><span class="stat-num">${v.toLocaleString("ja-JP")}</span><span class="stat-label">${k}</span></li>`).join("")}</ul>
${verified ? `<p class="note">出典との照合：記事の数値・固有名詞・主な主張を、調べた人とは別の担当が出典のページと照らし合わせています（${verified.total.toLocaleString("ja-JP")}項目のうち、最初の照合で出典どおりだったのは${verified.ok.toLocaleString("ja-JP")}項目。食い違いはすべて直し、<a href="${r}corrections/">訂正の記録</a>に理由を載せています）。</p>` : ""}
<section><h2>種類ごとの銘柄数</h2>${bars(types.map((t) => ({ name: t.name, n: byType.get(t.id) || 0, href: `types/${t.id}/` })).sort((a, b) => b.n - a.n))}</section>
<section><h2>地域ごとの銘柄数</h2>${bars(liveRegions.map((x) => ({ name: x.name, n: byRegion.get(x.id) || 0, href: `regions/${x.id}/` })).sort((a, b) => b.n - a.n))}</section>
<section><h2>国ごとの銘柄数</h2>${bars(liveCountries.filter((c) => byCountry.get(c.id)).map((c) => ({ name: c.name, n: byCountry.get(c.id), href: `countries/${c.id}/` })).sort((a, b) => b.n - a.n || jaSort(a, b)))}</section>
<section><h2>創業・誕生の年（世紀ごと）</h2><p class="note">出典で年を確かめられた${brands.filter((b) => b.founded).length}銘柄。<a href="${r}timeline/">年表</a>で一覧できます。</p>${bars(centuries.map(([k, n]) => ({ name: k, n })))}</section>
<section><h2>度数（確かめた商品の値）</h2><p class="note">度数を出典で確かめた${withAbv.length}銘柄。範囲で書かれているものは下限で数えています。</p>${bars(abvBands.map(([name, lo, hi]) => ({ name, n: withAbv.filter((a) => a >= lo && a < hi).length })))}</section>`;
  write(path, layout({ path, title: "統計｜収録の数", description: "世界の酒類百科に収録している銘柄・種類・国・出典の数と内訳です。", body, crumbs: [{ name: "統計", path }] }));
}

// ---------- 訂正の記録（照合・編集で直した点と理由） ----------
{
  const path = "corrections/";
  const r = rFor(path);
  const FILE = join(ROOT, "research", "editorial-fixes.json");
  const fixes = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : [];
  const nameOf = (target) => {
    const [kind, id] = target.split("/");
    const item = kind === "types" ? typeById.get(id) : brands.find((b) => b.id === id);
    return item ? `<a href="${r}${kind}/${id}/">${esc(item.name)}</a>` : `${esc(id)}<small>（掲載をやめた銘柄）</small>`;
  };
  // 作業用の言葉を、読者向けの言葉にする
  const plainReason = (t) =>
    String(t)
      .replace(/RULES\s*(\d+)\s*(?:の)?/g, "編集方針の")
      .replace(/\bmismatch\b/g, "出典と食い違い")
      .replace(/\bnot_found\b/g, "出典に見当たらない")
      .replace(/\bunreadable\b/g, "出典を読めない")
      .replace(/編集方針の(?=[）。、])/g, "編集方針")
      .replace(/RULES\.md\s*の/g, "編集方針の")
      .replace(/調査担当/g, "調べた担当")
      .replace(/照合担当/g, "照合の担当");
  const body = `<h1>訂正の記録</h1>
<p class="lead">調べた内容を別の担当が出典と照らし合わせ、食い違い・出典に無い記述・言い過ぎなどを見つけて直した記録です（${fixes.length}件）。新しいものが上です。</p>
<ol class="corrections" reversed>${[...fixes]
  .reverse()
  .map((f) => `<li><strong>${nameOf(f.target)}</strong>${f.delete ? "<small>（掲載をやめました）</small>" : ""}<br>${esc(plainReason(f.reason))}</li>`)
  .join("")}</ol>`;
  write(path, layout({ path, title: "訂正の記録", description: "世界の酒類百科で、出典との照合や編集で直した点と、その理由の一覧です。", body, crumbs: [{ name: "訂正の記録", path }] }));
}

// ---------- このサイトについて ----------
{
  const path = "about/";
  const ad = existsSync(join(ROOT, "data", "ad-standard.json")) ? JSON.parse(readFileSync(join(ROOT, "data", "ad-standard.json"), "utf8")) : null;
  const body = `<article class="prose">
<h1>このサイトについて</h1>
<p class="lead">${esc(SITE)}は、世界のお酒を「種類」「国・地域」「銘柄」から調べられる日本語の百科事典です。すべての記事に出典を明記し、確かめられた情報だけを載せることを方針にしています。</p>

<h2 id="policy">編集方針</h2>
<ol>
<li><strong>確かめられたことだけを書きます。</strong>出典で確認できなかった内容は、推測で補わずに載せません。資料によって食い違う点や確認できなかった点は、記事の中の「注記」で示すことがあります。</li>
<li><strong>出典の優先順位</strong>：①メーカー・ブランドの公式サイト（親会社や日本の輸入元の公式ページを含む）、②法令・行政機関などの公的な記録（e-Gov法令検索、国税庁、EUの法令、各国政府の官報、裁判所の判決、各国の国営の酒類専売公社が公表する商品情報など）、③業界団体・原産地呼称の管理団体、④それらが無い場合に限り、信頼できる報道機関や専門の資料。Wikipedia は事実の出典には使いません。</li>
<li><strong>どの項目をどの出典で確かめたか</strong>を、記事ごとに出典の番号と「この出典で確認した項目」で示しています。</li>
<li><strong>文章は出典をもとに要約したものです。</strong>出典の文章を転載していません。</li>
<li><strong>載せる前に、もう一度出典と照らし合わせています。</strong>書いた内容（年・数値・人名・地名など）を、出典のページを開き直して一つずつ確かめ、食い違いや出典に書かれていない点が見つかったものは直すか、載せないようにしています。</li>
<li><strong>味わいはメーカーなどによる説明</strong>をもとにしています。味の感じ方には個人差があります。</li>
<li>度数は、出典で確認した特定の商品の値です。同じ銘柄でも商品によって度数は異なります。</li>
<li>情報は各記事の「参照日」時点のものです。商品の仕様や会社の情報は変わることがあります。</li>
<li><strong>スペック・主な商品・所有の移り変わり</strong>（精米歩合、ブドウ品種、蒸留器、樽、原産地呼称、買収の年など）も、本文と同じく出典で確かめた値だけを載せ、出典の番号を付けています。特定の商品の値は、商品名を添えています。載っていない項目は、このサイトで確かめられていないという意味で、その銘柄に無いという意味ではありません。</li>
<li>照合で直した点とその理由は、<a href="../corrections/">訂正の記録</a>で公開しています。</li>
<li>値段・受賞歴・販売量・「いちばん」などの宣伝の言葉は載せません。</li>
</ol>

<h2 id="images">写真・画像について</h2>
<ul>
<li>メーカーの写真や他サイトの画像は、許可なく使いません。</li>
<li>写真は、Wikimedia Commons などで<strong>利用条件（ライセンス）を確認できたもの</strong>だけを、作者名・ライセンス・元のページを明記して掲載しています。使うライセンスは、CC0・パブリックドメイン・CC BY・CC BY-SA に限っています。</li>
<li>商品そのものの写真が見つからないときは、蔵・蒸留所・畑などの写真を使うことがあります。何が写っているかは写真の下に書いています。</li>
<li>利用条件を確認できる写真が無い場合は、このサイトで作ったイラストを表示しています。イラストは実際の商品の形やラベルを表したものではありません。</li>
</ul>

<h2 id="drinking">お酒とのつきあい方について</h2>
<p>このサイトはお酒についての知識をまとめた百科事典で、特定の商品の購入や飲酒をすすめるものではありません。日本の酒類業界の自主基準も参考にし、次のことをお願いしています。</p>
<ul>
<li>お酒は二十歳になってから。20歳未満の者の飲酒は法律で禁じられています。</li>
<li>飲酒運転は法律で禁止されています。</li>
<li>妊娠中や授乳期の飲酒は、胎児・乳児の発育に悪影響を与えるおそれがあります。</li>
<li>お酒は適量を。飲みすぎに注意し、イッキ飲みや無理にすすめることはやめましょう。</li>
</ul>
<p>これらの注意書きは、自主基準が例として示す文言にそろえ、すべてのページの上部と下部に表示しています。また、業界団体のウェブサイトの例にならい、はじめて訪れたときに年齢の確認をしています（確認の結果はお使いのブラウザの中だけに保存され、外部には送られません）。このサイトは20歳未満の方に向けた情報発信を行いません。</p>
${ad ? `<p class="small">参考：<a href="${esc(ad.url)}" rel="noopener" target="_blank">${esc(ad.title)}</a>（${esc(String(ad.publisher).replace(/（.*$/, ""))}、参照日：${jaDate(ad.accessed)}）</p>` : ""}

<h2 id="data">掲載している情報の量</h2>
<p>現在、${types.length}種類・${liveCountries.length}か国・${brands.length}銘柄を掲載し、${sourceCount}件の出典を参照しています。世界の銘柄を順次追加していきます。</p>
</article>`;
  write(path, layout({ path, title: "このサイトについて・編集方針", description: `${SITE}の編集方針（出典の考え方）、写真の利用条件、お酒とのつきあい方についての考え方。`, body, crumbs: [{ name: "このサイトについて", path }] }));
}

// ---------- トップページ ----------
{
  const path = "";
  const r = "";
  const recent = [...brands].sort((a, b) => latestDate(b).localeCompare(latestDate(a)) || jaSort(a, b)).slice(0, 12);
  // バナーに使う写真（種類ページの写真。利用条件を確認できたものだけ）
  const bannerIds = ["sake", "wine", "whisky", "tequila", "beer", "awamori"];
  const bannerTypes = bannerIds.map((id) => types.find((t) => t.id === id)).filter((t) => t && t.image);
  const lead = `日本酒からテキーラ、白酒、マッコリまで。世界のお酒を<strong>出典つき</strong>で調べられる百科事典です。`;
  const bannerHtml = bannerTypes.length >= 3
    ? `<div class="hero-band">${bannerTypes.map((t) => `<img src="${esc(sized(t.image.thumb, 500))}" alt="" loading="eager" decoding="async">`).join("")}<div class="hero-over"><h1>${esc(SITE)}</h1><p>${lead}</p></div></div>`
    : "";
  const bannerCredit = bannerHtml
    ? `<p class="hero-credit">バナーの写真：${bannerTypes.map((t) => `<a href="${esc(t.image.page)}" rel="noopener" target="_blank">${esc(t.name.replace(/（.*$/, ""))}</a>（${esc(t.image.author)}／${esc(t.image.license)}）`).join("、")}。いずれも Wikimedia Commons。</p>`
    : "";
  const body = `<section class="hero${bannerHtml ? " hero-photo" : ""}">
  ${bannerHtml || `<h1>${esc(SITE)}</h1>
  <p>${lead}</p>`}
  <div class="hero-main">
  <form class="big-search" action="search/" method="get" role="search">
    <input type="search" name="q" placeholder="銘柄・種類・国を入力（例：獺祭、ウイスキー、メキシコ）" aria-label="サイト内検索">
    <button type="submit">検索</button>
  </form>
  <ul class="stats"><li><strong>${types.length}</strong>種類</li><li><strong>${liveCountries.length}</strong>か国</li><li><strong>${brands.length}</strong>銘柄</li><li><strong>${sourceCount}</strong>件の出典</li></ul>
  ${bannerCredit}
  </div>
</section>
<nav class="deep-links" aria-label="くわしく調べる">${brands.some((b) => b.specs?.length) ? `<a href="specs/">スペックから引く</a><a href="search/?spec=1">スペックのある銘柄</a>` : ""}<a href="japan/">都道府県から探す</a>${existsSync(join(ROOT, "data", "directory", "jp-sake.json")) ? `<a href="makers/">蔵元名鑑</a>` : ""}<a href="compare/">銘柄を比べる</a>${glossary.length ? `<a href="glossary/">用語集</a>` : ""}<a href="timeline/">年表</a><a href="stats/">統計</a><a href="corrections/">訂正の記録</a><a href="sources/">出典一覧</a></nav>
<section><h2>種類から探す</h2>
${GROUPS.map((g) => {
  const list = types.filter((t) => t.group === g);
  return list.length ? `<h3 class="group-h">${g}<small>　${GROUP_NOTE[g]}</small></h3><ul class="tiles">${list.map((t) => typeTile(t, r)).join("")}</ul>` : "";
}).join("")}
</section>
<section><h2>国・地域から探す</h2>
<div class="regions">${liveRegions
  .map((reg) => `<div class="region"><h3><a href="regions/${reg.id}/">${esc(reg.name)}</a></h3><ul class="chips">${liveCountries.filter((c) => c.region === reg.id).map((c) => `<li><a href="countries/${c.id}/">${esc(c.name)}${chipCount(c.id)}</a></li>`).join("")}</ul></div>`)
  .join("")}</div>
</section>
<section><h2>銘柄</h2>${brandCards(recent, r)}<p class="more"><a href="brands/">すべての銘柄を見る（${brands.length}件）→</a></p></section>
<section class="policy-box"><h2>出典を確かめて書いています</h2>
<p>記事は、メーカーの公式サイト、法令、業界団体などの出典で確認した内容だけをまとめています。どの項目をどの出典で確かめたかは、各記事の「出典」欄で確認できます。写真は利用条件を確認できたものだけを、作者とライセンスを明記して載せています。</p>
<p><a href="about/#policy">編集方針を読む</a>・<a href="sources/">出典一覧</a></p></section>`;
  write(
    path,
    layout({
      path,
      title: SITE,
      description: config.description,
      body,
      jsonld: [
        {
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: SITE,
          alternateName: config.siteNameEn,
          url: SITE_URL,
          inLanguage: "ja",
          potentialAction: { "@type": "SearchAction", target: `${SITE_URL}search/?q={search_term_string}`, "query-input": "required name=search_term_string" },
        },
      ],
    })
  );
}

// ---------- 404 ----------
{
  // 404 ページはどの深さでも表示されるので、リンクは絶対URLにする
  const html = layout({ path: "404/", title: "ページが見つかりません", description: "お探しのページは見つかりませんでした。", body: `<h1>ページが見つかりません</h1><p>お探しのページは移動したか、削除された可能性があります。</p><p><a href="${SITE_URL}">トップページへ</a>・<a href="${SITE_URL}search/">検索する</a></p>` })
    .replaceAll('href="../', `href="${SITE_URL}`)
    .replaceAll('src="../', `src="${SITE_URL}`)
    .replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex">')
    .replace(/<meta property="og:url"[^>]*>\n/, "");
  writeFileSync(join(OUT, "404.html"), html);
}

// ---------- sitemap.xml / robots.txt ----------
const lastmodFor = (p) => {
  const m = /^(brands|types)\/([^/]+)\/$/.exec(p);
  if (m) {
    const item = m[1] === "brands" ? brands.find((b) => b.id === m[2]) : typeById.get(m[2]);
    return latestDate(item);
  }
  return [...types, ...brands].map(latestDate).sort().pop();
};
writeFileSync(
  join(OUT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages
    .map((p) => `  <url><loc>${SITE_URL}${p}</loc>${lastmodFor(p) ? `<lastmod>${lastmodFor(p)}</lastmod>` : ""}</url>`)
    .join("\n")}\n</urlset>\n`
);
writeFileSync(join(OUT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);

console.log(`できました：${pages.length}ページ（種類 ${types.length}・国 ${liveCountries.length}・地域 ${liveRegions.length}・銘柄 ${brands.length}・出典 ${sourceCount}件）→ docs/`);
