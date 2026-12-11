import { badge, codeText, definitions, gridTable, message, node, panel } from "./dom.js";

const states = {
  verified: "已核对",
  unavailable: "无法读取",
  "size-mismatch": "大小不符",
  "digest-mismatch": "摘要不符",
  "too-large": "超过上限",
  malformed: "资料无效"
};

function actualResource(entry) {
  return [
    String(entry.request),
    node("div", {}, node("strong", {}, entry.label), node("div", {}, codeText(entry.path))),
    badge(states[entry.status] ?? entry.status, entry.status === "verified" ? "good" : "bad"),
    entry.size + " B",
    entry.elapsedMs.toFixed(2) + " ms",
    entry.digest ? codeText(entry.digest) : "无"
  ];
}

function browserResources() {
  return performance.getEntriesByType("resource").filter(entry => {
    const url = new URL(entry.name);
    return url.origin === location.origin && url.pathname.includes("/data/");
  });
}

function networkRows() {
  return browserResources().map(entry => {
    const url = new URL(entry.name);
    return [
      codeText(url.pathname),
      entry.initiatorType,
      entry.startTime.toFixed(2) + " ms",
      entry.duration.toFixed(2) + " ms",
      entry.transferSize + " B",
      entry.decodedBodySize + " B"
    ];
  });
}

export function evidenceView(model) {
  const reads = model.evidence();
  const section = panel("资料读取凭据");
  const meta = definitions([
    ["已核对", String(reads.filter(entry => entry.status === "verified").length)],
    ["失败", String(reads.filter(entry => entry.status !== "verified").length)],
    ["已读资料体积", reads.reduce((total, entry) => total + entry.size, 0) + " B"]
  ]);
  section.append(meta);
  if (reads.length) {
    section.append(gridTable(["读取序号", "资料", "核验", "内容大小", "耗时", "实际 SHA-256"],
      reads.map(actualResource), "资料读取凭据"));
  }
  const network = panel("本页浏览器资源记录", "开始时间相对本页加载，读取记录可能命中浏览器缓存。");
  const rows = networkRows();
  network.append(rows.length
    ? gridTable(["资源", "发起方式", "开始", "耗时", "传输大小", "解码大小"], rows, "浏览器资源记录")
    : message("本页没有可用的资源时序。"));
  return node("div", { class: "stack" }, section, network);
}
