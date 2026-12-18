// 出典のURLが今も開けるかを調べる
//   使い方:  node tools/check-links.mjs          … 開けなかったものだけ表示
//           node tools/check-links.mjs --all    … すべて表示
// 年齢確認やロボット対策で、ブラウザでは開けるのにここでは失敗と出るサイトもあります。
// 失敗と出たものは、ブラウザで開いて確かめてください。
// 相手のサイトに負担をかけないよう、同時に開くのは数件まで・同じサイトへは1件ずつにしています。
import { loadAll } from "../lib/data.mjs";

const showAll = process.argv.includes("--all");
const { types, brands } = loadAll();
const urls = new Map();
for (const x of [...types, ...brands]) for (const s of x.sources || []) {
  if (!urls.has(s.url)) urls.set(s.url, []);
  urls.get(s.url).push(x.name);
}
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const list = [...urls.entries()];

// サイト（ホスト）ごとに並べ、ホストごとに1件ずつ、全体で同時に6ホストまで
const byHost = new Map();
for (const [url, users] of list) {
  let host = "?";
  try { host = new URL(url).host; } catch {}
  if (!byHost.has(host)) byHost.set(host, []);
  byHost.get(host).push([url, users]);
}
const results = [];
async function checkOne(url, users) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ja,en;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(25000) });
    try { await r.body?.cancel(); } catch {}
    return [url, users, r.status];
  } catch (e) {
    return [url, users, e.name === "TimeoutError" ? "時間切れ" : (e.cause?.code || e.message)];
  }
}
const hosts = [...byHost.values()];
let next = 0;
async function worker() {
  while (next < hosts.length) {
    const group = hosts[next++];
    for (const [url, users] of group) {
      results.push(await checkOne(url, users));
      await new Promise((ok) => setTimeout(ok, 500));
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

let bad = 0;
results.sort((a, b) => a[0].localeCompare(b[0]));
for (const [url, users, st] of results) {
  const ok = typeof st === "number" && st < 400;
  if (!ok) bad++;
  if (!ok || showAll) console.log(`${ok ? "○" : "×"} ${st}  ${url}  （${users.join("、")}）`);
}
console.log(`\n出典URL ${list.length} 件（${byHost.size} サイト）を確認しました。開けなかったもの ${bad} 件。`);
if (bad) console.log("× のものは、ブラウザで開いて確かめてください（年齢確認・ロボット対策で弾かれているだけのことが多いです）。");
