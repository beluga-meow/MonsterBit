/**
 * Trainer appearance data.
 *
 * The character creator writes one small object into the save file; every
 * renderer (overworld, creator preview, profile card) reads it through
 * `appearancePalette` so a trainer looks identical everywhere. All options are
 * original, flat-colour parts, so nothing here depends on external art.
 */

export const NAME_MAX = 12;

/** Substrings that are refused in a trainer name (impersonation + abuse). */
export const NAME_BLACKLIST = [
  'admin', 'administrator', 'moderator', 'mod', 'staff', 'developer', 'dev',
  'professorpixel', 'pixel', 'zero', 'cache', 'guardian', 'champion',
  'nintendo', 'pokemon', 'pokémon', 'pikachu', 'gamefreak', 'monsterball',
  'fuck', 'shit', 'bitch', 'cunt', 'asshole', 'bastard', 'dick', 'piss',
  'nazi', 'hitler', 'rape', 'slut', 'whore',
];

export const SKIN_TONES = [
  { id: 'porcelain', label: 'Porcelain', color: '#f6d9bd' },
  { id: 'sand', label: 'Sand', color: '#efc9a2' },
  { id: 'honey', label: 'Honey', color: '#d9a273' },
  { id: 'amber', label: 'Amber', color: '#b97c4b' },
  { id: 'umber', label: 'Umber', color: '#8a5330' },
  { id: 'espresso', label: 'Espresso', color: '#5c3a24' },
];

export const HAIR_STYLES = [
  { id: 'short', label: 'Short' },
  { id: 'pigtails', label: 'Pigtails' },
  { id: 'long', label: 'Long' },
  { id: 'spiky', label: 'Spiky' },
];

export const HAIR_COLORS = [
  { id: 'ink', label: 'Ink', color: '#2b2436' },
  { id: 'chestnut', label: 'Chestnut', color: '#6b4226' },
  { id: 'honey', label: 'Honey', color: '#c98a3a' },
  { id: 'sun', label: 'Sun', color: '#f0c85a' },
  { id: 'mint', label: 'Mint', color: '#7fd8b8' },
  { id: 'sky', label: 'Sky', color: '#79b6f2' },
  { id: 'rose', label: 'Rose', color: '#e8798f' },
  { id: 'violet', label: 'Violet', color: '#9a7bd8' },
];

export const SHIRTS = [
  { id: 'ember', label: 'Ember', color: '#e2564a' },
  { id: 'tide', label: 'Tide', color: '#3f8fd8' },
  { id: 'sprout', label: 'Sprout', color: '#5fae57' },
  { id: 'sunbeam', label: 'Sunbeam', color: '#f0b93f' },
  { id: 'plum', label: 'Plum', color: '#8f5fc4' },
  { id: 'moon', label: 'Moon', color: '#e9e4d6' },
];

export const PANTS = [
  { id: 'denim', label: 'Denim', color: '#2f5d9a' },
  { id: 'charcoal', label: 'Charcoal', color: '#3a3f4a' },
  { id: 'moss', label: 'Moss', color: '#4a6b3f' },
  { id: 'sand', label: 'Sand', color: '#b39a6a' },
  { id: 'plum', label: 'Plum', color: '#4a3a5c' },
];

export const CAPS = [
  { id: 'none', label: 'No cap' },
  { id: 'cap', label: 'Cap' },
  { id: 'beanie', label: 'Beanie' },
  { id: 'visor', label: 'Visor' },
];

export const CAP_COLORS = [
  { id: 'ember', label: 'Ember', color: '#e2564a' },
  { id: 'tide', label: 'Tide', color: '#3f8fd8' },
  { id: 'sunbeam', label: 'Sunbeam', color: '#f0b93f' },
  { id: 'ink', label: 'Ink', color: '#2b2436' },
  { id: 'mint', label: 'Mint', color: '#7fd8b8' },
];

export const SHOES = [
  { id: 'ink', label: 'Ink', color: '#241c2a' },
  { id: 'bone', label: 'Bone', color: '#e9e4d6' },
  { id: 'ember', label: 'Ember', color: '#c0392b' },
  { id: 'tide', label: 'Tide', color: '#2f5d9a' },
];

const OPTION_SETS = {
  skin: SKIN_TONES,
  hairStyle: HAIR_STYLES,
  hairColor: HAIR_COLORS,
  shirt: SHIRTS,
  pants: PANTS,
  cap: CAPS,
  capColor: CAP_COLORS,
  shoes: SHOES,
};

export function defaultAppearance() {
  return {
    skin: 'sand',
    hairStyle: 'short',
    hairColor: 'chestnut',
    shirt: 'ember',
    pants: 'denim',
    cap: 'cap',
    capColor: 'tide',
    shoes: 'ink',
  };
}

/** Next/previous option id for a field, wrapping around the list. */
export function cycleOption(field, currentId, dir = 1) {
  const list = OPTION_SETS[field];
  if (!list) return currentId;
  const index = list.findIndex((entry) => entry.id === currentId);
  const next = ((index < 0 ? 0 : index) + dir + list.length) % list.length;
  return list[next].id;
}

const find = (field, id) => (OPTION_SETS[field] || []).find((entry) => entry.id === id);
const firstId = (field) => OPTION_SETS[field][0].id;

/**
 * Coerce an arbitrary saved object into a valid appearance. Unknown or missing
 * fields fall back to the default for that field, so old saves keep loading.
 */
export function normalizeAppearance(raw) {
  const fallback = defaultAppearance();
  const source = raw && typeof raw === 'object' ? raw : {};
  const result = {};
  for (const field of Object.keys(OPTION_SETS)) {
    result[field] = find(field, source[field]) ? source[field] : (find(field, fallback[field]) ? fallback[field] : firstId(field));
  }
  return result;
}

/** Flat colours the pixel renderer needs, derived from the saved appearance. */
export function appearancePalette(raw) {
  const appearance = normalizeAppearance(raw);
  return {
    skin: find('skin', appearance.skin).color,
    hair: find('hairColor', appearance.hairColor).color,
    shirt: find('shirt', appearance.shirt).color,
    pants: find('pants', appearance.pants).color,
    accent: find('capColor', appearance.capColor).color,
    cap: appearance.cap,
    capColor: find('capColor', appearance.capColor).color,
    hairStyle: appearance.hairStyle,
    shoes: find('shoes', appearance.shoes).color,
  };
}

/** Stable key for texture caching (one texture set per outfit). */
export function appearanceKey(raw) {
  const appearance = normalizeAppearance(raw);
  return Object.values(appearance).join('-');
}

/** Collapse whitespace and strip characters that break rendering or logs. */
function cleanName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const matchesBlocklist = (name) => {
  const squashed = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return NAME_BLACKLIST.find((word) => word && squashed.includes(word));
};

/**
 * Validate a trainer name from the creator.
 * @returns {{ ok: boolean, name: string, reason?: string }}
 */
export function sanitizeTrainerName(raw, { allowFallback = true } = {}) {
  const cleaned = cleanName(raw);
  if (!cleaned) {
    if (allowFallback) return { ok: true, name: 'Rookie' };
    return { ok: false, name: '', reason: 'Enter a name.' };
  }
  if (cleaned.length > NAME_MAX) {
    return { ok: false, name: cleaned.slice(0, NAME_MAX), reason: `Names are ${NAME_MAX} characters or fewer.` };
  }
  if (!/^[\p{L}\p{N} .'’-]+$/u.test(cleaned)) {
    return { ok: false, name: cleaned, reason: 'Use letters, numbers, spaces, . \' - only.' };
  }
  if (matchesBlocklist(cleaned)) {
    return { ok: false, name: cleaned, reason: 'That name is reserved. Try another.' };
  }
  return { ok: true, name: cleaned };
}
