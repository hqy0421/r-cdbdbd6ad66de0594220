import { valueIssue } from "../contract/abi.js";
import { canonical } from "../contract/fields.js";
import { readHandoff, readHandoffJournal } from "../contract/handoff.js";
import { classifyReceipt } from "./confirm.js";

function selectField(call, slot) {
  if (slot.member === null) return { value: call.output };
  const output = call.output;
  if (!output || typeof output !== "object" || !Object.hasOwn(output, slot.member)) {
    return { issue: "已确认的出口没有返回成员 " + slot.member };
  }
  return { value: output[slot.member] };
}

function fillSlot(receipt, slot) {
  const call = receipt.calls.find(call => call.id === slot.call);
  if (!call) return { issue: slot.label + " · 确认单缺少来源调用 " + slot.call };
  const field = selectField(call, slot);
  if (field.issue) return { issue: slot.label + " · " + field.issue };
  const issue = valueIssue(slot.shape, field.value);
  if (issue) return { issue: slot.label + " · " + issue };
  return { entry: { ...slot, port: call.port, value: field.value } };
}

export function prepareHandoff(report, approval, receipt, ticket, template) {
  if (!receipt) return { ready: false, reasons: ["选择一张已签发的确认单"], values: [] };
  if (!ticket || receipt.ticket !== template.ticket || receipt.ticket !== ticket.id) {
    return { ready: false, reasons: ["所选确认单与交接模板不符"], values: [] };
  }
  const assessment = classifyReceipt(report, approval, receipt, ticket);
  if (assessment.state !== "active") {
    return { ready: false, reasons: assessment.reasons, values: [] };
  }
  const results = template.slots.map(slot => fillSlot(receipt, slot));
  const reasons = results.filter(row => row.issue).map(row => row.issue);
  return {
    ready: reasons.length === 0,
    reasons,
    values: reasons.length ? [] : results.map(row => row.entry)
  };
}

export class HandoffJournal {
  constructor(storage, clock = () => new Date().toISOString()) {
    this.storage = storage;
    this.storageKey = "module-surface.handoff.v1";
    this.clock = clock;
  }

  list() {
    const serialized = this.storage.getItem(this.storageKey);
    return serialized === null ? [] : readHandoffJournal(JSON.parse(serialized));
  }

  find(template, receipt) {
    return this.list().find(entry => entry.template === template && entry.receipt === receipt) ?? null;
  }

  save(report, approval, receipt, ticket, template) {
    const draft = prepareHandoff(report, approval, receipt, ticket, template);
    if (!draft.ready) {
      return { status: "blocked", reasons: draft.reasons };
    }
    const previous = this.list();
    const existing = previous.find(entry => entry.template === template.id && entry.receipt === receipt.number);
    if (existing) {
      if (canonical(existing.values) !== canonical(draft.values)) {
        return { status: "blocked", reasons: ["同一确认单已有不同栏目定义的交接"] };
      }
      return { status: "existing", record: existing };
    }
    if (previous.length >= 5000) throw new Error("交接记录已满，需要归档");
    const record = readHandoff({
      number: previous.length + 1,
      template: template.id,
      label: template.label,
      ticket: ticket.id,
      build: report.build,
      receipt: receipt.number,
      at: this.clock(),
      values: draft.values
    });
    this.storage.setItem(this.storageKey, JSON.stringify({
      schema: 1,
      records: [...previous, record]
    }));
    return { status: "issued", record };
  }
}

export function recheckHandoff(record, report, approval, register, host) {
  const template = host.handoffs.find(template => template.id === record.template);
  if (!template) return { current: false, reason: "交接模板已停止使用" };
  const receipt = register.get(record.receipt);
  const ticket = host.tickets.find(ticket => ticket.id === record.ticket);
  const draft = prepareHandoff(report, approval, receipt, ticket, template);
  if (!draft.ready) return { current: false, reason: draft.reasons.join("；") };
  if (canonical(draft.values) !== canonical(record.values)) {
    return { current: false, reason: "栏目来源或值已改变" };
  }
  return { current: true, reason: "对应出口确认仍然有效" };
}
