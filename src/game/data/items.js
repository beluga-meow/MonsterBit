/**
 * Items. `kind` drives where an item appears in the bag:
 * capture | heal | revive | battle | evolve | key | material
 * `icon` is a short glyph drawn by the pixel icon renderer.
 */
export const ITEMS = {
  capture_orb: { id: 'capture_orb', name: 'MonsterBall', kind: 'capture', tier: 1, ball: 1.0, price: 120, sell: 60, icon: 'orb', desc: 'The standard MonsterBall. Reliable against any BitBeast in any region.' },
  swift_ball: { id: 'swift_ball', name: 'SuperBall', kind: 'capture', tier: 2, ball: 1.35, price: 300, sell: 150, icon: 'orb2', desc: 'A reinforced MonsterBall with a stronger lock ring. Catches more often.' },
  dream_ball: { id: 'dream_ball', name: 'MoonBall', kind: 'capture', tier: 3, ball: 1.6, price: 900, sell: 450, icon: 'orb6', desc: 'Cut from moon-glass. It lulls a sleeping BitBeast into a very deep capture.' },
  focus_ball: { id: 'focus_ball', name: 'FocusBall', kind: 'capture', ball: 1.5, price: 420, sell: 210, icon: 'orb3', desc: 'Calibrated for stubborn, high-defense targets.' },
  harmony_ball: { id: 'harmony_ball', name: 'HarmonyBall', kind: 'capture', ball: 1.4, price: 500, sell: 250, icon: 'orb4', desc: 'Hums a bonding frequency. Works better on weakened, calm foes.' },
  storm_ball: { id: 'storm_ball', name: 'StormBall', kind: 'capture', ball: 1.7, price: 760, sell: 380, icon: 'orb5', desc: 'Charged frame. Excellent against Electric and Wind Bitbeasts.' },
  void_ball: { id: 'void_ball', name: 'VoidBall', kind: 'capture', ball: 2.4, price: 1600, sell: 800, icon: 'orb7', desc: 'Folded-space capsule. Powerful, unstable, expensive.' },
  infinity_ball: { id: 'infinity_ball', name: 'InfinityBall', kind: 'capture', ball: 4.0, price: 0, sell: 0, icon: 'orb8', desc: 'Prototype tech from the Skyward Tower. Almost never misses.' },

  small_tonic: { id: 'small_tonic', name: 'Small Tonic', kind: 'heal', heal: 30, price: 80, sell: 40, icon: 'potion', desc: 'Restores 30 HP to one Bitbeast.' },
  large_tonic: { id: 'large_tonic', name: 'Large Tonic', kind: 'heal', heal: 90, price: 260, sell: 130, icon: 'potion2', desc: 'Restores 90 HP to one Bitbeast.' },
  full_tonic: { id: 'full_tonic', name: 'Full Tonic', kind: 'heal', full: true, price: 700, sell: 350, icon: 'potion3', desc: 'Fully restores HP and clears status problems.' },
  revive_seed: { id: 'revive_seed', name: 'Revive Seed', kind: 'revive', revive: 0.5, price: 400, sell: 200, icon: 'seed', desc: 'Revives a fainted Bitbeast with half its HP.' },

  antidote: { id: 'antidote', name: 'Antidote', kind: 'heal', cure: 'poison', price: 100, sell: 50, icon: 'vial', desc: 'Cures poison.' },
  thaw_spray: { id: 'thaw_spray', name: 'Thaw Spray', kind: 'heal', cure: 'freeze', price: 100, sell: 50, icon: 'vial', desc: 'Cures freeze.' },
  wake_salt: { id: 'wake_salt', name: 'Wake Salt', kind: 'heal', cure: 'sleep', price: 100, sell: 50, icon: 'vial', desc: 'Wakes a sleeping Bitbeast.' },
  burn_salve: { id: 'burn_salve', name: 'Burn Salve', kind: 'heal', cure: 'burn', price: 100, sell: 50, icon: 'vial', desc: 'Cures a burn.' },
  spark_gel: { id: 'spark_gel', name: 'Spark Gel', kind: 'heal', cure: 'paralyze', price: 100, sell: 50, icon: 'vial', desc: 'Cures paralysis.' },

  atk_chip: { id: 'atk_chip', name: 'Power Chip', kind: 'battle', stages: { stat: 'atk', stages: 2 }, price: 500, sell: 250, icon: 'chip', desc: 'Sharply raises attack for the rest of the battle.' },
  def_chip: { id: 'def_chip', name: 'Guard Chip', kind: 'battle', stages: { stat: 'def', stages: 2 }, price: 500, sell: 250, icon: 'chip', desc: 'Sharply raises defense for the rest of the battle.' },
  spe_chip: { id: 'spe_chip', name: 'Surge Chip', kind: 'battle', stages: { stat: 'spe', stages: 2 }, price: 500, sell: 250, icon: 'chip', desc: 'Sharply raises speed for the rest of the battle.' },

  ember_stone: { id: 'ember_stone', name: 'Ember Stone', kind: 'evolve', for: ['Fire'], price: 1500, sell: 750, icon: 'stone_fire', desc: 'A warm evolution catalyst for Fire Bitbeasts.' },
  tide_stone: { id: 'tide_stone', name: 'Tide Stone', kind: 'evolve', for: ['Water'], price: 1500, sell: 750, icon: 'stone_water', desc: 'A smooth evolution catalyst for Water Bitbeasts.' },
  bloom_stone: { id: 'bloom_stone', name: 'Bloom Stone', kind: 'evolve', for: ['Grass'], price: 1500, sell: 750, icon: 'stone_grass', desc: 'A living evolution catalyst for Grass Bitbeasts.' },
  storm_stone: { id: 'storm_stone', name: 'Storm Stone', kind: 'evolve', for: ['Electric', 'Wind'], price: 1800, sell: 900, icon: 'stone_storm', desc: 'A crackling evolution catalyst for Electric and Wind Bitbeasts.' },
  frost_stone: { id: 'frost_stone', name: 'Frost Stone', kind: 'evolve', for: ['Ice'], price: 1500, sell: 750, icon: 'stone_ice', desc: 'A cold evolution catalyst for Ice Bitbeasts.' },
  prism_stone: { id: 'prism_stone', name: 'Prism Stone', kind: 'evolve', for: ['Crystal', 'Light'], price: 2200, sell: 1100, icon: 'stone_crystal', desc: 'A faceted evolution catalyst for Crystal and Light Bitbeasts.' },
  umbra_stone: { id: 'umbra_stone', name: 'Umbra Stone', kind: 'evolve', for: ['Dark', 'Poison'], price: 2200, sell: 1100, icon: 'stone_dark', desc: 'A shadowed catalyst for Dark and Poison Bitbeasts.' },
  core_stone: { id: 'core_stone', name: 'Core Stone', kind: 'evolve', for: ['Metal', 'Earth'], price: 2000, sell: 1000, icon: 'stone_metal', desc: 'A dense catalyst for Metal and Earth Bitbeasts.' },
  astral_stone: { id: 'astral_stone', name: 'Astral Stone', kind: 'evolve', for: ['Cosmic', 'Psychic', 'Dragon'], price: 3200, sell: 1600, icon: 'stone_cosmic', desc: 'A stellar catalyst for Cosmic, Psychic and Dragon Bitbeasts.' },

  dex_license: { id: 'dex_license', name: 'BitDex License', kind: 'key', price: 0, sell: 0, icon: 'dex', desc: 'Certified in Bitville. Records every BitBeast you meet.' },
  verdant_pass: { id: 'verdant_pass', name: 'Verdant Pass', kind: 'key', price: 0, sell: 0, icon: 'key', desc: 'Opens the gate from Verdantia to Route 2.' },
  meadow_badge: { id: 'meadow_badge', name: 'Meadow Badge', kind: 'key', price: 0, sell: 0, icon: 'badge', desc: 'Guardian Sil of Verdantia recognised your team.' },
  mystic_badge: { id: 'mystic_badge', name: 'Mystic Badge', kind: 'key', price: 0, sell: 0, icon: 'badge', desc: 'Guardian Ione of the Mystic Forest recognised your team.' },
  frost_lantern: { id: 'frost_lantern', name: 'Frost Lantern', kind: 'key', price: 0, sell: 0, icon: 'lantern', desc: 'A cold blue lamp. Lights the path to Frostpeak Range.' },
  ember_badge: { id: 'ember_badge', name: 'Ember Badge', kind: 'key', price: 0, sell: 0, icon: 'badge', desc: 'Proof of victory at the Ember Volcano trial.' },
  harbor_seal: { id: 'harbor_seal', name: 'Harbor Seal', kind: 'key', price: 0, sell: 0, icon: 'badge', desc: 'Techno Harbor clearance for the swamp ferry.' },
  swamp_charm: { id: 'swamp_charm', name: 'Swamp Charm', kind: 'key', price: 0, sell: 0, icon: 'charm', desc: 'Wards off the worst of the Toxic Swamp mist.' },
  desert_compass: { id: 'desert_compass', name: 'Desert Compass', kind: 'key', price: 0, sell: 0, icon: 'compass', desc: 'Points toward the ruins beneath the sands.' },
  ruin_key: { id: 'ruin_key', name: 'Ruin Key', kind: 'key', price: 0, sell: 0, icon: 'key', desc: 'An ancient key humming with Cosmic energy.' },
  tower_crest: { id: 'tower_crest', name: 'Tower Crest', kind: 'key', price: 0, sell: 0, icon: 'crest', desc: 'Required to climb the Skyward Tower.' },

  amber_scale: { id: 'amber_scale', name: 'Amber Scale', kind: 'material', price: 0, sell: 300, icon: 'scale', desc: 'A warm scale shed by a dragon. Traders pay well.' },
  moon_shard: { id: 'moon_shard', name: 'Moon Shard', kind: 'material', price: 0, sell: 250, icon: 'shard', desc: 'A cold sliver that glows at night.' },
  circuit_scrap: { id: 'circuit_scrap', name: 'Circuit Scrap', kind: 'material', price: 0, sell: 180, icon: 'scrap', desc: 'Useful salvage from the Harbor ruins.' },
  bog_moss: { id: 'bog_moss', name: 'Bog Moss', kind: 'material', price: 0, sell: 160, icon: 'moss', desc: 'A pungent moss. Alchemists love it.' },
  star_dust: { id: 'star_dust', name: 'Star Dust', kind: 'material', price: 0, sell: 900, icon: 'dust', desc: 'Cosmic residue. Extremely rare.' },
};

export const ITEM_LIST = Object.values(ITEMS);
export const getItem = (id) => ITEMS[id] || null;

export const CAPTURE_ITEMS = ITEM_LIST.filter((i) => i.kind === 'capture');
