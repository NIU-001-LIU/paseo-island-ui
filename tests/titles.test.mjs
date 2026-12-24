import assert from "node:assert/strict";
import test from "node:test";
import { nameFirstTurn, parseTitle, provisionalTitle, titleModels } from "../server/titles.ts";

test("manual metadata provider, automatic preference order and current model fallback", () => {
  const entries = [
    { provider: "skip", enabled: false, models: [{ id: "haiku", label: "" }] },
    { provider: "b", enabled: true, models: [{ id: "gpt-5.4-mini", label: "" }] },
    { provider: "a", enabled: true, models: [{ id: "fast", label: "Haiku" }] },
  ];
  const agent = { provider: "c", model: "base" };
  const models = providers => titleModels({ providers }, entries, agent).map(m => m.provider);
  assert.deepEqual(models([]), ["a/fast", "b/gpt-5.4-mini", "c/base"]);
  assert.deepEqual(models([{ provider: "pi", model: "custom/qwen" }]), ["pi/custom/qwen"]);
  assert.deepEqual(models([{ provider: "b" }]), ["b/gpt-5.4-mini"]);
});

test("only accept short single-line titles", () => {
  assert.equal(provisionalTitle("\n   请  修复   滚动问题\n附件"), "请 修复 滚动问题");
  assert.equal(parseTitle("「会话列表滚动修复」"), "会话列表滚动修复");
  assert.equal(parseTitle("Fix workspace scrolling"), "Fix workspace scrolling");
  assert.equal(parseTitle("ログイン修正"), "ログイン修正");
  for (const text of [null, "", "123", "标题：这是一个回答", "无效\n多行回复", "字".repeat(61)]) {
    assert.equal(parseTitle(text), undefined);
  }
});

test("protect manual edits and archive the hidden helper even if generation fails", async () => {
  for (const mode of ["ok", "disabled", "named", "edited", "failed", "archived", "background"]) {
    const input = "请修复会话列表向上滚动的问题";
    const target = { id: "a", workspaceId: "w", title: mode === "named" ? "我的名字" : input,
      background: mode === "background" };
    const entries = [
      { item: { type: "user_message", text: input } },
      { item: { type: "reasoning", text: "private" } },
      { item: { type: "assistant_message", text: "已修复" } },
    ];
    const renamed = [];
    let created = 0, archived = 0, prompt;
    const api = {
      config: { get: async () => ({ config: { metadataGeneration: {
        providers: [{ provider: "pi", model: "test" }], instructions: mode === "ok" ? "Use French" : "",
      } } }) },
      agents: { ref: () => ({
        timeline: { refetch: async () => ({ agent: target, entries }) },
        address: { serverId: "s" },
        refresh: async () => ({ agent: { ...target, archivedAt: mode === "archived" ? "now" : null,
          title: mode === "edited" ? "用户改名" : target.title } }),
      }) },
      workspaces: { ref: () => ({ agents: { create: async options => {
        created++;
        assert.equal(options.background, true);
        return {
          run: async text => {
            prompt = text;
            if (mode === "failed") throw Error("test");
            return { status: "idle", lastMessage: mode === "ok" ? "Corriger le défilement" : "会话列表滚动修复" };
          },
          archive: async () => { archived++; },
        };
      } } }) },
    };
    await nameFirstTurn(api, "a", "t", async () => mode !== "disabled", async (...args) => renamed.push(args));
    assert.equal(created, ["named", "disabled", "background"].includes(mode) ? 0 : 1);
    assert.equal(archived, created);
    assert.deepEqual(renamed, mode === "ok" ? [["a", "Corriger le défilement", "s"]] : []);
    if (created) {
      assert.match(prompt, /language of the user's first question/);
      if (mode === "ok") assert.match(prompt, /take priority.*\nUse French/);
      else assert.doesNotMatch(prompt, /Host metadata instructions|Use French/);
      assert.match(prompt, /已修复/);
      assert.doesNotMatch(prompt, /private/);
    }
  }
});
