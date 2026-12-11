import { prepareHandoff, recheckHandoff } from "../runtime/handoff.js";

export class HandoffModel {
  constructor(desk, journal) {
    this.desk = desk;
    this.journal = journal;
    this.templateId = "";
    this.selectedReceipt = null;
  }

  reset() {
    this.selectedReceipt = null;
  }

  templates() {
    return this.desk.workspace.host.handoffs;
  }

  template() {
    const items = this.templates();
    return items.find(item => item.id === this.templateId) ?? items[0] ?? null;
  }

  select(id) {
    if (this.templates().some(item => item.id === id)) {
      this.templateId = id;
      this.reset();
    }
  }

  receipts() {
    const template = this.template();
    if (!template) return [];
    return this.desk.register.forBuild(this.desk.report.build)
      .filter(receipt => receipt.ticket === template.ticket)
      .reverse();
  }

  data() {
    const template = this.template();
    const receipt = this.selectedReceipt == null ? null : this.desk.register.get(this.selectedReceipt);
    const selected = receipt?.build === this.desk.report.build
      && receipt.ticket === template?.ticket ? receipt : null;
    const ticket = this.desk.workspace.host.tickets.find(ticket => ticket.id === template?.ticket);
    return { template, receipt: selected, ticket };
  }

  preview() {
    const { template, receipt, ticket } = this.data();
    if (!template) return null;
    return prepareHandoff(this.desk.report, this.desk.scope(), receipt, ticket, template);
  }

  issue() {
    const { template, receipt, ticket } = this.data();
    if (!template) throw new Error("没有可用的交接模板");
    const result = this.journal.save(this.desk.report, this.desk.scope(), receipt, ticket, template);
    if (result.status === "blocked") {
      this.desk.tell(result.reasons.join("；"), "bad");
    } else if (result.status === "existing") {
      this.desk.tell("已存在交接 #" + result.record.number, "neutral");
    } else {
      this.desk.tell("已签发交接 #" + result.record.number, "good");
    }
  }

  past() {
    const { report, register, workspace } = this.desk;
    const approval = this.desk.scope();
    return this.journal.list().filter(record => record.build === report.build).reverse().map(record => ({
      record,
      status: recheckHandoff(record, report, approval, register, workspace.host)
    }));
  }
}
