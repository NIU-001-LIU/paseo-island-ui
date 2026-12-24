import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { translator } from "./i18n";

export function installTitleSetting(client: PluginClientContext) {
  const rpc = settingsRpc("agent-titles");
  const t = translator(client);
  let language: string | undefined;
  let card: HTMLElement | undefined;
  let host: string | undefined;

  function mount() {
    const id = location.pathname.match(/^\/settings\/hosts\/([^/]+)\/workspaces\/?$/u)?.[1];
    if (host !== id || language !== client.i18n.locale) {
      language = client.i18n.locale;
      card?.remove();
      card = undefined;
      host = id;
    }
    if (!id || card?.isConnected) return;
    const section = document.querySelector('[data-testid="metadata-generation-settings"]')?.lastElementChild;
    const template = document.querySelector<HTMLElement>('[data-testid="host-page-auto-archive-merged-workspaces-card"]');
    if (!section || !template) return;
    // Reuse the neighbouring host card's typography and switch geometry without its React handlers.
    const row = template.cloneNode(true) as HTMLElement;
    const [name, description] = row.querySelectorAll<HTMLElement>('[dir="auto"]');
    const toggle = row.querySelector<HTMLElement>('[role="switch"]');
    const track = toggle?.querySelector<HTMLElement>("[data-switch-track]");
    const thumb = track?.firstElementChild;
    if (!name || !description || !toggle || !track || !(thumb instanceof HTMLElement)) return;
    card = row;
    row.dataset.testid = "island-title-card";
    toggle.dataset.testid = "island-title-switch";
    const label = t("titles");
    const hint = t("titleHint");
    name.textContent = label;
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("aria-disabled", "true");
    description.textContent = hint;
    row.style.display = "none";
    section.append(row);

    let revision = "";
    let enabled = false;
    const show = (value: boolean, version: string) => {
      enabled = value;
      revision = version;
      row.style.removeProperty("display");
      toggle.setAttribute("aria-checked", String(value));
      toggle.removeAttribute("aria-disabled");
      track.style.backgroundColor = value
        ? "var(--island-paseo-accent, Highlight)" : "color-mix(in srgb, currentColor 24%, transparent)";
      thumb.style.transform = `translateX(${value ? track.offsetWidth - track.offsetHeight : 0}px)`;
    };
    async function load() {
      if ((await client.paseo.hosts.list()).self.serverId !== id) return;
      const state = await client.rpc(rpc.read, {});
      if (state.status !== "ready") throw new Error("Invalid title settings");
      show((state.values as { enabled: boolean }).enabled, state.revision);
    }
    const change = async () => {
      if (toggle.hasAttribute("aria-disabled")) return;
      toggle.setAttribute("aria-disabled", "true");
      try {
        const result = await client.rpc(rpc.write, { revision, values: { enabled: !enabled } });
        if (result.status !== "saved") throw new Error("Settings changed");
        show(!enabled, result.revision);
        description.textContent = hint;
      } catch {
        description.textContent = t("notSaved");
      }
    };
    toggle.addEventListener("click", change);
    toggle.addEventListener("keydown", event => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) void change();
    });
    void load().catch(() => {
      row.style.removeProperty("display");
      description.textContent = t("readError");
    });
  }

  return { mount, stop: () => card?.remove() };
}
