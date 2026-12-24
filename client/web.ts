/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import type {
  PluginClientContext, PluginComposer,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { translator, type Translate } from "./i18n";
import { styles } from "./styles";
import { bindUsage, type UsagePreferences } from "./usage";
import { bindNavigation } from "./navigation";
import { groupAgents, loadAgents, subscribeSenders, type Agent, type AgentClient } from "../shared/agents";
import { agentPath, agentReference, quoteReference, sourceId } from "../shared/references";
import { deletionRange, moveMentions, removeCards, restoreMentions, type Mention } from "./mentions";

type Mode = "light" | "dark";
type Colors = Record<"frame" | "sidebar" | "chat" | "right", string>;
export type Palettes = Record<Mode, Colors>;
export const defaults: Palettes = {
  light: { frame: "#f7f7f8", sidebar: "#ffffff", chat: "#ffffff", right: "#ffffff" },
  dark: { frame: "#191919", sidebar: "#292929", chat: "#2d2d2d", right: "#303030" },
};
export const validHex = (value: unknown): value is string =>
  typeof value === "string" && /^#[\da-f]{6}$/iu.test(value);
const paletteKey = "island-paseo:palettes";
const modes = ["light", "dark"] as const;
const surfaceKeys = ["frame", "sidebar", "chat", "right"] as const;
const accent = { light: "#426691", dark: "#9db7db" };
const editorSelector = "textarea[data-composer-input]";
const rootSelector = '[data-testid="message-input-root"]';

// ========== 1. Desktop appearance ==========
export function isDesktop() {
  return typeof window !== "undefined" && "paseoDesktop" in window;
}

function appPreferences(): { uiBaseFontSize?: number; theme?: string; pluginThemeId?: string; sendShortcut?: string; usage?: UsagePreferences } {
  try {
    return JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function readPalettes(): Palettes {
  const result = structuredClone(defaults);
  try {
    const stored = JSON.parse(localStorage.getItem(paletteKey) ?? "{}");
    for (const mode of modes) for (const key of surfaceKeys) {
      if (validHex(stored?.[mode]?.[key])) result[mode][key] = stored[mode][key].toLowerCase();
    }
  } catch {
    // Invalid or unavailable local settings fall back to the original palette.
  }
  return result;
}

export function savePalettes(palettes: Palettes) {
  localStorage.setItem(paletteKey, JSON.stringify(palettes));
  window.dispatchEvent(new Event(paletteKey));
}

const layoutAttr = "data-island-layout";
const layoutShell = '[data-testid="wide-shell"]';
const layoutWorkspace = '[data-testid="workspace-pane-main"]';
const layoutExplorer = '[data-testid="workspace-explorer-sidebar"]';
const layoutAnchors = [
  "desktop-window-controls", "sidebar-search", "sidebar-global-new-workspace", "settings-detail-scroll-body",
  "left-sidebar-resize-handle", "workspace-explorer-sidebar", "workspace-pane-main", "composer-dock-header",
  "sidebar-usage", "sidebar-settings", "settings-sidebar", "menu-button",
  "schedules-list", "schedules-empty", "schedules-retry",
  "workspace-tabs-row", "agent-chat-scroll", "file-drop-backdrop",
].map((id) => `[data-testid="${id}"]`).concat(editorSelector).join(",");
const layoutSlots = `${layoutShell}, ${layoutWorkspace}, ${layoutExplorer}, ${rootSelector}`;

function watchIslandLayout(t: Translate, locale: string) {
  let tags = new Map<Element, string>();
  let frame = 0;
  let usage: ReturnType<typeof bindUsage>;
  let navigation: ReturnType<typeof bindNavigation> | undefined;
  let settingsList: HTMLElement | undefined;
  const settingsVisibility = new ResizeObserver(() => {
    if (!frame) frame = requestAnimationFrame(refresh);
  });
  let preferences: UsagePreferences = {};

  function refresh() {
    frame = 0;
    const next = new Map<Element, string>();
    let trigger: HTMLElement | undefined;
    let settings: HTMLElement | undefined;
    let settingsPanel: HTMLElement | undefined;
    let schedulesPage = false;
    let collapsed = false;
    const mark = (el: Element | null | undefined, name: string) => {
      if (el) next.set(el, next.has(el) ? `${next.get(el)} ${name}` : name);
    };
    const markChatLayer = (el: Element | null | undefined) => {
      const ws = el?.closest(layoutWorkspace);
      if (el && ws && ws.lastElementChild !== el && ws.lastElementChild?.contains(el)) {
        mark(el, "panel-fill");
      }
    };
    for (const anchor of document.querySelectorAll<HTMLElement>(`${layoutShell} :is(${layoutAnchors})`)) {
      const parent = anchor.parentElement;
      const grandparent = parent?.parentElement;
      switch (anchor.getAttribute("data-testid")) {
        case "desktop-window-controls":
          mark(grandparent, "caption");
          break;
        case "sidebar-search":
          mark(parent, "search-slot");
          break;
        case "settings-detail-scroll-body":
          mark(parent, "settings-scroll");
          break;
        case "left-sidebar-resize-handle":
          mark(grandparent, "sidebar");
          break;
        case "sidebar-usage":
          trigger = anchor;
          break;
        case "sidebar-settings":
          if (anchor.parentElement?.dataset.testid === "sidebar-footer-bottom-line") settings = anchor;
          break;
        case "settings-sidebar":
          if (!settingsPanel || anchor.getClientRects().length) settingsPanel = anchor;
          break;
        case "menu-button":
          mark(parent, "menu-row");
          collapsed ||= anchor.getAttribute("aria-expanded") === "false" && Boolean(anchor.getClientRects().length);
          break;
        case "workspace-explorer-sidebar":
          mark(anchor, "explorer");
          break;
        case "workspace-pane-main":
          // Narrow chat panes replace the desktop header when the explorer opens.
          mark(anchor, "workspace");
          mark(anchor.lastElementChild, "chat");
          break;
        case "composer-dock-header":
          if (parent?.matches(layoutWorkspace)) mark(anchor, "toolbar");
          break;
        case "schedules-list":
        case "schedules-empty":
        case "schedules-retry": {
          // The schedule screen has no test ID. Only the outer body sits beside its header.
          const header = grandparent?.querySelector(':scope > [data-testid="composer-dock-header"]');
          if (header) {
            mark(grandparent, "workspace");
            mark(header, "toolbar");
            schedulesPage ||= Boolean(header.getClientRects().length);
          }
          break;
        }
        case "workspace-tabs-row":
          if (anchor.closest(layoutExplorer)) {
            mark(anchor, "panel-fill");
            mark(grandparent, "panel-fill");
          }
          if (anchor.closest(`${layoutShell} ${layoutWorkspace}`)) mark(anchor, "toolbar");
          break;
        case "agent-chat-scroll":
          markChatLayer(grandparent);
          break;
        case "file-drop-backdrop":
          markChatLayer(parent);
          markChatLayer(grandparent?.parentElement);
          break;
        default: {
          if (!anchor.matches(editorSelector)) break;
          const input = anchor.closest(`${layoutShell} ${rootSelector}`);
          const inner = input?.firstElementChild?.firstElementChild;
          mark([...(inner?.children ?? [])].find((child) => child.matches("div") && child.contains(anchor)), "composer-field");
        }
      }
    }
    const rail = settings?.parentElement;
    if (settingsPanel !== settingsList) {
      settingsVisibility.disconnect();
      settingsList = settingsPanel;
      if (settingsList) settingsVisibility.observe(settingsList);
    }
    const settingsPage = Boolean(settingsList?.getClientRects().length);
    if (!settingsPage) mark(rail, schedulesPage ? "in-schedules" : "in-workspace");
    const sidebar = rail?.closest<HTMLElement>('[data-testid="sidebar-footer"]')?.parentElement;
    if (sidebar?.firstElementChild?.querySelector('[data-testid="sidebar-global-new-workspace"]')) {
      mark(sidebar.firstElementChild, "new-workspace-row");
    }
    const slot = sidebar?.closest('[data-testid="leading-region-slot"]');
    if (navigation?.rail !== rail) {
      navigation?.stop();
      navigation = rail && sidebar ? bindNavigation(rail, sidebar, t) : undefined;
    }
    if (slot && sidebar && !next.has(sidebar) && (settingsPage || collapsed)) {
      mark(slot, settingsPage ? "rail-slot in-settings" : "rail-slot collapsed");
      for (let el = sidebar.parentElement; el && el !== slot; el = el.parentElement) mark(el, "rail-path");
      mark(sidebar, "sidebar");
    }
    for (const el of tags.keys()) if (!next.has(el)) el.removeAttribute(layoutAttr);
    for (const [el, name] of next) if (el.getAttribute(layoutAttr) !== name) el.setAttribute(layoutAttr, name);
    tags = next;
    navigation?.resume();
    if (usage?.trigger !== trigger || usage?.settings !== settings) {
      usage?.stop();
      usage = trigger && settings && trigger.closest('[data-testid="sidebar-footer"]')?.contains(settings)
        ? bindUsage(trigger, settings, t, locale) : undefined;
      usage?.update(preferences);
    }
  }

  const observer = new MutationObserver((changes) => {
    if (frame) return;
    const changed = changes.some(({ target, addedNodes, removedNodes }) => {
      if (!(target instanceof Element)) return false;
      // Ignore high-frequency transcript streaming inside agent-chat-scroll.
      if (target.closest('[data-testid="agent-chat-scroll"]')) return false;
      if (target.matches(layoutSlots)) return true;
      for (const node of [...addedNodes, ...removedNodes]) {
        if (node instanceof Element && (node.matches(layoutAnchors) || node.querySelector(layoutAnchors))) return true;
      }
      return false;
    });
    if (changed) frame = requestAnimationFrame(refresh);
  });
  refresh();
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    update(next: UsagePreferences) {
      preferences = next;
      usage?.update(next);
    },
    stop() {
      settingsVisibility.disconnect();
      navigation?.stop();
      usage?.stop();
      observer.disconnect();
      cancelAnimationFrame(frame);
      for (const el of tags.keys()) el.removeAttribute(layoutAttr);
    },
  };
}

export function installAppearance(client: PluginClientContext, refreshSettings: () => void) {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const t = translator(client);
  const names = ["auto", ...modes] as const;
  const registered = new Map<string, { key: string; remove: () => unknown }>();
  const sheet = document.createElement("style");
  sheet.textContent = styles;
  document.head.append(sheet);
  let palettes = readPalettes();
  let lastStyle = "";
  let lastLanguage = "";
  let layout: ReturnType<typeof watchIslandLayout> | undefined;
  const autoMode = (): Mode => media.matches ? "dark" : "light";

  function register() {
    if (lastLanguage !== client.i18n.locale) {
      lastLanguage = client.i18n.locale;
      layout?.stop();
      layout = undefined;
    }
    for (const id of names) {
      const mode = id === "auto" ? autoMode() : id;
      const { frame } = palettes[mode];
      const light = mode === "light";
      const name = [t("theme"), t(id)].join(" · ");
      const key = JSON.stringify([mode, name, frame]);
      if (registered.get(id)?.key === key) continue;
      registered.get(id)?.remove();
      const remove = client.addTheme({
        id, name, appearance: mode,
        colors: {
          background: frame, sidebar: frame, raised: frame, control: light ? "#ffffff" : "#3d3d3d",
          foreground: light ? "#242424" : "#ededed", mutedForeground: light ? "#5b5b5b" : "#b5b5b5",
          accent: accent[mode], ring: accent[mode], border: light ? "#d9d9d9" : "#424242",
        },
      });
      registered.set(id, { key, remove });
    }
    paint();
  }

  function paint() {
    refreshSettings();
    const prefs = appPreferences();
    const installedTheme = prefs.pluginThemeId?.match(/(?:^|[:/])island-paseo\/theme\/(auto|light|dark)$/u)?.[1];
    const mode = installedTheme === "auto" ? autoMode() : installedTheme;
    const active = prefs.theme === "plugin" && (mode === "light" || mode === "dark");
    const colors = active ? palettes[mode] : null;
    const base = prefs.uiBaseFontSize ?? 14;
    const key = JSON.stringify([mode, colors, prefs.usage, base, lastLanguage]);
    if (key === lastStyle) return;
    lastStyle = key;
    root.style.setProperty("--island-ui-size", base + "px");
    root.style.setProperty("--island-ui-small", Math.round(base * 12 / 14) + "px");
    if (!active || !colors) {
      layout?.stop();
      layout = undefined;
      root.removeAttribute("data-island-paseo-standalone-theme");
      return;
    }
    root.setAttribute("data-island-paseo-standalone-theme", mode);
    layout ??= watchIslandLayout(t, lastLanguage);
    layout.update(prefs.usage ?? {});
    const light = mode === "light";
    root.style.setProperty("--island-paseo-accent", accent[mode]);
    for (const name of surfaceKeys) root.style.setProperty(`--island-paseo-${name}`, colors[name]);
    root.style.setProperty("--island-paseo-input", light ? "#ffffff" : "#383838");
    root.style.setProperty("--island-paseo-settings-selection", light ? "#242424" : "#ededed");
    root.style.setProperty("--island-paseo-shadow", light ? "0 0 0 1px #0001" : "0 0 0 1px #ffffff0d");
    root.style.setProperty("--island-paseo-input-shadow", light ? "0 0 0 1px #0002" : "0 0 0 1px #ffffff17");
  }

  function reload() {
    palettes = readPalettes();
    register();
  }
  function onStorage(event: StorageEvent) {
    if (event.key === paletteKey) reload();
    if (event.key === "@paseo:app-settings") paint();
  }
  register();
  media.addEventListener("change", register);
  window.addEventListener(paletteKey, reload);
  window.addEventListener("storage", onStorage);
  function refreshPreferences() {
    if (document.hidden) return;
    if (lastLanguage !== client.i18n.locale) register();
    else paint();
  }
  // Same-window changes to Paseo's preferences don't fire a storage event.
  const afterSetting = () => {
    if (location.pathname.startsWith("/settings")) requestAnimationFrame(refreshPreferences);
  };
  document.addEventListener("click", afterSetting);
  document.addEventListener("visibilitychange", refreshPreferences);
  const timer = setInterval(refreshPreferences, 2000);

  return () => {
    clearInterval(timer);
    document.removeEventListener("click", afterSetting);
    document.removeEventListener("visibilitychange", refreshPreferences);
    layout?.stop();
    for (const item of registered.values()) item.remove();
    media.removeEventListener("change", register);
    window.removeEventListener(paletteKey, reload);
    window.removeEventListener("storage", onStorage);
    root.removeAttribute("data-island-paseo-standalone-theme");
    for (const key of [...surfaceKeys, "accent", "input", "shadow", "input-shadow", "settings-selection"]) {
      root.style.removeProperty(`--island-paseo-${key}`);
    }
    root.style.removeProperty("--island-ui-size");
    root.style.removeProperty("--island-ui-small");
    sheet.remove();
  };
}

// ========== 2. Agent picker and references for the current chat ==========
type ComposerContext = {
  composer: Pick<PluginComposer, "prompt" | "setPrompt" | "focus" | "attachments" | "addAttachment" | "removeAttachment">;
  paseo: AgentClient;
  serverId: string;
  setProviders: (providers: string[]) => void;
  theme: PluginTheme;
  t: Translate;
  locale: string;
};
type NativeMount = { popover: HTMLElement; host: HTMLElement; scroller: HTMLElement | null; inverted: boolean };
const bindings = new WeakSet<HTMLElement>();
const nativePopoverSelector = '[data-testid="composer-autocomplete-popover"]';

function activeMention(input: HTMLTextAreaElement, mentions: Mention[]) {
  const end = input.selectionStart;
  if (end !== input.selectionEnd) return;
  const before = input.value.slice(0, end);
  const start = before.lastIndexOf("@");
  if (start < 0 || (start > 0 && /[\w+]/u.test(before[start - 1]))) return;
  if (mentions.some(m => start >= m.start && start < m.start + m.token.length)) return;
  const query = before.slice(start + 1);
  if (!/[\r\n"<>]/u.test(query)) return { start, end, query };
}

function createChatIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const el = (tag: string, attrs: Record<string, string>) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const svg = el("svg", {
    viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2",
    "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  }) as SVGSVGElement;
  svg.append(
    el("path", { d: "M12 8V4H8" }),
    el("rect", { width: "16", height: "12", x: "4", y: "8", rx: "2" }),
    el("path", { d: "M2 14h2" }),
    el("path", { d: "M20 14h2" }),
    el("path", { d: "M15 13v2" }),
    el("path", { d: "M9 13v2" }),
  );
  return svg;
}

// Keep a selection in its own pane, even when two chats are open side by side.
function bindChatSelection(root: HTMLElement, context: () => ComposerContext, owner: () => string | undefined, signal: AbortSignal) {
  const pane = '[data-testid^="workspace-pane-"]';
  const button = document.createElement("button");
  button.className = "island-add-to-chat";
  button.type = "button";
  const hide = () => button.remove();
  let agentId: string | undefined;

  function selectedText() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const node = range.commonAncestorContainer;
    const chat = (node instanceof Element ? node : node.parentElement)?.closest('[data-testid="agent-chat-scroll"]');
    const container = chat?.closest(pane);
    if (!container || container !== root.closest(pane)) return;
    const text = selection.toString().trim();
    if (text) return { range, text, selection };
  }

  function show() {
    hide();
    const selected = selectedText();
    if (!selected) return;
    agentId = owner();
    if (!agentId) return;
    const { t, theme: { colors } } = context();
    button.textContent = t("addToChat");
    button.style.backgroundColor = colors.surface1;
    button.style.color = colors.foreground;
    button.style.borderColor = colors.border;
    document.body.append(button);
    const rect = selected.range.getBoundingClientRect();
    const left = rect.left + (rect.width - button.offsetWidth) / 2;
    const top = rect.top - button.offsetHeight - 6;
    button.style.left = `${Math.max(6, Math.min(left, innerWidth - button.offsetWidth - 6))}px`;
    button.style.top = `${top >= 6 ? top : Math.min(rect.bottom + 6, innerHeight - button.offsetHeight - 6)}px`;
  }

  button.onmousedown = event => event.preventDefault();
  button.onclick = () => {
    const selected = selectedText();
    const input = root.querySelector<HTMLTextAreaElement>(editorSelector);
    hide();
    if (!selected || !input || input.disabled || input.readOnly || !agentId || owner() !== agentId) return;
    const { composer, serverId, t } = context();
    const item = quoteReference(selected.text, serverId, agentId, t("quote"));
    composer.addAttachment({ sourceId, item });
    selected.selection.removeAllRanges();
    void composer.focus();
  };
  document.addEventListener("mouseup", event => {
    if (event.button === 0 && event.target !== button) show();
  }, { signal });
  document.addEventListener("keyup", event => {
    if (event.key === "Escape") hide();
    else if (event.shiftKey || event.key === "Shift") show();
  }, { signal });
  document.addEventListener("selectionchange", () => {
    if (button.isConnected && !selectedText()) hide();
  }, { signal });
  window.addEventListener("scroll", hide, { capture: true, signal });
  window.addEventListener("resize", hide, { signal });
  signal.addEventListener("abort", hide);
}

export function bindComposer(marker: unknown, context: () => ComposerContext) {
  if (!(marker instanceof HTMLElement)) return;
  const container = marker.closest<HTMLElement>(rootSelector);
  if (!container || bindings.has(container)) return;
  const root = container;
  bindings.add(root);
  const controller = new AbortController();
  const { signal } = controller;
  const section = document.createElement("div");
  section.className = "island-agent-section";
  section.setAttribute("role", "group");
  // Paseo renders one icon per provider inside the React binding, outside the file list.
  const syncIcons = () => {
    const icons = new Map<string, Element>();
    for (const host of marker.children) {
      const provider = host.getAttribute("data-testid")?.slice("island-provider-".length);
      const icon = host.querySelector("svg, img");
      if (provider && icon) icons.set(provider, icon);
    }
    for (const slot of section.querySelectorAll<HTMLElement>("[data-island-provider]")) {
      const icon = icons.get(slot.dataset.islandProvider!);
      slot.replaceChildren(icon ? icon.cloneNode(true) : createChatIcon());
    }
  };
  const iconObserver = new MutationObserver(syncIcons);
  iconObserver.observe(marker, { childList: true, subtree: true, attributes: true });
  const edit = () => root.querySelector<HTMLTextAreaElement>(editorSelector);
  const owner = () => root.closest('[data-testid^="workspace-pane-"]')
    ?.querySelector('[data-testid^="workspace-tab-agent_"][aria-selected="true"]')
    ?.getAttribute("data-testid")?.slice("workspace-tab-agent_".length);
  bindChatSelection(root, context, owner, signal);
  const nativePopover = () => document.querySelector<HTMLElement>(nativePopoverSelector);
  let cachedMount: NativeMount | null = null;
  const nativeMount = (): NativeMount | null => {
    const popover = nativePopover();
    const container = popover?.firstElementChild as HTMLElement | null;
    if (!popover || !container) {
      cachedMount = null;
      return null;
    }
    // Loading and file results share the popover, but only results have a FlatList.
    if (cachedMount?.scroller && cachedMount.popover === popover &&
        container.contains(cachedMount.scroller) && cachedMount.scroller.firstElementChild === cachedMount.host) {
      return cachedMount;
    }
    // RN Web FlatList uses an overflow-y scroll div; when inverted it flips children via scaleY(-1).
    const scroller = Array.from(container.querySelectorAll<HTMLElement>("div")).find((el) => {
      if (section.contains(el)) return false;
      const overflowY = getComputedStyle(el).overflowY;
      return overflowY === "auto" || overflowY === "scroll";
    }) ?? null;
    if (scroller?.firstElementChild instanceof HTMLElement) {
      const transform = getComputedStyle(scroller).transform;
      const inverted = /^matrix\([^,]+,[^,]+,[^,]+,\s*-/u.test(transform);
      cachedMount = { popover, host: scroller.firstElementChild, scroller, inverted };
    } else {
      cachedMount = { popover, host: container, scroller: null, inverted: false };
    }
    return cachedMount;
  };
  let mentions: Mention[] = [];
  let draft = "";
  let draftOwner: string | undefined;
  let lastAgents: Agent[] | undefined;
  let agentButtons: HTMLButtonElement[] = [];
  let index = 0;
  let activeRow: HTMLElement | null = null;
  let userNavigated = false;
  let loadFailed = false;
  let frame = 0;
  let watchingLoad = false;
  let stopDirectory: (() => void) | undefined;
  let keyboardHost: HTMLElement | null = null;
  let lastRowsKey = "";
  let standaloneTimer = 0;
  let standaloneReady = false;
  let dismissed: { input: HTMLTextAreaElement; value: string } | null = null;

  function resetDismissal() {
    if (dismissed) document.documentElement.removeAttribute("data-island-picker-hidden");
    dismissed = null;
  }

  const ensureVisible = (item: HTMLElement | null, mount: NativeMount | null) => {
    if (!item) return;
    const scroller = (section.hasAttribute("data-scroll-self") || section.hasAttribute("data-standalone"))
      ? section
      : mount?.scroller ?? null;
    if (!scroller) return;
    const view = scroller.getBoundingClientRect();
    const box = item.getBoundingClientRect();
    const inverted = scroller !== section && Boolean(mount?.inverted);
    const heading = item.previousElementSibling;
    const top = heading?.classList.contains("island-agent-heading") ? heading.getBoundingClientRect().top : box.top;
    const deltaTop = top - view.top;
    const deltaBottom = box.bottom - view.bottom;
    // In a scaleY(-1) container, scrollTop runs opposite to visual top->bottom.
    if (deltaTop < 0) scroller.scrollTop += inverted ? -deltaTop : deltaTop;
    else if (deltaBottom > 0) scroller.scrollTop += inverted ? -deltaBottom : deltaBottom;
  };
  function options(mount: NativeMount | null): HTMLElement[] {
    if (!mount?.scroller) return agentButtons;
    const files = Array.from(mount.host.querySelectorAll<HTMLElement>("[aria-label][tabindex]"))
      .filter((row) => !section.contains(row));
    // FlatList reverses the DOM order when the menu opens against the composer.
    if (mount.inverted) files.reverse();
    return [...files, ...agentButtons];
  }

  function selectRow(row: HTMLElement | null) {
    if (activeRow === row) return;
    activeRow?.removeAttribute("data-island-active");
    if (activeRow && section.contains(activeRow)) activeRow.setAttribute("aria-selected", "false");
    activeRow = row;
    row?.setAttribute("data-island-active", "");
    if (row && section.contains(row)) row.setAttribute("aria-selected", "true");
  }

  function onHostPointerMove(event: PointerEvent) {
    if (!(event.target instanceof Element) || event.pointerType === "touch") return;
    const row = event.target.closest<HTMLElement>(".island-agent-section button, [aria-label][tabindex]");
    if (!row || (row === activeRow && userNavigated)) return;
    const next = options(cachedMount).indexOf(row);
    if (next < 0) return;
    userNavigated = true;
    index = next;
    selectRow(row);
  }

  function onHostWheel(event: WheelEvent) {
    const mount = cachedMount;
    if (!mount?.inverted || !mount.scroller || !event.deltaY || event.ctrlKey || event.metaKey) return;
    // FlatList caps inverted wheel scrolling at the height of its own file rows.
    // Let the browser clamp scrollTop against the full list, including the Agent section.
    cancel(event);
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? mount.scroller.clientHeight
      : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? (context().theme.fontSize?.base ?? 14) : 1;
    mount.scroller.scrollTop -= event.deltaY * unit;
  }

  function setKeyboardHost(next: HTMLElement | null) {
    if (keyboardHost === next) return;
    if (keyboardHost) {
      keyboardHost.removeAttribute("data-island-agent-keyboard-host");
      keyboardHost.style.removeProperty("--mention-highlight");
      keyboardHost.removeEventListener("pointermove", onHostPointerMove);
      keyboardHost.removeEventListener("wheel", onHostWheel);
    }
    keyboardHost = next;
    if (next) {
      next.setAttribute("data-island-agent-keyboard-host", "");
      next.style.setProperty("--mention-highlight", context().theme.colors.surface2);
      next.addEventListener("pointermove", onHostPointerMove, { signal });
      next.addEventListener("wheel", onHostWheel, { passive: false, signal });
    }
  }
  const isSpacer = (el: Element | null) =>
    Boolean(el && el !== section && !el.textContent && el.getBoundingClientRect().height <= 8);
  const touchesPopover = (mutations: MutationRecord[]) =>
    mutations.some((m) => {
      if (m.target instanceof Element && (m.target.matches(nativePopoverSelector) || m.target.closest(nativePopoverSelector))) {
        return true;
      }
      for (const node of [...m.addedNodes, ...m.removedNodes]) {
        if (node instanceof Element && (node.matches(nativePopoverSelector) || node.querySelector(nativePopoverSelector))) {
          return true;
        }
      }
      return false;
    });
  const popoverObserver = new MutationObserver((mutations) => {
    if (!section.isConnected || touchesPopover(mutations)) {
      scheduleRender();
    }
  });

  function applyTheme(target: HTMLElement) {
    const { colors, fontSize } = context().theme;
    for (const [key, value] of Object.entries({
      surface: colors.surface1, highlight: colors.surface2, border: colors.border,
      text: colors.foreground, muted: colors.foregroundMuted, accent: colors.accent,
      error: colors.statusDanger,
      "font-base": `${fontSize?.base ?? 14}px`, "font-sm": `${fontSize?.sm ?? 12}px`,
    })) target.style.setProperty(`--mention-${key}`, value);
  }

  function closeList() {
    stopDirectory?.();
    stopDirectory = undefined;
    popoverObserver.disconnect();
    cancelAnimationFrame(frame);
    frame = 0;
    selectRow(null);
    clearTimeout(standaloneTimer);
    standaloneTimer = 0;
    standaloneReady = false;
    setKeyboardHost(null);
    cachedMount = null;
    index = 0;
    userNavigated = false;
    section.removeAttribute("data-standalone");
    section.removeAttribute("data-inverted");
    section.removeAttribute("data-scroll-self");
    section.remove();
  }

  function choose(agent: Agent) {
    const input = edit();
    const from = owner();
    if (!input || !from) return;
    const mention = activeMention(input, mentions);
    if (!mention) return;
    const { composer, serverId } = context();
    const { start, end } = mention;
    const suffix = input.value.slice(end);
    const chars = Array.from(agent.title);
    const name = chars.length > 28 ? chars.slice(0, 27).join("") + "…" : agent.title;
    const shortId = agent.shortId || (chars.length > 28 ? "#" + agent.id.slice(0, 7) : "");
    const token = [`@${name}`, shortId].filter(Boolean).join(" ");
    const addedSpace = !/^\s/u.test(suffix);
    const item = agentReference(agent, serverId, token);
    draftOwner = from;
    draft = input.value.slice(0, start) + token + (addedSpace ? " " : "") + suffix;
    const caret = start + token.length + Number(addedSpace || suffix.startsWith(" "));
    mentions = moveMentions(mentions, input.value, draft, caret);
    mentions.push({ itemId: item.id, token, start, addedSpace });
    mentions.sort((a, b) => a.start - b.start);
    loadFailed = false;
    closeList();
    composer.addAttachment({ sourceId, item });
    composer.setPrompt(draft);
    void composer.focus({ selection: { start: caret, end: caret } }).then(scheduleRender, scheduleRender);
    renderMention();
  }

  // Textareas can't style a range. Paint only the mention over the native text.
  const mirror = document.createElement("div");
  mirror.className = "island-agent-mention";
  mirror.setAttribute("aria-hidden", "true");
  function syncScroll() {
    const input = edit();
    if (!input || !mirror.isConnected) return;
    mirror.scrollTop = input.scrollTop;
    mirror.scrollLeft = input.scrollLeft;
  }
  function layoutMention() {
    const input = edit();
    if (!input || !mirror.isConnected) return;
    const style = getComputedStyle(input);
    Object.assign(mirror.style, {
      top: `${input.offsetTop + input.clientTop}px`, left: `${input.offsetLeft + input.clientLeft}px`,
      width: `${input.clientWidth}px`, height: `${input.clientHeight}px`,
      padding: style.padding, font: style.font, lineHeight: style.lineHeight,
      letterSpacing: style.letterSpacing, tabSize: style.tabSize, direction: style.direction,
      textAlign: style.textAlign, whiteSpace: style.whiteSpace, wordBreak: style.wordBreak,
      overflowWrap: style.overflowWrap,
    });
    syncScroll();
  }
  const resize = new ResizeObserver(layoutMention);
  root.addEventListener("scroll", syncScroll, { capture: true, signal });

  function renderMention() {
    const input = edit();
    if (!input || !mentions.length || draftOwner !== owner() || input.value !== draft) {
      resize.disconnect();
      mirror.remove();
      return;
    }
    const parts: (string | HTMLElement)[] = [];
    let cursor = 0;
    for (const { start, token } of mentions) {
      const label = document.createElement("span");
      label.textContent = token;
      label.style.color = context().theme.colors.accent;
      parts.push(draft.slice(cursor, start), label);
      cursor = start + token.length;
    }
    mirror.replaceChildren(...parts, draft.slice(cursor) + "\u200b");
    if (mirror.previousElementSibling !== input) {
      input.after(mirror);
      resize.observe(input);
      layoutMention();
    } else {
      syncScroll();
    }
  }

  function scheduleRender() {
    if (frame || signal.aborted) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!signal.aborted) render();
    });
  }

  function render() {
    const input = edit();
    const active = owner();
    if (!input || !active || !root.isConnected) {
      return closeList();
    }
    renderMention();
    const typed = input.value;
    if (dismissed?.input === input && dismissed.value === typed) return closeList();
    resetDismissal();
    const query = activeMention(input, mentions)?.query;
    const popoverOpen = Boolean(nativePopover());
    if (query === undefined ||
        (!popoverOpen && document.activeElement !== input && !section.contains(document.activeElement))) {
      return closeList();
    }
    const { t, locale, paseo } = context();
    popoverObserver.observe(document.body, { childList: true, subtree: true });
    const { agents, pending } = loadAgents(paseo);
    stopDirectory ??= subscribeSenders(paseo, scheduleRender);
    if (!watchingLoad && pending) {
      watchingLoad = true;
      pending.then(() => {
        loadFailed = false;
      }).catch(() => {
        loadFailed = true;
      }).finally(() => {
        watchingLoad = false;
        if (!signal.aborted) scheduleRender();
      });
    }
    const ids = new Set(mentions.map(m => m.itemId));
    const groups = groupAgents(ids.size ? agents.filter(agent => !ids.has(`mention:${agent.id}`)) : agents, active, query);
    if (!groups.length && !loadFailed && !pending) {
      return closeList();
    }
    // Avoid flashing a standalone popup before Paseo commits its native popover on the next frame.
    if (!popoverOpen && !loadFailed) {
      const hasSpace = /\s/u.test(query);
      if (!groups.length) return;
      if (!hasSpace && !standaloneReady) {
        if (!standaloneTimer) {
          standaloneTimer = window.setTimeout(() => {
            standaloneTimer = 0;
            standaloneReady = true;
            if (!signal.aborted) scheduleRender();
          }, 90);
        }
        return;
      }
    } else if (standaloneTimer) {
      clearTimeout(standaloneTimer);
      standaloneTimer = 0;
      standaloneReady = false;
    }
    const mount = nativeMount();
    const host = mount?.host ?? section;
    const hostChanged = host !== keyboardHost;
    applyTheme(section);
    const rowsKey = JSON.stringify([locale, active, query, ...ids, loadFailed, Boolean(pending) && !groups.length]);
    const rowsChanged = agents !== lastAgents || rowsKey !== lastRowsKey;
    if (rowsChanged) {
      section.setAttribute("aria-label", t("picker"));
      section.dir = locale === "ar" ? "rtl" : "ltr";
      if (agents !== lastAgents) {
        lastAgents = agents;
        const providers = [...new Set(agents.map(agent => agent.provider).filter(Boolean))];
        if (providers.length) context().setProviders(providers);
      }
      lastRowsKey = rowsKey;
      agentButtons = [];
      section.replaceChildren();
      if (loadFailed || (!groups.length && pending)) {
        const heading = document.createElement("p");
        heading.className = loadFailed ? "island-agent-heading island-agent-error" : "island-agent-heading";
        heading.textContent = t(loadFailed ? "loadError" : "loading");
        section.append(heading);
      }
      for (const group of groups) {
        const heading = document.createElement("p");
        heading.className = "island-agent-heading";
        const scope = group.scope === "workspace" ? t("currentWorkspace")
          : group.scope === "project" ? t("currentProject") : "";
        heading.textContent = [scope, group.project].filter(Boolean).join(" · ") || t("otherAgents");
        section.append(heading);
        for (const agent of group.agents) {
          const button = document.createElement("button");
          const icon = document.createElement("i");
          const name = document.createElement("span");
          const workspace = document.createElement("small");
          const model = document.createElement("small");
          icon.dataset.islandProvider = agent.provider || "";
          icon.setAttribute("aria-hidden", "true");
          name.className = "island-agent-name";
          name.textContent = agent.title;
          workspace.textContent = agent.workspace;
          model.className = "island-agent-model";
          model.textContent = agent.model?.split("/").at(-1) || agent.provider || "";
          button.type = "button";
          button.title = [agentPath(agent), agent.provider, agent.model, agent.id].filter(Boolean).join(" · ");
          button.setAttribute("aria-selected", "false");
          button.append(icon, name, workspace, model);
          if (agent.shortId) {
            button.className = "island-agent-duplicate";
            const id = document.createElement("code");
            id.textContent = agent.shortId;
            button.append(id);
          }
          button.addEventListener("pointerdown", (event) => event.preventDefault());
          button.addEventListener("click", () => choose(agent));
          agentButtons.push(button);
          section.append(button);
        }
      }
      syncIcons();
    }
    if (mount) {
      section.removeAttribute("data-standalone");
      section.toggleAttribute("data-inverted", mount.inverted);
      section.toggleAttribute("data-scroll-self", !mount.scroller);
      section.style.removeProperty("left");
      section.style.removeProperty("bottom");
      section.style.removeProperty("width");
      // Put agents after files visually, including when FlatList reverses the DOM.
      if (!mount.inverted) {
        const tail = mount.host.lastElementChild;
        const before = isSpacer(tail) ? tail : null;
        if (section.parentElement !== mount.host || section.nextElementSibling !== before) {
          if (before) mount.host.insertBefore(section, before);
          else mount.host.append(section);
        }
      } else {
        const head = mount.host.firstElementChild;
        const after = isSpacer(head) ? head : null;
        if (section.parentElement !== mount.host || section.previousElementSibling !== after) {
          if (after) after.after(section);
          else mount.host.prepend(section);
        }
      }
    } else {
      const rect = root.getBoundingClientRect();
      section.removeAttribute("data-inverted");
      section.removeAttribute("data-scroll-self");
      section.setAttribute("data-standalone", "");
      section.style.left = `${rect.left}px`;
      section.style.bottom = `${window.innerHeight - rect.top + 5}px`;
      section.style.width = `${rect.width}px`;
      if (section.parentElement !== document.body) document.body.append(section);
    }
    setKeyboardHost(host);
    const items = options(mount);
    const previous = userNavigated && activeRow ? items.indexOf(activeRow) : -1;
    index = previous >= 0 ? previous : Math.min(Math.max(index, 0), items.length - 1);
    const next = items[index] ?? null;
    const reveal = hostChanged || rowsChanged || activeRow !== next;
    selectRow(next);
    if (reveal) ensureVisible(next, mount);
  }

  // Clear only references belonging to this draft. Native send and tab changes can reset both fields.
  function sync() {
    const { composer } = context();
    const items = composer.attachments.filter(entry =>
      entry.sourceId === sourceId && entry.item.id.startsWith("mention:")).map(entry => entry.item);
    if (!items.length && !mentions.length) return;
    const from = owner(), input = edit();
    if (!input || !from) return;
    const ids = new Set(items.map(item => item.id));
    if (from === draftOwner && input.value === draft && composer.prompt === draft &&
        mentions.some(m => !ids.has(m.itemId))) {
      const next = removeCards(mentions, draft, ids);
      draft = next.text;
      mentions = next.mentions;
      composer.setPrompt(draft);
    } else if (from !== draftOwner || input.value !== draft || items.length !== mentions.length ||
               mentions.some(m => !ids.has(m.itemId))) {
      draftOwner = from;
      draft = input.value;
      mentions = restoreMentions(draft, items);
    } else {
      return;
    }
    renderMention();
  }

  function cancel(event: Event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  root.addEventListener("keydown", (event) => {
    const input = edit();
    if (!input || event.target !== input || event.isComposing || event.keyCode === 229) return;
    if (mentions.length && draftOwner === owner() && (event.key === "Backspace" || event.key === "Delete")) {
      const range = deletionRange(mentions, input.value, input.selectionStart, input.selectionEnd, event.key === "Backspace");
      if (range) {
        input.setSelectionRange(range.start, range.end);
        return;
      }
    }
    if (dismissed?.input === input && dismissed.value === input.value) {
      // Paseo still listens for file selection while the @ query is in the draft.
      if (["ArrowUp", "ArrowDown", "Tab", "Enter"].includes(event.key) && nativePopover()) {
        event.stopPropagation();
      }
      return;
    }
    if (event.key === "Escape" && activeMention(input, mentions) &&
        (section.isConnected || nativePopover() || watchingLoad || standaloneTimer)) {
      cancel(event);
      dismissed = { input, value: input.value };
      document.documentElement.setAttribute("data-island-picker-hidden", "");
      closeList();
      return;
    }
    const modified = event.ctrlKey || event.metaKey;
    const enter = event.key === "Enter" && !event.shiftKey && !event.altKey;
    const sendKey = enter && (appPreferences().sendShortcut !== "mod-enter" || modified);
    if (section.isConnected) {
      const mount = nativeMount();
      const items = options(mount);
      if (items.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        cancel(event);
        const step = event.key === "ArrowDown" ? 1 : -1;
        index = (index + step + items.length) % items.length;
        userNavigated = true;
        selectRow(items[index]);
        ensureVisible(activeRow, mount);
        return;
      }
      if (!event.shiftKey && !event.altKey && !modified && (event.key === "Enter" || event.key === "Tab")) {
        const target = items[index];
        if (target) {
          cancel(event);
          if (!section.contains(target)) closeList();
          target.click();
          return;
        }
      }
      if (sendKey && index >= 0) return cancel(event);
    }
  }, { capture: true, signal });

  root.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest('button, [role="button"]') : null;
    const isSend = button?.querySelector(".lucide-arrow-up, .lucide-list-end, .lucide-list-plus");
    if (section.isConnected && index >= 0 && isSend) {
      cancel(event);
    }
  }, { capture: true, signal });

  function onEdit(event: Event) {
    const input = edit();
    if (!input || event.target !== input || (event as InputEvent).isComposing) return;
    resetDismissal();
    if (mentions.length && draftOwner === owner()) {
      const previous = mentions;
      mentions = moveMentions(previous, draft, input.value, input.selectionStart);
      draft = input.value;
      for (const m of previous) {
        if (!mentions.some(n => n.itemId === m.itemId)) {
          context().composer.removeAttachment({ sourceId, itemId: m.itemId });
        }
      }
    }
    loadFailed = false;
    index = 0;
    userNavigated = false;
    selectRow(null);
    render();
  }
  root.addEventListener("input", onEdit, { signal });
  root.addEventListener("compositionend", onEdit, { signal });
  root.addEventListener("selectionchange", (event) => {
    if (event.target === edit() && (section.isConnected || standaloneTimer)) scheduleRender();
  }, { signal });
  root.addEventListener("focusin", () => {
    if (dismissed?.input === document.activeElement) document.documentElement.setAttribute("data-island-picker-hidden", "");
    render();
  }, { signal });
  root.addEventListener("focusout", () => {
    if (dismissed) document.documentElement.removeAttribute("data-island-picker-hidden");
    requestAnimationFrame(() => {
      if (!signal.aborted && !nativePopover() && !root.contains(document.activeElement) && !section.contains(document.activeElement)) {
        closeList();
      }
    });
  }, { signal });
  window.addEventListener("resize", () => { if (section.hasAttribute("data-standalone")) render(); }, { signal });
  function dispose() {
    resetDismissal();
    closeList();
    iconObserver.disconnect();
    resize.disconnect();
    mirror.remove();
    controller.abort();
    bindings.delete(root);
  }
  function refreshStyle() {
    if (mirror.isConnected) {
      renderMention();
      layoutMention();
    }
    if (section.isConnected) scheduleRender();
  }
  return Object.assign(dispose, { sync, refreshStyle });
}
