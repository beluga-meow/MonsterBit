/**
 * Abilities are declarative so the battle engine (and later the server) can read
 * them without special-casing each creature.
 *
 * mods:
 *   typeBoost   {Type: 0.25}  -> +25% damage with that element
 *   taken       {phys: -0.15} -> incoming damage modifier by category
 *   immune      [status]      -> status effects that cannot land
 *   statBoost   {spe: 0.15}   -> flat multiplier on the computed stat
 *   critBonus   0.06          -> added critical-hit chance
 *   statusBoost {burn: 0.2}   -> extra chance to inflict a status
 *   lowHpPower  0.3           -> damage bonus while at <= 1/3 HP
 *   contactStatus 'paralyze'  -> chance to paralyze a physical attacker
 */
export const ABILITIES = {
  blaze_heart: { id: 'blaze_heart', name: 'Blaze Heart', desc: 'Fire moves deal 25% more damage.', mods: { typeBoost: { Fire: 0.25 } } },
  torrent_veil: { id: 'torrent_veil', name: 'Torrent Veil', desc: 'Water moves deal 25% more damage.', mods: { typeBoost: { Water: 0.25 } } },
  verdant_bond: { id: 'verdant_bond', name: 'Verdant Bond', desc: 'Grass moves are 25% stronger; heals a little each turn.', mods: { typeBoost: { Grass: 0.25 }, regen: 1 / 16 } },
  static_field: { id: 'static_field', name: 'Static Field', desc: 'May paralyze attackers on contact.', mods: { contactStatus: 'paralyze' } },
  stone_hide: { id: 'stone_hide', name: 'Stone Hide', desc: 'Takes 15% less physical damage.', mods: { taken: { phys: -0.15 } } },
  glacial_shell: { id: 'glacial_shell', name: 'Glacial Shell', desc: 'Cannot be frozen; Ice damage taken is reduced.', mods: { immune: ['freeze'], taken: { Ice: -0.2 } } },
  windrider: { id: 'windrider', name: 'Windrider', desc: '15% faster than its stats suggest.', mods: { statBoost: { spe: 0.15 } } },
  nightstalker: { id: 'nightstalker', name: 'Nightstalker', desc: 'Dark moves crit more often.', mods: { typeBoost: { Dark: 0.25 }, critBonus: 0.06 } },
  radiant_core: { id: 'radiant_core', name: 'Radiant Core', desc: 'Light moves are stronger; cannot sleep.', mods: { typeBoost: { Light: 0.25 }, immune: ['sleep'] } },
  magnetized: { id: 'magnetized', name: 'Magnetized', desc: 'Metal moves are stronger; cannot be paralyzed.', mods: { typeBoost: { Metal: 0.2 }, immune: ['paralyze'] } },
  prismatic: { id: 'prismatic', name: 'Prismatic', desc: 'Crystal moves are stronger; sharper special defense.', mods: { typeBoost: { Crystal: 0.25 }, statBoost: { spd: 0.1 } } },
  toxic_blood: { id: 'toxic_blood', name: 'Toxic Blood', desc: 'Immune to poison; Poison moves are stronger.', mods: { typeBoost: { Poison: 0.2 }, immune: ['poison'] } },
  mindlink: { id: 'mindlink', name: 'Mindlink', desc: 'Psychic moves are stronger; cannot sleep.', mods: { typeBoost: { Psychic: 0.25 }, immune: ['sleep'] } },
  dragonblood: { id: 'dragonblood', name: 'Dragonblood', desc: 'Dragon moves and attack are boosted.', mods: { typeBoost: { Dragon: 0.25 }, statBoost: { atk: 0.1 } } },
  cosmic_echo: { id: 'cosmic_echo', name: 'Cosmic Echo', desc: 'Cosmic moves are stronger; slightly faster.', mods: { typeBoost: { Cosmic: 0.25 }, statBoost: { spe: 0.1 } } },
  keystone: { id: 'keystone', name: 'Keystone', desc: 'Super-effective hits hurt 20% less.', mods: { superEffectiveGuard: 0.2 } },
  aura_guard: { id: 'aura_guard', name: 'Aura Guard', desc: 'Takes 15% less special damage.', mods: { taken: { spec: -0.15 } } },
  last_stand: { id: 'last_stand', name: 'Last Stand', desc: 'Deals 30% more damage below a third HP.', mods: { lowHpPower: 0.3 } },
  predator: { id: 'predator', name: 'Predator', desc: 'Deals 20% more damage to weakened foes.', mods: {} },
  swarm_instinct: { id: 'swarm_instinct', name: 'Swarm Instinct', desc: 'Multi-hit moves hit once more.', mods: {} },
};

export const getAbility = (id) => ABILITIES[id] || null;
