import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext } from "@getpaseo/plugin/client";

export function installTitleSetting(client: PluginClientContext) {
  const rpc = settingsRpc("agent-titles");
  const zh = /^zh(?:-|$)/iu.test(client.i18n.locale);
  const label = zh ? "自动生成 Agent 标题" : "Generate Agent titles";
  const hint = zh ? "新 Agent 首轮完成后，用上方模型生成简短标题。保留手动命名。"
    : "Use the model above after a new Agent’s first turn. Keep manually assigned titles.";
  let card: HTMLElement | undefined;
  let host: string | undefined;

  function mount() {
    const id = location.pathname.match(/^\/settings\/hosts\/([^/]+)\/workspaces\/?$/u)?.[1];
    if (host !== id) {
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
        description.textContent = zh ? "设置未保存，请重新打开此页。" : "Not saved. Reopen this page to retry.";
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
      description.textContent = zh ? "无法读取 Island 标题设置。" : "Could not read Island title settings.";
    });
  }

  return { mount, stop: () => card?.remove() };
}
