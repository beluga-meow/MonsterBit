/** Achievements are derived from server-owned tables, never from the save. */
import { ACHIEVEMENTS } from '../src/game/data/quests.js';
import { getItem } from '../src/game/data/items.js';

export async function computeAchievements(env, playerId) {
  const [progressRow, speciesRow, ownedRow, inventoryRows, battleRows] = await env.DB.batch([
    env.DB.prepare('select * from player_progress where player_id = ?').bind(playerId),
    env.DB.prepare(
      `select count(distinct species_id) as n from capture_records
        where player_id = ? and caught = 1`,
    ).bind(playerId),
    env.DB.prepare(
      'select max(level) as max_level from owned_bitbeasts where player_id = ?',
    ).bind(playerId),
    env.DB.prepare('select item_id, qty from inventory where player_id = ?').bind(playerId),
    env.DB.prepare(
      `select distinct b.foe_species from battle_records b
         join bitbeast_species s on s.id = b.foe_species
        where b.player_id = ? and s.rarity = 'legendary'`,
    ).bind(playerId),
  ]);

  const progress = progressRow.results?.[0] || {};
  const speciesCaught = speciesRow.results?.[0]?.n || 0;
  const maxLevel = ownedRow.results?.[0]?.max_level || 0;
  const inventory = Object.fromEntries((inventoryRows.results || []).map((r) => [r.item_id, r.qty]));
  const seenSpecies = (battleRows.results || []).map((r) => r.foe_species);
  const roster = 67;
  const badgeEmber = (inventory.ember_badge || 0) > 0;

  const conditions = {
    first_catch: (progress.captures || 0) >= 1 || speciesCaught >= 1,
    ten_caught: speciesCaught >= 10,
    quarter_dex: speciesCaught >= Math.ceil(roster / 4),
    level_20: maxLevel >= 20,
    evolve_first: false, // evolution is a client-side rule; no server proof yet
    badge_ember: badgeEmber,
    ruin_delver: false, // region arrival is client-reported until a world route exists
    tower_climber: false,
    legendary_seen: seenSpecies.length > 0,
    rich_trainer: (progress.money_earned || 0) >= 5000,
  };

  const existingRows = await env.DB.prepare('select achievement_id, unlocked_at from achievements where player_id = ?')
    .bind(playerId).all();
  const unlocked = new Map((existingRows.results || []).map((r) => [r.achievement_id, r.unlocked_at]));

  const newly = [];
  const now = Date.now();
  for (const [id, condition] of Object.entries(conditions)) {
    if (!condition || unlocked.has(id)) continue;
    unlocked.set(id, now);
    newly.push(id);
    await env.DB.prepare(
      'insert or ignore into achievements (player_id, achievement_id, unlocked_at) values (?, ?, ?)',
    ).bind(playerId, id, now).run();
  }

  return {
    achievements: Object.values(ACHIEVEMENTS).map((achievement) => ({
      ...achievement,
      unlocked: unlocked.has(achievement.id),
      unlockedAt: unlocked.get(achievement.id) ?? null,
    })),
    newly,
  };
}

export const achievementExists = (id) => Boolean(getItem(id)) || Object.prototype.hasOwnProperty.call(ACHIEVEMENTS, id);
