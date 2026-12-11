import { test } from "node:test";
import assert from "node:assert/strict";
import { canonical, FormatError } from "../contract/fields.js";
import { parseSignature, sameSignature, valueIssue } from "../contract/abi.js";
import { containsVersion, parseInterval, parseVersion } from "../contract/version.js";
import { readManifest, readHost } from "../contract/manifest.js";
import { EvidenceTransport, sha256 } from "../evidence/transport.js";
import { alignBuild } from "../evidence/index.js";
import { ApprovalLedger } from "../approval/ledger.js";
import { MemoryStorage } from "./memory.mjs";
import { readArtifact, executePort } from "../runtime/operation.js";
import { host } from "../samples/editor.mjs";

test("版本范围含下界且不含上界", () => {
  const interval = parseInterval({ min: "1.2.0", before: "2.0.0" }, "contract");
  assert.equal(containsVersion(interval, parseVersion("1.2.0")), true);
  assert.equal(containsVersion(interval, parseVersion("1.1.99")), false);
  assert.equal(containsVersion(interval, parseVersion("2.0.0")), false);
  assert.throws(() => parseVersion("1.02.0"), FormatError);
});

test("ABI 成员顺序不影响契约，记录值拒收额外成员和错误类型", () => {
  const a = { id: "title", type: "text" };
  const b = { id: "width", type: "integer" };
  const abi = members => parseSignature({
    input: { kind: "record", members }, output: { kind: "text" }
  }, "abi");
  assert.ok(sameSignature(abi([a, b]), abi([b, a])));
  const shape = abi([a, b]).input;
  assert.equal(valueIssue(shape, { title: "期刊", width: 8 }), null);
  assert.match(valueIssue(shape, { title: "期刊", width: 1.5 }), /width/);
  assert.match(valueIssue(shape, { title: "期刊", width: 8, season: "冬" }), /season/);
  assert.throws(() => abi([a, a]), /重复/);
  assert.equal(canonical({ b: 1, a: 2 }), canonical({ a: 2, b: 1 }));
});

test("宿主拒收无效样本或空调用单，声明拒收未知字段", () => {
  const invalid = structuredClone(host);
  invalid.tickets[0].calls[0].sample = { title: 7 };
  assert.throws(() => readHost(invalid), /需要文本/);
  invalid.tickets[0].calls = [];
  assert.throws(() => readHost(invalid), /必须有调用项/);
  assert.throws(() => readManifest({ schema: 1, topic: "测试" }), /未知字段/);
});

test("确认单模板可声明本轮确认额度，非法额度被拒收", () => {
  const parsed = readHost(structuredClone(host));
  assert.equal(parsed.tickets.find(ticket => ticket.id === "layout-review").quota, 1);
  assert.equal(parsed.tickets.find(ticket => ticket.id === "title-review").quota, null);
  const invalid = structuredClone(host);
  invalid.tickets[1].quota = 0;
  assert.throws(() => readHost(invalid), /额度/);
  invalid.tickets[1].quota = 1.5;
  assert.throws(() => readHost(invalid), /额度/);
});

test("来自另一构建的同名见证不能参与批准", () => {
  const manifest = { build: "winter", plugin: "editor" };
  const issues = alignBuild({ id: "winter" }, manifest, manifest, { ...manifest, build: "spring" });
  assert.deepEqual(issues, ["见证属于另一构建 spring"]);
});

test("字节身份误配会写入失败证据且不返回资料", async () => {
  const bytes = new TextEncoder().encode('{"demo":"标题"}');
  const sum = await sha256(bytes);
  const transport = new EvidenceTransport(async () => new Response(bytes));
  await assert.rejects(transport.read("./data/test.json", { size: bytes.length + 1 }), /大小/);
  await assert.rejects(transport.read("./data/test.json", { digest: "a".repeat(64) }), /摘要/);
  assert.deepEqual(await transport.read("./data/test.json", { digest: sum, size: bytes.length }), { demo: "标题" });
  assert.deepEqual(transport.history().map(row => row.status), ["size-mismatch", "digest-mismatch", "verified"]);
});

test("恢复本地批准拒收不连续版次", () => {
  const storage = new MemoryStorage();
  const ledger = new ApprovalLedger(storage);
  storage.setItem(ledger.storageKey, JSON.stringify({ schema: 1, entries: [{
    build: "winter", key: "winter-key", revision: 2, operator: "复核", reason: "确认", at: "2026", ports: []
  }] }));
  assert.throws(() => ledger.history(), /不连续/);
});

test("惰性运算严格核对输出契约", () => {
  const artifact = readArtifact({ schema: 1, id: "test", ports: [{
    id: "title", version: "1.0.0", abi: { input: { kind: "text" }, output: { kind: "flag" } },
    operation: "trim"
  }] });
  assert.throws(() => executePort(artifact.ports[0], "标题"), /布尔值/);
});
