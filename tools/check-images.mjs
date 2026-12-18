// 画像の利用条件をもう一度 Wikimedia Commons に問い合わせて確かめる
//   使い方:  node tools/check-images.mjs
// データに書いてあるライセンスが Commons の今の表示と合っているか、使えるライセンスかを調べます。
// Commons に負担をかけないよう、まとめて（最大40件ずつ）問い合わせます。
import { loadAll, licenseAllowed } from "../lib/data.mjs";

const UA = "WorldLiquorEncyclopedia-ImageCheck/1.0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = (u) => String(u || "").split("?")[0];
const norm = (t) => t.replace(/_/g, " ").trim();

const { types, brands } = loadAll();
const items = [...types.map((t) => ["種類", t]), ...brands.map((b) => ["銘柄", b])].filter(([, x]) => x.image);
let bad = 0;

const withTitle = [];
for (const [kind, x] of items) {
  const m = /\/wiki\/(File:[^?#]+)/.exec(x.image.page || "");
  if (!m) {
    console.log(`× ${kind}「${x.name}」: 画像の説明ページが Commons のファイルページではありません`);
    bad++;
  } else withTitle.push([kind, x, norm(decodeURIComponent(m[1]))]);
}

async function query(titles) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640&format=json&titles=${encodeURIComponent(titles.join("|"))}`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get("retry-after")) * 1000 || attempt * 15000;
      console.log(`（Commons が混み合っているので ${Math.round(wait / 1000)} 秒待ちます）`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }
  throw new Error("何度か試しましたが、Commons に断られました。しばらくしてからもう一度実行してください。");
}

const info = new Map();
for (let i = 0; i < withTitle.length; i += 40) {
  const chunk = [...new Set(withTitle.slice(i, i + 40).map(([, , t]) => t))];
  const j = await query(chunk);
  const alias = new Map((j.query.normalized || []).map((n) => [n.to, n.from]));
  for (const p of Object.values(j.query.pages || {})) {
    info.set(p.title, p);
    if (alias.has(p.title)) info.set(norm(alias.get(p.title)), p);
  }
  await sleep(2000);
}

for (const [kind, x, title] of withTitle) {
  const p = info.get(title);
  const ii = p?.imageinfo?.[0];
  if (!ii) {
    bad++;
    console.log(`× ${kind}「${x.name}」: Commons にファイルが見つかりません（${title}）`);
    continue;
  }
  const lic = ii.extmetadata?.LicenseShortName?.value || "";
  const problems = [];
  if (!licenseAllowed(lic)) problems.push(`Commons のライセンス「${lic}」は使えません`);
  if (lic.toLowerCase() !== String(x.image.license).toLowerCase()) problems.push(`ライセンスの記録「${x.image.license}」と Commons の表示「${lic}」が違います`);
  if (base(x.image.thumb) !== base(ii.thumburl) && base(x.image.thumb) !== base(ii.url)) problems.push(`画像URLが Commons のものと違います（Commons: ${base(ii.thumburl)}）`);
  if (problems.length) {
    bad++;
    console.log(`× ${kind}「${x.name}」: ${problems.join("／")}`);
  } else console.log(`○ ${kind}「${x.name}」: ${lic}`);
}
console.log(`\n画像 ${items.length} 件を確認しました。問題 ${bad} 件。`);
process.exit(bad ? 1 : 0);
