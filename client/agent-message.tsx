import { useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, Markdown, ProviderIcon } from "@getpaseo/plugin/client/ui";
import type { PluginClientContext, PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { z } from "zod";
import { senderAgent, senderName, subscribeSenders } from "../shared/agents";
import { finishedReply } from "./agent-reply";

const kind = "island-agent-message";
const message = z.object({
  event: z.enum(["message", "finished"]),
  sender: z.object({ id: z.string().min(1), title: z.string().nullish(), serverId: z.string().nullish() }),
  text: z.string(),
  truncated: z.boolean().optional(),
});

export function installAgentMessages(client: PluginClientContext) {
  const zh = /^zh(?:-|$)/iu.test(client.i18n.locale);
  const subscribe = (notify: () => void) => subscribeSenders(client.paseo, notify);
  const skip = () => () => {};

  function AgentMessage({ item, theme, host }: PluginTimelineItemProps<z.infer<typeof message>>) {
    const { sender, text, event, truncated } = item.data;
    const finished = event === "finished";
    const [open, setOpen] = useState(false);
    const local = !sender.serverId || sender.serverId === host.id;
    const agent = useSyncExternalStore(local ? subscribe : skip,
      () => local ? senderAgent(client.paseo, sender.id) : undefined);
    const label = senderName(agent, sender);
    const path = [agent?.workspace, agent?.project].filter(Boolean).join(" · ");
    const colors: typeof theme.colors & { surface3?: string } = theme.colors;

    return <View style={{
      alignSelf: "flex-end", width: open ? "100%" : undefined, maxWidth: open ? "100%" : "90%", minWidth: 0,
      borderRadius: 16, borderTopRightRadius: 2, backgroundColor: colors.surface3 ?? colors.surface2,
    }}>
      <Pressable testID="island-agent-message-bubble" accessibilityRole="button"
        accessibilityLabel={[label, path, finished && (zh ? "已完成" : "Completed")].filter(Boolean).join(" · ")}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)}
        style={({ pressed }) => ({
          flexDirection: "row", alignItems: "center", gap: 8,
          paddingHorizontal: 16, paddingVertical: 12, opacity: pressed ? 0.75 : 1,
        })}>
        <View>
          {agent?.provider
            ? <ProviderIcon provider={agent.provider} size={16} color={colors.foregroundMuted} />
            : <Icon name="Bot" size={16} color={colors.foregroundMuted} />}
        </View>
        <Text numberOfLines={1} style={{
          minWidth: 0, flexShrink: 1, color: colors.foreground,
          ...(theme.fontSize ? { fontSize: theme.fontSize.content ?? theme.fontSize.base } : null),
        }}>{label}</Text>
        {path ? <Text numberOfLines={1} style={{
          minWidth: 0, flexShrink: 2, fontSize: 12, color: colors.foregroundMuted,
        }}>{path}</Text> : null}
        <View style={{ marginLeft: "auto" }}>
          {finished
            ? <Icon name="CircleCheck" size={15} color={colors.statusSuccess} />
            : <Icon name="Send" size={14} color={colors.foregroundMuted} />}
        </View>
        <View><Icon name={open ? "ChevronUp" : "ChevronDown"} size={14} color={colors.foregroundMuted} /></View>
      </Pressable>
      {open ? <View testID="island-agent-message-body" style={{
        minWidth: 0, paddingHorizontal: 16, paddingBottom: 12,
      }}>
        <Markdown>{text}</Markdown>
        {truncated ? <Text style={{ marginTop: 8, color: colors.foregroundMuted, fontSize: 12 }}>
          {zh ? "Paseo 已截断通知，请到来源会话查看完整回复。" : "Paseo shortened this notification. Open the sender’s chat for the full reply."}
        </Text> : null}
      </View> : null}
    </View>;
  }

  const stopRenderer = client.addTimelineRenderer({ kind, version: 1, schema: message, Component: AgentMessage });
  const stopTransformer = client.addTimelineTransformer({
    id: kind,
    query: { itemType: "tool_call" },
    transform({ item }) {
      const data = item.name === "agent_message" ? item.agentMessage : finishedReply(item);
      if (!data) return undefined;
      const parsed = message.safeParse(data);
      if (!parsed.success || !parsed.data.text.trim()) return undefined;
      return { items: [{ type: "plugin", kind, version: 1, data: parsed.data }] };
    },
  });
  return () => { stopTransformer(); stopRenderer(); };
}
