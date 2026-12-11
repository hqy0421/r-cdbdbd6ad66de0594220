import { ApprovalLedger } from "../approval/ledger.js";
import { EvidenceTransport } from "../evidence/transport.js";
import { Workspace } from "../evidence/workspace.js";
import { ArtifactLoader } from "../runtime/operation.js";
import { ConfirmationService } from "../runtime/confirm.js";
import { ConfirmationRegister } from "../runtime/register.js";
import { HandoffJournal } from "../runtime/handoff.js";
import { DeskModel } from "./model.js";
import { auditSummary, auditView, compareView } from "./audit-view.js";
import { confirmationView } from "./confirm-view.js";
import { historyView } from "./history-view.js";
import { evidenceView } from "./evidence-view.js";
import { reconciliationView } from "./reconcile-view.js";
import { handoffView } from "./handoff-view.js";
import {
  badge, button, labelledInput, message, node, notices, optionList, restoreFocus
} from "./dom.js";

const sections = [
  { id: "audit", label: "范围审计", render: auditView },
  { id: "confirm", label: "插件确认", render: confirmationView },
  { id: "compare", label: "构建比较", render: compareView },
  { id: "history", label: "确认与批准历史", render: historyView },
  { id: "handoff", label: "排版交接", render: handoffView },
  { id: "evidence", label: "读取证据", render: evidenceView },
  { id: "reconcile", label: "产物复验", render: reconciliationView }
];

function createDesk() {
  const transport = new EvidenceTransport();
  const workspace = new Workspace(transport);
  const ledger = new ApprovalLedger(window.localStorage);
  const loader = new ArtifactLoader(transport);
  const register = new ConfirmationRegister(window.localStorage);
  const service = new ConfirmationService(ledger, loader, register);
  const journal = new HandoffJournal(window.localStorage);
  return new DeskModel({ workspace, ledger, loader, register, service, journal });
}

function render(model, root) {
  const active = document.activeElement?.id;
  const expanded = [...root.querySelectorAll("[data-port-row] details[open]")]
    .map(item => item.closest("[data-port-row]").dataset.portRow);
  const current = sections.find(section => section.id === model.view);
  const links = sections.map(section => {
    const tab = button(section.label, "view", { id: "view-" + section.id, key: section.id });
    if (section.id === current.id) tab.setAttribute("aria-current", "page");
    return tab;
  });
  const workspace = node("div", { class: "work-area", "aria-busy": String(model.busy) },
    node("div", { class: "workspace-header" },
      node("div", {},
        node("h1", {}, model.report.label),
        node("p", { class: "muted" }, model.report.plugin + " / " + model.report.build)
      ),
      node("div", { class: "build-actions" },
        labelledInput("select", "build-select", "当前构建", { disabled: model.busy },
          optionList(model.buildChoices, model.report.build)),
        button("重读资料", "recheck", { id: "recheck", disabled: model.busy })
      )
    ),
    ...auditSummary(model.report, model.session),
    node("nav", { class: "tabs", "aria-label": "工作区" }, links),
    notices(model.notices),
    model.busy ? message("正在处理当前操作…") : null,
    node("div", { class: "view-content" }, current.render(model))
  );
  if (model.busy) {
    for (const input of workspace.querySelectorAll("input, button, select")) input.disabled = true;
  }
  root.replaceChildren(workspace);
  for (const card of root.querySelectorAll("[data-port-row]")) {
    if (expanded.includes(card.dataset.portRow)) card.querySelector("details").open = true;
  }
  restoreFocus(active);
}

function showStartupError(root, error) {
  root.replaceChildren(node("section", { class: "panel startup" },
    node("h1", {}, "工作台无法读取"),
    message(error.message, "bad"),
    node("a", { href: location.pathname }, "重新载入")
  ));
}

function bind(root, model) {
  const update = () => render(model, root);
  const withLock = operation => navigator.locks.request("module-surface:decisions", operation);

  function apply(change) {
    if (model.busy) return;
    model.clearNotice();
    try {
      change();
    } catch (error) {
      model.tell(error.message, "bad");
    }
    update();
  }

  async function run(operation) {
    if (model.busy) return;
    const activeId = document.activeElement?.id;
    model.clearNotice();
    model.busy = true;
    update();
    try {
      await operation();
    } catch (error) {
      model.tell(error.message, "bad");
    } finally {
      model.busy = false;
      update();
      restoreFocus(activeId);
    }
  }

  root.addEventListener("input", event => {
    if (event.target.id === "operator") model.operator = event.target.value;
    if (event.target.id === "reason") model.reason = event.target.value;
  });

  root.addEventListener("change", event => {
    const input = event.target;
    if (input.dataset.port) {
      apply(() => model.session.toggle(input.dataset.port, input.checked));
    }
    if (input.id === "build-select") {
      void run(() => model.selectBuild(input.value));
    }
    if (input.id === "port-filter") {
      apply(() => { model.filter = input.value; });
    }
    if (input.id === "ticket-select") {
      apply(() => {
        model.ticketId = input.value;
        model.result = null;
      });
    }
    if (input.id === "receipt-filter") {
      apply(() => {
        model.receiptFilter = input.value;
        model.receiptNumber = null;
      });
    }
    if (input.id === "handoff-template") {
      apply(() => model.handoffs.select(input.value));
    }
    if (input.id === "handoff-receipt") {
      apply(() => { model.handoffs.selectedReceipt = input.value ? Number(input.value) : null; });
    }
  });

  root.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.target;
    if (form.id === "scope-form") {
      void run(() => withLock(() => model.saveScope()));
    }
    if (form.id === "compare-form") {
      const selected = form.querySelector("#compare-build").value;
      void run(() => model.compare(selected));
    }
    if (form.id === "filter-form") {
      const value = form.querySelector("#port-query").value;
      apply(() => { model.query = value; });
    }
  });

  const actions = {
    view: key => { model.view = key; },
    "select-all": () => model.session.setAll(true),
    "clear-selection": () => model.session.setAll(false),
    "reset-selection": () => model.session.reset(),
    "reload-scope": () => model.reloadScope(),
    "open-receipt": key => {
      model.receiptFilter = "all";
      model.receiptNumber = Number(key);
      model.view = "history";
    }
  };

  root.addEventListener("click", event => {
    const selected = event.target.closest("[data-action]");
    if (!selected || selected.disabled) return;
    const { action, key } = selected.dataset;
    if (action === "confirm") {
      void run(() => withLock(() => model.confirm()));
    } else if (action === "recheck") {
      void run(() => model.recheck());
    } else if (action === "reconcile") {
      void run(() => model.reconcile());
    } else if (action === "issue-handoff") {
      void run(() => withLock(() => model.handoffs.issue()));
    } else if (Object.hasOwn(actions, action)) {
      apply(() => actions[action](key));
    }
  });

  window.addEventListener("storage", event => {
    const storageKeys = [model.ledger.storageKey, model.register.storageKey, model.handoffs.journal.storageKey];
    if (storageKeys.includes(event.key)) {
      if (!model.session.dirty && !model.busy && model.session.stale) model.reloadScope();
      update();
    }
  });
}

const root = document.querySelector("#desk");
try {
  const model = createDesk();
  await model.open();
  bind(root, model);
  render(model, root);
} catch (error) {
  showStartupError(root, error);
}
