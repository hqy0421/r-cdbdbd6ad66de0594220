import { describeSignature, sameSignature, valueIssue } from "../contract/abi.js";
import { versionDecision } from "../contract/version.js";
import { indexPort } from "../evidence/index.js";

function finding(code, text, group) {
  return { code, text, group };
}

function checkDeclaration(declaration, actual, host, issues) {
  if (!declaration) {
    issues.push(finding("undeclared", "产物包含声明未公开的出口", "declaration"));
    return;
  }
  const capability = host.capabilities.find(row => row.id === declaration.capability);
  if (!capability) {
    issues.push(finding("unknown-capability", "宿主未编目能力 " + declaration.capability, "host"));
  } else {
    const version = versionDecision(declaration.host, capability.version);
    if (!version.allowed) {
      issues.push(finding("host-version", version.reason, "host"));
    }
    if (!sameSignature(declaration.abi, capability.abi)) {
      issues.push(finding("host-abi", "宿主 ABI 为 " + describeSignature(capability.abi), "host"));
    }
  }
  if (!actual) {
    issues.push(finding("missing-port", "产物未列出该出口", "artifact"));
    return;
  }
  if (actual.visibility !== "public") {
    issues.push(finding("internal", "实际产物将该出口列为内部接口", "artifact"));
  }
  if (declaration.capability !== actual.capability) {
    issues.push(finding("capability-mismatch", "实际能力为 " + actual.capability, "artifact"));
  }
  if (declaration.version.text !== actual.version.text) {
    issues.push(finding("version-mismatch", "实际出口版本 " + actual.version.text, "artifact"));
  }
  if (!sameSignature(declaration.abi, actual.abi)) {
    issues.push(finding("abi-mismatch", "产物 ABI 为 " + describeSignature(actual.abi), "artifact"));
  }
}

function checkWitness(witness, actual, artifact, issues) {
  if (!witness) {
    issues.push(finding("missing-witness", "未记录出口的独立操作见证", "witness"));
    return;
  }
  if (!actual || !artifact) return;
  if (witness.artifact !== actual.artifact || witness.artifactDigest !== artifact.digest) {
    issues.push(finding("witness-artifact", "见证对应的产物身份与索引不符", "witness"));
  }
  if (witness.version.text !== actual.version.text) {
    issues.push(finding("witness-version", "见证版本 " + witness.version.text + " 不符", "witness"));
  }
  if (!sameSignature(witness.abi, actual.abi)) {
    issues.push(finding("witness-abi", "见证签名与实际出口不一致", "witness"));
  }
  const input = valueIssue(actual.abi.input, witness.input);
  const output = valueIssue(actual.abi.output, witness.output);
  if (input) {
    issues.push(finding("witness-input", "见证输入 " + input, "witness"));
  }
  if (output) {
    issues.push(finding("witness-output", "见证输出 " + output, "witness"));
  }
}

export function auditPort(build, host, portId) {
  const declaration = build.manifest.exports.find(row => row.id === portId);
  const found = indexPort(build.index, portId);
  const actual = found?.port;
  const artifact = found?.artifact;
  const witness = build.witnesses.witnesses.find(row => row.id === portId);
  const issues = build.issues.map(text => finding("wrong-build", text, "build"));
  checkDeclaration(declaration, actual, host, issues);
  if (actual && !artifact) {
    issues.push(finding("missing-artifact", "没有出口对应的产物条目 " + actual.artifact, "artifact"));
  }
  checkWitness(witness, actual, artifact, issues);
  return {
    id: portId,
    label: declaration?.label ?? portId,
    declaration: declaration ?? null,
    actual: actual ?? null,
    artifact: artifact ?? null,
    witness: witness ?? null,
    issues,
    eligible: issues.length === 0
  };
}

export function portIdentity(row) {
  return {
    port: row.id,
    capability: row.declaration.capability,
    version: row.declaration.version.text,
    abi: row.declaration.abi,
    artifact: row.artifact.id,
    digest: row.artifact.digest
  };
}
