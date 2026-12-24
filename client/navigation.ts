import type { Translate } from "./i18n";
// ========== 1. Navigation in the desktop rail ==========
const icons = {
  home: "M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM15.5 15.5 21 21",
  expand: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18",
};

function railButton(action: keyof typeof icons, label: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "island-nav";
  button.dataset.action = action;
  button.title = label;
  button.setAttribute("aria-label", label);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", icons[action]);
  svg.append(path);
  button.append(svg);
  return button;
}

function lastWorkspace(sidebar: HTMLElement) {
  try {
    const last = JSON.parse(localStorage.getItem("paseo:last-workspace-route-selection") ?? "null");
    if (!last?.serverId || !last.workspaceId) return;
    const key = CSS.escape(`sidebar-workspace-row-${last.serverId}:${last.workspaceId}`);
    return sidebar.querySelector<HTMLElement>(`[data-testid="${key}"][role="button"]`);
  } catch {
    return;
  }
}

export function bindNavigation(rail: HTMLElement, sidebar: HTMLElement, t: Translate) {
  const shell = sidebar.closest<HTMLElement>('[data-testid="wide-shell"]')!;
  const home = railButton("home", t("home"));
  const search = railButton("search", t("search"));
  const expand = railButton("expand", t("expand"));
  rail.prepend(home, search, expand);
  const width = new ResizeObserver(() => {
    if (!sidebar.querySelector('[data-testid="left-sidebar-resize-handle"]')) return;
    if (sidebar.offsetWidth) shell.style.setProperty("--island-list-width", `${sidebar.offsetWidth}px`);
  });
  width.observe(sidebar);
  const visible = (id: string) => [...shell.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]
    .find((item) => item.getClientRects().length);
  const back = () => visible("settings-back-to-workspace");
  const open = () => visible("menu-button")?.click();
  const isClosed = () => sidebar.closest('[data-island-layout~="rail-slot"]');
  expand.onclick = open;
  search.onclick = () => sidebar.querySelector<HTMLElement>('[data-testid="sidebar-search"]')?.click();
  home.onclick = () => {
    const exit = back();
    if (exit) return exit.click();
    if (isClosed()) open();
    if (visible("workspace-pane-main")) return;
    const previous = lastWorkspace(sidebar);
    if (previous) previous.click();
    else sidebar.querySelector<HTMLElement>('[data-testid="sidebar-global-new-workspace"]')?.click();
  };

  // ========== 2. Preserve native return guards and modal ownership ==========
  let pending: HTMLElement | undefined;
  let expiration = 0;
  let opening = false;
  function onClick(event: MouseEvent) {
    if (!(event.target instanceof Element) || !isClosed()) return;
    const exit = back();
    if (exit && event.target.closest('[data-testid="sidebar-settings"]')) {
      event.preventDefault();
      event.stopImmediatePropagation();
      exit.click();
      return;
    }
    // Paseo dismisses popovers owned by an inactive sidebar. Activate it first.
    const action = event.target.closest<HTMLElement>(
      '.island-usage button, [data-testid="sidebar-usage-icon"], [data-testid="sidebar-hosts-trigger"], [data-testid="sidebar-help"], [data-testid="sidebar-footer-overflow"]',
    );
    if (!action) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    pending = action;
    opening = !exit;
    clearTimeout(expiration);
    expiration = window.setTimeout(() => { pending = undefined; }, 1500);
    if (exit) exit.click();
    else open();
  }
  rail.addEventListener("click", onClick, true);
  return {
    rail,
    resume() {
      if (!pending) return;
      if (isClosed()) {
        if (!opening && !back()) {
          opening = true;
          open();
        }
        return;
      }
      const action = pending;
      pending = undefined;
      if (action.isConnected) action.click();
    },
    stop() {
      clearTimeout(expiration);
      width.disconnect();
      shell.style.removeProperty("--island-list-width");
      rail.removeEventListener("click", onClick, true);
      home.remove();
      search.remove();
      expand.remove();
    },
  };
}
