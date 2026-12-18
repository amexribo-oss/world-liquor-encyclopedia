// docs/ のファイルを返す小さな仕組み（serve.mjs と admin.mjs で共用）
import { readFile, stat } from "node:fs/promises";
import { join, normalize, extname } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

export async function serveStatic(root, urlPath, res) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    p = "/";
  }
  const file = normalize(join(root, p));
  if (!file.startsWith(normalize(root))) {
    res.writeHead(403).end("forbidden");
    return;
  }
  let target = file;
  try {
    const s = await stat(target);
    if (s.isDirectory()) {
      if (!p.endsWith("/")) {
        res.writeHead(301, { Location: p + "/" }).end();
        return;
      }
      target = join(target, "index.html");
    }
    const body = await readFile(target);
    res.writeHead(200, { "Content-Type": TYPES[extname(target)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(body);
  } catch {
    try {
      const body = await readFile(join(root, "404.html"));
      res.writeHead(404, { "Content-Type": TYPES[".html"] }).end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  }
}
