import { describeSignature } from "../contract/abi.js";
import { printInterval } from "../contract/version.js";
import { canonical } from "../contract/fields.js";
import {
  badge, bulletList, button, codeText, definitions, details, gridTable,
  labelledInput, message, node, optionList, panel
} from "./dom.js";

function ticketMatrix(model) {
  const rows = model.tickets();
  return gridTable(["确认单", "预检", "条件"], rows.map(row => [
    node("div", {}, node("strong", {}, row.label), node("div", { class: "muted" }, row.purpose)),
    badge(row.ready ? "可确认" : "待满足", row.ready ? "good" : "bad"),
    row.ready ? row.callCount + " 项条件满足"
      : details(row.readyCount + " / " + row.callCount + " 项满足", bulletList(row.reasons))
  ]), "确认单预检概览");
}

function callRequirements(entry) {
  const { call, permit, row, ready } = entry;
  const conditions = definitions([
    ["公开出口", codeText(call.port)],
    ["所需能力", call.capability],
    ["接受版本", printInterval(call.accept)],
    ["调用 ABI", describeSignature(call.abi)],
    ["演示输入", codeText(canonical(call.sample))],
    ["当前出口", row?.declaration?.version.text ?? "缺少"],
    ["批准产物", permit?.artifact ?? "无"]
  ]);
  return node("article", { class: "call-card" },
    node("div", { class: "port-heading" },
      node("h3", {}, entry.id),
      badge(ready ? "就绪" : "待满足", ready ? "good" : "bad")
    ),
    conditions,
    entry.issues.length ? bulletList(entry.issues) : null
  );
}

export function callsTable(calls) {
  return gridTable(["调用", "实际出口", "输入", "返回", "执行时间"], calls.map(call => [
    call.id,
    codeText(call.port + "@" + call.version),
    codeText(canonical(call.input)),
    codeText(canonical(call.output)),
    call.elapsedMs.toFixed(2) + " ms"
  ]), "确认实际调用");
}

function lastResult(result) {
  const container = node("section", {
    class: "outcome", id: "confirmation-result", "data-status": result.status, "aria-live": "polite"
  });
  if (result.status === "confirmed") {
    container.append(
      message(result.replay
        ? "同一申请已持有确认单 #" + result.receipt.number + "，本次找回该编号"
        : "已签发确认单 #" + result.receipt.number, "good"),
      button("查看确认凭据", "open-receipt", {
        id: "open-receipt", key: result.receipt.number
      })
    );
  } else {
    const blocked = result.status === "blocked";
    container.append(message(blocked ? "本次确认未放行。" : "演示执行失败，未签发确认单。", "bad"));
    container.append(bulletList(result.reasons));
    if (result.calls.length) {
      container.append(node("p", { class: "muted" }, "以下结果来自未完成的尝试。"));
    }
  }
  if (result.calls.length) container.append(callsTable(result.calls));
  return container;
}

function quotaNote(model, ticket, plan) {
  const status = model.quotaStatus(ticket, plan.revision);
  if (!status) return null;
  const left = status.quota - status.used;
  return node("span", {}, "本轮额度 " + status.used + "/" + status.quota + (left > 0 ? "" : "（已用完）"));
}

export function confirmationView(model) {
  const section = panel("插件确认", "确认会核对批准范围，读取对应产物，复现见证并执行确认单示例。");
  const ticket = model.activeTicket();
  if (!ticket) {
    section.append(message("当前宿主没有确认单。"));
    return section;
  }
  section.append(ticketMatrix(model));
  const plan = model.inspectTicket();
  section.append(
    node("div", { class: "filter-form" },
      labelledInput("select", "ticket-select", "选择确认单", {},
        optionList(model.workspace.host.tickets, ticket.id)),
      button("执行并确认", "confirm", {
        id: "execute-confirmation", primary: true, disabled: !plan.ready
      })
    ),
    node("div", { id: "ticket-state", "data-ready": String(plan.ready), class: "ticket-state" },
      badge(plan.ready ? "预检通过" : "预检未通过", plan.ready ? "good" : "bad"),
      node("span", {}, plan.revision ? "批准 #" + plan.revision : "无批准"),
      quotaNote(model, ticket, plan)
    )
  );
  if (plan.problems.length) section.append(bulletList(plan.problems));
  section.append(node("div", { class: "call-list" }, plan.calls.map(callRequirements)));
  if (model.result) section.append(lastResult(model.result));
  return section;
}
