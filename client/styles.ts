export const styles = `
.island-add-to-chat {
  position: fixed;
  z-index: 10000;
  padding: 7px 11px;
  border: 1px solid;
  border-radius: 9px;
  box-shadow: 0 4px 16px #0002;
  font: 500 13px/18px system-ui, sans-serif;
  cursor: pointer;
  user-select: none;
}
.island-add-to-chat::before { content: "＋"; margin-right: 5px; }
.island-add-to-chat:hover { box-shadow: 0 4px 18px #0003, inset 0 0 0 30px #8882; }

html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] {
  --island-paseo-gap: 8px;
  --island-paseo-radius: 14px;
  --rail: 52px;
  background: var(--island-paseo-frame) !important;
}

/* Only inset the content on desktops with Paseo's own caption buttons. */
html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] > :first-child > :has(> * > [data-testid="desktop-window-controls"]) {
  --caption-height: 36px;
  --logo-size: 20px;
  padding-top: calc(var(--caption-height) - var(--island-paseo-gap)) !important;
  background: var(--island-paseo-frame) !important;

  /* The caption buttons already have their own row above these two toolbars. */
  & [data-island-layout~="toolbar"][data-testid="composer-dock-header"] [data-window-drag-region] ~ :last-child {
    padding-right: 12px !important;
  }
  & [data-island-layout~="explorer"] > :first-child > [data-window-drag-region] ~ :last-child {
    padding-right: 0 !important;
  }

  /* Keep the top 4px free for window resizing, as in Paseo. */
  &::before {
    content: "";
    position: absolute;
    inset: 4px 0 auto;
    height: calc(var(--caption-height) - 4px);
    -webkit-app-region: drag;
  }
  &::after {
    content: "";
    position: absolute;
    top: calc((var(--caption-height) - var(--logo-size)) / 2);
    left: calc((var(--rail) - var(--logo-size)) / 2);
    width: var(--logo-size);
    height: var(--logo-size);
    border-radius: 5px;
    background: url("/apple-touch-icon.png") center / contain no-repeat;
    filter: var(--logo-filter, none);
    pointer-events: none;
  }
}
html[data-island-paseo-standalone-theme="dark"] [data-testid="wide-shell"] {
  --logo-filter: invert(1);
}

html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] :is(
  [data-island-layout~="sidebar"],
  [data-island-layout~="explorer"],
  [data-island-layout~="workspace"]
) {
  border-radius: var(--island-paseo-radius);
  border-color: transparent !important;
  box-shadow: var(--island-paseo-shadow);
  background: var(--island-paseo-pane) !important;
}

html[data-island-paseo-standalone-theme] [data-island-layout~="sidebar"] {
  --island-paseo-pane: var(--island-paseo-sidebar);
  margin: var(--island-paseo-gap) 0 var(--island-paseo-gap) var(--island-paseo-gap);
}

/* Keep Paseo's native commands, tooltips and resize handle in the same dock. */
.island-usage, .island-nav { display: none; }
@media (min-width: 730px) {
  /* A retained sidebar normally hides the footer along with the list. Keep only
     the native tool strip in the leading slot on Settings and when collapsed. */
  [data-island-layout~="rail-slot"] {
    --rail-left: 0px;
    display: flex !important;
    position: relative !important;
    width: var(--rail) !important;
    flex: 0 0 var(--rail) !important;
    z-index: 1;
  }
  [data-island-layout~="rail-path"] {
    display: contents !important;
  }
  [data-island-layout~="rail-path"] > :not([data-island-layout~="rail-path"],[data-island-layout~="sidebar"]) {
    display: none !important;
  }
  html[data-island-paseo-standalone-theme] [data-island-layout~="rail-slot"] [data-island-layout~="sidebar"] {
    display: flex !important;
    margin: var(--island-paseo-gap) 0 !important;
    width: var(--rail) !important;
    background: transparent !important;
    box-shadow: none !important;
    pointer-events: auto !important;
    overflow: visible !important;
  }
  [data-island-layout~="rail-slot"] [data-island-layout~="sidebar"] > :not([data-testid="sidebar-footer"]) {
    display: none !important;
  }
  [data-island-layout~="rail-slot"] [data-island-layout~="sidebar"] [data-testid="sidebar-footer-bottom-line"] {
    pointer-events: auto !important;
  }
  [data-island-layout~="rail-slot"] [data-testid="sidebar-footer-bottom-line"] > * {
    pointer-events: auto !important;
  }
  html[data-island-paseo-standalone-theme] [data-island-layout~="rail-slot"] ~ * [data-testid="settings-sidebar"] {
    margin-left: 0 !important;
  }
  [data-island-layout~="sidebar"] .island-nav {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border: none;
    border-radius: 10px;
    padding: 0;
    color: var(--island-paseo-settings-selection);
    background: transparent;
    cursor: pointer;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linejoin: round;
    stroke-linecap: round;
    fill: none;
  }
  [data-island-layout~="sidebar"] .island-nav:hover,
  [data-island-layout~="in-settings"] [data-testid="sidebar-settings"],
  [data-island-layout~="in-schedules"] [data-testid="sidebar-schedules"],
  [data-island-layout~="in-workspace"] > .island-nav[data-action="home"] {
    background: color-mix(in srgb, var(--island-paseo-settings-selection) 8%, transparent);
  }
  [data-island-layout~="sidebar"] .island-nav[data-action="expand"] { display: none; }
  [data-island-layout~="collapsed"] [data-island-layout~="sidebar"] .island-nav[data-action="expand"] { display: grid; }
  [data-island-layout~="collapsed"] ~ * [data-testid="menu-button"][aria-expanded="false"] {
    position: absolute !important;
    visibility: hidden;
  }

  /* Keep the native workspace action and its keyboard shortcut. */
  [data-island-layout~="sidebar"] > :first-child:has([data-testid="sidebar-global-new-workspace"]) {
    height: 48px !important;
    justify-content: center;
  }
  [data-island-layout~="sidebar"] > :first-child > :has(> [data-testid="menu-button"]) {
    padding-inline: 8px !important;
    gap: 6px;
    & > [data-testid="menu-button"] { order: 1; margin: 0 !important; margin-inline: 0 !important; }
    & > div:empty:not([style]) { display: none !important; }
    & > :has(> [data-testid="sidebar-search"]) { flex: 1 !important; min-width: 0; margin: 0 !important; }
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-search"] { display: none !important; }
  [data-island-layout~="sidebar"] [data-testid="sidebar-global-new-workspace"] {
    width: auto !important;
    flex: 1 !important;
    min-width: 0;
    height: 34px !important;
    flex-direction: row !important;
    justify-content: flex-start !important;
    gap: 8px;
    padding-inline: 10px !important;
    border-radius: 9px;
    color: var(--island-paseo-settings-selection);
    background: color-mix(in srgb, var(--island-paseo-settings-selection) 5%, transparent);
    &:hover { background: color-mix(in srgb, var(--island-paseo-settings-selection) 10%, transparent); }
    & svg {
      width: 16px;
      height: 16px;
      border: 1.5px solid currentColor;
      border-radius: 50%;
      box-sizing: border-box;
    }
    &::after {
      content: attr(aria-label);
      font: 500 var(--paseo-ui-font-size, 0.875rem) var(--paseo-ui-font, system-ui);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
  [data-island-layout~="sidebar"]:has(> [data-testid="sidebar-footer"] [data-testid="sidebar-settings"]) {
    margin-left: var(--rail) !important;
  }
  [data-island-layout~="sidebar"] > [data-testid="sidebar-footer"]:has([data-testid="sidebar-settings"]) {
    position: static !important;
    border-top-width: 0 !important;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer-bottom-line"]:has([data-testid="sidebar-settings"]) {
    position: absolute !important;
    inset: 0 auto 0 var(--rail-left, calc(-1 * var(--rail))) !important;
    width: var(--rail);
    flex-direction: column !important;
    gap: var(--island-paseo-gap);
    padding: 0 !important;
    overflow-y: auto;
    scrollbar-width: none;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer-bottom-line"] > [role="button"] {
    width: 34px !important;
    height: 34px !important;
    border-radius: 10px;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer-bottom-line"] svg {
    width: 18px;
    height: 18px;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-top-scrim"] {
    opacity: .25;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer-bottom-line"] > [data-testid="sidebar-usage-icon"] {
    order: 1;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-settings"] { order: 2; }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer"]:has(.island-usage) > :first-child > :has(> [data-testid="sidebar-usage"]) {
    position: absolute !important;
    inset-inline: var(--island-paseo-gap);
    visibility: hidden;
    pointer-events: none;
  }
  [data-island-layout~="sidebar"] [data-testid="sidebar-footer"]:has(.island-usage) > :first-child:has(> :only-child > [data-testid="sidebar-usage"]) {
    padding: 0 !important;
  }
  [data-island-layout~="sidebar"] .island-usage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    min-height: 40px;
    overflow-y: auto;
    scrollbar-width: none;
    order: 1;
    color: var(--island-paseo-settings-selection);
  }
}
.island-usage button {
  appearance: none;
  display: grid;
  place-items: center;
  position: relative;
  flex: none;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 11px;
  background: transparent;
  cursor: pointer;
  color: inherit;
  font: inherit;
}
.island-usage button:hover, .island-usage button:focus-visible {
  background: color-mix(in srgb, currentColor 8%, transparent);
  outline-offset: -2px;
}
.island-usage button::before {
  content: "";
  pointer-events: none;
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: conic-gradient(var(--island-paseo-accent) var(--remaining), color-mix(in srgb, currentColor 14%, transparent) 0);
  mask: radial-gradient(closest-side, transparent calc(100% - 3px), black calc(100% - 2px));
}
.island-usage button:not([data-remaining])::before {
  border: 2px dashed color-mix(in srgb, currentColor 30%, transparent);
  mask: none;
}
.island-usage span, .island-usage-card > div > span {
  pointer-events: none;
  width: 16px;
  height: 16px;
  display: grid;
  place-content: center;
  mask-repeat: no-repeat;
  mask-size: contain;
  mask-position: center;
}
.island-usage span:empty, .island-usage-card > div > span:empty { background: currentColor; }

.island-usage-card {
  position: fixed;
  inset: auto;
  left: calc(var(--anchor-right) + 8px);
  margin: 0;
  box-sizing: border-box;
  width: min(300px, calc(100vw - 64px));
  max-height: calc(100vh - 16px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 12px;
  border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 12px;
  box-shadow: 0 4px 16px rgb(0 0 0 / 4%);
  color: var(--island-paseo-settings-selection);
  background: var(--island-paseo-input);
  font: var(--small, .75rem)/1.4 var(--paseo-ui-font, system-ui);
  overflow-wrap: anywhere;
  -webkit-app-region: no-drag;
  /* The gap beside the hovered ring remains traversable even at slow pointer speeds. */
  &::before {
    content: "";
    position: fixed;
    left: var(--anchor-right);
    top: var(--anchor-top);
    width: 9px;
    height: var(--anchor-height);
  }
  & > div {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: var(--base, .875rem);
  }
  & > div > span { flex: none; color: var(--muted, currentColor); }
  & section { margin-top: 12px; }
  & section > :first-child {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-weight: 500;
  }
  & section span { flex: none; font-weight: 400; }
  & small { display: block; font-size: inherit; color: var(--muted, currentColor); }
}
html[data-island-paseo-standalone-theme="dark"] .island-usage-card {
  box-shadow: 0 4px 8px rgb(0 0 0 / 20%);
}
.island-usage-meter {
  height: 6px;
  border-radius: 3px;
  margin-block: 4px;
  background: color-mix(in srgb, currentColor 9%, transparent);
  &::before {
    content: "";
    display: block;
    width: var(--pct);
    height: 100%;
    background: var(--fill);
    border-radius: inherit;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .island-usage-card:popover-open { animation: island-usage-in 80ms ease-out; }
  @keyframes island-usage-in { from { opacity: 0; } }
}

html[data-island-paseo-standalone-theme] [data-island-layout~="workspace"] {
  --island-paseo-pane: var(--island-paseo-chat);
  margin: var(--island-paseo-gap);
  row-gap: 0;
  overflow: clip;
}

html[data-island-paseo-standalone-theme] [data-island-layout~="chat"] {
  overflow: clip;
  contain: layout style;
  background: var(--island-paseo-pane) !important;
}

html[data-island-paseo-standalone-theme] [data-island-layout~="explorer"] {
  --island-paseo-pane: var(--island-paseo-right);
  margin: var(--island-paseo-gap) var(--island-paseo-gap) var(--island-paseo-gap) 0;
  overflow: clip;
  contain: layout paint style;
}

/* Paseo paints its own background above the plugin palette on these panel layers. */
html[data-island-paseo-standalone-theme] [data-island-layout~="explorer"] > *,
html[data-island-paseo-standalone-theme] [data-island-layout~="panel-fill"] {
  background-color: var(--island-paseo-pane) !important;
  border-color: transparent !important;
}

html[data-island-paseo-standalone-theme] [data-island-layout~="toolbar"] {
  border-color: transparent !important;
  background: var(--island-paseo-pane) !important;
}

/* The separator's child owns the hit area and drag feedback. */
html[data-island-paseo-standalone-theme] [data-testid="workspace-explorer-sidebar-resize-handle"] {
  background-color: transparent !important;
}

html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] [data-testid="workspace-tabs-row"] {
  --tab-ink: var(--island-paseo-settings-selection);
  & [data-testid^="workspace-tab-"][aria-selected] {
    border-radius: 9px;
    background-color: color-mix(in srgb, var(--tab-ink) 5%, transparent) !important;
  }
  & [data-testid^="workspace-tab-"][aria-selected="false"]:hover {
    background-color: color-mix(in srgb, var(--tab-ink) 10%, transparent) !important;
  }
  & [data-testid^="workspace-tab-"][aria-selected="true"] {
    background-color: color-mix(in srgb, var(--tab-ink) 16%, transparent) !important;
  }
}

html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] [data-testid="message-input-root"] {
  border-radius: 16px;
  border-color: transparent !important;
  background: var(--island-paseo-input) !important;
  box-shadow: var(--island-paseo-input-shadow);
}

html[data-island-paseo-standalone-theme] [data-island-layout~="composer-field"] {
  border-radius: 16px;
  border-color: transparent !important;
  background: var(--island-paseo-input) !important;
  box-shadow: none !important;
}

/* Native settings keep their controls and type. The navigation and content
   use the same two surfaces as the conversation workspace. */
@media (min-width: 730px) {
  html[data-island-paseo-standalone-theme] [data-testid="wide-shell"] :is([data-testid="settings-sidebar"], [data-testid="settings-detail-pane"]) {
    margin: var(--island-paseo-gap) 0 var(--island-paseo-gap) var(--island-paseo-gap);
    border: 0;
    border-radius: var(--island-paseo-radius);
    overflow: clip;
  }

  html[data-island-paseo-standalone-theme] [data-testid="settings-sidebar"] {
    width: clamp(200px, var(--island-list-width, 268px), 38vw) !important;
    background: var(--island-paseo-sidebar) !important;
  }

  html[data-island-paseo-standalone-theme] [data-testid="settings-detail-pane"] {
    min-width: 0;
    margin-inline-end: var(--island-paseo-gap) !important;
    background: var(--island-paseo-chat) !important;
  }

  html[data-island-paseo-standalone-theme] [data-testid="settings-detail-pane"] > :first-child,
  html[data-island-paseo-standalone-theme] [data-testid="agent-profiles-page"] :has(> [data-testid="settings-detail-scroll-body"]),
  html[data-island-paseo-standalone-theme] [data-testid="agent-profile-drawer"],
  html[data-island-paseo-standalone-theme] [data-testid="agent-profile-drawer"] > :last-child,
  html[data-island-paseo-standalone-theme] [data-testid="settings-detail-pane"] [data-testid="composer-dock-header"] {
    background: var(--island-paseo-chat) !important;
  }

  html[data-island-paseo-standalone-theme] [data-testid="settings-detail-scroll-body"] > :first-child > :first-child {
    box-sizing: border-box;
    width: 100%;
    max-width: 788px;
    margin-inline: auto;
    padding-inline: clamp(18px, 3vw, 36px) !important;
  }

  html[data-island-paseo-standalone-theme] [data-testid="settings-sidebar"] [aria-selected="true"] {
    background: color-mix(in srgb, var(--island-paseo-sidebar), var(--island-paseo-settings-selection) 10%) !important;
  }
}

/* The file picker is mounted in a portal outside the composer. */
body:has(textarea[data-island-mention-dismissed]:focus) [data-testid="composer-autocomplete-popover"] {
  display: none !important;
}
.island-agent-section {
  flex: none;
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 0;
  font-family: var(--paseo-ui-font, system-ui);
  color: var(--mention-text);
}
.island-agent-section[data-inverted] {
  transform: scaleY(-1);
}
.island-agent-section[data-scroll-self] {
  max-height: 180px;
  padding: 4px 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.island-agent-section[data-standalone] {
  position: fixed;
  z-index: 11000;
  max-height: 220px;
  padding: 4px 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--mention-border);
  border-radius: 10px;
  background: var(--mention-surface);
  box-shadow: 0 6px 18px #0003;
}
.island-agent-heading {
  margin: 0;
  padding: 6px 12px 3px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--mention-font-sm);
  color: var(--mention-muted);
}
.island-agent-heading.island-agent-error {
  color: var(--mention-error);
}
.island-agent-section button {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) auto;
  box-sizing: border-box;
  width: 100%;
  align-items: center;
  gap: 2px 9px;
  padding: 6px 12px;
  border: 0;
  text-align: start;
  font: inherit;
  color: inherit;
  background: transparent;
  cursor: pointer;
}
.island-agent-section [data-island-provider] {
  grid-row: 1 / 3;
  color: var(--mention-accent);
}
.island-agent-section [data-island-provider] > * {
  display: block;
  width: 16px;
  height: 16px;
}
.island-agent-section button > :is(span, small, code) {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--mention-font-sm);
  color: var(--mention-muted);
}
.island-agent-section button > .island-agent-name {
  font-size: var(--mention-font-base);
  color: inherit;
}
.island-agent-section button > .island-agent-model {
  grid-column: 3;
  grid-row: 1 / 3;
  max-width: min(18ch, 26vw);
  text-align: end;
}
.island-agent-section button:has(code) > .island-agent-model {
  grid-row: 1;
}
.island-agent-section button > code {
  text-align: end;
}
[data-island-agent-keyboard-host] :is(.island-agent-section button, [aria-label][tabindex]) {
  background-color: transparent !important;
  transition: background-color 80ms ease;
}
[data-island-agent-keyboard-host] :is(.island-agent-section button, [aria-label][tabindex])[data-island-active] {
  background-color: var(--mention-highlight) !important;
}
.island-agent-mention {
  position: absolute;
  box-sizing: border-box;
  pointer-events: none;
  user-select: none;
  overflow: hidden;
  color: transparent;
}
.island-agent-status {
  padding: 2px 10px 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--paseo-ui-font, system-ui);
  font-size: var(--mention-font-sm);
  color: var(--mention-muted);
}
.island-agent-status.island-agent-error {
  color: var(--mention-error);
}
`;
