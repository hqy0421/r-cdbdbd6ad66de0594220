const text = { kind: "text" };
const integer = { kind: "integer" };
const flag = { kind: "flag" };

const record = members => ({
  kind: "record",
  members: Object.entries(members).map(([id, type]) => ({ id, type }))
});

const caption = { input: record({ title: "text" }), output: record({ caption: "text", valid: "flag" }) };
const layout = {
  input: record({ caption: "text", scale: "integer" }),
  output: record({ width: "integer", fits: "flag" })
};
const label = { input: text, output: text };
const count = { input: text, output: integer };
const toggle = { input: text, output: flag };

const hostRange = { min: "1.0.0", before: "2.0.0" };
const capabilities = [
  { id: "editor-caption", version: "1.2.0", label: "编辑标题", abi: caption },
  { id: "editor-layout", version: "1.1.0", label: "排版宽度", abi: layout },
  { id: "editor-text", version: "1.3.0", label: "统一文本", abi: label },
  { id: "editor-count", version: "1.0.0", label: "统计文字", abi: count }
];

const call = (id, port, capability, abi, sample, accept = hostRange) => ({
  id, port, capability, abi, sample, accept
});
const captionCall = call("prepare-caption", "caption", "editor-caption", caption, { title: "  冬季目录  " });

export const host = {
  capabilities,
  handoffs: [{
    id: "layout-editor", label: "标题与版宽", ticket: "layout-review",
    slots: [
      { id: "title", label: "清理后标题", call: "prepare-caption", member: "caption", shape: text },
      { id: "width", label: "显示宽度", call: "measure-layout", member: "width", shape: integer }
    ]
  }],
  tickets: [
    {
      id: "title-review", label: "标题确认", purpose: "制备待排版的标题记录",
      calls: [captionCall]
    },
    {
      id: "layout-review", label: "标题与排版确认", purpose: "制备标题并核对模板的固定宽度样例",
      quota: 1,
      calls: [
        captionCall,
        call("measure-layout", "layout", "editor-layout", layout, { caption: "冬季目录", scale: 3 })
      ]
    },
    {
      id: "print-label", label: "显示标签确认", purpose: "为固定栏位准备显示文本和字数",
      calls: [
        call("normalise-label", "label", "editor-text", label, "  winter archive  "),
        call("check-length", "letter-count", "editor-count", count, "冬季目录")
      ]
    },
    {
      id: "short-caption", label: "短标确认", purpose: "核对编辑部新短标能力",
      calls: [call("check-short", "short-label", "editor-text", label, "封面")]
    }
  ]
};

function port({ id, title, capability, abi, operation, input, output, ...options }) {
  const version = options.version ?? "1.0.0";
  const actualVersion = options.actualVersion ?? version;
  const actualAbi = options.actualAbi ?? abi;
  return {
    declaration: options.declare === false ? null : {
      id, label: title, capability, host: options.host ?? hostRange, version, abi
    },
    implementation: {
      id, version: actualVersion, abi: actualAbi, operation,
      ...(options.prefix ? { prefix: options.prefix } : {})
    },
    capability,
    visibility: options.visibility ?? "public",
    group: options.group ?? id,
    witness: options.witness === false ? null : {
      id, version: actualVersion, abi: actualAbi, input, output, label: title + " · 构建样例"
    }
  };
}

const stable = [
  port({
    id: "caption", title: "标题记录", capability: "editor-caption", abi: caption,
    operation: "caption", input: { title: "  秋季目录 " }, output: { caption: "秋季目录", valid: true }
  }),
  port({
    id: "layout", title: "计算排版宽度", capability: "editor-layout", abi: layout,
    operation: "layout", input: { caption: "秋季", scale: 2 }, output: { width: 4, fits: true }
  }),
  port({
    id: "letter-count", title: "显示字数", capability: "editor-count", abi: count,
    operation: "count", input: "秋季", output: 2
  })
];

export const builds = [
  {
    id: "editor-winter", label: "编辑插件 · 冬版", ports: [
      ...stable,
      port({
        id: "label", title: "清理显示标签", capability: "editor-text", abi: label,
        operation: "trim", input: "  秋季  ", output: "秋季", group: "label-tools"
      }),
      port({
        id: "private-note", title: "备注文本", capability: "editor-text", abi: label,
        operation: "trim", input: " 样例 ", output: "样例", declare: false,
        visibility: "internal", witness: false, group: "label-tools"
      }),
      port({
        id: "unused-preview", title: "预览文本", capability: "editor-text", abi: label,
        operation: "trim", input: " 样例 ", output: "样例", declare: false, witness: false, group: "label-tools"
      }),
      port({
        id: "new-count", title: "新统计出口", capability: "editor-count", abi: count,
        operation: "count", input: "样册", output: 2, version: "2.0.0", actualVersion: "1.5.0"
      }),
      port({
        id: "short-label", title: "编辑短标", capability: "editor-text", abi: label,
        operation: "decorate", prefix: "短标·", input: "封面", output: "短标·封面", witness: false
      }),
      port({
        id: "caption-ready", title: "标题准备状态", capability: "editor-caption", abi: toggle,
        operation: "trim", input: "样册", output: true, host: { min: "2.0.0", before: "3.0.0" }
      })
    ]
  },
  {
    id: "editor-spring", label: "编辑插件 · 春版", ports: [
      ...stable,
      port({
        id: "label", title: "大写显示标签", capability: "editor-text", abi: label,
        operation: "upper", input: "spring", output: "SPRING", version: "2.0.0"
      }),
      port({
        id: "short-label", title: "编辑短标", capability: "editor-text", abi: label,
        operation: "decorate", prefix: "短标·", input: "封面", output: "短标·封面"
      })
    ]
  }
];
