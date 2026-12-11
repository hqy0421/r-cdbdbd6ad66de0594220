import { approvalDiff } from "../approval/ledger.js";
import {
  badge, bulletList, button, codeText, definitions, details, displayTime, gridTable,
  labelledInput, message, node, optionList, panel
} from "./dom.js";
import { callsTable } from "./confirm-view.js";

const states = [
  { id: "all", label: "全部确认单" },
  { id: "active", label: "仍适用" },
  { id: "withdrawn", label: "已失效" },
  { id: "foreign", label: "其他构建" }
];

function stateBadge(state) {
  const title = states.find(entry => entry.id === state)?.label ?? state;
  const kind = state === "active" ? "good" : state === "foreign" ? "neutral" : "bad";
  return badge(title, kind);
}

function receiptDetails(item) {
  const { receipt, assessment } = item;
  const rows = [
    ["构建", receipt.build],
    ["签发时间", displayTime(receipt.at)],
    ["签发时版次", "#" + receipt.revision],
    ["当前状态", stateBadge(assessment.state)]
  ];
  return node("section", { class: "receipt-detail", id: "receipt-detail", "data-state": assessment.state },
    node("h3", {}, receipt.label + " #" + receipt.number),
    definitions(rows),
    assessment.reasons.length ? bulletList(assessment.reasons) : null,
    callsTable(receipt.calls)
  );
}

function receiptList(model) {
  const section = panel("确认凭据", "状态按当前打开的构建和现行批准重算。");
  const all = model.classifiedReceipts();
  const shown = model.shownReceipts(all);
  section.append(labelledInput("select", "receipt-filter", "复核状态", {},
    optionList(states, model.receiptFilter)));
  if (!shown.length) {
    section.append(message("没有符合当前状态的确认单。"));
    return section;
  }
  section.append(gridTable(["编号", "确认单", "构建", "签发时间", "状态"], shown.map(item => [
    button("#" + item.receipt.number, "open-receipt", {
      key: item.receipt.number, id: "receipt-" + item.receipt.number
    }),
    item.receipt.label,
    item.receipt.build,
    displayTime(item.receipt.at),
    stateBadge(item.assessment.state)
  ]), "确认单历史"));
  const active = shown.find(item => item.receipt.number === model.receiptNumber);
  if (active) section.append(receiptDetails(active));
  return section;
}

const deltaLabels = {
  granted: "新增",
  withdrawn: "撤出",
  retained: "保留",
  changed: "变更"
};

function approvalEntry(entry, nextEarlier) {
  const changes = approvalDiff(nextEarlier, entry);
  const values = changes.map(row => [
    codeText(row.id), deltaLabels[row.status],
    row.before?.version ?? "—",
    row.after?.version ?? "—"
  ]);
  return node("article", { class: "history-entry" },
    node("h3", {}, "批准 #" + entry.revision),
    definitions([
      ["复核人", entry.operator],
      ["理由", entry.reason],
      ["生效记录时间", displayTime(entry.at)],
      ["现存出口", String(entry.ports.length)]
    ]),
    values.length
      ? details("批准变动", gridTable(["出口", "变化", "原版", "新版"], values, "批准范围变动"))
      : message("批准范围为空。")
  );
}

export function historyView(model) {
  const history = model.approvals();
  const section = panel("当前构建批准历史");
  for (let index = 0; index < history.length; index++) {
    section.append(approvalEntry(history[index], history[index + 1]));
  }
  if (!history.length) section.append(message("当前构建没有批准记录。"));
  return node("div", { class: "columns history" }, receiptList(model), section);
}
