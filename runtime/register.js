import { fields, list, textValue, id, ordinal, digest, unique, oneOf } from "../contract/fields.js";

function readCall(raw, path) {
  fields(raw, ["id", "port", "capability", "version", "digest", "input", "output", "elapsedMs"], path);
  if (typeof raw.elapsedMs !== "number" || !Number.isFinite(raw.elapsedMs) || raw.elapsedMs < 0) {
    throw new Error(path + " · 无效的计时");
  }
  return {
    id: id(raw.id, path + ".id"),
    port: id(raw.port, path + ".port"),
    capability: id(raw.capability, path + ".capability"),
    version: textValue(raw.version, path + ".version"),
    digest: digest(raw.digest, path + ".digest"),
    input: raw.input,
    output: raw.output,
    elapsedMs: raw.elapsedMs
  };
}

function readReceipt(raw, path) {
  fields(raw, ["number", "ticket", "label", "build", "key", "revision", "at", "calls", "request"], path);
  const calls = list(raw.calls, path + ".calls", 24).map((call, index) => {
    return readCall(call, path + ".calls[" + index + "]");
  });
  if (!calls.length) throw new Error(path + " · 空的调用记录");
  return {
    number: ordinal(raw.number, path + ".number"),
    ticket: id(raw.ticket, path + ".ticket"),
    label: textValue(raw.label, path + ".label"),
    build: id(raw.build, path + ".build"),
    key: textValue(raw.key, path + ".key", 400000),
    revision: ordinal(raw.revision, path + ".revision"),
    at: textValue(raw.at, path + ".at"),
    request: raw.request == null ? null : id(raw.request, path + ".request"),
    calls: unique(calls, call => call.id, path)
  };
}

export class ConfirmationRegister {
  constructor(storage) {
    this.storage = storage;
    this.storageKey = "module-surface.confirmations.v1";
  }

  list() {
    const value = this.storage.getItem(this.storageKey);
    if (value == null) return [];
    const raw = JSON.parse(value);
    fields(raw, ["schema", "receipts"], "register");
    oneOf(raw.schema, [1], "register.schema");
    const receipts = list(raw.receipts, "register.receipts", 5000).map((item, index) => {
      const row = readReceipt(item, "register.receipts[" + index + "]");
      if (row.number !== index + 1) throw new Error("确认单编号不连续");
      return row;
    });
    return receipts;
  }

  issue(record) {
    const previous = this.list();
    if (previous.length >= 5000) throw new Error("确认记录已满，需要归档");
    const receipt = readReceipt({ number: previous.length + 1, ...record }, "newReceipt");
    this.storage.setItem(this.storageKey, JSON.stringify({
      schema: 1,
      receipts: [...previous, receipt]
    }));
    return receipt;
  }

  get(number) {
    return this.list().find(row => row.number === number) ?? null;
  }

  forBuild(build) {
    return this.list().filter(row => row.build === build);
  }

  findRequest(build, ticket, revision, request) {
    return this.list().find(row =>
      row.build === build && row.ticket === ticket
      && row.revision === revision && row.request === request
    ) ?? null;
  }

  countForRound(build, ticket, revision) {
    return this.list().filter(row =>
      row.build === build && row.ticket === ticket && row.revision === revision
    ).length;
  }
}
