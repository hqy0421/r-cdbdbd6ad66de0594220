import { appliedPortKey, matchCalls } from "../contract/pin.js";
import { id } from "../contract/fields.js";
import { executePort, implementationFor, reproduceWitness } from "./operation.js";
import { explainPlan, planTicket } from "./preflight.js";

export class ConfirmationService {
  constructor(ledger, loader, register, clock = () => new Date().toISOString()) {
    this.ledger = ledger;
    this.loader = loader;
    this.register = register;
    this.clock = clock;
    this.pending = new Map();
    this.reserved = new Map();
  }

  prepare(report, ticket) {
    return planTicket(report, this.ledger.current(report), ticket);
  }

  async confirm(report, ticket, request = null) {
    const plan = this.prepare(report, ticket);
    if (!plan.ready) {
      return { status: "blocked", reasons: explainPlan(plan), calls: [] };
    }
    const applicant = request === null ? null : id(request, "申请标识");
    const round = report.build + "/" + ticket.id + "/" + plan.revision;
    if (applicant !== null) {
      const existing = this.register.findRequest(report.build, ticket.id, plan.revision, applicant);
      if (existing) {
        return { status: "confirmed", replay: true, receipt: existing, reasons: [], calls: existing.calls };
      }
      const pending = this.pending.get(round + "/" + applicant);
      if (pending) return pending;
    }
    const limited = ticket.quota != null;
    if (limited) {
      const used = this.register.countForRound(report.build, ticket.id, plan.revision)
        + (this.reserved.get(round) ?? 0);
      if (used >= ticket.quota) {
        return {
          status: "blocked",
          reasons: ["「" + ticket.label + "」本轮确认额度已用完（预留 "
            + ticket.quota + " 张）；同一申请重试可找回已签发编号"],
          calls: []
        };
      }
      this.reserved.set(round, (this.reserved.get(round) ?? 0) + 1);
    }
    const attempt = this.perform(report, ticket, plan, applicant, round, limited);
    if (applicant !== null) this.pending.set(round + "/" + applicant, attempt);
    return attempt;
  }

  async perform(report, ticket, plan, applicant, round, limited) {
    const receiptCalls = [];
    try {
      for (const entry of plan.calls) {
        try {
          const artifact = await this.loader.get(report.build, entry.row.artifact);
          const port = implementationFor(artifact, entry.permit);
          reproduceWitness(port, entry.row.witness);
          const started = performance.now();
          const output = executePort(port, entry.call.sample);
          receiptCalls.push({
            id: entry.id,
            port: entry.permit.port,
            capability: entry.permit.capability,
            version: entry.permit.version,
            digest: entry.permit.digest,
            input: entry.call.sample,
            output,
            elapsedMs: Math.round((performance.now() - started) * 100) / 100
          });
        } catch (error) {
          return {
            status: "failed",
            reasons: [entry.id + " · " + error.message],
            calls: receiptCalls
          };
        }
      }
      const latest = this.ledger.current(report);
      if (!latest || latest.revision !== plan.revision) {
        return {
          status: "blocked",
          reasons: ["确认进行期间批准范围发生改变，请重新提交"],
          calls: receiptCalls
        };
      }
      const receipt = this.register.issue({
        ticket: ticket.id,
        label: ticket.label,
        build: report.build,
        key: report.key,
        revision: plan.revision,
        at: this.clock(),
        request: applicant,
        calls: receiptCalls
      });
      return { status: "confirmed", replay: false, receipt, reasons: [], calls: receiptCalls };
    } finally {
      if (limited) this.reserved.set(round, this.reserved.get(round) - 1);
      if (applicant !== null) this.pending.delete(round + "/" + applicant);
    }
  }
}

export function classifyReceipt(report, approval, receipt, ticket = null) {
  if (receipt.build !== report.build || receipt.key !== report.key) {
    return { state: "foreign", reasons: ["确认单属于另一审计构建"] };
  }
  if (!approval) {
    return { state: "withdrawn", reasons: ["当前没有可用批准范围"] };
  }
  const reasons = [];
  for (const call of receipt.calls) {
    const permit = approval.ports.find(port => port.port === call.port);
    if (!permit) {
      reasons.push(call.port + " 已撤出批准范围");
    } else if (appliedPortKey(call) !== appliedPortKey(permit)) {
      reasons.push(call.port + " 的批准身份已改变");
    }
  }
  if (ticket) {
    const plan = planTicket(report, approval, ticket);
    if (!plan.ready) reasons.push(...explainPlan(plan));
    reasons.push(...matchCalls(receipt, plan));
  } else {
    reasons.push("原确认单模板已移除");
  }
  return { state: reasons.length ? "withdrawn" : "active", reasons };
}
