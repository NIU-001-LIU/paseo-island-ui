import assert from "node:assert/strict";
import test from "node:test";
import { deletionRange, moveMentions, removeCards, restoreMentions } from "../client/mentions.ts";

const coding = { id: "mention:a", identifier: "@Coding" };
const coding2 = { id: "mention:b", identifier: "@Coding2" };
const review = { id: "mention:c", identifier: "@Code review" };

test("restore full Agent names in draft order, skipping email and prefix matches", () => {
  const text = "a@Coding @Coding2 写代码，请@Coding 确认，@Code review 检查";
  const items = restoreMentions(text, [coding, review, coding2]);
  assert.deepEqual(items.map(m => m.itemId), [coding2.id, coding.id, review.id]);
  assert.equal(items[1].start, text.lastIndexOf("@Coding"));
  assert.deepEqual(restoreMentions("@Coding2 @Coding-tools @Coding_1", [coding]), []);
  assert.deepEqual(restoreMentions("@Coding", []), []);
});

test("closing a card removes its token, preserves existing spaces and shifts other references", () => {
  const text = "请@Coding 开发，@Code review 审核";
  const mentions = restoreMentions(text, [coding, review]);
  mentions[0].addedSpace = true;
  const next = removeCards(mentions, text, new Set([review.id]));
  assert.equal(next.text, "请开发，@Code review 审核");
  assert.equal(next.mentions[0].start, next.text.indexOf("@"));
  assert.equal(removeCards(next.mentions, next.text, new Set()).text, "请开发， 审核");
});

test("edits before, between and inside references only affect the intended IDs", () => {
  const text = "@Coding 工作，@Coding2 确认";
  const refs = restoreMentions(text, [coding, coding2]);
  const next = moveMentions(refs, text, "请" + text, 1);
  assert.deepEqual(next.map(m => m.start), [1, text.lastIndexOf("@") + 1]);
  const changed = text.replace("工作", "编写代码");
  assert.deepEqual(moveMentions(refs, text, changed, 12).map(m => m.start), [0, changed.lastIndexOf("@")]);
  assert.deepEqual(moveMentions(refs, text, text.replace("Coding ", "X "), 2).map(m => m.itemId), [coding2.id]);
  assert.deepEqual(moveMentions(refs, text, "", 0), []);
});

test("deleting a range expands both partial mentions, never the surrounding text", () => {
  const text = "前@Coding 和 @Coding2 后";
  const refs = restoreMentions(text, [coding2, coding]);
  const range = deletionRange(refs, text, 3, text.length - 4, false);
  assert.equal(text.slice(0, range.start) + text.slice(range.end), "前 后");
  assert.deepEqual(deletionRange(refs, text, 9, 9, true), { start: 1, end: 8 });
  assert.equal(deletionRange(refs, text, 0, 0, false), undefined);
});
