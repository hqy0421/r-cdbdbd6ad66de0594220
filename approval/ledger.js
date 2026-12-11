import { approvalCandidates } from "../audit/report.js";
import { canonical, fields, id, list, ordinal, textValue, digest, unique, oneOf } from "../contract/fields.js";
import { parseSignature } from "../contract/abi.js";

function readPort(raw, path) {
  fields(raw, ["port", "capability", "version", "abi", "artifact", "digest"], path);
  parseSignature(raw.abi, path + ".abi");
  return {
    port: id(raw.port, path + ".port"),
    capability: id(raw.capability, path + ".capability"),
    version: textValue(raw.version, path + ".version", 32),
    abi: raw.abi,
    artifact: id(raw.artifact, path + ".artifact"),
    digest: digest(raw.digest, path + ".digest")
  };
}

function readApproval(raw, path) {
  fields(raw, ["build", "key", "revision", "operator", "reason", "at", "ports"], path);
  const ports = list(raw.ports, path + ".ports").map((port, index) => {
    return readPort(port, path + ".ports[" + index + "]");
  });
  return {
    build: id(raw.build, path + ".build"),
    key: textValue(raw.key, path + ".key", 400000),
    revision: ordinal(raw.revision, path + ".revision"),
    operator: textValue(raw.operator, path + ".operator"),
    reason: textValue(raw.reason, path + ".reason", 300),
    at: textValue(raw.at, path + ".at"),
    ports: unique(ports, port => port.port, path)
  };
}

function restoreHistory(raw) {
  fields(raw, ["schema", "entries"], "ledger");
  oneOf(raw.schema, [1], "ledger.schema");
  const entries = list(raw.entries, "ledger.entries", 5000).map((entry, index) => {
    const row = readApproval(entry, "ledger.entries[" + index + "]");
    if (row.revision !== index + 1) {
      throw new Error("批准记录版次不连续");
    }
    return row;
  });
  return entries;
}

export class ApprovalLedger {
  constructor(storage, clock = () => new Date().toISOString()) {
    this.storage = storage;
    this.clock = clock;
    this.storageKey = "module-surface.approvals.v1";
  }

  history() {
    const raw = this.storage.getItem(this.storageKey);
    if (raw == null) return [];
    return restoreHistory(JSON.parse(raw));
  }

  snapshot(build) {
    const entries = this.history();
    return {
      revision: entries.length,
      approval: entries.findLast(row => row.build === build) ?? null
    };
  }

  latest(build) {
    return this.history().findLast(row => row.build === build) ?? null;
  }

  revision() {
    return this.history().length;
  }

  current(report) {
    return this.checkedApproval(report, this.latest(report.build));
  }

  checkedApproval(report, approval) {
    if (!approval || approval.key !== report.key) return null;
    let candidates;
    try {
      candidates = approvalCandidates(report, approval.ports.map(port => port.port));
    } catch {
      return null;
    }
    return canonical(candidates) === canonical(approval.ports) ? approval : null;
  }

  replace(report, selected, expectedRevision, operator, reason) {
    textValue(operator, "复核人");
    textValue(reason, "批准理由", 300);
    const entries = this.history();
    if (expectedRevision !== entries.length) {
      throw new Error("批准记录已有更新，请重新核对后提交");
    }
    const ports = approvalCandidates(report, selected);
    if (entries.length >= 5000) {
      throw new Error("批准记录已满，需要归档");
    }
    const entry = {
      build: report.build,
      key: report.key,
      revision: entries.length + 1,
      operator,
      reason,
      at: this.clock(),
      ports
    };
    this.storage.setItem(this.storageKey, JSON.stringify({
      schema: 1,
      entries: [...entries, entry]
    }));
    return entry;
  }
}

export function approvalDiff(previous, current) {
  const old = new Map((previous?.ports ?? []).map(port => [port.port, port]));
  const next = new Map((current?.ports ?? []).map(port => [port.port, port]));
  return [...new Set([...old.keys(), ...next.keys()])].sort().map(id => {
    const before = old.get(id);
    const after = next.get(id);
    let status;
    if (!before) status = "granted";
    else if (!after) status = "withdrawn";
    else if (canonical(before) === canonical(after)) status = "retained";
    else status = "changed";
    return { id, before, after, status };
  });
}

