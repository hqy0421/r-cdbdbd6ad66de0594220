import {
  badge, bulletList, codeText, definitions, details, gridTable, message, node, panel
} from "./dom.js";

function changeStatus(row) {
  if (row.state === "opens") return badge("将可确认", "good");
  if (row.state === "closes") return badge("将被阻断", "bad");
  return badge("结果不变");
}

function callChange(effect) {
  const direction = effect.kind === "grant" ? "拟批准" : "拟撤出";
  const ready = effect.willBeReady ? "将满足调用条件"
    : effect.wasReady ? "将缺少调用条件" : "调用条件仍未满足";
  const remaining = effect.remaining.length ? " · " + effect.remaining.join("、") : "";
  return node("li", {}, codeText(effect.port), " · " + direction + " · " + ready + remaining);
}

function decisionEffects(row) {
  const list = node("ul", { class: "reasons" }, row.effects.map(callChange));
  if (row.after) return row.effects.length ? list : "—";
  if (!row.effects.length) return details("查看阻断原因", bulletList(row.reasons));
  return node("div", {}, list, details("查看全部阻断原因", bulletList(row.reasons)));
}

function projectedRows(preview) {
  return preview.rows.map(row => [
    row.label,
    row.before ? "可确认" : "阻断",
    row.after ? "可确认" : "阻断",
    changeStatus(row),
    decisionEffects(row)
  ]);
}

function changedScope(preview) {
  if (!preview.changes.length) return null;
  const scope = preview.changes.map(row => {
    return node("li", {}, codeText(row.id), " · " + (row.selected ? "拟批准" : "拟撤出"));
  });
  return details("查看草稿中的 " + preview.changes.length + " 个变化", node("ul", {}, scope));
}

function currentRevision(preview) {
  if (preview.revision === 0) return "无已保存版次";
  return "从账本版次 #" + preview.revision + " 开始编辑";
}

function previewSummary(preview) {
  const counts = preview.counts;
  return definitions([
    ["草稿起点", currentRevision(preview)],
    ["将由阻断变为可确认", counts.opens + " 张"],
    ["将由可确认变为阻断", counts.closes + " 张"],
    ["结果不变", counts.unchanged + " 张"]
  ]);
}

export function scopePreview(model) {
  const impact = model.previewScope();
  const section = panel("确认影响预览", "按当前勾选计算预检变化。保存批准后才改变实际确认。");
  section.id = "scope-preview";
  section.dataset.state = impact.state;
  if (impact.state === "stale") {
    section.append(message("批准草稿已过期，请先重新读取范围。", "warning"));
    return section;
  }
  if (!impact.rows.length) {
    section.append(message("宿主当前没有可预检的确认单。"));
    return section;
  }
  const scope = changedScope(impact);
  if (scope) section.append(scope);
  section.append(previewSummary(impact));
  section.append(gridTable(
    ["确认单", "现行批准", "当前草稿", "影响", "调用条件"],
    projectedRows(impact), "批准草稿对确认单的影响"
  ));
  return section;
}
