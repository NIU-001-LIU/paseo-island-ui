import assert from "node:assert/strict";
import test from "node:test";
import { finishedReply } from "../client/agent-reply.ts";

function notification(text) {
  return {
    type: "tool_call", name: "agent_finished", status: "completed", callId: "paseo-agent-message:1",
    detail: { type: "plain_text", label: "Coding (API)", icon: "bot", text },
  };
}

const header = "Agent worker (Coding (API)) finished.";
const body = "**All checks passed**\n\n```html\n</agent-response>\n```";

test("completion bubbles preserve the sender, host and Markdown, including literal closing tags", () => {
  const text = `${header}\n\nServer: remote\n\n<agent-response>\n${body}\n</agent-response>`;
  assert.deepEqual(finishedReply(notification(text)), {
    event: "finished", sender: { id: "worker", title: "Coding (API)", serverId: "remote" },
    text: body, truncated: false,
  });
});

test("a shortened reply without a server keeps the content and signals truncation", () => {
  const text = `${header}\n\n<agent-response>\nSummary\n[truncated 17 chars; use get_agent_activity for the full response]\n</agent-response>`;
  const reply = finishedReply(notification(text.replaceAll("\n", "\r\n")));
  assert.equal(reply.text, "Summary");
  assert.equal(reply.truncated, true);
  assert.equal(reply.sender.serverId, undefined);
});

test("empty, malformed and unrelated notifications stay native", () => {
  for (const text of [header, `${header}\n\n<agent-response>\n \n</agent-response>`, `${header}\n\n<agent-response>\nOops`]) {
    assert.equal(finishedReply(notification(text)), undefined);
  }
  const item = notification(`${header}\n\n<agent-response>\nDone\n</agent-response>`);
  for (const name of ["agent_errored", "agent_needs_permission", "agent_closed", "agent_message", "shell"]) {
    assert.equal(finishedReply({ ...item, name }), undefined);
  }
  assert.equal(finishedReply({ ...item, callId: "unrelated-tool" }), undefined);
  assert.equal(finishedReply({ ...item, status: "failed" }), undefined);
});
