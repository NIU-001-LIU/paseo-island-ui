import assert from "node:assert/strict";
import test from "node:test";
import { agentPath, groupAgents, loadAgents, watchAgentTitles } from "../client/agents.ts";

test("group by IDs, search across levels and distinguish same-name agents", async () => {
  const entries = [
    { id: "main", title: "接口", projectId: "p1", projectCustomName: "XDB" },
    { id: "db", name: "数据库", projectId: "p1", projectCustomName: "XDB" },
    { id: "other", name: "数据库", projectId: "p2", projectDisplayName: "XDB" },
  ];
  const agents = [
    ["self", "main", 1], ["first", "main", 2], ["second", "main", 3],
    ["third", "db", 4], ["fourth", "other", 5],
  ].map(([id, workspaceId, day]) => ({
    agent: { id, workspaceId, title: "审查", provider: "codex", model: "GPT", updatedAt: `2026-01-0${day}` },
  }));
  const directory = loadAgents({
    workspaces: { list: async () => ({ entries, pageInfo: {} }) },
    agents: { list: async () => ({ entries: agents, pageInfo: {} }) },
  });
  await directory.pending;
  const groups = groupAgents(directory.agents, "self", "");
  assert.deepEqual(groups.map(g => [g.scope, ...g.agents.map(a => a.id)]), [
    ["workspace", "second", "first"], ["project", "third"], ["other", "fourth"],
  ]);
  assert.equal(agentPath(groups[0].agents[0]), "XDB › 接口 › 审查 #second");
  const matches = groupAgents(directory.agents, "self", "xdb 数据库 审查 gpt third");
  assert.deepEqual(matches.flatMap(g => g.agents.map(a => a.id)), ["third"]);
});

test("refresh mentions on rename without reloading the directory for every update", async () => {
  let notify;
  const agent = { id: "a", title: "初始标题", cwd: "/project" };
  const api = {
    agents: {
      subscribe: fn => { notify = fn; },
      list: async () => ({ entries: [{ agent }], pageInfo: {} }),
    },
    workspaces: { list: async () => ({ entries: [], pageInfo: {} }) },
  };
  watchAgentTitles(api);
  const directory = loadAgents(api);
  await directory.pending;
  notify({ kind: "upsert", agent });
  assert.equal(loadAgents(api).pending, undefined);
  agent.title = "更新后的标题";
  notify({ kind: "upsert", agent });
  await loadAgents(api).pending;
  assert.equal(directory.agents[0].title, agent.title);
});
