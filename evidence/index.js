import { FormatError, canonical, digest, fields, id, namedRows, oneOf, textValue } from "../contract/fields.js";
import { parseVersion } from "../contract/version.js";
import { parseSignature } from "../contract/abi.js";

function readArtifact(raw, path) {
  fields(raw, ["id", "digest", "size"], path);
  if (!Number.isSafeInteger(raw.size) || raw.size < 1 || raw.size > 20000) {
    throw new FormatError(path + ".size", "产物需为 1–20000 字节");
  }
  return {
    id: id(raw.id, path + ".id"),
    digest: digest(raw.digest, path + ".digest"),
    size: raw.size
  };
}

function readPort(raw, path) {
  fields(raw, ["id", "artifact", "capability", "version", "abi", "visibility"], path);
  return {
    id: id(raw.id, path + ".id"),
    artifact: id(raw.artifact, path + ".artifact"),
    capability: id(raw.capability, path + ".capability"),
    version: parseVersion(raw.version, path + ".version"),
    abi: parseSignature(raw.abi, path + ".abi"),
    visibility: oneOf(raw.visibility, ["public", "internal"], path + ".visibility")
  };
}

export function readIndex(raw) {
  fields(raw, ["schema", "plugin", "build", "artifacts", "ports"], "index");
  oneOf(raw.schema, [1], "index.schema");
  const artifacts = namedRows(raw.artifacts, "index.artifacts", readArtifact);
  const ports = namedRows(raw.ports, "index.ports", readPort);
  return {
    plugin: id(raw.plugin, "index.plugin"),
    build: id(raw.build, "index.build"),
    artifacts,
    ports
  };
}

function readWitness(raw, path) {
  fields(raw, ["id", "artifact", "artifactDigest", "version", "abi", "input", "output", "label"], path);
  return {
    id: id(raw.id, path + ".id"),
    artifact: id(raw.artifact, path + ".artifact"),
    artifactDigest: digest(raw.artifactDigest, path + ".artifactDigest"),
    version: parseVersion(raw.version, path + ".version"),
    abi: parseSignature(raw.abi, path + ".abi"),
    input: raw.input,
    output: raw.output,
    label: textValue(raw.label, path + ".label")
  };
}

export function readWitnessSet(raw) {
  fields(raw, ["schema", "plugin", "build", "witnesses"], "witness");
  oneOf(raw.schema, [1], "witness.schema");
  return {
    plugin: id(raw.plugin, "witness.plugin"),
    build: id(raw.build, "witness.build"),
    witnesses: namedRows(raw.witnesses, "witness.witnesses", readWitness)
  };
}

export function alignBuild(catalogueEntry, manifest, index, witnessSet) {
  const issues = [];
  for (const [name, document] of [["产物", index], ["见证", witnessSet]]) {
    if (document.build !== manifest.build) {
      issues.push(name + "属于另一构建 " + document.build);
    }
    if (document.plugin !== manifest.plugin) {
      issues.push(name + "属于另一插件 " + document.plugin);
    }
  }
  if (manifest.build !== catalogueEntry.id) {
    issues.push("声明的构建标识与目录不一致");
  }
  return issues;
}

export function indexPort(index, portId) {
  const port = index.ports.find(row => row.id === portId);
  if (!port) {
    return null;
  }
  const artifact = index.artifacts.find(row => row.id === port.artifact);
  return { port, artifact };
}

export function describeWitness(witness) {
  if (!witness) return "未编目见证";
  return witness.label + " · " + canonical(witness.input) + " → " + canonical(witness.output);
}
