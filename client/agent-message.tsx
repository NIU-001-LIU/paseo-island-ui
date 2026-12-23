import { useState, useSyncExternalStore } from "react";
import { Pressable, Text } from "react-native";
import { Icon, Markdown, Modal } from "@getpaseo/plugin/client/ui";
import type { PluginClientContext, PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { z } from "zod";
import { senderName, subscribeSenders } from "./agents";

const kind = "island-agent-message";
const message = z.object({
  event: z.literal("message"),
  sender: z.object({ id: z.string().min(1), title: z.string().nullish(), serverId: z.string().nullish() }),
  text: z.string(),
});

export function installAgentMessages(client: PluginClientContext) {
  const subscribe = (notify: () => void) => subscribeSenders(client.paseo, notify);
  const skip = () => () => {};

  function AgentMessage({ item, theme, host }: PluginTimelineItemProps<z.infer<typeof message>>) {
    const { sender, text } = item.data;
    const [open, setOpen] = useState(false);
    const local = !sender.serverId || sender.serverId === host.id;
    const source = useSyncExternalStore(local ? subscribe : skip,
      () => senderName(local ? client.paseo : undefined, sender));
    const zh = /^zh(?:-|$)/i.test(client.i18n.locale);
    const label = zh ? `来自 ${source}` : `From ${source}`;
    const colors: typeof theme.colors & { surface3?: string } = theme.colors;

    return <>
      <Pressable testID="island-agent-message-bubble" accessibilityRole="button"
        accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          alignSelf: "flex-end", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 8,
          paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, borderTopRightRadius: 2,
          backgroundColor: colors.surface3 ?? colors.surface2, opacity: pressed ? 0.85 : 1,
        })}>
        <Icon name="MessageSquare" size={14} color={colors.foregroundMuted} />
        <Text numberOfLines={1} style={{
          minWidth: 0, flexShrink: 1, color: colors.foreground,
          ...(theme.fontSize ? { fontSize: theme.fontSize.content ?? theme.fontSize.base } : null),
        }}>{label}</Text>
        <Icon name="ChevronDown" size={14} color={colors.foregroundMuted} />
      </Pressable>
      {open ? <Modal title={label} open={open} onOpenChange={setOpen}>
        <Modal.Content><Markdown>{text}</Markdown></Modal.Content>
      </Modal> : null}
    </>;
  }

  const stopRenderer = client.addTimelineRenderer({ kind, version: 1, schema: message, Component: AgentMessage });
  const stopTransformer = client.addTimelineTransformer({
    id: kind,
    query: { itemType: "tool_call" },
    transform({ item }) {
      if (item.name !== "agent_message") return undefined;
      const parsed = message.safeParse((item as { agentMessage?: unknown }).agentMessage);
      if (!parsed.success) return undefined;
      return { items: [{ type: "plugin", kind, version: 1, data: parsed.data }] };
    },
  });
  return () => { stopTransformer(); stopRenderer(); };
}
