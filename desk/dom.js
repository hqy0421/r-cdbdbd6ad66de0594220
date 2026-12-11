export function node(tag, attributes = {}, ...content) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value == null || value === false) continue;
    if (key === "class") {
      element.className = value;
    } else if (key === "checked" || key === "disabled" || key === "hidden" || key === "selected") {
      element[key] = value;
    } else {
      element.setAttribute(key, value);
    }
  }
  for (const child of content.flat()) {
    if (child !== null && child !== undefined) element.append(child);
  }
  return element;
}

export function panel(title, description = null) {
  const header = node("header", { class: "panel-heading" }, node("h2", {}, title));
  if (description) header.append(node("p", {}, description));
  return node("section", { class: "panel" }, header);
}

export function badge(text, state = "neutral") {
  return node("span", { class: "badge " + state }, text);
}

export function message(text, kind = "neutral") {
  return node("p", { class: "message " + kind }, text);
}

export function button(label, action, options = {}) {
  return node("button", {
    type: options.type ?? "button",
    id: options.id,
    "data-action": action,
    "data-key": options.key,
    class: options.primary ? "primary" : null,
    disabled: options.disabled
  }, label);
}

export function labelledInput(tag, id, label, attributes = {}, options = []) {
  const input = node(tag, { id, ...attributes }, options);
  return node("label", { for: id, class: "field" },
    node("span", {}, label),
    input
  );
}

export function optionList(entries, selected) {
  return entries.map(entry => node("option", {
    value: entry.id,
    selected: entry.id === selected
  }, entry.label));
}

export function details(label, content, open = false) {
  return node("details", { open: open ? "" : null },
    node("summary", {}, label), content
  );
}

export function definitions(rows) {
  const list = node("dl", { class: "definitions" });
  for (const [name, value] of rows) {
    if (value == null) continue;
    list.append(node("dt", {}, name), node("dd", {}, value));
  }
  return list;
}

export function bulletList(lines) {
  return node("ul", { class: "reasons" }, lines.map(text => node("li", {}, text)));
}

export function codeText(value) {
  return node("code", {}, value);
}

export function displayTime(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return at;
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
  }).format(date);
}

export function gridTable(headers, rows, label) {
  const head = node("thead", {}, node("tr", {},
    headers.map(title => node("th", { scope: "col" }, title))
  ));
  const body = node("tbody");
  for (const values of rows) {
    body.append(node("tr", {}, values.map(value => node("td", {}, value))));
  }
  return node("div", { class: "table-wrap" },
    node("table", { "aria-label": label }, head, body)
  );
}

export function notices(messages) {
  const box = node("div", { class: "notices", id: "notices", "aria-live": "polite" });
  for (const { text, kind } of messages) {
    box.append(message(text, kind));
  }
  return box;
}

export function restoreFocus(previousId) {
  if (!previousId) return;
  const active = document.getElementById(previousId);
  if (active && !active.disabled) active.focus({ preventScroll: true });
}
