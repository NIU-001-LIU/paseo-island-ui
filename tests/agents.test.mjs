import assert from "node:assert/strict";
import test from "node:test";
import { groupAgents, loadAgents, senderAgent, senderName, subscribeSenders, watchAgentTitles } from "../shared/agents.ts";
import { agentPath, agentReference, quoteReference } from "../shared/references.ts";

const bubbleLabel = (api, sender) => senderName(senderAgent(api, sender.id), sender);

test("a live directory survives the old 15s timeout and refreshes on workspace rename", async () => {
  let reads = 0, notify;
  const workspace = { id: "dev", name: "Design", projectId: "test" };
  const api = {
    agents: {
      subscribe: () => () => {},
      list: async () => {
        reads++;
        return { entries: [{ agent: { id: "a", workspaceId: "dev", title: "Coding" } }], pageInfo: {} };
      },
    },
    workspaces: {
      subscribe: fn => { notify = fn; return () => {}; },
      list: async () => ({ entries: [workspace], pageInfo: {} }),
    },
  };
  const stop = watchAgentTitles(api);
  const directory = loadAgents(api);
  await directory.pending;
  directory.expires -= 16000;
  notify({ kind: "upsert", workspace });
  await loadAgents(api).pending;
  assert.equal(reads, 1);
  workspace.name = "Build";
  notify({ kind: "upsert", workspace });
  await loadAgents(api).pending;
  assert.equal(senderAgent(api, "a").workspace, "Build");
  assert.equal(reads, 2);
  stop();
});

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
  const api = {
    workspaces: { list: async () => ({ entries, pageInfo: {} }) },
    agents: { list: async () => ({ entries: agents, pageInfo: {} }) },
  };
  const directory = loadAgents(api);
  await directory.pending;
  const groups = groupAgents(directory.agents, "self", "");
  assert.deepEqual(groups.map(g => [g.scope, ...g.agents.map(a => a.id)]), [
    ["workspace", "second", "first"], ["project", "third"], ["other", "fourth"],
  ]);
  assert.equal(agentPath(groups[0].agents[0]), "XDB › 接口 › 审查 #second");
  const matches = groupAgents(directory.agents, "self", "xdb 数据库 审查 gpt third");
  assert.deepEqual(matches.flatMap(g => g.agents.map(a => a.id)), ["third"]);
  assert.equal(bubbleLabel(api, { id: "second" }), "审查 #second");
  assert.equal(bubbleLabel(api, { id: "third" }), "审查 #third");
  const item = agentReference(groups[0].agents[0], "host-1", "@审查");
  assert.equal(item.title, "XDB › 接口 › 审查 #second");
  assert.deepEqual(JSON.parse(item.text.split("\n").at(-1)), {
    agentId: "second", serverId: "host-1", name: "审查", mention: "@审查",
    workspaceId: "main", workspace: "接口", projectId: "p1", project: "XDB",
  });
});

test("a quote has a short card title and carries the entire multiline selection", () => {
  const text = "quoted code\r\n  example()".repeat(6);
  const quote = quoteReference(text, "host", "main", "引用");
  assert.equal(quote.resourceType, "quote");
  assert.ok(quote.title.endsWith("…"));
  assert.equal(quote.text, "> " + text.replaceAll("\r\n", "\n> "));
});

test("the bubble and picker preserve the actual Agent title", async () => {
  const agent = { id: "abcdef12-3456", title: "# Files pasted by the user:", provider: "antigravity", cwd: "/web" };
  const api = {
    agents: { list: async () => ({ entries: [{ agent }], pageInfo: {} }) },
    workspaces: { list: async () => ({ entries: [], pageInfo: {} }) },
  };
  await loadAgents(api).pending;
  assert.equal(bubbleLabel(api, { ...agent, title: "旧名称" }), agent.title);
  assert.equal(senderName(undefined, agent), agent.title);
  assert.equal(senderAgent(api, agent.id).title, agent.title);
});

test("bubbles share the picker directory and follow generated titles and renames", async () => {
  let notify;
  let requests = 0;
  const sender = { id: "abcdef12-3456", title: "之前的名字" };
  const agent = { id: sender.id, title: "New agent", cwd: "/web" };
  const other = { id: "76543210", title: "前端开发", cwd: "/mobile" };
  const api = {
    agents: {
      subscribe: fn => { notify = fn; },
      list: async () => {
        requests++;
        return { entries: [{ agent }, { agent: other }], pageInfo: {} };
      },
    },
    workspaces: { list: async () => ({ entries: [], pageInfo: {} }) },
  };
  watchAgentTitles(api);
  const labels = [];
  const stop = subscribeSenders(api, () => labels.push(bubbleLabel(api, sender)));
  const stopOther = subscribeSenders(api, () => {});
  await loadAgents(api).pending;
  notify({ kind: "upsert", agent });
  assert.equal(requests, 1);
  assert.equal(bubbleLabel(api, { id: sender.id }), "Agent #abcdef1");
  agent.title = "前端开发";
  notify({ kind: "upsert", agent });
  await loadAgents(api).pending;
  assert.equal(bubbleLabel(api, { id: agent.id }), "前端开发");
  agent.title = "页面设计";
  notify({ kind: "upsert", agent });
  await loadAgents(api).pending;
  assert.deepEqual(labels, ["之前的名字", "前端开发", "页面设计"]);
  assert.equal(senderName(undefined, sender), "之前的名字");
  assert.equal(senderName(undefined, { id: sender.id, title: sender.id }), "Agent #abcdef1");
  stop();
  stopOther();
  agent.title = "不再监听";
  notify({ kind: "upsert", agent });
  assert.equal(requests, 1);
  assert.equal(labels.length, 3);
});

test("events during a page load take precedence over its stale names and removals", async () => {
  let notify, finish;
  const old = { id: "worker", title: "旧标题", cwd: "/demo" };
  const api = {
    agents: {
      subscribe: fn => { notify = fn; },
      list: () => new Promise(resolve => { finish = resolve; }),
    },
    workspaces: { list: async () => ({ entries: [], pageInfo: {} }) },
  };
  watchAgentTitles(api);
  const directory = loadAgents(api);
  notify({ kind: "upsert", agent: { ...old, title: "新标题" } });
  notify({ kind: "remove", agentId: "gone" });
  finish({ entries: [{ agent: old }, { agent: { ...old, id: "gone" } }], pageInfo: {} });
  await directory.pending;
  assert.equal(senderAgent(api, old.id).title, "新标题");
  assert.equal(senderAgent(api, "gone"), undefined);
  assert.equal(groupAgents(directory.agents, "self", "旧标题").length, 0);
  assert.equal(groupAgents(directory.agents, "self", "新标题")[0].agents[0].id, old.id);
  notify({ kind: "upsert", agent: { ...old, archivedAt: "2026-01-01" } });
  assert.equal(directory.agents.length, 0);
});

test("a provider switch updates the bubble icon without a rename", async () => {
  let notify;
  const agent = { id: "web", title: "前端开发", provider: "codex", cwd: "/web" };
  const api = {
    agents: {
      subscribe: fn => { notify = fn; },
      list: async () => ({ entries: [{ agent }], pageInfo: {} }),
    },
    workspaces: { list: async () => ({ entries: [], pageInfo: {} }) },
  };
  watchAgentTitles(api);
  const providers = [];
  const stop = subscribeSenders(api, () => providers.push(senderAgent(api, agent.id)?.provider));
  await loadAgents(api).pending;
  agent.provider = "antigravity";
  notify({ kind: "upsert", agent });
  await loadAgents(api).pending;
  assert.deepEqual(providers, ["codex", "antigravity"]);
  assert.equal(senderAgent(api, "unknown"), undefined);
  stop();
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
