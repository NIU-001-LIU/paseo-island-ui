import type { ToolCallTimelineItem } from "@getpaseo/protocol/agent-types";

// Paseo 0.22.1 puts subscription replies in plain text, without an agentMessage field.
export function finishedReply(item: ToolCallTimelineItem) {
  if (item.name !== "agent_finished" || item.status !== "completed" ||
      !item.callId?.startsWith("paseo-agent-message:") || item.detail?.type !== "plain_text") return;

  if (typeof item.detail.text !== "string") return;
  const body = item.detail.text.replace(/\r\n/gu, "\n");
  const match = /^Agent (\S+) \((.*?)\) finished\.\n\n(?:Server: (\S+)\n\n)?<agent-response>\n(.+)\n<\/agent-response>$/su.exec(body);
  if (!match) return;

  const [, id, title, serverId, response] = match;
  const cut = /\n\[truncated \d+ chars; use get_agent_activity for the full response\]$/u.exec(response);
  const text = cut ? response.slice(0, cut.index) : response;
  if (!text.trim()) return;
  return {
    event: "finished" as const,
    sender: { id, title: item.detail.label || title, serverId },
    text,
    truncated: Boolean(cut),
  };
}
