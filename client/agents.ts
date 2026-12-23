import type { getPaseoClient } from "@getpaseo/plugin/client";
import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";

export type AgentClient = Pick<ReturnType<typeof getPaseoClient>, "agents" | "workspaces">;
type Workspace = { workspace: string; project: string; projectId: string | null };
type Group = { scope: "workspace" | "project" | "other"; project: string; agents: Agent[] };
export type Agent = Awaited<ReturnType<typeof listAgents>>[number];

const clean = (value: string) => value.replace(/[\r\n]/gu, " ").trim();
const folder = (path: string) => path.split(/[\\/]/u).filter(Boolean).at(-1) ?? "";

function agentTitle(id: string, title?: string | null) {
  const name = clean(title || "");
  return (name === id && id.length > 7) || /^new agent$/iu.test(name) ? "" : name;
}

// ========== 1. Resolve each Agent's workspace and project ==========
async function listWorkspaces(paseo: AgentClient) {
  const result = new Map<string, Workspace>();
  let cursor: string | undefined;
  do {
    const page = await paseo.workspaces.list({ page: { limit: 200, cursor } });
    for (const ws of page.entries) {
      result.set(ws.id, {
        workspace: clean(ws.title || ws.name || folder(ws.workspaceDirectory)),
        project: clean(ws.projectCustomName || ws.projectDisplayName || folder(ws.projectRootPath || "")),
        projectId: ws.projectId,
      });
    }
    cursor = page.pageInfo.nextCursor ?? undefined;
  } while (cursor);
  return result;
}

async function listRawAgents(paseo: AgentClient) {
  const result: AgentSnapshotPayload[] = [];
  let cursor: string | undefined;
  do {
    const page = await paseo.agents.list({ filter: { includeArchived: false }, page: { limit: 200, cursor } });
    for (const { agent } of page.entries) {
      if (!agent.archivedAt && !agent.background) result.push(agent);
    }
    cursor = page.pageInfo.nextCursor ?? undefined;
  } while (cursor);
  return result;
}

async function listAgents(paseo: AgentClient) {
  const [workspaces, raw] = await Promise.all([listWorkspaces(paseo).catch(() => undefined), listRawAgents(paseo)]);
  const names = new Set<string>();
  const duplicates = new Set<string>();
  const agents = raw.map(({ id, workspaceId, cwd, title, provider, model, updatedAt }) => {
    const ws = workspaceId ? workspaces?.get(workspaceId) : undefined;
    const workspace = ws?.workspace || folder(cwd) || workspaceId || "";
    const project = ws?.project || "";
    const label = agentTitle(id, title);
    const name = label || `${provider || "Agent"} · #${id.slice(0, 7)}`;
    if (names.has(name)) duplicates.add(name);
    names.add(name);
    return {
      id, label, title: name, senderLabel: label, provider, model, workspaceId, workspace, projectId: ws?.projectId, project,
      updated: Date.parse(updatedAt) || 0,
      search: [project, workspace, name, provider, model, id].join(" ").toLocaleLowerCase(),
      shortId: "",
    };
  });
  const counts = new Map<string, number>();
  for (const agent of agents) {
    if (!duplicates.has(agent.title)) continue;
    agent.shortId = `#${agent.id.slice(0, 7)}`;
    agent.senderLabel = [agent.title, agent.workspace].filter(Boolean).join(" · ");
    counts.set(agent.senderLabel, (counts.get(agent.senderLabel) ?? 0) + 1);
  }
  for (const agent of agents) {
    if (agent.shortId && (!agent.workspace || counts.get(agent.senderLabel)! > 1)) {
      agent.senderLabel += ` ${agent.shortId}`;
    }
  }
  return agents.sort((a, b) => b.updated - a.updated ||
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id));
}

type Directory = {
  agents: Agent[];
  byId: Map<string, Agent>;
  listeners: Set<() => void>;
  expires: number;
  pending?: Promise<void>;
};
const directories = new WeakMap<AgentClient, Directory>();

export function watchAgentTitles(paseo: AgentClient) {
  return paseo.agents.subscribe(update => {
    const directory = directories.get(paseo);
    if (!directory || !directory.expires || update.kind !== "upsert" || update.agent.background) return;
    const { id, title, provider, archivedAt } = update.agent;
    const agent = directory.byId.get(id);
    if (archivedAt ? !agent : agent?.label === agentTitle(id, title) && agent.provider === provider) return;
    directory.expires = 0;
    if (directory.listeners.size) loadAgents(paseo).pending?.catch(() => {});
  });
}

export function loadAgents(paseo: AgentClient): Directory {
  let directory = directories.get(paseo);
  if (!directory) {
    directory = { agents: [], byId: new Map(), listeners: new Set(), expires: 0 };
    directories.set(paseo, directory);
  }
  if (directory.pending || Date.now() < directory.expires) return directory;
  directory.pending = listAgents(paseo).then((agents) => {
    directory.agents = agents;
    directory.byId = new Map(agents.map(agent => [agent.id, agent]));
    directory.expires = Date.now() + 15000;
    for (const notify of directory.listeners) notify();
  }).catch((err) => {
    directory.expires = Date.now() + 2000;
    throw err;
  }).finally(() => {
    directory.pending = undefined;
  });
  return directory;
}

// ========== 2. Share the mention directory across incoming messages ==========
export function subscribeSenders(paseo: AgentClient, notify: () => void) {
  const directory = loadAgents(paseo);
  directory.listeners.add(notify);
  // Keep the sender recorded in the message if the directory is unavailable.
  directory.pending?.catch(() => {});
  return () => { directory.listeners.delete(notify); };
}

export function senderAgent(paseo: AgentClient, id: string) {
  return directories.get(paseo)?.byId.get(id);
}

export function senderName(agent: Agent | undefined, sender: { id: string; title?: string | null }) {
  return agent?.senderLabel || agentTitle(sender.id, sender.title) || `#${sender.id.slice(0, 7)}`;
}

// ========== 3. Keep recent activity order within each scope ==========
export function groupAgents(agents: Agent[], active: string, query: string) {
  const self = agents.find(agent => agent.id === active);
  const terms = query.trim().toLocaleLowerCase().split(/\s+/u);
  const local: Group = { scope: "workspace", project: self?.project || "", agents: [] };
  const project: Group = { scope: "project", project: self?.project || "", agents: [] };
  const others = new Map<string, Group>();
  for (const agent of agents) {
    if (agent.id === active || !terms.every(term => agent.search.includes(term))) continue;
    if (agent.workspaceId && agent.workspaceId === self?.workspaceId) {
      local.agents.push(agent);
    } else if (agent.projectId && agent.projectId === self?.projectId) {
      project.agents.push(agent);
    } else {
      const key = agent.projectId || agent.workspaceId || "";
      let group = others.get(key);
      if (!group) {
        group = { scope: "other", project: agent.project, agents: [] };
        others.set(key, group);
      }
      group.agents.push(agent);
    }
  }
  return [local, project, ...others.values()].filter(group => group.agents.length);
}

export function agentPath(agent: Agent) {
  const name = [agent.title, agent.shortId].filter(Boolean).join(" ");
  return [agent.project, agent.workspace, name].filter(Boolean).join(" › ");
}
