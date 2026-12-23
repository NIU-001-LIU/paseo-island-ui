import type { UsageReportEntry } from "@getpaseo/protocol/messages";
import type { PluginTheme } from "@getpaseo/plugin";
import type { QueryCache } from "@tanstack/react-query";

type UsagePin = { sourceId: string } & ({ windowId: string } | { balanceId: string });
export type UsagePreferences = {
  serverId?: string | null;
  cardVisibility?: Record<string, boolean>;
  cardOrder?: string[];
  pins?: UsagePin[] | null;
  pinned?: UsagePin[];
};

// ========== 1. Read the same host reports as Paseo's Usage dialog ==========
// The plugin has its own query client. Paseo 0.22 exposes host reports only on
// the app provider above the Usage button. Leave the native row if it changes.
function usageCache(button: HTMLElement): QueryCache | undefined {
  type Parent = { return?: Parent; memoizedProps?: { value?: { getQueryCache?: () => QueryCache } } };
  const key = Object.keys(button).find((k) => k.startsWith("__reactFiber$"));
  if (!key) return;
  let parent = Reflect.get(button, key) as Parent | undefined;
  while (parent) {
    const provider = parent.memoizedProps?.value;
    if (typeof provider?.getQueryCache === "function") return provider.getQueryCache();
    parent = parent.return;
  }
}

function reportsForSidebar(cache: QueryCache, prefs: UsagePreferences) {
  const active = cache.findAll({ queryKey: ["usage"], type: "active" })
    .filter(({ queryKey }) => queryKey[2] === "reports");
  const query = active.length === 1 ? active[0] : active.find(({ queryKey }) => queryKey[1] === prefs.serverId);
  const reports = query?.state.data as UsageReportEntry[] | undefined;
  if (!Array.isArray(reports)) return [];
  const order = new Map(prefs.cardOrder?.map((id, index) => [id, index]));
  return reports.filter((entry) => entry?.report && entry.sourceLabel &&
    (prefs.cardVisibility?.[entry.id] ?? entry.defaultEnabled !== false))
    .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size));
}

// ========== 2. One remaining-quota ring per account ==========
type Reading = { label: string; value: string; pct?: number; reset?: string | null; tone?: string; windowId?: string; balanceId?: string };

function usageRows(entry: UsageReportEntry, pins: UsagePin[] | null, zh: boolean) {
  const report = entry.report.status === "available" ? entry.report : entry.lastSuccessful?.report;
  const rows: Reading[] = [];
  function add(row: Reading, percent?: number) {
    if (percent != null && Number.isFinite(percent)) {
      const pct = Math.max(0, Math.min(100, percent));
      row.pct = pct;
      row.value = zh ? `剩余 ${Math.round(pct)}%` : `${Math.round(pct)}% left`;
    }
    rows.push(row);
  }
  for (const { id, label, remainingPct, usedPct, resetsAt, tone } of report?.windows ?? []) {
    add({ windowId: id, label, value: "—", reset: resetsAt, tone }, remainingPct ?? (usedPct != null ? 100 - usedPct : undefined));
  }
  for (const { id, label, limit, used, remaining, unit, resetsAt, tone } of report?.balances ?? []) {
    let value = "—";
    if (remaining != null) value = `${zh ? "剩余" : "Remaining"} ${remaining} ${unit}`;
    else if (used != null) value = `${zh ? "已使用" : "Used"} ${used} ${unit}`;
    const left = remaining ?? (limit != null && used != null ? limit - used : null);
    add({ balanceId: id, label, value, reset: resetsAt, tone }, limit && limit > 0 && left != null ? left / limit * 100 : undefined);
  }
  // The first pin leads the card and drives the ring. Keep every other quota visible.
  for (const pin of pins ?? []) {
    if (pin.sourceId !== entry.sourceId) continue;
    const index = rows.findIndex(row => "windowId" in pin ? row.windowId === pin.windowId : row.balanceId === pin.balanceId);
    if (index < 0) continue;
    if (index > 0) rows.unshift(...rows.splice(index, 1));
    break;
  }
  if (!rows.length) rows.push({ label: zh ? "暂无剩余比例" : "Remaining percentage unavailable", value: "" });
  if (report && entry.report.status !== "available") {
    rows.push({ label: zh ? "上次成功更新的数据" : "Last successful reading", value: "" });
  }
  return rows;
}

function updateButton(button: HTMLButtonElement, entry: UsageReportEntry, rows: Reading[], hover: ReturnType<typeof usageHover>) {
  const name = [entry.sourceLabel, entry.account?.label].filter(Boolean).join(" · ");
  const pct = rows[0]?.pct;
  if (pct != null) {
    button.style.setProperty("--remaining", `${pct}%`);
    button.dataset.remaining = String(pct);
  } else {
    button.style.removeProperty("--remaining");
    delete button.dataset.remaining;
  }
  button.setAttribute("aria-label", [name, ...rows.map(row => `${row.label} ${row.value}`)].join(", "));
  button.dataset.name = name;
  button.onpointerenter = (event) => { if (event.pointerType !== "touch") hover.show(button, rows); };
  button.onpointerleave = hover.leave;
  button.onfocus = () => { if (button.matches(":focus-visible")) hover.show(button, rows); };
  if (button.firstElementChild) {
    if (hover.active() === button) hover.show(button, rows);
    return;
  }
  button.type = "button";
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = Array.from(entry.sourceLabel)[0].toUpperCase();
  if (entry.icon) {
    // Load the provider artwork as an image, never inject provider markup.
    const image = document.createElement("img");
    image.alt = "";
    image.onload = () => {
      icon.textContent = "";
      icon.style.maskImage = `url("${image.src}")`;
    };
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(entry.icon);
  }
  button.append(icon);
}

// ========== 3. Match the composer context meter's hover card ==========
let theme: PluginTheme | undefined;
export function setUsageTheme(next: PluginTheme) {
  theme = next;
}

function usageHover(group: HTMLElement, zh: boolean) {
  const card = document.createElement("div");
  card.className = "island-usage-card";
  card.setAttribute("role", "tooltip");
  card.popover = "manual";
  let timer = 0;
  let active: HTMLButtonElement | undefined;
  const hide = () => {
    clearTimeout(timer);
    active = undefined;
    card.remove();
    document.removeEventListener("keydown", escape, true);
  };
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") hide();
  }
  const leave = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!active?.matches(":hover") && !card.matches(":hover")) hide();
    }, 160);
  };
  card.onpointerenter = () => clearTimeout(timer);
  card.onpointerleave = leave;
  group.addEventListener("focusout", leave);
  group.addEventListener("pointerdown", hide);
  group.addEventListener("scroll", hide);

  function show(button: HTMLButtonElement, rows: Reading[]) {
    clearTimeout(timer);
    active = button;
    const dark = document.documentElement.dataset.islandPaseoStandaloneTheme === "dark";
    if (theme) {
      const { colors, fontSize } = theme;
      card.style.backgroundColor = dark ? colors.surface2 : colors.surface0;
      card.style.borderColor = colors.border;
      card.style.color = colors.foreground;
      card.style.setProperty("--muted", colors.foregroundMuted);
      card.style.setProperty("--base", `${fontSize?.base ?? 14}px`);
      card.style.setProperty("--small", `${fontSize?.sm ?? 12}px`);
    }
    const header = document.createElement("div");
    header.append(button.firstElementChild!.cloneNode(true), button.dataset.name ?? "");
    card.replaceChildren(header);
    for (const { label, value, pct, reset, tone } of rows) {
      const row = document.createElement("section");
      const name = document.createElement("div");
      const amount = document.createElement("span");
      amount.textContent = value;
      name.append(label, amount);
      row.append(name);
      if (pct != null) {
        const meter = document.createElement("div");
        const colors = theme?.colors;
        const level = tone ?? (pct < 10 ? "danger" : pct <= 30 ? "warning" : "default");
        const fill = level === "danger" ? colors?.statusDanger : level === "warning" ? colors?.statusWarning : colors?.statusSuccess;
        meter.className = "island-usage-meter";
        meter.style.setProperty("--fill", fill ?? "var(--island-paseo-accent)");
        meter.style.setProperty("--pct", `${pct}%`);
        row.append(meter);
      }
      if (reset && Number.isFinite(Date.parse(reset))) {
        const text = document.createElement("small");
        const date = new Date(reset).toLocaleString(zh ? "zh-CN" : "en", {
          month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
        });
        text.textContent = zh ? `${date} 重置` : `Resets ${date}`;
        row.append(text);
      }
      card.append(row);
    }
    // The top layer escapes the scrollable rail without changing its geometry.
    if (!card.isConnected) {
      document.body.append(card);
      card.showPopover();
    }
    const rect = button.getBoundingClientRect();
    card.style.setProperty("--anchor-right", `${rect.right}px`);
    card.style.setProperty("--anchor-top", `${rect.top}px`);
    card.style.setProperty("--anchor-height", `${rect.height}px`);
    card.style.top = `${Math.max(8, Math.min(rect.top + rect.height / 2 - card.offsetHeight / 2, innerHeight - card.offsetHeight - 8))}px`;
    document.addEventListener("keydown", escape, true);
  }
  return { show, hide, leave, active: () => active };
}

// ========== 4. Keep the native controls and native modal ==========
export function bindUsage(trigger: HTMLElement, settings: HTMLElement, zh: boolean) {
  const cache = usageCache(trigger);
  if (!cache) return;
  const slot = trigger.parentElement;
  const row = slot?.parentElement;
  const group = document.createElement("div");
  group.className = "island-usage";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", zh ? "订阅剩余量" : "Remaining usage");
  const hover = usageHover(group, zh);
  group.addEventListener("click", (event) => {
    hover.hide();
    if (event.target instanceof Element && event.target.closest("button")) trigger.click();
  });
  let prefs: UsagePreferences = {};
  let frame = 0;
  let previous: UsageReportEntry[] = [];
  let pins: UsagePin[] | null = null;
  const buttons = new Map<string, HTMLButtonElement>();
  const render = () => {
    frame = 0;
    const reports = reportsForSidebar(cache, prefs);
    const nextPins = prefs.pins === undefined ? (prefs.pinned?.length ? prefs.pinned : null) : prefs.pins;
    if (pins === nextPins && reports.length === previous.length && reports.every((entry, i) => entry === previous[i])) return;
    pins = nextPins;
    previous = reports;
    // Retain the hovered button across background refreshes.
    const stale = new Set(buttons.keys());
    let index = 0;
    for (const entry of reports) {
      const rows = usageRows(entry, pins, zh);
      const button = buttons.get(entry.id) ?? document.createElement("button");
      updateButton(button, entry, rows, hover);
      buttons.set(entry.id, button);
      stale.delete(entry.id);
      const current = group.children.item(index++);
      if (current !== button) group.insertBefore(button, current);
    }
    for (const id of stale) {
      const button = buttons.get(id);
      if (button === hover.active()) hover.hide();
      button?.remove();
      buttons.delete(id);
    }
    if (!buttons.size) group.remove();
    else if (!group.isConnected) settings.before(group);
    slot?.toggleAttribute("data-island-usage-slot", group.isConnected);
    row?.toggleAttribute("data-island-usage-only", group.isConnected && row.childElementCount === 1);
  };
  const unsubscribe = cache.subscribe(({ query, type }) => {
    if (frame || query.queryKey[0] !== "usage" || query.queryKey[2] !== "reports") return;
    if (type === "updated" || type === "observerAdded" || type === "observerRemoved" || type === "removed") {
      frame = requestAnimationFrame(render);
    }
  });
  return {
    trigger, settings,
    update(next: UsagePreferences) {
      prefs = next;
      if (!frame) render();
    },
    stop() {
      hover.hide();
      unsubscribe();
      cancelAnimationFrame(frame);
      group.remove();
      slot?.removeAttribute("data-island-usage-slot");
      row?.removeAttribute("data-island-usage-only");
    },
  };
}
