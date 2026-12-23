import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import {
  useComposer, usePaseo, type PluginClientContext, type PluginComposerItemProps,
} from "@getpaseo/plugin/client";
import { ProviderIcon, SettingsAction, SettingsCard, SettingsInput, SettingsSection } from "@getpaseo/plugin/client/ui";
import { installAgentMessages } from "./client/agent-message";
import { setUsageTheme } from "./client/usage";
import { installTitleSetting } from "./client/title-setting";
import { watchAgentTitles } from "./shared/agents";
import { referenceSearch } from "./shared/reference-search";
import { sourceId } from "./shared/references";
import {
  bindComposer, defaults, installAppearance, isDesktop, readPalettes, savePalettes, validHex, type Palettes,
} from "./client/web";

const fields = [
  ["frame", "窗口底色", "Window base"],
  ["sidebar", "左侧栏", "Sidebar"],
  ["chat", "中间对话区", "Conversation"],
  ["right", "右侧面板", "Right panel"],
] as const;

export default function activate(client: PluginClientContext) {
  if (!isDesktop()) return;
  const t = (zh: string, en: string) => /^zh(?:-|$)/iu.test(client.i18n.locale) ? zh : en;

  function Composer({ theme, host }: PluginComposerItemProps) {
    useLayoutEffect(() => setUsageTheme(theme), [theme]);
    const composer = useComposer();
    const paseo = usePaseo();
    const [providers, setProviders] = useState<string[]>([]);
    const current = useRef({ composer, paseo, serverId: host.id, theme, t, setProviders });
    current.current = { composer, paseo, serverId: host.id, theme, t, setProviders };
    const cleanup = useRef<ReturnType<typeof bindComposer>>(undefined);
    useLayoutEffect(() => cleanup.current?.sync(), [composer.attachments, composer.prompt]);
    const attach = useCallback((node: unknown) => {
      cleanup.current?.();
      cleanup.current = node ? bindComposer(node, () => current.current) : undefined;
    }, []);
    return composer.context === "agent"
      ? <View ref={attach} testID="island-agent-binding" style={{ display: "none" }}>
          {providers.map(provider => (
            <View key={provider} testID={`island-provider-${provider}`}>
              <ProviderIcon provider={provider} size={16} color={theme.colors.foregroundMuted} />
            </View>
          ))}
        </View>
      : null;
  }

  function Appearance() {
    const [colors, setColors] = useState(readPalettes);
    const [revision, setRevision] = useState(0);
    const modes = ["light", "dark"] as const;

    function setColor(mode: keyof Palettes, surface: keyof Palettes["light"], value: string) {
      const next = { ...colors, [mode]: { ...colors[mode], [surface]: value } };
      setColors(next);
      if (validHex(value)) {
        const saved = readPalettes();
        saved[mode][surface] = value;
        savePalettes(saved);
      }
    }

    function reset() {
      savePalettes(defaults);
      setColors(defaults);
      setRevision((value) => value + 1);
    }

    return <>
      {modes.map((mode) => (
        <SettingsSection key={mode} title={mode === "light" ? t("浅色", "Light") : t("深色", "Dark")}>
          <SettingsCard>
            {fields.map(([surface, zh, en]) => (
              <SettingsInput
                key={`${surface}-${revision}`}
                label={t(zh, en)}
                initialValue={colors[mode][surface]}
                error={validHex(colors[mode][surface]) ? null : t("请输入 #RRGGBB 格式的颜色", "Enter a #RRGGBB color")}
                onChangeText={(value) => setColor(mode, surface, value)}
              />
            ))}
          </SettingsCard>
        </SettingsSection>
      ))}
      <SettingsCard>
        <SettingsAction label={t("配色", "Colors")} actionLabel={t("恢复默认", "Reset")} onPress={reset} />
      </SettingsCard>
    </>;
  }

  const titleSetting = installTitleSetting(client);
  const stopTheme = installAppearance(client, titleSetting.mount);
  const stopTitles = watchAgentTitles(client.paseo);
  const stopAgentMessages = installAgentMessages(client);
  const stopReferences = client.addAttachmentSource({
    id: sourceId, title: t("引用 Agent", "Agent reference"), icon: "AtSign",
    pickerTitle: t("引用 Agent", "Reference an Agent"),
    searchPlaceholder: t("搜索项目、工作区或 Agent", "Search projects, workspaces or Agents"),
    search: referenceSearch,
  });
  const stopComposer = client.addComposerItem({ id: "island-agent", Component: Composer });
  const stopOldScreen = client.addScreen({
    id: "workbench", title: "Island",
    Component({ host, params, navigation }) {
      const { agentId, workspaceId, workspaceHostId = host.id } = params;
      useLayoutEffect(() => {
        if (agentId) navigation?.openAgent({ agentId, serverId: workspaceHostId });
        else if (workspaceId) navigation?.openWorkspace({ workspaceId, serverId: workspaceHostId });
      }, [agentId, workspaceId, workspaceHostId, navigation]);
      return null;
    },
  });
  const stopSettings = client.addSettingsScreen({
    id: "appearance", title: t("Island 配色", "Island Colors"), icon: "Palette", Component: Appearance,
  });
  return () => {
    stopTitles();
    titleSetting.stop();
    stopSettings();
    stopOldScreen();
    stopComposer();
    stopReferences();
    stopAgentMessages();
    stopTheme();
  };
}
