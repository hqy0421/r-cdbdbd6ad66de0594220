import { fields, id, namedRows, ordinal, textValue, oneOf, unique } from "./fields.js";
import { assertValue, parseShape } from "./abi.js";

function readSlot(raw, path) {
  fields(raw, ["id", "label", "call", "member", "shape"], path);
  return {
    id: id(raw.id, path + ".id"),
    label: textValue(raw.label, path + ".label"),
    call: id(raw.call, path + ".call"),
    member: raw.member === null ? null : id(raw.member, path + ".member"),
    shape: parseShape(raw.shape, path + ".shape")
  };
}

export function readHandoffTemplate(raw, path) {
  fields(raw, ["id", "label", "ticket", "slots"], path);
  const slots = namedRows(raw.slots, path + ".slots", readSlot, 24);
  if (!slots.length) throw new Error(path + " · 交接模板至少需要一栏");
  return {
    id: id(raw.id, path + ".id"),
    label: textValue(raw.label, path + ".label"),
    ticket: id(raw.ticket, path + ".ticket"),
    slots
  };
}

function readHandoffValue(raw, path) {
  fields(raw, ["id", "label", "call", "port", "member", "shape", "value"], path);
  const slot = readSlot({
    id: raw.id, label: raw.label, call: raw.call,
    member: raw.member, shape: raw.shape
  }, path);
  return {
    ...slot,
    port: id(raw.port, path + ".port"),
    value: assertValue(slot.shape, raw.value, path + ".value")
  };
}

export function readHandoff(raw, path = "handoff") {
  fields(raw, ["number", "template", "label", "ticket", "build", "receipt", "at", "values"], path);
  const values = namedRows(raw.values, path + ".values", readHandoffValue, 24);
  if (!values.length) throw new Error(path + " · 交接记录至少需要一栏");
  return {
    number: ordinal(raw.number, path + ".number"),
    template: id(raw.template, path + ".template"),
    label: textValue(raw.label, path + ".label"),
    ticket: id(raw.ticket, path + ".ticket"),
    build: id(raw.build, path + ".build"),
    receipt: ordinal(raw.receipt, path + ".receipt"),
    at: textValue(raw.at, path + ".at"),
    values
  };
}

export function readHandoffJournal(raw) {
  fields(raw, ["schema", "records"], "handoff journal");
  oneOf(raw.schema, [1], "handoff journal schema");
  if (!Array.isArray(raw.records) || raw.records.length > 5000) {
    throw new Error("交接登记条目无效");
  }
  const records = raw.records.map((row, index) => {
    const record = readHandoff(row, "handoff journal.records[" + index + "]");
    if (record.number !== index + 1) throw new Error("交接编号不连续");
    return record;
  });
  return unique(records, row => row.template + "/" + row.receipt, "handoff journal");
}
