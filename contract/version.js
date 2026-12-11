import { FormatError, fields, textValue } from "./fields.js";

export function parseVersion(raw, path = "version") {
  textValue(raw, path, 32);
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(raw);
  if (!match) {
    throw new FormatError(path, "请使用完整的三段数值版本");
  }
  const parts = match.slice(1).map(Number);
  if (parts.some(number => !Number.isSafeInteger(number))) {
    throw new FormatError(path, "版本分量过大");
  }
  return { major: parts[0], minor: parts[1], patch: parts[2], text: raw };
}

export function compareVersions(left, right) {
  for (const key of ["major", "minor", "patch"]) {
    if (left[key] < right[key]) return -1;
    if (left[key] > right[key]) return 1;
  }
  return 0;
}

export function parseInterval(raw, path) {
  fields(raw, ["min", "before"], path);
  const min = parseVersion(raw.min, path + ".min");
  const before = parseVersion(raw.before, path + ".before");
  if (compareVersions(min, before) >= 0) {
    throw new FormatError(path, "版本区间必须非空，右端点不包含在内");
  }
  return { min, before };
}

export function containsVersion(interval, version) {
  return compareVersions(version, interval.min) >= 0
    && compareVersions(version, interval.before) < 0;
}

export function printInterval(interval) {
  return "[" + interval.min.text + ", " + interval.before.text + ")";
}

export function versionDecision(interval, version) {
  const allowed = containsVersion(interval, version);
  if (allowed) {
    return {
      allowed,
      reason: "版本 " + version.text + " 位于 " + printInterval(interval)
    };
  }
  const side = compareVersions(version, interval.min) < 0 ? "低于下界" : "达到或超过上界";
  return {
    allowed,
    reason: version.text + " " + side + " " + printInterval(interval)
  };
}
