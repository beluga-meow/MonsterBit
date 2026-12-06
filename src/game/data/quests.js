/**
 * Quest catalogue. Objectives are event-driven so the same definitions can be
 * validated by a server later: talk to an NPC, defeat N Bitbeasts, catch a
 * species, hold an item, or reach a region.
 */
export const QUESTS = {
  first_friend: {
    id: 'first_friend', title: 'A First Friend', giver: 'professor',
    desc: 'Professor Pixel wants to see how you and your new partner work together.',
    steps: [{ type: 'defeat', target: 'any', count: 2, label: 'Win 2 wild battles' }],
    rewards: { money: 300, items: { small_tonic: 3, capture_orb: 5 } },
    requires: [],
  },
  gatekeeper_favour: {
    id: 'gatekeeper_favour', title: "The Gatekeeper's Favour", giver: 'gatekeeper',
    desc: 'Warden Sil drains the Mystic gate when the meadow is safe. Prove the meadow is safe.',
    steps: [
      { type: 'defeat', target: 'any', count: 3, label: 'Defeat 3 wild Bitbeasts' },
      { type: 'talk', target: 'gatekeeper', count: 1, label: 'Report back to Warden Sil' },
    ],
    rewards: { money: 500, items: { verdant_pass: 1, capture_orb: 3 } },
    requires: ['first_friend'],
  },
  ember_trial: {
    id: 'ember_trial', title: 'The Ember Trial', giver: 'ember_leader',
    desc: 'Trial-Keeper Roka tests any trainer who climbs the volcano.',
    steps: [
      { type: 'talk', target: 'ember_leader', count: 1, label: 'Speak with Trial-Keeper Roka' },
      { type: 'defeat', target: 'ember_leader', count: 1, label: 'Defeat Roka in the trial' },
    ],
    rewards: { money: 1200, items: { ember_badge: 1, ember_stone: 1, large_tonic: 2 } },
    requires: [],
  },
  static_trouble: {
    id: 'static_trouble', title: 'Static in the Harbor', giver: 'harbor_engineer',
    desc: 'The harbor grid is unstable and something in the substation is upset.',
    steps: [
      { type: 'defeat', target: 'MB040', count: 1, label: 'Calm a Circuitrix' },
      { type: 'talk', target: 'harbor_engineer', count: 1, label: 'Report to Engineer Bo' },
    ],
    rewards: { money: 900, items: { harbor_seal: 1, atk_chip: 1 } },
    requires: [],
  },
  sleeping_bog: {
    id: 'sleeping_bog', title: 'The Sleeping Bog', giver: 'swamp_hermit',
    desc: 'The swamp has been holding its breath. The hermit wants proof it can still breathe.',
    steps: [
      { type: 'defeat', target: 'MB045', count: 1, label: 'Face a Mirebeast' },
      { type: 'talk', target: 'swamp_hermit', count: 1, label: 'Return to the hermit' },
    ],
    rewards: { money: 800, items: { swamp_charm: 1, full_tonic: 1 } },
    requires: [],
  },
  beneath_the_sands: {
    id: 'beneath_the_sands', title: 'Beneath the Sands', giver: 'desert_cartographer',
    desc: 'Cartographer Iza has found a door under the dunes and cannot open it.',
    steps: [
      { type: 'talk', target: 'desert_cartographer', count: 1, label: 'Read Iza\'s survey' },
      { type: 'item', target: 'ruin_key', count: 1, label: 'Find the Ruin Key' },
      { type: 'region', target: 'ruins', count: 1, label: 'Enter the Ancient Ruins' },
    ],
    rewards: { money: 1500, items: { desert_compass: 1, prism_stone: 1 } },
    requires: [],
  },
  tower_crest: {
    id: 'tower_crest', title: 'The Skyward Crest', giver: 'ruin_guardian',
    desc: 'The tower will only open for someone carrying the crest of the ruins.',
    steps: [
      { type: 'defeat', target: 'MB062', count: 1, label: 'Defeat the Runeclast' },
      { type: 'item', target: 'tower_crest', count: 1, label: 'Claim the Tower Crest' },
    ],
    rewards: { money: 2500, items: { tower_crest: 1, infinity_ball: 3 } },
    requires: [],
  },

  /* ------------------------------------------------------------ Phase 2 */
  dex_exam: {
    id: 'dex_exam', title: 'License to Train', giver: 'examiner',
    desc: 'Examiner Orla will issue a MonsterDex License to anyone who passes her three-question examination.',
    steps: [
      { type: 'talk', target: 'examiner', count: 1, label: 'Speak with Examiner Orla' },
      { type: 'exam', target: 'dex_exam', count: 1, label: 'Pass the MonsterDex examination' },
    ],
    rewards: { money: 400, items: { capture_orb: 5, small_tonic: 2 } },
    requires: [],
  },
  route1_patrol: {
    id: 'route1_patrol', title: 'First Patrol', giver: 'route1_scout',
    desc: 'Scout Lys keeps Route 1 clear for new trainers and wants a hand with the wild Bitbeasts.',
    steps: [
      { type: 'talk', target: 'route1_scout', count: 1, label: 'Volunteer with Scout Lys' },
      { type: 'defeat', target: 'any', count: 3, label: 'Defeat 3 wild Bitbeasts' },
      { type: 'talk', target: 'route1_scout', count: 1, label: 'Report back to Scout Lys' },
    ],
    rewards: { money: 350, items: { capture_orb: 3, large_tonic: 1 } },
    requires: [],
  },
  guardian_sil: {
    id: 'guardian_sil', title: 'Guardian of the Meadow', giver: 'gatekeeper',
    desc: 'Warden Sil has watched long enough. Beat her team to earn the Meadow Badge.',
    steps: [
      { type: 'defeat', target: 'gatekeeper', count: 1, label: 'Defeat Guardian Sil' },
    ],
    rewards: { money: 800, items: { meadow_badge: 1, bloom_stone: 1, large_tonic: 2 } },
    requires: ['gatekeeper_favour'],
  },
  route2_tracks: {
    id: 'route2_tracks', title: 'Tracks on Route 2', giver: 'route2_ranger',
    desc: 'Ranger Tamsin found fresh tracks under the old trees and wants the path made safe.',
    steps: [
      { type: 'talk', target: 'route2_ranger', count: 1, label: 'Read Ranger Tamsin\'s report' },
      { type: 'defeat', target: 'any', count: 3, label: 'Clear 3 wild Bitbeasts from Route 2' },
      { type: 'talk', target: 'route2_ranger', count: 1, label: 'Report back to Ranger Tamsin' },
    ],
    rewards: { money: 500, items: { swift_ball: 2, large_tonic: 1 } },
    requires: ['gatekeeper_favour'],
  },
  guardian_mystic: {
    id: 'guardian_mystic', title: 'Guardian of the Mystic', giver: 'mystic_guardian',
    desc: 'Guardian Ione guards the heart of Mystic Forest. Only a proven trainer may ask for the Mystic Badge.',
    steps: [
      { type: 'defeat', target: 'mystic_guardian', count: 1, label: 'Defeat Guardian Ione' },
    ],
    rewards: { money: 1200, items: { mystic_badge: 1, moon_shard: 1, large_tonic: 2 } },
    requires: ['guardian_sil'],
  },
};

export const QUEST_LIST = Object.values(QUESTS);

export const ACHIEVEMENTS = {
  first_catch: { id: 'first_catch', name: 'First Catch', desc: 'Capture your first Bitbeast.' },
  ten_caught: { id: 'ten_caught', name: 'Field Researcher', desc: 'Catch 10 different species.' },
  quarter_dex: { id: 'quarter_dex', name: 'Dex Builder', desc: 'Catch 25% of the known roster.' },
  level_20: { id: 'level_20', name: 'Seasoned Partner', desc: 'Raise a Bitbeast to level 20.' },
  evolve_first: { id: 'evolve_first', name: 'New Shape', desc: 'Evolve a Bitbeast for the first time.' },
  badge_ember: { id: 'badge_ember', name: 'Through the Fire', desc: 'Earn the Ember Badge.' },
  ruin_delver: { id: 'ruin_delver', name: 'Ruin Delver', desc: 'Reach the Ancient Ruins.' },
  tower_climber: { id: 'tower_climber', name: 'Above the Clouds', desc: 'Reach the Skyward Tower.' },
  legendary_seen: { id: 'legendary_seen', name: 'Legend Witness', desc: 'Encounter a Legendary Bitbeast.' },
  rich_trainer: { id: 'rich_trainer', name: 'Well Funded', desc: 'Hold 5,000 credits.' },
};

export const ACHIEVEMENT_LIST = Object.values(ACHIEVEMENTS);
