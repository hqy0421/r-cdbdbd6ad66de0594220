export class FormatError extends Error {
  constructor(path, message) {
    super(path + " · " + message);
    this.name = "FormatError";
    this.path = path;
    this.detail = message;
  }
}

export function record(value, path) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new FormatError(path, "需要对象");
  }
  return value;
}

export function fields(value, allowed, path) {
  record(value, path);
  for (const field of Object.keys(value)) {
    if (!allowed.includes(field)) {
      throw new FormatError(path + "." + field, "未知字段");
    }
  }
  return value;
}

export function list(value, path, limit = 128) {
  if (!Array.isArray(value)) {
    throw new FormatError(path, "需要数组");
  }
  if (value.length > limit) {
    throw new FormatError(path, "条目超出上限 " + limit);
  }
  return value;
}

export function textValue(value, path, max = 160) {
  if (typeof value !== "string" || value.length === 0 || value.length > max) {
    throw new FormatError(path, "需要长度 1 至 " + max + " 的文本");
  }
  return value;
}

export function id(value, path) {
  textValue(value, path, 48);
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value)) {
    throw new FormatError(path, "标识只接受小写词和连字符");
  }
  return value;
}

export function digest(value, path) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) {
    throw new FormatError(path, "需要 SHA-256 摘要");
  }
  return value;
}

export function ordinal(value, path) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new FormatError(path, "需要非负安全整数");
  }
  return value;
}

export function quota(value, path) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 5000) {
    throw new FormatError(path, "需要 1 至 5000 的整数额度");
  }
  return value;
}

export function oneOf(value, choices, path) {
  if (!choices.includes(value)) {
    throw new FormatError(path, "可用值为 " + choices.join(" / "));
  }
  return value;
}

export function unique(rows, key, path) {
  const seen = new Set();
  for (const row of rows) {
    const name = key(row);
    if (seen.has(name)) {
      throw new FormatError(path, "重复条目 " + name);
    }
    seen.add(name);
  }
  return rows;
}

export function namedRows(value, path, parse, limit = 128) {
  const rows = list(value, path, limit).map((row, index) => {
    return parse(row, path + "[" + index + "]");
  });
  return unique(rows, row => row.id, path);
}

export function canonical(value) {
  if (Array.isArray(value)) {
    return "[" + value.map(canonical).join(",") + "]";
  }
  if (value && typeof value === "object") {
    const parts = Object.keys(value).sort().map(key => {
      return JSON.stringify(key) + ":" + canonical(value[key]);
    });
    return "{" + parts.join(",") + "}";
  }
  return JSON.stringify(value);
}
