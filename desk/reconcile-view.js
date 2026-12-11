import { canonical } from "../contract/fields.js";
import {
  badge, bulletList, button, codeText, definitions, details, gridTable, message, node, panel
} from "./dom.js";

const artifactStates = {
  verified: ["索引吻合", "good"],
  discrepancy: ["索引有差异", "bad"],
  unreadable: ["读取失败", "bad"]
};

const witnessStates = {
  held: ["已隔离", "neutral"],
  reproduced: ["已复现", "good"],
  unverified: ["复现失败", "bad"]
};

function artifactRows(result) {
  const rows = result.artifacts.map(artifact => [
    codeText(artifact.id),
    badge(...artifactStates[artifact.state]),
    String(artifact.expectedPorts),
    artifact.actualPorts == null ? "—" : String(artifact.actualPorts),
    artifact.bytes + " B",
    artifact.issues.length ? issueDetails(artifact.issues) : "—"
  ]);
  for (const row of result.missing) {
    rows.push([
      codeText(row.id), badge("无编目产物", "bad"), String(row.issues.length),
      "—", "—", issueDetails(row.issues)
    ]);
  }
  return rows;
}

function issueDetails(issues) {
  const descriptions = issues.map(issue => {
    return issue.port ? issue.port + " · " + issue.message : issue.message;
  });
  return details("查看 " + issues.length + " 条", bulletList(descriptions));
}

function renderWitnesses(result) {
  const rows = result.witnesses.map(witness => [
    codeText(witness.id),
    badge(...witnessStates[witness.state]),
    witness.state === "reproduced" ? codeText(canonical(witness.output)) : witness.message
  ]);
  return gridTable(["出口", "见证复验", "返回或原因"], rows, "见证复验结果");
}

function reconciliationSummary(result) {
  const verified = result.artifacts.filter(row => row.state === "verified").length;
  const inspected = result.artifacts.filter(row => row.state !== "unreadable").length;
  const reproduced = result.witnesses.filter(row => row.state === "reproduced").length;
  return definitions([
    ["构建", result.build],
    ["成功读取", inspected + " / " + result.artifacts.length],
    ["索引吻合", verified + " 项"],
    ["记录缺失", result.missing.length + " 项"],
    ["复现出口", reproduced + " 项"]
  ]);
}

export function reconciliationView(model) {
  const section = panel("产物复验", "读取当前构建的所有已编目产物，检查索引对应关系并复现可批准出口的见证。");
  section.append(button("复验当前产物", "reconcile", { primary: true, id: "reconcile" }));
  const result = model.reconciliation;
  if (!result) {
    section.append(message("当前构建尚未手动复验。"));
    return section;
  }
  section.append(
    reconciliationSummary(result),
    node("h3", {}, "索引与产物"),
    gridTable(["产物", "复验状态", "索引出口数", "实际出口数", "预期大小", "问题"],
      artifactRows(result), "编目产物复验"),
    node("div", { class: "reproductions" },
      node("h3", {}, "操作见证"),
      renderWitnesses(result)
    )
  );
  return section;
}
