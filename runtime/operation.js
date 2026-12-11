import { assertValue, parseSignature, sameSignature } from "../contract/abi.js";
import { FormatError, canonical, fields, id, namedRows, oneOf, textValue } from "../contract/fields.js";
import { parseVersion } from "../contract/version.js";

const operations = ["trim", "upper", "count", "decorate", "caption", "layout"];

function readImplementation(raw, path) {
  fields(raw, ["id", "version", "abi", "operation", "prefix"], path);
  const operation = oneOf(raw.operation, operations, path + ".operation");
  const prefix = raw.prefix == null ? null : textValue(raw.prefix, path + ".prefix", 30);
  if (operation === "decorate" && prefix === null) {
    throw new FormatError(path, "装饰器必须给出固定前缀");
  }
  if (operation !== "decorate" && prefix !== null) {
    throw new FormatError(path, "此种演示操作没有前缀");
  }
  return {
    id: id(raw.id, path + ".id"),
    version: parseVersion(raw.version, path + ".version"),
    abi: parseSignature(raw.abi, path + ".abi"),
    operation,
    prefix
  };
}

export function readArtifact(raw) {
  fields(raw, ["schema", "id", "ports"], "artifact");
  oneOf(raw.schema, [1], "artifact.schema");
  return {
    id: id(raw.id, "artifact.id"),
    ports: namedRows(raw.ports, "artifact.ports", readImplementation, 24)
  };
}

export function implementationFor(artifact, expected) {
  if (artifact.id !== expected.artifact) {
    throw new Error("产物标识与批准出口的来源不一致");
  }
  const port = artifact.ports.find(port => port.id === expected.port);
  if (!port) {
    throw new Error("产物没有批准的实际出口 " + expected.port);
  }
  if (port.version.text !== expected.version || !sameSignature(port.abi, expected.abi)) {
    throw new Error("产物出口契约与批准范围不同");
  }
  return port;
}

function runOperation(operation, input) {
  switch (operation.operation) {
    case "trim":
      return input.trim();
    case "upper":
      return input.toLocaleUpperCase("en-US");
    case "count":
      return Array.from(input).length;
    case "decorate":
      return operation.prefix + input;
    case "caption":
      return { caption: input.title.trim(), valid: input.title.trim().length > 0 };
    case "layout":
      return { width: Array.from(input.caption).length * input.scale, fits: input.scale > 0 };
    default:
      throw new Error("不支持的惰性演示操作");
  }
}

export function executePort(implementation, input) {
  assertValue(implementation.abi.input, input, implementation.id + ".input");
  const output = runOperation(implementation, input);
  return assertValue(implementation.abi.output, output, implementation.id + ".output");
}

export function reproduceWitness(implementation, witness) {
  const result = executePort(implementation, witness.input);
  if (canonical(result) !== canonical(witness.output)) {
    throw new Error("产物执行结果无法重现出口见证 " + witness.id);
  }
  return result;
}

export class ArtifactLoader {
  constructor(transport) {
    this.transport = transport;
    this.cache = new Map();
  }

  async get(build, artifact) {
    const key = build + "/" + artifact.id + "/" + artifact.digest;
    let promise = this.cache.get(key);
    if (!promise) {
      promise = this.transport.artifact(build, artifact).then(readArtifact);
      this.cache.set(key, promise);
    }
    try {
      return await promise;
    } catch (error) {
      this.cache.delete(key);
      throw error;
    }
  }

  evict(build) {
    for (const key of this.cache.keys()) {
      if (key.startsWith(build + "/")) {
        this.cache.delete(key);
      }
    }
  }
}
