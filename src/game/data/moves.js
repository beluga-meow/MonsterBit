/**
 * Move catalogue. `cat` is 'phys' (atk/def), 'spec' (spa/spd) or 'status'.
 * Optional fields: priority, effect { status, stat, stages, target, chance },
 * heal (fraction of max HP), drain, recoil, hits, flinchChance.
 */
export const MOVES = {
  // --- Fire ---
  ember_spit: { id: 'ember_spit', name: 'Ember Spit', type: 'Fire', cat: 'spec', power: 40, acc: 100, pp: 25, effect: { status: 'burn', chance: 0.15 }, desc: 'Spits a hot cinder at the foe.' },
  flame_burst: { id: 'flame_burst', name: 'Flame Burst', type: 'Fire', cat: 'spec', power: 70, acc: 95, pp: 15, effect: { status: 'burn', chance: 0.1 } },
  cinder_rush: { id: 'cinder_rush', name: 'Cinder Rush', type: 'Fire', cat: 'phys', power: 60, acc: 100, pp: 20, recoil: 0.25 },
  solar_flare: { id: 'solar_flare', name: 'Solar Flare', type: 'Fire', cat: 'spec', power: 105, acc: 85, pp: 8, effect: { status: 'burn', chance: 0.3 } },
  ember_guard: { id: 'ember_guard', name: 'Ember Guard', type: 'Fire', cat: 'status', power: 0, acc: 100, pp: 15, effect: { stat: 'def', stages: 1, target: 'self' }, desc: 'Cloaks itself in warm cinders, raising defense.' },

  // --- Water ---
  bubble_jet: { id: 'bubble_jet', name: 'Bubble Jet', type: 'Water', cat: 'spec', power: 40, acc: 100, pp: 25, effect: { stat: 'spe', stages: -1, target: 'foe', chance: 0.2 } },
  tidal_slap: { id: 'tidal_slap', name: 'Tidal Slap', type: 'Water', cat: 'phys', power: 65, acc: 100, pp: 20 },
  deep_current: { id: 'deep_current', name: 'Deep Current', type: 'Water', cat: 'spec', power: 85, acc: 95, pp: 10 },
  healing_rain: { id: 'healing_rain', name: 'Healing Rain', type: 'Water', cat: 'status', power: 0, acc: 100, pp: 8, heal: 0.5, desc: 'Calls down a gentle rain that restores half of its HP.' },
  frost_brine: { id: 'frost_brine', name: 'Frost Brine', type: 'Water', cat: 'spec', power: 65, acc: 95, pp: 12, effect: { status: 'freeze', chance: 0.1 } },

  // --- Grass ---
  vine_whip: { id: 'vine_whip', name: 'Vine Whip', type: 'Grass', cat: 'phys', power: 45, acc: 100, pp: 25 },
  seed_volley: { id: 'seed_volley', name: 'Seed Volley', type: 'Grass', cat: 'phys', power: 25, acc: 95, pp: 20, hits: 2 },
  bloom_pulse: { id: 'bloom_pulse', name: 'Bloom Pulse', type: 'Grass', cat: 'spec', power: 75, acc: 95, pp: 12, drain: 0.5 },
  root_snare: { id: 'root_snare', name: 'Root Snare', type: 'Grass', cat: 'status', power: 0, acc: 95, pp: 15, effect: { stat: 'spe', stages: -2, target: 'foe' }, desc: 'Roots grab the foe, sharply lowering its speed.' },
  thorn_storm: { id: 'thorn_storm', name: 'Thorn Storm', type: 'Grass', cat: 'phys', power: 95, acc: 90, pp: 8 },

  // --- Electric ---
  static_jolt: { id: 'static_jolt', name: 'Static Jolt', type: 'Electric', cat: 'spec', power: 40, acc: 100, pp: 25, effect: { status: 'paralyze', chance: 0.2 } },
  arc_runner: { id: 'arc_runner', name: 'Arc Runner', type: 'Electric', cat: 'phys', power: 65, acc: 100, pp: 15, priority: 1 },
  thunder_cage: { id: 'thunder_cage', name: 'Thunder Cage', type: 'Electric', cat: 'spec', power: 90, acc: 90, pp: 10, effect: { status: 'paralyze', chance: 0.25 } },
  overcharge: { id: 'overcharge', name: 'Overcharge', type: 'Electric', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spa', stages: 2, target: 'self' }, desc: 'Floods its circuits to sharply raise special attack.' },
  chain_lightning: { id: 'chain_lightning', name: 'Chain Lightning', type: 'Electric', cat: 'spec', power: 55, acc: 90, pp: 12, hits: 2 },

  // --- Earth ---
  pebble_toss: { id: 'pebble_toss', name: 'Pebble Toss', type: 'Earth', cat: 'phys', power: 45, acc: 100, pp: 25 },
  tremor_step: { id: 'tremor_step', name: 'Tremor Step', type: 'Earth', cat: 'phys', power: 70, acc: 95, pp: 15, effect: { stat: 'def', stages: -1, target: 'foe', chance: 0.2 } },
  stone_bulwark: { id: 'stone_bulwark', name: 'Stone Bulwark', type: 'Earth', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'def', stages: 2, target: 'self' }, desc: 'Hardens its hide, sharply raising defense.' },
  quake_pulse: { id: 'quake_pulse', name: 'Quake Pulse', type: 'Earth', cat: 'phys', power: 95, acc: 90, pp: 8 },
  sand_veil: { id: 'sand_veil', name: 'Sand Veil', type: 'Earth', cat: 'status', power: 0, acc: 100, pp: 15, effect: { stat: 'acc', stages: -1, target: 'foe' }, desc: 'Throws grit to lower the foe accuracy.' },

  // --- Ice ---
  frost_shard: { id: 'frost_shard', name: 'Frost Shard', type: 'Ice', cat: 'spec', power: 45, acc: 100, pp: 25 },
  glacier_lance: { id: 'glacier_lance', name: 'Glacier Lance', type: 'Ice', cat: 'phys', power: 75, acc: 95, pp: 12, effect: { status: 'freeze', chance: 0.1 } },
  blizzard_howl: { id: 'blizzard_howl', name: 'Blizzard Howl', type: 'Ice', cat: 'spec', power: 100, acc: 85, pp: 8, effect: { status: 'freeze', chance: 0.2 } },
  ice_armor: { id: 'ice_armor', name: 'Ice Armor', type: 'Ice', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'def', stages: 1, target: 'self' } },

  // --- Wind ---
  gust_slash: { id: 'gust_slash', name: 'Gust Slash', type: 'Wind', cat: 'phys', power: 45, acc: 100, pp: 25, priority: 1 },
  swift_dive: { id: 'swift_dive', name: 'Swift Dive', type: 'Wind', cat: 'phys', power: 70, acc: 95, pp: 15 },
  updraft: { id: 'updraft', name: 'Updraft', type: 'Wind', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spe', stages: 2, target: 'self' }, desc: 'Rides a rising current to sharply raise speed.' },
  cyclone: { id: 'cyclone', name: 'Cyclone', type: 'Wind', cat: 'spec', power: 95, acc: 90, pp: 8 },

  // --- Dark ---
  shade_claw: { id: 'shade_claw', name: 'Shade Claw', type: 'Dark', cat: 'phys', power: 50, acc: 100, pp: 20 },
  night_hex: { id: 'night_hex', name: 'Night Hex', type: 'Dark', cat: 'spec', power: 70, acc: 95, pp: 12, effect: { status: 'sleep', chance: 0.15 } },
  umbra_bite: { id: 'umbra_bite', name: 'Umbra Bite', type: 'Dark', cat: 'phys', power: 85, acc: 90, pp: 10, drain: 0.25 },
  hollow_echo: { id: 'hollow_echo', name: 'Hollow Echo', type: 'Dark', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spa', stages: -1, target: 'foe' } },

  // --- Light ---
  glimmer_ray: { id: 'glimmer_ray', name: 'Glimmer Ray', type: 'Light', cat: 'spec', power: 45, acc: 100, pp: 25 },
  dawn_blade: { id: 'dawn_blade', name: 'Dawn Blade', type: 'Light', cat: 'phys', power: 75, acc: 95, pp: 12 },
  radiance: { id: 'radiance', name: 'Radiance', type: 'Light', cat: 'spec', power: 95, acc: 90, pp: 8 },
  lumen_blessing: { id: 'lumen_blessing', name: 'Lumen Blessing', type: 'Light', cat: 'status', power: 0, acc: 100, pp: 5, heal: 0.5 },

  // --- Metal ---
  rivet_shot: { id: 'rivet_shot', name: 'Rivet Shot', type: 'Metal', cat: 'phys', power: 45, acc: 100, pp: 25 },
  gear_grind: { id: 'gear_grind', name: 'Gear Grind', type: 'Metal', cat: 'phys', power: 70, acc: 95, pp: 15 },
  magnet_pull: { id: 'magnet_pull', name: 'Magnet Pull', type: 'Metal', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spe', stages: -1, target: 'foe' } },
  iron_maul: { id: 'iron_maul', name: 'Iron Maul', type: 'Metal', cat: 'phys', power: 95, acc: 90, pp: 8 },

  // --- Crystal ---
  shard_fling: { id: 'shard_fling', name: 'Shard Fling', type: 'Crystal', cat: 'spec', power: 45, acc: 100, pp: 25 },
  prism_beam: { id: 'prism_beam', name: 'Prism Beam', type: 'Crystal', cat: 'spec', power: 75, acc: 95, pp: 12 },
  lattice_wall: { id: 'lattice_wall', name: 'Lattice Wall', type: 'Crystal', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spd', stages: 2, target: 'self' } },
  geode_crush: { id: 'geode_crush', name: 'Geode Crush', type: 'Crystal', cat: 'phys', power: 95, acc: 90, pp: 8 },

  // --- Poison ---
  toxin_dart: { id: 'toxin_dart', name: 'Toxin Dart', type: 'Poison', cat: 'spec', power: 40, acc: 100, pp: 25, effect: { status: 'poison', chance: 0.3 } },
  sludge_lash: { id: 'sludge_lash', name: 'Sludge Lash', type: 'Poison', cat: 'phys', power: 65, acc: 95, pp: 15, effect: { status: 'poison', chance: 0.2 } },
  venom_fang: { id: 'venom_fang', name: 'Venom Fang', type: 'Poison', cat: 'phys', power: 80, acc: 90, pp: 10, effect: { status: 'poison', chance: 0.3 } },
  miasma: { id: 'miasma', name: 'Miasma', type: 'Poison', cat: 'status', power: 0, acc: 90, pp: 10, effect: { status: 'poison', chance: 1 } },

  // --- Psychic ---
  mind_ping: { id: 'mind_ping', name: 'Mind Ping', type: 'Psychic', cat: 'spec', power: 45, acc: 100, pp: 25 },
  dream_lance: { id: 'dream_lance', name: 'Dream Lance', type: 'Psychic', cat: 'spec', power: 75, acc: 95, pp: 12, effect: { status: 'sleep', chance: 0.15 } },
  focus_wave: { id: 'focus_wave', name: 'Focus Wave', type: 'Psychic', cat: 'spec', power: 90, acc: 90, pp: 10 },
  psyche_shift: { id: 'psyche_shift', name: 'Psyche Shift', type: 'Psychic', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spa', stages: -1, target: 'foe' } },

  // --- Dragon ---
  scale_slash: { id: 'scale_slash', name: 'Scale Slash', type: 'Dragon', cat: 'phys', power: 55, acc: 100, pp: 20 },
  wyrm_breath: { id: 'wyrm_breath', name: 'Wyrm Breath', type: 'Dragon', cat: 'spec', power: 80, acc: 95, pp: 12 },
  dragon_dive: { id: 'dragon_dive', name: 'Dragon Dive', type: 'Dragon', cat: 'phys', power: 100, acc: 85, pp: 8, recoil: 0.2 },
  elder_roar: { id: 'elder_roar', name: 'Elder Roar', type: 'Dragon', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'atk', stages: 2, target: 'self' } },

  // --- Cosmic ---
  star_needle: { id: 'star_needle', name: 'Star Needle', type: 'Cosmic', cat: 'spec', power: 50, acc: 100, pp: 20 },
  nebula_veil: { id: 'nebula_veil', name: 'Nebula Veil', type: 'Cosmic', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'spd', stages: 1, target: 'self' } },
  gravity_well: { id: 'gravity_well', name: 'Gravity Well', type: 'Cosmic', cat: 'spec', power: 85, acc: 90, pp: 10, effect: { stat: 'spe', stages: -1, target: 'foe', chance: 0.3 } },
  supernova: { id: 'supernova', name: 'Supernova', type: 'Cosmic', cat: 'spec', power: 115, acc: 85, pp: 5, recoil: 0.3 },

  // --- Neutral / utility ---
  tackle: { id: 'tackle', name: 'Tackle', type: 'Earth', cat: 'phys', power: 35, acc: 100, pp: 30 },
  focus_breath: { id: 'focus_breath', name: 'Focus Breath', type: 'Light', cat: 'status', power: 0, acc: 100, pp: 10, effect: { stat: 'atk', stages: 1, target: 'self' } },
  rest: { id: 'rest', name: 'Rest', type: 'Psychic', cat: 'status', power: 0, acc: 100, pp: 5, heal: 0.35, effect: { status: 'sleep', chance: 1, target: 'self' } },
};

export const MOVE_LIST = Object.values(MOVES);

export const getMove = (id) => MOVES[id] || null;
