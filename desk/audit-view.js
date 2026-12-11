import { describeSignature } from "../contract/abi.js";
import { printInterval } from "../contract/version.js";
import { describeWitness } from "../evidence/index.js";
import { scopePreview } from "./scope-preview.js";
import {
  badge, bulletList, button, codeText, definitions, details, gridTable,
  labelledInput, message, node, optionList, panel
} from "./dom.js";

const filters = [
  { id: "all", label: "全部出口" },
  { id: "eligible", label: "可批准" },
  { id: "held", label: "已隔离" },
  { id: "approved", label: "当前批准" }
];

const groups = {
  declaration: "声明",
  host: "宿主",
  artifact: "产物",
  witness: "见证",
  build: "构建"
};

function countTile(title, count, kind) {
  return node("div", { class: "metric " + kind },
    node("span", {}, title), node("strong", {}, String(count))
  );
}

export function auditSummary(report, session) {
  const section = node("section", { class: "metrics", "aria-label": "当前构建出口统计" });
  const { counts } = report;
  section.append(
    countTile("公开声明", counts.declared, ""),
    countTile("实际公开", counts.public, ""),
    countTile("可批准", counts.eligible, "good"),
    countTile("已隔离", counts.held, "bad"),
    countTile("当前批准", session.original.size, "accent")
  );
  const breakdown = Object.entries(report.findings).map(([group, count]) => {
    return badge((groups[group] ?? group) + " " + count, "bad");
  });
  const legend = node("div", { class: "chips" }, breakdown);
  const metadata = node("div", { class: "audit-meta" },
    node("span", {}, "内部接口 " + counts.internal + " 项"),
    legend
  );
  return [section, metadata];
}

function describePort(row) {
  const declaration = row.declaration;
  const actual = row.actual;
  const facts = definitions([
    ["声明", declaration ? declaration.capability + " · " + declaration.version.text : "无"],
    ["声明 ABI", declaration ? describeSignature(declaration.abi) : null],
    ["宿主版本范围", declaration ? printInterval(declaration.host) : null],
    ["实际出口", actual ? actual.capability + " · " + actual.version.text + " · " + actual.visibility : "缺少"],
    ["实际 ABI", actual ? describeSignature(actual.abi) : null],
    ["实际产物", row.artifact ? row.artifact.id + " · " + row.artifact.size + " 字节" : null],
    ["产物 SHA-256", row.artifact ? codeText(row.artifact.digest) : null],
    ["见证", describeWitness(row.witness)]
  ]);
  const issues = row.issues.map(issue => (groups[issue.group] ?? issue.group) + " · " + issue.text);
  return details("证据与契约", node("div", { class: "port-facts" },
    facts, issues.length ? bulletList(issues) : null
  ));
}

function portCard(row, session) {
  const checkbox = node("input", {
    type: "checkbox",
    id: "approve-" + row.id,
    "data-port": row.id,
    disabled: !row.eligible || session.stale,
    checked: session.selection.has(row.id)
  });
  const approved = session.original.has(row.id);
  const selected = session.selection.has(row.id);
  const flags = [
    badge(row.eligible ? "可批准" : "隔离", row.eligible ? "good" : "bad")
  ];
  if (approved) flags.push(badge("当前批准", "accent"));
  if (selected !== approved) flags.push(badge(selected ? "待批准" : "待撤出", "warning"));
  const heading = node("div", { class: "port-title" },
    node("h3", {}, row.label), codeText(row.id)
  );
  return node("article", { class: "port-card", "data-port-row": row.id },
    node("div", { class: "port-heading" },
      heading, node("div", { class: "chips" }, flags)
    ),
    describePort(row),
    node("label", { class: "selection", for: checkbox.id }, checkbox, "纳入批准范围")
  );
}

function approvalEditor(model) {
  const session = model.session;
  const stats = session.summary();
  const section = panel("批准范围", "保存后会整体替换该构建现行的出口批准。");
  if (stats.stale) {
    section.append(
      message("批准记录已更新，当前表单的选择已过期。", "warning"),
      button("重新读取范围", "reload-scope", { id: "reload-scope" })
    );
  }
  const current = session.last ? "当前 #" + session.last.revision : "尚无批准记录";
  section.append(definitions([
    ["现行版次", current],
    ["待保存范围", stats.count + " 项"],
    ["审批变动", "新增 " + stats.granted + " / 撤出 " + stats.withdrawn]
  ]));
  section.append(node("div", { class: "actions" },
    button("选中可批准项", "select-all", { id: "select-all", disabled: stats.stale }),
    button("清空选择", "clear-selection", { id: "clear-selection", disabled: stats.stale }),
    button("还原", "reset-selection", { id: "reset-selection", disabled: !stats.dirty })
  ));
  const form = node("form", { id: "scope-form" },
    labelledInput("input", "operator", "复核人", {
      value: model.operator, required: "", maxlength: 160, autocomplete: "off", disabled: stats.stale
    }),
    labelledInput("input", "reason", "批准理由", {
      value: model.reason, required: "", maxlength: 300, autocomplete: "off", disabled: stats.stale
    }),
    button("保存批准范围", null, {
      id: "save-scope", primary: true, type: "submit",
      disabled: stats.stale || (!stats.dirty && session.last !== null)
    })
  );
  section.append(form);
  return section;
}

export function auditView(model) {
  const section = panel("公开出口");
  const controls = node("form", { id: "filter-form", class: "filter-form" },
    labelledInput("select", "port-filter", "批准状态", {}, optionList(filters, model.filter)),
    labelledInput("input", "port-query", "搜索名称或能力", {
      value: model.query, type: "search", maxlength: 64
    }),
    button("筛选", null, { type: "submit", id: "filter-ports" })
  );
  const rows = model.visiblePorts();
  section.append(
    controls,
    node("p", { class: "muted", id: "port-count" }, "显示 " + rows.length + " / " + model.report.rows.length + " 项"),
    node("div", { class: "port-list" }, rows.map(row => portCard(row, model.session)))
  );
  if (!rows.length) section.append(message("当前条件下没有出口。"));
  return node("div", { class: "stack" },
    node("div", { class: "columns" }, section, approvalEditor(model)),
    scopePreview(model)
  );
}

const changeNames = {
  added: "新增",
  removed: "移除",
  changed: "变化",
  same: "相同"
};

function comparisonRow(row) {
  const versionAndEligibility = port => {
    if (!port) return "无";
    return (port.declaration?.version.text ?? "未声明") + " · " + (port.eligible ? "可批准" : "隔离");
  };
  return [
    codeText(row.id),
    badge(changeNames[row.kind], row.kind === "same" ? "neutral" : "warning"),
    versionAndEligibility(row.before),
    versionAndEligibility(row.after),
    row.changes.join("、") || "—"
  ];
}

export function compareView(model) {
  const section = panel("构建比较", "各构建使用自己的声明、产物与见证，各自计算可批准范围。");
  const entries = model.buildChoices.filter(entry => entry.id !== model.report.build);
  if (!entries.length) {
    section.append(message("当前目录只有一份构建。"));
    return section;
  }
  section.append(node("form", { id: "compare-form", class: "filter-form" },
    labelledInput("select", "compare-build", "对照构建", {}, optionList(entries, model.baselineId)),
    button("比较出口", null, { id: "compare-submit", primary: true, type: "submit" })
  ));
  if (model.baseline) {
    const { previous, rows } = model.baseline;
    section.append(gridTable([
      "出口", "变化", previous.label, model.report.label, "差异项"
    ], rows.map(comparisonRow), "出口构建差异"));
  }
  return section;
}
