/** Server-side quest progress. Only provenance the server can see is counted. */
import { QUESTS } from '../src/game/data/quests.js';
import { getItem } from '../src/game/data/items.js';

/**
 * Record an event the server witnessed (a defeated foe, a capture) for every
 * active quest. Rewards are deliberately NOT granted here: /api/quests/claim
 * pays out and is idempotent.
 */
export async function advanceQuestProgress(env, playerId, events, now = Date.now()) {
  if (!events.length) return [];
  const questIds = Object.keys(QUESTS);
  const rows = await env.DB.prepare(
    `select quest_id, progress, completed from quests_progress
      where player_id = ? and quest_id in (${questIds.map(() => '?').join(',')})`,
  ).bind(playerId, ...questIds).all();
  const existing = new Map((rows.results || []).map((r) => [r.quest_id, r]));

  const changed = [];
  for (const quest of Object.values(QUESTS)) {
    const row = existing.get(quest.id);
    if (row?.completed) continue;
    const progress = row ? JSON.parse(row.progress) : quest.steps.map(() => 0);
    let touched = false;
    quest.steps.forEach((step, index) => {
      if (progress[index] >= step.count) return;
      if (step.type !== 'defeat' && step.type !== 'catch') return;
      for (const event of events) {
        if (step.type !== event.type) continue;
        if (step.target !== 'any' && step.target !== event.target) continue;
        progress[index] = Math.min(step.count, progress[index] + (event.count || 1));
        touched = true;
      }
    });
    if (!touched) continue;
    const completed = progress.every((n, i) => n >= quest.steps[i].count) ? 1 : 0;
    changed.push({ quest, progress, completed });
  }

  for (const { quest, progress, completed } of changed) {
    await env.DB.prepare(
      `insert into quests_progress (player_id, quest_id, progress, completed, updated_at)
       values (?, ?, ?, ?, ?)
       on conflict (player_id, quest_id) do update set
         progress = excluded.progress,
         completed = max(quests_progress.completed, excluded.completed),
         updated_at = excluded.updated_at`,
    ).bind(playerId, quest.id, JSON.stringify(progress), completed, now).run();
  }
  return changed;
}

/**
 * A step is claimable when the server can verify it: defeat/catch steps use
 * recorded progress, item steps check server inventory. Talk/region steps have
 * no server-side provenance, so quests that contain them cannot be claimed.
 */
export function stepSatisfied(step, index, progress, completed, inventory) {
  if (step.type === 'item') return (inventory[step.target] || 0) >= step.count;
  return Number(progress[index] || 0) >= step.count && completed;
}

export function claimableQuest(quest, progress, completed, inventory) {
  return quest.steps.every((step, i) => stepSatisfied(step, i, progress, completed, inventory));
}

export function publicQuest(quest, row) {
  const progress = row ? JSON.parse(row.progress) : quest.steps.map(() => 0);
  const completed = Boolean(row?.completed);
  const claimed = Boolean(row?.claimed_at);
  let status = 'available';
  if (claimed) status = 'claimed';
  else if (completed) status = 'completed';
  else if (row) status = 'active';
  return {
    id: quest.id,
    title: quest.title,
    desc: quest.desc,
    giver: quest.giver,
    steps: quest.steps,
    rewards: quest.rewards,
    requires: quest.requires || [],
    progress,
    completed,
    claimed,
    claimable: !claimed && claimableQuest(quest, progress, completed, {}),
    status,
  };
}

export function validateRewardItems(items = {}) {
  return Object.keys(items).every((itemId) => Boolean(getItem(itemId)));
}
