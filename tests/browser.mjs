import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { listen } from "../serve/local.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const candidates = [
  process.env.CHROMIUM_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
].filter(Boolean);

async function browserPath() {
  for (const path of candidates) {
    try {
      await access(path);
      return path;
    } catch {
      continue;
    }
  }
  throw new Error("Set CHROMIUM_PATH to a local Chrome or Edge executable");
}

async function waitFor(read, label, timeout = 12000) {
  const end = Date.now() + timeout;
  do {
    const value = await read();
    if (value) return value;
    await sleep(60);
  } while (Date.now() < end);
  throw new Error("Timed out: " + label);
}

class Protocol {
  constructor(socket) {
    this.socket = socket;
    this.next = 0;
    this.pending = new Map();
    this.events = [];
    socket.addEventListener("message", message => {
      const data = JSON.parse(message.data);
      if (!data.id) {
        this.events.push(data);
        return;
      }
      const pending = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      if (data.error) pending.reject(new Error(data.error.message));
      else pending.resolve(data.result);
    });
    socket.addEventListener("close", () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error("Browser connection closed"));
      }
      this.pending.clear();
    });
  }

  send(method, params = {}) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Timed out: " + method));
      }, 12000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression, returnByValue: true, awaitPromise: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.result.description ?? result.exceptionDetails.text);
    }
    return result.result.value;
  }

  async find(expression, label) {
    return waitFor(() => this.evaluate(expression), label);
  }
}

async function drive(protocol, url, version) {
  const pageChecks = [];
  const click = id => protocol.evaluate(
    "document.getElementById(" + JSON.stringify(id) + ").click()"
  );
  const get = expression => protocol.evaluate(expression);
  const find = (expression, label) => protocol.find(expression, label);
  const idle = () => find(`
    (() => {
      const startup = document.querySelector(".startup .message.bad");
      if (startup) throw new Error(startup.textContent);
      return document.querySelector(".work-area")?.getAttribute("aria-busy") === "false";
    })()
  `, "idle");
  const choose = async (id, value) => get(`
    (() => {
      const select = document.getElementById(${JSON.stringify(id)});
      select.value = ${JSON.stringify(value)};
      select.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()
  `);

  async function save(reason) {
    await get(`
      for (const [id, value] of [["operator", "浏览器复核"], ["reason", ${JSON.stringify(reason)}]]) {
        const field = document.getElementById(id);
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
    `);
    await click("save-scope");
    await idle();
    const text = await get("document.getElementById('notices').textContent");
    assert.match(text, /已保存/);
    return text;
  }

  const resources = () => get(`
    performance.getEntriesByType("resource").filter(row =>
      new URL(row.name).pathname.includes("/artifacts/")
    ).map(row => ({
      path: new URL(row.name).pathname,
      initiator: row.initiatorType,
      startedMs: row.startTime,
      durationMs: row.duration,
      responseEndMs: row.responseEnd,
      transferBytes: row.transferSize,
      decodedBytes: row.decodedBodySize,
      protocol: row.nextHopProtocol
    }))
  `);

  await protocol.send("Runtime.enable");
  await protocol.send("Page.enable");
  await protocol.send("Network.enable");
  await protocol.send("Network.setCacheDisabled", { cacheDisabled: true });
  await protocol.send("Page.navigate", { url });
  await idle();
  assert.equal(await get('document.querySelector("#approve-short-label").disabled'), true);
  assert.equal(await get('document.querySelector("#approve-new-count").disabled'), true);
  assert.equal(await get('document.querySelector("#approve-unused-preview").disabled'), true);
  await click("approve-caption");
  assert.equal(await get("document.querySelector('#scope-preview').dataset.state"), "draft");
  assert.match(await get("document.querySelector('#scope-preview').textContent"), /将可确认/);
  assert.equal((await resources()).length, 0);
  pageChecks.push("unsaved approval draft predicted a ticket opening without reading plugin artifacts");
  const firstApproval = await save("允许编辑标题");
  await click("view-confirm");
  await choose("ticket-select", "layout-review");
  assert.equal(await get('document.querySelector("#ticket-state").dataset.ready'), "false");
  assert.equal(await get('document.querySelector("#execute-confirmation").disabled'), true);
  assert.equal((await resources()).length, 0);
  pageChecks.push("caption-only: layout blocked before artifact fetch");

  await choose("ticket-select", "title-review");
  assert.equal(await get('document.querySelector("#ticket-state").dataset.ready'), "true");
  const titleStartedMs = await get("performance.now()");
  await click("execute-confirmation");
  await find('document.querySelector("#confirmation-result")?.dataset.status === "confirmed"', "title confirmation");
  const titleDoneMs = await get("performance.now()");
  const titleResources = await resources();
  assert.deepEqual(titleResources.map(row => row.path.split("/").at(-1)), ["caption.json"]);
  assert.match(await get('document.querySelector("#confirmation-result").textContent'), /冬季目录/);
  pageChecks.push("approved caption loaded and issued receipt #1");

  await click("view-audit");
  await click("approve-layout");
  const secondApproval = await save("增加排版出口");
  await click("view-confirm");
  await choose("ticket-select", "layout-review");
  const layoutStartedMs = await get("performance.now()");
  await click("execute-confirmation");
  await find('document.querySelector("#confirmation-result")?.dataset.status === "confirmed"', "layout confirmation");
  const layoutDoneMs = await get("performance.now()");
  const layoutResources = await resources();
  assert.deepEqual(layoutResources.map(row => row.path.split("/").at(-1)), ["caption.json", "layout.json"]);
  assert.match(await get('document.querySelector("#confirmation-result").textContent'), /"width":12/);
  pageChecks.push("added layout: reused caption, fetched layout, issued receipt #2");

  await click("view-handoff");
  await choose("handoff-receipt", "2");
  assert.equal(await get('document.querySelector("#issue-handoff").disabled'), false);
  await click("issue-handoff");
  await idle();
  assert.match(await get('document.querySelector("#notices").textContent'), /已签发交接 #1/);
  assert.match(await get('document.querySelector("[aria-label=交接历史]").textContent'), /仍可使用/);
  pageChecks.push("layout receipt issued editor handoff #1 from the actual returned width");

  await click("view-audit");
  await click("approve-layout");
  const thirdApproval = await save("撤出排版出口");
  await click("view-history");
  await click("receipt-2");
  assert.equal(await get('document.querySelector("#receipt-detail").dataset.state'), "withdrawn");
  await click("receipt-1");
  assert.equal(await get('document.querySelector("#receipt-detail").dataset.state'), "active");
  pageChecks.push("withdrawal invalidated the layout receipt and preserved the title receipt");
  await click("view-handoff");
  assert.match(await get('document.querySelector("[aria-label=交接历史]").textContent'), /停止使用/);
  pageChecks.push("existing handoff stopped being usable after layout withdrawal");

  const responses = protocol.events.filter(event => event.method === "Network.responseReceived")
    .map(event => event.params.response)
    .filter(response => new URL(response.url).pathname.includes("/artifacts/"))
    .map(response => ({
      path: new URL(response.url).pathname, status: response.status, mimeType: response.mimeType
    }));
  const exceptions = protocol.events.filter(event => event.method === "Runtime.exceptionThrown");
  assert.equal(exceptions.length, 0);
  assert.equal(responses.length, 2);
  assert.ok(responses.every(response => response.status === 200));
  assert.ok(layoutResources.every(row => row.decodedBytes > 0 && row.durationMs > 0));

  await click("view-compare");
  await click("compare-submit");
  await idle();
  const comparison = await get('document.querySelector("[aria-label=出口构建差异]").textContent');
  assert.match(comparison, /short-label/);
  assert.match(comparison, /审计结果/);
  await click("view-reconcile");
  await click("reconcile");
  await idle();
  const inspection = await get('document.querySelector("[aria-label=见证复验结果]").textContent');
  assert.match(inspection, /caption已复现/);
  assert.match(inspection, /short-label已隔离/);
  pageChecks.push("comparison and on-demand reconciliation retained the missing-witness hold");

  await protocol.send("Page.reload");
  await find("document.readyState === 'complete'", "document reload");
  await idle();
  await click("view-history");
  await click("receipt-2");
  assert.equal(await get('document.querySelector("#receipt-detail").dataset.state'), "withdrawn");
  await click("view-handoff");
  assert.match(await get('document.querySelector("[aria-label=交接历史]").textContent'), /停止使用/);
  assert.equal(protocol.events.filter(event => event.method === "Runtime.exceptionThrown").length, 0);
  pageChecks.push("reload preserved approval, receipts, and handoff status");

  return {
    browser: version.Browser, userAgent: version["User-Agent"], loopback: url,
    observations: pageChecks, approvals: [firstApproval, secondApproval, thirdApproval],
    blockedArtifactRequests: 0, titleStartedMs, titleDoneMs, layoutStartedMs, layoutDoneMs,
    resources: layoutResources, networkResponses: responses, uncaughtPageExceptions: exceptions.length
  };
}

const path = await browserPath();
const directory = await mkdtemp(join(root, ".browser-probe-"));
let server;
let browser;
let exited;
let protocol;
try {
  server = await listen(resolve(root, "dist"));
  browser = spawn(path, [
    "--headless=new", "--remote-debugging-port=0", "--remote-debugging-address=127.0.0.1",
    "--disable-background-networking", "--disable-component-update", "--disable-sync",
    "--disable-default-apps", "--no-first-run", "--no-default-browser-check",
    "--disable-crash-reporter", "--user-data-dir=" + directory, "about:blank"
  ], { stdio: "ignore", windowsHide: true });
  let startError;
  browser.once("error", error => { startError = error; });
  exited = new Promise(resolve => browser.once("close", resolve));
  const port = await waitFor(async () => {
    if (startError) throw startError;
    if (browser.exitCode !== null) throw new Error("Chromium exited " + browser.exitCode);
    try {
      const address = await readFile(join(directory, "DevToolsActivePort"), "utf8");
      return Number(address.split("\n")[0]) || null;
    } catch {
      return null;
    }
  }, "local DevTools port");
  const endpoint = "http://127.0.0.1:" + port;
  const version = await (await fetch(endpoint + "/json/version")).json();
  const targets = await (await fetch(endpoint + "/json/list")).json();
  const target = targets.find(row => row.type === "page");
  assert.ok(target?.webSocketDebuggerUrl, "Chromium page target");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  protocol = new Protocol(socket);
  let result;
  try {
    result = await drive(protocol, server.url, version);
  } catch (error) {
    const exceptions = protocol.events.filter(event => event.method === "Runtime.exceptionThrown");
    if (exceptions.length) console.error(JSON.stringify(exceptions, null, 2));
    throw error;
  }
  const evidence = JSON.stringify(result, null, 2) + "\n";
  if (process.argv[2]) await writeFile(resolve(process.argv[2]), evidence);
  process.stdout.write(evidence);
} finally {
  if (protocol) {
    try {
      await protocol.send("Browser.close");
    } catch {
      // A closed transport also means Chromium accepted shutdown.
    }
    protocol.socket.close();
  } else {
    browser?.kill();
  }
  if (exited) {
    await Promise.race([exited, sleep(2000)]);
    if (browser.exitCode === null && !browser.killed) {
      browser.kill();
      await Promise.race([exited, sleep(2000)]);
    }
  }
  await server?.close();
  await rm(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}
