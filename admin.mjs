// 管理画面（手元のパソコンの中だけで動きます。インターネットには公開されません）
//   使い方:  node admin.mjs      → ブラウザで http://localhost:4100/admin/ を開く
// 保存すると data/ のファイルが書きかわり、自動でサイト（docs/）が作り直されます。
// 止めるときは Ctrl + C。
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from "node:fs";
import { join } from "node:path";
import { execFile } from "node:child_process";
import {
  ROOT, DATA, BRANDS_DIR, GROUPS, REGIONS, SUPPORT_FIELDS,
  loadAll, validateBrand, validateType, validateCountry,
} from "./lib/data.mjs";
import { serveStatic } from "./lib/static.mjs";

const PORT = Number(process.argv[2] || process.env.PORT || 4100);
const DOCS = join(ROOT, "docs");
const TRASH = join(DATA, "_trash");
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const BRAND_ORDER = ["id", "name", "nameEn", "nameLocal", "kana", "type", "country", "area", "maker", "founded", "abv", "summary", "history", "production", "taste", "publicNote", "image", "sources", "evidence", "note", "updated"];
const TYPE_ORDER = ["id", "name", "nameEn", "nameLocal", "kana", "group", "order", "origins", "summary", "definition", "history", "production", "abvNote", "publicNote", "image", "sources", "evidence", "note", "updated"];
const COUNTRY_ORDER = ["id", "name", "nameEn", "kana", "region"];

function tidy(obj, order) {
  const out = {};
  for (const k of order) if (obj[k] !== undefined && obj[k] !== "" && obj[k] !== null) out[k] = obj[k];
  for (const k of Object.keys(obj)) if (!(k in out) && !k.startsWith("_") && obj[k] !== undefined && obj[k] !== "" && obj[k] !== null) out[k] = obj[k];
  return out;
}
const saveJSON = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + "\n");

function rebuild() {
  return new Promise((resolve) => {
    execFile(process.execPath, ["build.mjs"], { cwd: ROOT }, (err, stdout, stderr) => {
      resolve({ ok: !err, log: (stdout + stderr).trim() });
    });
  });
}

function trash(file, name) {
  mkdirSync(TRASH, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  renameSync(file, join(TRASH, `${name}-${stamp}.json`));
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
const send = (res, code, data) => res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(data));

async function api(req, res, path) {
  const all = loadAll();
  const typeIds = new Set(all.types.map((t) => t.id));
  const countryIds = new Set(all.countries.map((c) => c.id));

  if (req.method === "GET" && path === "/api/data") {
    return send(res, 200, {
      types: all.types,
      countries: all.countries,
      brands: all.brands.map(({ _file, ...b }) => b),
      groups: GROUPS,
      regions: REGIONS,
      supportFields: SUPPORT_FIELDS,
    });
  }
  if (req.method === "POST" && path === "/api/build") return send(res, 200, await rebuild());

  let m;
  if ((m = /^\/api\/(brands|types|countries)\/([a-z0-9-]*)$/.exec(path))) {
    const [, kind, originalId] = m;
    if (req.method === "PUT") {
      const item = await readBody(req);
      item.updated = kind === "countries" ? undefined : today();
      let errors = [];
      if (kind === "brands") {
        errors = validateBrand(item, { typeIds, countryIds });
        if (item.id !== originalId && all.brands.some((b) => b.id === item.id)) errors.push(`ID「${item.id}」はすでに使われています`);
      } else if (kind === "types") {
        errors = validateType(item, { countryIds });
        if (item.id !== originalId && typeIds.has(item.id)) errors.push(`ID「${item.id}」はすでに使われています`);
        if (originalId && item.id !== originalId && all.brands.some((b) => b.type === originalId)) errors.push("この分類を使っている銘柄があるので、IDは変えられません");
      } else {
        errors = validateCountry(item);
        if (item.id !== originalId && countryIds.has(item.id)) errors.push(`ID「${item.id}」はすでに使われています`);
        if (originalId && item.id !== originalId && all.brands.some((b) => b.country === originalId)) errors.push("この国を使っている銘柄があるので、IDは変えられません");
      }
      if (errors.length) return send(res, 400, { ok: false, errors });

      if (kind === "brands") {
        mkdirSync(BRANDS_DIR, { recursive: true });
        saveJSON(join(BRANDS_DIR, `${item.id}.json`), tidy(item, BRAND_ORDER));
        if (originalId && originalId !== item.id && existsSync(join(BRANDS_DIR, `${originalId}.json`))) trash(join(BRANDS_DIR, `${originalId}.json`), originalId);
      } else {
        const file = join(DATA, `${kind}.json`);
        const list = JSON.parse(readFileSync(file, "utf8"));
        const clean = tidy(item, kind === "types" ? TYPE_ORDER : COUNTRY_ORDER);
        const i = list.findIndex((x) => x.id === (originalId || item.id));
        if (i >= 0) list[i] = clean;
        else list.push(clean);
        saveJSON(file, list);
      }
      const build = await rebuild();
      return send(res, 200, { ok: true, build });
    }
    if (req.method === "DELETE" && kind === "brands" && originalId) {
      const file = join(BRANDS_DIR, `${originalId}.json`);
      if (!existsSync(file)) return send(res, 404, { ok: false, errors: ["見つかりません"] });
      trash(file, originalId);
      const build = await rebuild();
      return send(res, 200, { ok: true, build });
    }
  }
  send(res, 404, { ok: false, errors: ["不明な操作です"] });
}

createServer(async (req, res) => {
  // 他のサイトから勝手に操作されないための確認
  if (!ALLOWED_HOSTS.has(req.headers.host || "")) return res.writeHead(403).end("forbidden");
  const path = (req.url || "/").split("?")[0];
  try {
    if (path.startsWith("/api/")) {
      if (req.method !== "GET" && req.headers["x-admin"] !== "1") return send(res, 403, { ok: false, errors: ["forbidden"] });
      return await api(req, res, path);
    }
    if (path === "/admin") return res.writeHead(301, { Location: "/admin/" }).end();
    if (path.startsWith("/admin/")) return await serveStatic(join(ROOT, "admin"), path.slice("/admin".length), res);
    return await serveStatic(DOCS, path, res);
  } catch (e) {
    send(res, 500, { ok: false, errors: [String(e.message || e)] });
  }
}).listen(PORT, "127.0.0.1", () => {
  console.log(`管理画面 → http://localhost:${PORT}/admin/`);
  console.log(`サイトの確認 → http://localhost:${PORT}/`);
  console.log("止めるときは Ctrl + C");
});


