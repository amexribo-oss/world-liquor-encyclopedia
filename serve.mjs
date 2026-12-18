// 手元でサイトを見るためのサーバー
//   使い方:  node serve.mjs      → ブラウザで http://localhost:8080/ を開く
// 先に node build.mjs で docs/ を作っておいてください。止めるときは Ctrl + C。
import { createServer } from "node:http";
import { join } from "node:path";
import { ROOT } from "./lib/data.mjs";
import { serveStatic } from "./lib/static.mjs";

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const DOCS = join(ROOT, "docs");
createServer((req, res) => serveStatic(DOCS, req.url, res)).listen(PORT, "127.0.0.1", () => {
  console.log(`サイトを表示しています → http://localhost:${PORT}/  （止めるときは Ctrl + C）`);
});
