import type { AgentSnapshotPayload, WorkspaceDescriptorPayload } from "@getpaseo/protocol/messages";

type Page = { limit: number; cursor?: string };
type Result<T> = Promise<{ entries: T[]; pageInfo: { nextCursor?: string | null } }>;
type Update = { kind: "upsert"; agent: AgentSnapshotPayload } | { kind: "remove"; agentId: string };
type WorkspaceUpdate = { kind: "upsert"; workspace: WorkspaceDescriptorPayload } | { kind: "remove"; id: string };
export type AgentClient = {
  agents: {
    list(input: { page: Page; filter: { includeArchived: false } }): Result<{ agent: AgentSnapshotPayload }>;
    subscribe(listener: (update: Update) => void): () => void;
  };
  workspaces: {
    list(input: { page: Page }): Result<WorkspaceDescriptorPayload>;
    subscribe?(listener: (update: WorkspaceUpdate) => void): () => void;
  };
};
type Workspace = { workspace: string; project: string; projectId: string | null };
type Group = { scope: "workspace" | "project" | "other"; project: string; agents: Agent[] };
export type Agent = ReturnType<typeof toAgent>;

const clean = (value: string) => value.replace(/[\r\n]/gu, " ").trim();
const folder = (path: string) => path.split(/[\\/]/u).filter(Boolean).at(-1) ?? "";

function agentTitle(id: string, title?: string | null) {
  const name = clean(title || "");
  return (name === id && id.length > 7) || /^new agent$/iu.test(name) ? "" : name;
}

// ========== 1. Resolve each Agent's workspace and project ==========
function workspaceInfo(ws: WorkspaceDescriptorPayload): Workspace {
  return {
    workspace: clean(ws.title || ws.name || folder(ws.workspaceDirectory)),
    project: clean(ws.projectCustomName || ws.projectDisplayName || folder(ws.projectRootPath || "")),
    projectId: ws.projectId,
  };
}

async function listWorkspaces(paseo: AgentClient) {
  const result = new Map<string, Workspace>();
  let cursor: string | undefined;
  do {
    const page = await paseo.workspaces.list({ page: { limit: 200, cursor } });
    for (const ws of page.entries) result.set(ws.id, workspaceInfo(ws));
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

function toAgent(raw: AgentSnapshotPayload, workspaces: Map<string, Workspace>) {
  const { id, workspaceId, cwd, title, provider, model, updatedAt } = raw;
  const ws = workspaceId ? workspaces.get(workspaceId) : undefined;
  const workspace = ws?.workspace || folder(cwd) || workspaceId || "";
  const project = ws?.project || "";
  const label = agentTitle(id, title);
  const name = label || `${provider || "Agent"} · #${id.slice(0, 7)}`;
  return {
    id, label, title: name, senderLabel: label, provider, model, workspaceId, workspace, projectId: ws?.projectId, project,
    updated: Date.parse(updatedAt) || 0,
    search: [project, workspace, name, provider, model, id].join(" ").toLocaleLowerCase(),
    shortId: "",
  };
}

function publish(directory: Directory, agents: Agent[]) {
  const counts = new Map<string, number>();
  const paths = new Map<string, number>();
  const path = (a: Agent) => JSON.stringify([a.title, a.workspace, a.project]);
  for (const agent of agents) {
    counts.set(agent.title, (counts.get(agent.title) ?? 0) + 1);
    const key = path(agent);
    paths.set(key, (paths.get(key) ?? 0) + 1);
  }
  // Preserve object identity for bubbles whose displayed sender did not change.
  directory.agents = agents.map(agent => {
    const shortId = counts.get(agent.title) === 1 ? "" : "#" + agent.id.slice(0, 7);
    const senderLabel = shortId && paths.get(path(agent)) !== 1 ? agent.title + " " + shortId : agent.label;
    if (agent.shortId === shortId && agent.senderLabel === senderLabel) return agent;
    return { ...agent, shortId, senderLabel };
  }).sort((a, b) => b.updated - a.updated ||
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" }) || a.id.localeCompare(b.id));
  directory.byId = new Map(directory.agents.map(agent => [agent.id, agent]));
  for (const notify of directory.listeners) notify();
}

type Directory = {
  agents: Agent[];
  byId: Map<string, Agent>;
  workspaces: Map<string, Workspace>;
  changes: Map<string, AgentSnapshotPayload | null>;
  listeners: Set<() => void>;
  expires: number;
  pending?: Promise<void>;
};
const directories = new WeakMap<AgentClient, Directory>();
const live = new WeakSet<AgentClient>();

export function watchAgentTitles(paseo: AgentClient) {
  const stopWorkspaces = paseo.workspaces.subscribe?.(update => {
    const directory = directories.get(paseo);
    if (!directory) return;
    if (update.kind === "upsert") {
      const prev = directory.workspaces.get(update.workspace.id);
      const next = workspaceInfo(update.workspace);
      if (prev?.workspace === next.workspace && prev.project === next.project && prev.projectId === next.projectId) return;
    }
    directory.expires = 0;
    if (directory.listeners.size) loadAgents(paseo).pending?.catch(() => {});
  });
  const stopAgents = paseo.agents.subscribe(update => {
    const directory = directories.get(paseo);
    if (!directory) return;
    const id = update.kind === "remove" ? update.agentId : update.agent.id;
    const raw = update.kind === "upsert" && !update.agent.background && !update.agent.archivedAt ? update.agent : null;
    // An older page can arrive after a rename, archive or removal.
    if (directory.pending) directory.changes.set(id, raw);
    if (directory.pending && !directory.agents.length) return;
    const prev = directory.byId.get(id);
    if (!raw && !prev) return;
    if (raw && prev && prev.label === agentTitle(id, raw.title) && prev.provider === raw.provider &&
        prev.model === raw.model && prev.workspaceId === raw.workspaceId) return;
    const agents = directory.agents.filter(agent => agent.id !== id);
    if (raw) agents.push(toAgent(raw, directory.workspaces));
    publish(directory, agents);
  });
  if (stopWorkspaces) live.add(paseo);
  return () => {
    live.delete(paseo);
    stopWorkspaces?.();
    stopAgents();
  };
}

export function loadAgents(paseo: AgentClient): Directory {
  let directory = directories.get(paseo);
  if (!directory) {
    directory = { agents: [], byId: new Map(), workspaces: new Map(), changes: new Map(), listeners: new Set(), expires: 0 };
    directories.set(paseo, directory);
  }
  if (directory.pending || Date.now() < directory.expires) return directory;
  directory.pending = Promise.all([listWorkspaces(paseo).catch(() => undefined), listRawAgents(paseo)]).then(([workspaces, raw]) => {
    if (workspaces) directory.workspaces = workspaces;
    const rows = new Map(raw.map(agent => [agent.id, agent]));
    for (const [id, value] of directory.changes) {
      if (value) rows.set(id, value);
      else rows.delete(id);
    }
    // Live desktop subscriptions cover normal changes. Reconcile occasionally after missed events.
    directory.expires = Date.now() + (live.has(paseo) && workspaces ? 120000 : 15000);
    const names = directory.workspaces;
    publish(directory, Array.from(rows.values(), agent => toAgent(agent, names)));
  }).catch((err) => {
    directory.expires = Date.now() + 2000;
    throw err;
  }).finally(() => {
    directory.changes.clear();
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
  return agent?.senderLabel || agentTitle(sender.id, sender.title) || `Agent #${sender.id.slice(0, 7)}`;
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
