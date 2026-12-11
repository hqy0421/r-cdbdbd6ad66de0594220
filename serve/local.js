import { createServer } from "node:http";
import { resolve, extname, relative, sep, isAbsolute } from "node:path";
import { readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { sendFile, sendText } from "./response.js";

const fileTypes = new Set([".html", ".css", ".js", ".json"]);

async function mapDirectory(root, target, files) {
  const entries = await readdir(target, { withFileTypes: true });
  for (const entry of entries) {
    const full = resolve(target, entry.name);
    if (entry.isDirectory()) {
      await mapDirectory(root, full, files);
    } else if (entry.isFile() && fileTypes.has(extname(entry.name))) {
      const resource = relative(root, full);
      if (resource.startsWith(".." + sep) || isAbsolute(resource)) {
        throw new Error("发布资料位于工作台根目录之外");
      }
      files.set("/" + resource.split(sep).map(encodeURIComponent).join("/"), full);
    }
  }
}

export async function allowedFiles(directory) {
  const root = resolve(directory);
  const files = new Map();
  for (const name of ["contract", "evidence", "audit", "approval", "runtime", "desk", "data"]) {
    await mapDirectory(root, resolve(root, name), files);
  }
  const landing = resolve(root, "index.html");
  if (!(await stat(landing)).isFile()) throw new Error("构建缺少 index.html");
  files.set("/", landing);
  files.set("/index.html", landing);
  return files;
}

function validHost(request, port) {
  return request.headers.host === "127.0.0.1:" + port
    || request.headers.host === "localhost:" + port;
}

function parseResource(request) {
  const url = request.url ?? "";
  if (!url.startsWith("/") || url.startsWith("//")) return null;
  return url.split("?", 1)[0];
}

function handleRequest(files, request, response, port) {
  if (!validHost(request, port)) {
    sendText(response, 400, "仅提供本机工作台");
    return;
  }
  if (!["GET", "HEAD"].includes(request.method)) {
    sendText(response, 405, "请求方法不受支持", { Allow: "GET, HEAD" });
    return;
  }
  const path = parseResource(request);
  const file = files.get(path);
  if (!file) {
    sendText(response, 404, "工作台资料未编目");
    return;
  }
  return sendFile(request, response, file, path.slice(1));
}

export async function listen(directory, requestedPort = 0) {
  const files = await allowedFiles(directory);
  const server = createServer((request, response) => {
    Promise.resolve().then(() => {
      return handleRequest(files, request, response, server.address().port);
    }).catch(error => {
      if (response.headersSent) response.destroy(error);
      else sendText(response, error.code === "ENOENT" ? 404 : 500, "构建资料不可读");
    });
  });
  server.requestTimeout = 10000;
  server.keepAliveTimeout = 3000;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  return {
    url: "http://127.0.0.1:" + server.address().port + "/",
    close() {
      return new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  };
}

async function start() {
  const port = Number(process.argv[2] ?? 4173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("端口必须是 0–65535 之间的整数");
  }
  const server = await listen(fileURLToPath(new URL("../dist/", import.meta.url)), port);
  console.log("ModuleSurface " + server.url);
  async function shutdown() {
    await server.close();
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
