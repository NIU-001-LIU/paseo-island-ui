export type Mention = { itemId: string; token: string; start: number; addedSpace: boolean };
type Reference = { id: string; identifier: string };

// A restored draft has attachment IDs and display names, but no cursor offsets.
export function restoreMentions(draft: string, items: Reference[]) {
  const remaining = [...items].sort((a, b) => b.identifier.length - a.identifier.length);
  const mentions: Mention[] = [];
  for (let at = draft.indexOf("@"); at >= 0 && remaining.length; at = draft.indexOf("@", at + 1)) {
    if (at && /[\w+]/u.test(draft[at - 1])) continue;
    const index = remaining.findIndex(({ identifier }) =>
      draft.startsWith(identifier, at) && !/[\p{L}\p{N}_-]/u.test(draft[at + identifier.length] ?? ""));
    if (index < 0) continue;
    const [item] = remaining.splice(index, 1);
    mentions.push({ itemId: item.id, token: item.identifier, start: at, addedSpace: false });
    at += item.identifier.length - 1;
  }
  return mentions;
}

// Only move references outside the edited range. Pasted copies are plain text.
export function moveMentions(mentions: Mention[], before: string, after: string, caret: number) {
  if (!mentions.length || before === after) return mentions;
  const delta = after.length - before.length;
  let left = 0;
  while (left < Math.min(before.length, caret, caret - delta) && before[left] === after[left]) left++;
  let right = before.length;
  while (right > left && right + delta > left && before[right - 1] === after[right + delta - 1]) right--;
  const next: Mention[] = [];
  for (const mention of mentions) {
    const end = mention.start + mention.token.length;
    if (end <= left) {
      next.push(end === left && mention.addedSpace ? { ...mention, addedSpace: false } : mention);
    } else if (mention.start >= right) {
      next.push({ ...mention, start: mention.start + delta });
    }
  }
  return next;
}

export function deletionRange(mentions: Mention[], draft: string, left: number, right: number, backspace: boolean) {
  let start = left, end = right;
  for (const mention of mentions) {
    const last = mention.start + mention.token.length;
    const space = draft[last] === " ";
    const tail = last + Number(space && mention.addedSpace);
    if (left !== right) {
      if (right <= mention.start || left >= last) continue;
    } else if (backspace) {
      if (left <= mention.start || left > last + Number(space)) continue;
    } else if (left < mention.start || left >= last) continue;
    start = Math.min(start, mention.start);
    end = left === right ? tail : Math.max(end, tail);
    if (left === right) break;
  }
  if (start !== left || end !== right) return { start, end };
}

export function removeCards(mentions: Mention[], draft: string, ids: Set<string>) {
  let text = "", cursor = 0;
  const kept: Mention[] = [];
  for (const mention of mentions) {
    const { start, token, itemId, addedSpace } = mention;
    text += draft.slice(cursor, start);
    cursor = start + token.length;
    if (ids.has(itemId)) {
      kept.push({ ...mention, start: text.length });
      text += token;
    } else if (addedSpace && draft[cursor] === " ") {
      cursor++;
    }
  }
  return { text: text + draft.slice(cursor), mentions: kept };
}
