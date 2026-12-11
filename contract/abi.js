import { FormatError, canonical, fields, id, list, oneOf, ordinal, unique } from "./fields.js";

const kinds = ["text", "integer", "flag", "record"];

function scalar(raw, path) {
  return oneOf(raw, kinds.slice(0, 3), path);
}

export function parseShape(raw, path) {
  fields(raw, ["kind", "members"], path);
  const kind = oneOf(raw.kind, kinds, path + ".kind");
  if (kind !== "record") {
    if (Object.hasOwn(raw, "members")) {
      throw new FormatError(path, "仅记录类型可声明成员");
    }
    return { kind };
  }
  const members = list(raw.members, path + ".members", 24).map((item, index) => {
    const at = path + ".members[" + index + "]";
    fields(item, ["id", "type"], at);
    return {
      id: id(item.id, at + ".id"),
      type: scalar(item.type, at + ".type")
    };
  });
  unique(members, field => field.id, path);
  members.sort((a, b) => a.id.localeCompare(b.id, "en"));
  return { kind, members };
}

export function parseSignature(raw, path) {
  fields(raw, ["input", "output"], path);
  return {
    input: parseShape(raw.input, path + ".input"),
    output: parseShape(raw.output, path + ".output")
  };
}

export function sameSignature(left, right) {
  return canonical(left) === canonical(right);
}

function scalarIssue(kind, value) {
  switch (kind) {
    case "text":
      if (typeof value !== "string") return "需要文本";
      if (value.length > 2048) return "文本超过 2048 字符";
      break;
    case "integer":
      if (!Number.isSafeInteger(value)) return "需要安全整数";
      break;
    case "flag":
      if (typeof value !== "boolean") return "需要布尔值";
      break;
    default:
      return "未知标量类型";
  }
  return null;
}

export function valueIssue(shape, value) {
  if (shape.kind !== "record") {
    return scalarIssue(shape.kind, value);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "需要记录值";
  }
  for (const member of shape.members) {
    if (!Object.hasOwn(value, member.id)) {
      return "缺少成员 " + member.id;
    }
    const issue = scalarIssue(member.type, value[member.id]);
    if (issue) return member.id + " · " + issue;
  }
  const expected = new Set(shape.members.map(member => member.id));
  const extra = Object.keys(value).find(key => !expected.has(key));
  return extra ? "未声明的成员 " + extra : null;
}

export function describeShape(shape) {
  if (shape.kind !== "record") return shape.kind;
  return "{" + shape.members.map(member => member.id + ": " + member.type).join(", ") + "}";
}

export function describeSignature(signature) {
  return describeShape(signature.input) + " → " + describeShape(signature.output);
}

export function assertValue(shape, value, path) {
  const issue = valueIssue(shape, value);
  if (issue) throw new FormatError(path, issue);
  return value;
}
