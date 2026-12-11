import { eligiblePorts, reportRow } from "../audit/report.js";
import { approvalDiff } from "./ledger.js";

export class ApprovalSession {
  constructor(ledger, report) {
    this.ledger = ledger;
    this.report = report;
    const snapshot = ledger.snapshot(report.build);
    const current = ledger.checkedApproval(report, snapshot.approval);
    this.startRevision = snapshot.revision;
    this.original = new Set((current?.ports ?? []).map(port => port.port));
    this.selection = new Set(this.original);
    this.last = current;
  }

  toggle(id, selected) {
    const row = reportRow(this.report, id);
    if (!row?.eligible) {
      throw new Error("此项不能进入批准范围");
    }
    if (selected) {
      this.selection.add(id);
    } else {
      this.selection.delete(id);
    }
  }

  setAll(selected) {
    this.selection = new Set(selected ? eligiblePorts(this.report) : []);
  }

  get dirty() {
    if (this.selection.size !== this.original.size) return true;
    return [...this.selection].some(id => !this.original.has(id));
  }

  get stale() {
    return this.ledger.revision() !== this.startRevision;
  }

  changes() {
    return this.report.rows.filter(row => row.eligible).map(row => ({
      id: row.id,
      label: row.label,
      selected: this.selection.has(row.id),
      persisted: this.original.has(row.id),
      changed: this.selection.has(row.id) !== this.original.has(row.id)
    }));
  }

  reset() {
    this.selection = new Set(this.original);
  }

  save(operator, reason) {
    if (this.stale) {
      throw new Error("页面上的批准选择已过期");
    }
    const previous = this.last;
    const current = this.ledger.replace(
      this.report, [...this.selection], this.startRevision, operator.trim(), reason.trim()
    );
    this.original = new Set(this.selection);
    this.startRevision = current.revision;
    this.last = current;
    return {
      approval: current,
      changes: approvalDiff(previous, current)
    };
  }

  summary() {
    const changes = this.changes();
    return {
      count: this.selection.size,
      granted: changes.filter(row => row.selected && row.changed).length,
      withdrawn: changes.filter(row => !row.selected && row.changed).length,
      stale: this.stale,
      dirty: this.dirty
    };
  }
}
