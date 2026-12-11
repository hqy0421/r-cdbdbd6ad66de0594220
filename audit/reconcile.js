import { describeSignature, sameSignature } from "../contract/abi.js";
import { indexPort } from "../evidence/index.js";
import { reproduceWitness } from "../runtime/operation.js";

function mismatch(code, port, message) {
  return { code, port, message };
}

function checkIndexRow(expected, actual, artifactId) {
  if (!actual) {
    return [mismatch("absent", expected.id, "索引列出此项，实际产物没有对应实现。")];
  }
  const issues = [];
  if (expected.version.text !== actual.version.text) {
    issues.push(mismatch("version", expected.id,
      "索引版本 " + expected.version.text + "，实际版本 " + actual.version.text));
  }
  if (!sameSignature(expected.abi, actual.abi)) {
    issues.push(mismatch("signature", expected.id,
      "实际 ABI " + describeSignature(actual.abi) + "，索引来源 " + artifactId));
  }
  return issues;
}

function checkActualPort(index, actual, artifact) {
  const found = indexPort(index, actual.id);
  if (!found) {
    return mismatch("unindexed", actual.id, "实际实现没有编入产物索引。");
  }
  if (found.port.artifact !== artifact.id) {
    return mismatch("wrong-artifact", actual.id, "重复或误放实现，索引来源 " + found.port.artifact);
  }
  return null;
}

function checkArtifact(build, expected, actual) {
  const expectedPorts = build.index.ports.filter(port => port.artifact === expected.id);
  const actualPorts = new Map(actual.ports.map(port => [port.id, port]));
  const issues = [];
  if (actual.id !== expected.id) {
    issues.push(mismatch("identity", null, "实际产物标识为 " + actual.id));
  }
  for (const expectedPort of expectedPorts) {
    const port = actualPorts.get(expectedPort.id);
    issues.push(...checkIndexRow(expectedPort, port, expected.id));
  }
  for (const port of actual.ports) {
    const issue = checkActualPort(build.index, port, expected);
    if (issue) issues.push(issue);
  }
  return {
    id: expected.id,
    expectedPorts: expectedPorts.length,
    actualPorts: actual.ports.length,
    bytes: expected.size,
    state: issues.length ? "discrepancy" : "verified",
    issues,
    implementations: actualPorts
  };
}

async function reconcileArtifact(build, descriptor, loader) {
  try {
    const actual = await loader.get(build.entry.id, descriptor);
    return checkArtifact(build, descriptor, actual);
  } catch (error) {
    return {
      id: descriptor.id,
      expectedPorts: build.index.ports.filter(port => port.artifact === descriptor.id).length,
      actualPorts: null,
      bytes: descriptor.size,
      state: "unreadable",
      issues: [mismatch("read", null, error.message)],
      implementations: new Map()
    };
  }
}

function checkReproduction(row, artifacts) {
  if (!row.eligible) {
    return { id: row.id, state: "held", message: "逐出口审计仍有隔离原因" };
  }
  const inspection = artifacts.get(row.artifact.id);
  if (!inspection || inspection.state !== "verified") {
    return { id: row.id, state: "unverified", message: "实际产物尚无法与索引对齐" };
  }
  try {
    const implementation = inspection.implementations.get(row.id);
    const output = reproduceWitness(implementation, row.witness);
    return { id: row.id, state: "reproduced", output };
  } catch (error) {
    return { id: row.id, state: "unverified", message: error.message };
  }
}

export async function reconcileBuild(build, report, loader) {
  if (report.build !== build.entry.id) throw new Error("审计与构建标识不同");
  const inspections = [];
  for (const descriptor of build.index.artifacts) {
    inspections.push(await reconcileArtifact(build, descriptor, loader));
  }
  const byId = new Map(inspections.map(entry => [entry.id, entry]));
  const missing = new Map();
  for (const port of build.index.ports) {
    if (byId.has(port.artifact)) continue;
    if (!missing.has(port.artifact)) missing.set(port.artifact, []);
    missing.get(port.artifact).push(mismatch("missing-artifact", port.id, "没有产物条目"));
  }
  return {
    build: build.entry.id,
    artifacts: inspections.map(({ implementations, ...inspection }) => inspection),
    missing: [...missing].map(([id, issues]) => ({ id, issues })),
    witnesses: report.rows.map(row => checkReproduction(row, byId))
  };
}
