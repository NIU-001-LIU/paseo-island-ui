import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { defineSettings } from "@getpaseo/plugin";
import { execCommand, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { nameFirstTurn } from "./server/titles";
import { groupAgents, loadAgents } from "./shared/agents";
import { agentReference } from "./shared/references";
import { referenceSearch } from "./shared/reference-search";

// Paseo 0.22.1 exposes Agent renaming through its CLI, not the plugin handle.
async function rename(id: string, title: string, serverId: string) {
  const home = process.env.PASEO_HOME || join(homedir(), ".paseo");
  if ((await readFile(join(home, "server-id"), "utf8")).trim() !== serverId) {
    throw new Error("Paseo host mismatch");
  }
  await execCommand("paseo", ["agent", "update", id, "--home", home, "--name", title], { timeout: 12000 });
}

export default function activate(server: PluginServerContext) {
  server.handle(referenceSearch, async ({ query }, { paseo }) => {
    const directory = loadAgents(paseo);
    await directory.pending;
    const matches = groupAgents(directory.agents, "", query).flatMap(group => group.agents);
    return { items: matches.map(agent => agentReference(agent, paseo.agents.ref(agent.id).address.serverId)) };
  });
  const settings = server.registerSettings(defineSettings({
    id: "agent-titles", scope: "host", version: 1,
    schema: z.object({ enabled: z.boolean().default(true) }),
  }));
  let stopped = false;
  const enabled = async () => {
    const state = await settings.read();
    return !stopped && state.status === "ready" && state.values.enabled;
  };
  // Consume the first turn once, including cancellations. Existing sessions never enter this set.
  const pending = new Set<string>();
  const created = server.addHook("agent.create.after", async ({ agent }) => {
    if (!agent.background && !agent.title && agent.workspaceId) pending.add(agent.id);
  });
  const archived = server.addHook("agent.archive.after", async ({ agent }) => {
    pending.delete(agent.id);
  });
  const finished = server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, { paseo }) => {
    if (!pending.delete(agent.id) || outcome.kind !== "completed" || agent.background) return;
    void nameFirstTurn(paseo, agent.id, turnId, enabled, rename).catch(() => {
      console.warn("[Island] Agent title update failed, kept the original title.");
    });
  });
  return () => {
    stopped = true;
    created();
    archived();
    finished();
    pending.clear();
  };
}
