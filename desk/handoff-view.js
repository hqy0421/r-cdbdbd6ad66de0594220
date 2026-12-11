import { canonical } from "../contract/fields.js";
import { describeShape } from "../contract/abi.js";
import {
  badge, bulletList, button, codeText, details, displayTime, gridTable,
  labelledInput, message, node, optionList, panel
} from "./dom.js";

function sourceRows(template, draft) {
  return template.slots.map(slot => {
    const value = draft.values.find(value => value.id === slot.id);
    return [
      slot.label,
      node("span", {}, codeText(slot.call), slot.member ? " / " + slot.member : ""),
      describeShape(slot.shape),
      value ? codeText(canonical(value.value)) : "—"
    ];
  });
}

function receiptOptions(state) {
  return [
    { id: "", label: "请选择确认单" },
    ...state.receipts().map(receipt => ({
      id: String(receipt.number),
      label: "#" + receipt.number + " · " + displayTime(receipt.at)
    }))
  ];
}

function lastHandoff(state) {
  const { template, receipt } = state.data();
  if (!receipt || !template) return null;
  const record = state.journal.find(template.id, receipt.number);
  return record ? message("此确认单已有交接 #" + record.number + "。") : null;
}

function handoffEditor(state) {
  const section = panel("排版交接", "按当前批准重新核对已签发确认单，再将确认结果填入编辑部栏位。");
  const template = state.template();
  if (!template) {
    section.append(message("当前宿主未设置交接模板。"));
    return section;
  }
  const draft = state.preview();
  section.append(node("div", { class: "filter-form" },
    labelledInput("select", "handoff-template", "交接模板", {},
      optionList(state.templates(), template.id)),
    labelledInput("select", "handoff-receipt", "来源确认单", {},
      optionList(receiptOptions(state), String(state.selectedReceipt ?? "")))
  ));
  section.append(
    gridTable(["编辑栏位", "来源", "类型", "已确认值"], sourceRows(template, draft), "交接栏位"),
    node("div", { class: "ticket-state" },
      badge(draft.ready ? "可交接" : "待满足", draft.ready ? "good" : "bad"),
      button("签发交接", "issue-handoff", {
        id: "issue-handoff", disabled: !draft.ready, primary: true
      })
    )
  );
  if (draft.reasons.length) section.append(bulletList(draft.reasons));
  const previous = lastHandoff(state);
  if (previous) section.append(previous);
  return section;
}

function recordedFields(record) {
  const rows = record.values.map(value => [
    value.label,
    codeText(value.port),
    codeText(canonical(value.value))
  ]);
  return details("看已签发的值", gridTable(["栏目", "确认出口", "值"], rows, "已签发的交接值"));
}

function handoffHistory(state) {
  const section = panel("已签发交接");
  const history = state.past();
  if (!history.length) {
    section.append(message("当前构建没有交接记录。"));
    return section;
  }
  section.append(gridTable(["交接", "确认单", "当前适用性", "交接值"], history.map(({ record, status }) => [
    node("div", {}, "#" + record.number + " · " + record.label,
      node("div", { class: "muted" }, displayTime(record.at))),
    button("#" + record.receipt, "open-receipt", { key: record.receipt }),
    node("div", {}, badge(status.current ? "仍可使用" : "停止使用", status.current ? "good" : "bad"),
      node("div", { class: "muted" }, status.reason)),
    recordedFields(record)
  ]), "交接历史"));
  return section;
}

export function handoffView(model) {
  return node("div", { class: "stack" }, handoffEditor(model.handoffs), handoffHistory(model.handoffs));
}
