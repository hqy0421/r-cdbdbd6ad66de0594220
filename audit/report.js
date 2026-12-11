import { auditPort, portIdentity } from "./port.js";
import { canonical } from "../contract/fields.js";

export function reportBuild(build, host) {
  const ids = new Set([
    ...build.manifest.exports.map(row => row.id),
    ...build.index.ports.filter(port => port.visibility === "public").map(row => row.id),
    ...build.witnesses.witnesses.map(row => row.id)
  ]);
  const rows = Array.from(ids).sort().map(id => auditPort(build, host, id));
  const plugin = build.manifest.plugin;
  const identity = {
    build: build.entry.id,
    manifest: build.entry.manifestDigest,
    index: build.entry.indexDigest,
    witness: build.entry.witnessDigest,
    capabilities: host.capabilities
  };
  const findings = {};
  for (const row of rows) {
    for (const issue of row.issues) {
      findings[issue.group] = (findings[issue.group] || 0) + 1;
    }
  }
  return {
    plugin,
    build: build.entry.id,
    label: build.manifest.label,
    key: canonical(identity),
    rows,
    findings,
    counts: {
      declared: build.manifest.exports.length,
      public: build.index.ports.filter(row => row.visibility === "public").length,
      internal: build.index.ports.filter(row => row.visibility === "internal").length,
      eligible: rows.filter(row => row.eligible).length,
      held: rows.filter(row => !row.eligible).length
    }
  };
}

export function eligiblePorts(report) {
  return report.rows.filter(row => row.eligible).map(row => row.id);
}

function indexRows(report) {
  return new Map(report.rows.map(row => [row.id, row]));
}

function changedFields(left, right) {
  const changes = [];
  if (left.eligible !== right.eligible) changes.push("审计结果");
  if (left.declaration?.version.text !== right.declaration?.version.text) changes.push("版本");
  if (left.declaration?.capability !== right.declaration?.capability) changes.push("能力");
  if (canonical(left.declaration?.abi) !== canonical(right.declaration?.abi)) changes.push("ABI");
  if (left.artifact?.digest !== right.artifact?.digest) changes.push("产物");
  if (canonical(left.issues) !== canonical(right.issues)) changes.push("问题");
  if (canonical(left.witness) !== canonical(right.witness)) changes.push("见证");
  return changes;
}

export function compareReports(previous, current) {
  if (previous.plugin !== current.plugin) {
    throw new Error("只比较同一插件的不同构建");
  }
  const old = indexRows(previous);
  const next = indexRows(current);
  const names = new Set([...old.keys(), ...next.keys()]);
  return Array.from(names).sort().map(id => {
    const before = old.get(id);
    const after = next.get(id);
    if (!before) return { id, kind: "added", changes: ["新增"], before: null, after };
    if (!after) return { id, kind: "removed", changes: ["移除"], before, after: null };
    const changes = changedFields(before, after);
    return {
      id,
      kind: changes.length ? "changed" : "same",
      changes,
      before,
      after
    };
  });
}

export function approvalCandidates(report, selected) {
  if (new Set(selected).size !== selected.length) {
    throw new Error("批准集合包含重复出口");
  }
  return selected.slice().sort().map(id => {
    const row = report.rows.find(row => row.id === id);
    if (!row) throw new Error("批准范围含未编目出口 " + id);
    if (!row.eligible) throw new Error("审计隔离出口不能批准 " + id);
    return portIdentity(row);
  });
}

export function reportRow(report, portId) {
  return report.rows.find(row => row.id === portId) ?? null;
}
