/**
 * Local save system. Saves live in localStorage and are also exposed as JSON so
 * a player can export/import a run. When Supabase credentials are configured the
 * same payload is pushed to the player's private row (see services/cloudSave.js).
 */
import { SAVE_VERSION } from './gameState.js';
import { defaultAppearance, normalizeAppearance } from '../data/appearance.js';

const SLOT_KEY = 'monsterbit.saves.v3';
const ACTIVE_KEY = 'monsterbit.active';
const SETTINGS_KEY = 'monsterbit.settings';

const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn('MonsterBit: unable to write save data', error);
    return false;
  }
};

export function listSaves() {
  const saves = readJson(SLOT_KEY, {});
  return Object.values(saves)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function saveGame(state) {
  const saves = readJson(SLOT_KEY, {});
  state.updatedAt = Date.now();
  state.version = SAVE_VERSION;
  saves[state.id] = state;
  const ok = writeJson(SLOT_KEY, saves);
  if (ok) writeJson(ACTIVE_KEY, state.id);
  return ok;
}

export function loadGame(id) {
  const saves = readJson(SLOT_KEY, {});
  const state = saves[id];
  return state ? migrate(state) : null;
}

export function loadActiveGame() {
  const id = readJson(ACTIVE_KEY, null);
  return id ? loadGame(id) : null;
}

export function deleteSave(id) {
  const saves = readJson(SLOT_KEY, {});
  delete saves[id];
  writeJson(SLOT_KEY, saves);
  if (readJson(ACTIVE_KEY, null) === id) localStorage.removeItem(ACTIVE_KEY);
}

export function migrate(state) {
  if (!state || typeof state !== 'object') return null;
  state.party ||= [];
  state.box ||= [];
  state.inventory ||= {};
  state.dex ||= { seen: {}, caught: {} };
  state.flags ||= {};
  state.quests ||= {};
  state.achievements ||= {};
  state.defeatedTrainers ||= {};
  state.stats ||= { battlesWon: 0, wildWins: 0, trainerWins: 0, captures: 0, evolutions: 0, steps: 0, faints: 0 };
  state.settings ||= { music: true, sfx: true, volume: 0.55 };
  // v4 introduced the character creator. Older saves get a valid default
  // outfit instead of a broken sprite; their name and progress are untouched.
  state.appearance = normalizeAppearance(state.appearance || defaultAppearance());
  if (!state.region) state.region = 'verdantia';
  state.version = SAVE_VERSION;
  return state;
}

export function exportSave(state) {
  return JSON.stringify({ ...state, exportedAt: Date.now() }, null, 2);
}

export function importSave(text) {
  try {
    const parsed = JSON.parse(text);
    if (!parsed?.party || !parsed?.trainerName) throw new Error('Not a MonsterBit save file');
    if (parsed.appearance) parsed.appearance = normalizeAppearance(parsed.appearance);
    return migrate({ ...parsed, id: parsed.id || `import-${Date.now()}` });
  } catch (error) {
    return { error: error.message };
  }
}

export function loadSettings() {
  return readJson(SETTINGS_KEY, { music: true, sfx: true, volume: 0.55 });
}

export function saveSettings(settings) {
  writeJson(SETTINGS_KEY, settings);
}
