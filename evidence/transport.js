import { digest } from "../contract/fields.js";

export class EvidenceError extends Error {
  constructor(resource, code, message) {
    super(message);
    this.resource = resource;
    this.code = code;
    this.name = "EvidenceError";
  }
}

export async function sha256(bytes) {
  const hash = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function resourceName(build, kind, artifactId = null) {
  if (kind === "catalogue" || kind === "host") {
    return "./data/" + kind + ".json";
  }
  if (kind === "artifact") {
    return "./data/builds/" + build + "/artifacts/" + artifactId + ".json";
  }
  return "./data/builds/" + build + "/" + kind + ".json";
}

export class EvidenceTransport {
  constructor(fetcher = path => globalThis.fetch(path)) {
    this.fetcher = fetcher;
    this.receipts = [];
    this.nextRequest = 0;
  }

  async read(path, expected = {}, label = path) {
    const request = ++this.nextRequest;
    const started = performance.now();
    let bytes;
    let actualDigest = null;
    let status = "unavailable";
    try {
      const response = await this.fetcher(path);
      if (!response.ok) {
        throw new EvidenceError(label, "http", "无法取得 " + label + " (" + response.status + ")");
      }
      bytes = await response.arrayBuffer();
      if (bytes.byteLength > 400000) {
        status = "too-large";
        throw new EvidenceError(label, "size", "资料超过工作台读取上限");
      }
      actualDigest = await sha256(bytes);
      if (expected.size != null && bytes.byteLength !== expected.size) {
        status = "size-mismatch";
        throw new EvidenceError(label, "size", "资料大小与索引不符");
      }
      if (expected.digest && actualDigest !== expected.digest) {
        status = "digest-mismatch";
        throw new EvidenceError(label, "digest", "资料摘要与索引不一致");
      }
      let parsed;
      try {
        parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        status = "malformed";
        throw new EvidenceError(label, "syntax", "资料无法解释为有效 JSON");
      }
      status = "verified";
      return parsed;
    } finally {
      this.receipts.push({
        request,
        label,
        path,
        status,
        size: bytes?.byteLength ?? 0,
        digest: actualDigest,
        elapsedMs: Math.round((performance.now() - started) * 100) / 100
      });
    }
  }

  document(build, kind, expectedDigest) {
    digest(expectedDigest, kind + ".digest");
    return this.read(resourceName(build, kind), { digest: expectedDigest }, build + " / " + kind);
  }

  artifact(build, artifact) {
    return this.read(
      resourceName(build, "artifact", artifact.id),
      { digest: artifact.digest, size: artifact.size },
      build + " / " + artifact.id
    );
  }

  history() {
    return this.receipts.map(receipt => ({ ...receipt }));
  }

}
