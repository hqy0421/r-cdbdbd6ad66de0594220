import { createHash } from "node:crypto";
import { extname } from "node:path";
import { readFile } from "node:fs/promises";

const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"]
]);

const securityHeaders = {
  "Content-Security-Policy": [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self'",
    "img-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'"
  ].join("; "),
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
};

export function sendText(response, status, text, extra = {}) {
  response.writeHead(status, {
    ...securityHeaders,
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(text),
    ...extra
  });
  response.end(response.req.method === "HEAD" ? undefined : text);
}

function matchesETag(header, tag) {
  return typeof header === "string" && header.split(",").some(value => {
    const candidate = value.trim().replace(/^W\//, "");
    return candidate === "*" || candidate === tag;
  });
}

function cachePolicy(path) {
  if (path.startsWith("data/builds/")) return "private, no-cache";
  return "no-store";
}

export async function sendFile(request, response, file, relativePath) {
  const buffer = await readFile(file);
  const etag = '"' + createHash("sha256").update(buffer).digest("hex") + '"';
  const cache = cachePolicy(relativePath);
  const headers = {
    ...securityHeaders,
    "Content-Type": types.get(extname(file)),
    "Cache-Control": cache,
    "ETag": etag
  };
  if (cache !== "no-store" && matchesETag(request.headers["if-none-match"], etag)) {
    response.writeHead(304, headers);
    response.end();
    return;
  }
  response.writeHead(200, { ...headers, "Content-Length": buffer.byteLength });
  response.end(request.method === "HEAD" ? undefined : buffer);
}
