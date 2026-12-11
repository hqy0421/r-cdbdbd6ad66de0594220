import { approvalCandidates } from "../audit/report.js";
import { explainPlan, planTicket } from "../runtime/preflight.js";

function impactOfCall(before, after, selected, original) {
  const wasApproved = original.has(before.port);
  const willBeApproved = selected.has(after.port);
  if (wasApproved === willBeApproved) return null;
  return {
    id: after.id,
    port: after.port,
    kind: willBeApproved ? "grant" : "withdraw",
    wasReady: before.ready,
    willBeReady: after.ready,
    remaining: after.issues
  };
}

function previewTicket(ticket, report, previous, draft, selected, original) {
  const before = planTicket(report, previous, ticket);
  const after = planTicket(report, draft, ticket);
  const statuses = before.calls.map((entry, index) => {
    return impactOfCall(entry, after.calls[index], selected, original);
  });
  let state = "unchanged";
  if (!before.ready && after.ready) state = "opens";
  if (before.ready && !after.ready) state = "closes";
  return {
    id: ticket.id,
    label: ticket.label,
    state,
    before: before.ready,
    after: after.ready,
    reasons: explainPlan(after),
    effects: statuses.filter(Boolean)
  };
}

export function projectTicketImpact(session, host) {
  if (session.stale) {
    return { state: "stale", revision: session.startRevision, changes: [], rows: [] };
  }

  const selected = [...session.selection];
  const { report, last } = session;
  const proposed = {
    build: report.build,
    key: report.key,
    revision: session.startRevision + 1,
    ports: approvalCandidates(report, selected)
  };
  const rows = host.tickets.map(ticket => {
    return previewTicket(ticket, report, last, proposed, session.selection, session.original);
  });
  const changes = session.changes().filter(row => row.changed);
  const opens = rows.filter(row => row.state === "opens").length;
  const closes = rows.filter(row => row.state === "closes").length;
  const unchanged = rows.length - opens - closes;
  return {
    state: changes.length ? "draft" : "unchanged",
    revision: session.startRevision,
    changes,
    rows,
    counts: { opens, closes, unchanged }
  };
}
