import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import {
  useComposer, usePaseo, useTranslation, type PluginClientContext, type PluginComposerItemProps,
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
import { messages, translator } from "./client/i18n";

const fields = ["frame", "sidebar", "chat", "right"] as const;

export default function activate(client: PluginClientContext) {
  if (!isDesktop()) return;
  const t = translator(client);

  function Composer({ theme, host }: PluginComposerItemProps) {
    useLayoutEffect(() => setUsageTheme(theme), [theme]);
    const { locale } = useTranslation(messages);
    const composer = useComposer();
    const paseo = usePaseo();
    const [providers, setProviders] = useState<string[]>([]);
    const current = useRef({ composer, paseo, serverId: host.id, theme, t, locale, setProviders });
    current.current = { composer, paseo, serverId: host.id, theme, t, locale, setProviders };
    const cleanup = useRef<ReturnType<typeof bindComposer>>(undefined);
    useLayoutEffect(() => cleanup.current?.refreshStyle(), [
      locale, theme.fontSize?.base, theme.fontSize?.content, theme.colors.accent, theme.colors.surface1,
    ]);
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
    const { t } = useTranslation(messages);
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
        <SettingsSection key={mode} title={t(mode)}>
          <SettingsCard>
            {fields.map((surface) => (
              <SettingsInput
                key={`${surface}-${revision}`}
                label={t(surface)}
                initialValue={colors[mode][surface]}
                error={validHex(colors[mode][surface]) ? null : t("invalidColor")}
                onChangeText={(value) => setColor(mode, surface, value)}
              />
            ))}
          </SettingsCard>
        </SettingsSection>
      ))}
      <SettingsCard>
        <SettingsAction label={t("colors")} actionLabel={t("reset")} onPress={reset} />
      </SettingsCard>
    </>;
  }

  const titleSetting = installTitleSetting(client);
  const stopTheme = installAppearance(client, titleSetting.mount);
  const stopTitles = watchAgentTitles(client.paseo);
  const stopAgentMessages = installAgentMessages(client);
  const stopReferences = client.addAttachmentSource({
    id: sourceId, title: messages.message("reference"), icon: "AtSign",
    pickerTitle: messages.message("picker"),
    searchPlaceholder: messages.message("placeholder"),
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
    id: "appearance", title: messages.message("appearance"), icon: "Palette", Component: Appearance,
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
