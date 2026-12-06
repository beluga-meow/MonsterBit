/**
 * World data: regions, their gates, inhabitants, chests and encounter tables.
 *
 * Tile maps are generated from these recipes (see systems/mapgen.js). Entity
 * coordinates are tile positions; the generator clears a walkable pad and a path
 * to the main road for each one, so nothing is ever stranded.
 */
const W = { x: 2, y: 11 };
const E = { x: 31, y: 11 };
const N = { x: 17, y: 2 };
const S = { x: 17, y: 19 };

const trainer = (id, name, x, y, lines, team, reward, sprite = 'trainer') => ({
  id, name, x, y, sprite, role: 'trainer', lines, team, reward,
});
const npc = (id, name, x, y, sprite, lines, extra = {}) => ({ id, name, x, y, sprite, role: 'npc', lines, ...extra });

export const REGIONS = {
  city: {
    id: 'city', name: 'Bitville', subtitle: 'Home of the very first MonsterBall', biome: 'city',
    levels: [2, 4], music: 'town', safe: true, spawn: W,
    encounters: [],
    exits: [
      { x: W.x, y: W.y, to: 'route1', spawn: { x: 29, y: 11 }, label: 'Route 1', requires: { item: 'dex_license' } },
      { x: 6, y: 11, to: 'home', spawn: { x: 4, y: 12 }, label: "Rookie's House" },
      { x: 10, y: 11, to: 'hospital', spawn: { x: 4, y: 12 }, label: 'BitCare Hospital' },
      { x: 14, y: 11, to: 'mart', spawn: { x: 4, y: 12 }, label: 'MonsterMart' },
      { x: 18, y: 11, to: 'lab', spawn: { x: 4, y: 12 }, label: 'Pixel Lab' },
      { x: 22, y: 11, to: 'exam', spawn: { x: 4, y: 12 }, label: 'Licensing Office' },
    ],
    npcs: [
      npc('professor', 'Professor Pixel', 8, 12, 'professor', [
        'Ah, there you are. That partner of yours chose you the moment you opened the gift box.',
        'Take the BitDex. It records every BitBeast you meet — and, I suspect, more than that.',
        'The meadows are west of town. Warden Sil will open the forest gate once she trusts you.',
      ], { quest: 'first_friend', gives: { capture_orb: 5, small_tonic: 2 } }),
      npc('rival', 'Rook', 24, 12, 'rival', [
        'Pixel gave you one too? Hm.',
        'Fine. Meet me in the meadows and we will see whose BitBeast is actually worth the bit entry.',
      ], { battle: { team: [{ species: 'MB007', level: 5 }], reward: 300, name: 'Rival Rook' } }),
      npc('pixie', 'Pixie', 12, 12, 'villager', [
        'You picked one already? I still do not know which of the three is right for me.',
        'Pixel says the BitBeast picks the trainer. That sounds like something people say so you stop asking.',
      ]),
      npc('city_elder', 'Elder Maru', 20, 12, 'elder', [
        'The tower has been quiet for eleven years. Quiet is not the same as empty.',
        'When you reach the ruins, look up. The answer is carved in the ceiling, not the floor.',
      ]),
    ],
    chests: [
      { id: 'city_chest', x: 26, y: 15, item: 'capture_orb', qty: 3 },
      { id: 'city_chest2', x: 6, y: 6, item: 'small_tonic', qty: 2 },
    ],
  },

  /* ------------------------------------------------- Bitville interiors */
  home: {
    id: 'home', name: 'Rookie House', subtitle: 'It smells like breakfast in here', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 12 },
    encounters: [],
    exits: [
      { x: 2, y: 11, to: 'city', spawn: { x: 6, y: 12 }, label: 'Bitville' },
      { x: 17, y: 2, to: 'room', spawn: { x: 4, y: 12 }, label: "Rookie's Room" },
    ],
    npcs: [
      npc('mom', 'Mom', 10, 12, 'villager', [
        'Up already? Your friends are waiting in your room, you know.',
        'Leave your BitBeasts with me and I will patch them up. Free of charge — I am your mother.',
      ], { heal: true }),
      npc('home_tv', 'Old TV', 24, 12, 'sign', [
        'A documentary about the Moon is playing. The narrator sounds worried.',
        '"...and tonight, for the first time in a century, the Moon will appear to crack."',
      ]),
    ],
    chests: [
      { id: 'home_chest', x: 26, y: 12, item: 'small_tonic', qty: 2 },
    ],
  },

  room: {
    id: 'room', name: "Rookie's Room", subtitle: 'Your adventure starts here', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 11 },
    encounters: [],
    exits: [{ x: 2, y: 11, to: 'home', spawn: { x: 17, y: 4 }, label: 'Downstairs' }],
    npcs: [
      npc('room_poster', 'Contest Poster', 26, 12, 'sign', [
        'A faded poster: "LUNARA LEAGUE — EIGHT GUARDIANS. ONE CHAMPION."',
        'Somebody has drawn little horns on the Champion.',
      ]),
    ],
    chests: [
      { id: 'gift_box', x: 20, y: 12, item: 'capture_orb', qty: 5 },
      { id: 'room_chest', x: 26, y: 6, item: 'small_tonic', qty: 3 },
    ],
  },

  hospital: {
    id: 'hospital', name: 'BitCare Hospital', subtitle: 'Free healing, no questions', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 12 },
    encounters: [],
    exits: [{ x: 2, y: 11, to: 'city', spawn: { x: 10, y: 12 }, label: 'Bitville' }],
    npcs: [
      npc('healer', 'Nurse Bibi', 16, 12, 'healer', [
        'Your BitBeasts look tired. Put the whole team on the counter, I can patch them up.',
        'There. All better. Come back any time — healing is always free here.',
      ], { heal: true }),
      npc('hospital_clerk', 'Receptionist Tam', 24, 12, 'villager', [
        'BitCare treats BitBeasts and trainers alike. Mostly trainers who forgot to heal before a Guardian.',
      ]),
    ],
    chests: [{ id: 'hospital_chest', x: 28, y: 6, item: 'revive_seed', qty: 1 }],
  },

  mart: {
    id: 'mart', name: 'MonsterMart', subtitle: 'Everything a Rookie Trainer needs', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 12 },
    encounters: [],
    exits: [{ x: 2, y: 11, to: 'city', spawn: { x: 14, y: 12 }, label: 'Bitville' }],
    npcs: [
      npc('shop_city', 'Shopkeeper Fenn', 16, 12, 'shop', [
        'MonsterBalls, tonics, and the occasional terrible idea. What will it be?',
      ], {
        shop: ['capture_orb', 'swift_ball', 'small_tonic', 'large_tonic', 'antidote', 'burn_salve', 'thaw_spray', 'wake_salt', 'spark_gel'],
      }),
      npc('mart_clerk', 'Stock Clerk Ivo', 24, 12, 'villager', [
        'A SuperBall is just a MonsterBall that went to the gym. The MoonBall is the one that works at night.',
      ]),
    ],
    chests: [{ id: 'mart_chest', x: 28, y: 6, item: 'capture_orb', qty: 2 }],
  },

  lab: {
    id: 'lab', name: 'Pixel Lab', subtitle: 'Where the BitDex was invented', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 12 },
    encounters: [],
    exits: [{ x: 2, y: 11, to: 'city', spawn: { x: 18, y: 12 }, label: 'Bitville' }],
    npcs: [
      npc('lab_pixel', 'Professor Pixel', 16, 12, 'professor', [
        'The three starters in that box are not pets. They are choices.',
        'Whichever one followed you out of the box will follow you to the Moon if it has to.',
      ]),
      npc('lab_assistant', 'Assistant Wren', 24, 12, 'engineer', [
        'The BitDex is a camera, a notebook and a very stubborn database in one small brick.',
        'Do not drop it in a river. We only built the one.',
      ]),
    ],
    chests: [{ id: 'lab_chest', x: 28, y: 6, item: 'swift_ball', qty: 2 }],
  },

  exam: {
    id: 'exam', name: 'Licensing Office', subtitle: 'Where Rookie Trainers become certified', biome: 'interior',
    interior: true, levels: [1, 1], music: 'town', safe: true, spawn: { x: 4, y: 12 },
    encounters: [],
    exits: [{ x: 2, y: 11, to: 'city', spawn: { x: 22, y: 12 }, label: 'Bitville' }],
    npcs: [
      npc('examiner', 'Examiner Orla', 16, 12, 'professor', [
        'A MonsterDex License is not a trophy. It is a promise that you record what you meet and release what you cannot care for.',
        'Three questions. Two correct answers. Then the license is yours.',
      ], { exam: true, quest: 'dex_exam', afterLines: [
        'License renewed and in good standing. Route 1 is west of Bitville.',
        'Your BitDex records every BitBeast you meet. Use it well.',
      ] }),
      npc('exam_clerk', 'Clerk Ada', 24, 12, 'villager', [
        'Every licensed trainer in Lunara sat that exam. Most of them passed on the second try.',
        'The ones who did not are still standing outside arguing with the questions.',
      ]),
    ],
    chests: [{ id: 'exam_chest', x: 28, y: 6, item: 'small_tonic', qty: 2 }],
  },

  /* ---------------------------------------------------- Route 1 / Route 2 */
  route1: {
    id: 'route1', name: 'Route 1', subtitle: 'The first step out of Bitville', biome: 'meadow',
    levels: [3, 7], music: 'field', spawn: { x: 4, y: 11 },
    encounters: [
      { species: 'MB001', weight: 24, min: 3, max: 6 },
      { species: 'MB004', weight: 24, min: 3, max: 6 },
      { species: 'MB007', weight: 20, min: 3, max: 6 },
      { species: 'MB010', weight: 18, min: 4, max: 7 },
      { species: 'MB014', weight: 14, min: 5, max: 7 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'city', spawn: { x: 2, y: 11 }, label: 'Bitville' },
      { x: E.x, y: E.y, to: 'verdantia', spawn: { x: 4, y: 11 }, label: 'Verdantia Meadows' },
    ],
    npcs: [
      npc('route1_scout', 'Scout Lys', 10, 10, 'villager', [
        'Route 1 is the first real road out of Bitville. It is also where every new trainer learns that tall grass bites back.',
        'Clear out three wild Bitbeasts and I will mark the route safe on the board.',
      ], { quest: 'route1_patrol' }),
      trainer('route1_trainer', 'Hiker Bram', 21, 13, [
        'You walked all the way from Bitville? Then you have earned a warm-up battle.',
        'Hah! Good. Keep that team fed and you will reach Verdantia before sundown.',
      ], [{ species: 'MB010', level: 5 }, { species: 'MB012', level: 6 }], 220, 'villager'),
      npc('route1_sign', 'Route Marker', 17, 13, 'sign', [
        'EAST: Verdantia Meadows. Guardians do not take walk-ins.',
        'WEST: Bitville. Licensing Office on the main street.',
      ]),
    ],
    chests: [{ id: 'route1_chest', x: 27, y: 5, item: 'capture_orb', qty: 3 }],
  },

  route2: {
    id: 'route2', name: 'Route 2', subtitle: 'The path beneath the old trees', biome: 'forest',
    levels: [7, 12], music: 'field', spawn: { x: 4, y: 11 },
    encounters: [
      { species: 'MB016', weight: 26, min: 8, max: 11 },
      { species: 'MB018', weight: 26, min: 8, max: 12 },
      { species: 'MB020', weight: 22, min: 8, max: 11 },
      { species: 'MB014', weight: 14, min: 7, max: 10 },
      { species: 'MB022', weight: 12, min: 10, max: 12 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'verdantia', spawn: { x: 29, y: 11 }, label: 'Verdantia Meadows' },
      { x: E.x, y: E.y, to: 'mystic', spawn: { x: 3, y: 11 }, label: 'Mystic Forest' },
    ],
    npcs: [
      npc('route2_ranger', 'Ranger Tamsin', 12, 10, 'engineer', [
        'Something bigger than a Sporeling walked through here last night. The tracks go straight toward Mystic Forest.',
        'Clear three wild Bitbeasts off the path and I will log the route as passable.',
      ], { quest: 'route2_tracks' }),
      trainer('route2_trainer', 'Trapper Jun', 24, 13, [
        'The old trees keep the road narrow. That means every trainer who passes has to say hello to me.',
        'You said hello properly. Take the story with you.',
      ], [{ species: 'MB018', level: 9 }, { species: 'MB020', level: 10 }], 450, 'trainer'),
      npc('route2_sign', 'Mossy Marker', 17, 13, 'sign', [
        'EAST: Mystic Forest. The Guardian does not accept appointments.',
        'WEST: Verdantia Meadows. Warden Sil holds the gate.',
      ]),
    ],
    chests: [{ id: 'route2_chest', x: 27, y: 6, item: 'large_tonic', qty: 1 }],
  },

  verdantia: {
    id: 'verdantia', name: 'Verdantia Meadows', subtitle: 'Where every journey starts', biome: 'meadow',
    levels: [2, 6], music: 'field', spawn: { x: 4, y: 11 },
    encounters: [
      { species: 'MB001', weight: 22, min: 2, max: 5 },
      { species: 'MB004', weight: 22, min: 2, max: 5 },
      { species: 'MB007', weight: 16, min: 2, max: 5 },
      { species: 'MB010', weight: 18, min: 3, max: 6 },
      { species: 'MB012', weight: 16, min: 3, max: 6 },
      { species: 'MB014', weight: 6, min: 4, max: 6 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'route1', spawn: { x: 29, y: 11 }, label: 'Route 1' },
      { x: E.x, y: E.y, to: 'route2', spawn: { x: 3, y: 11 }, label: 'Route 2', requires: { item: 'verdant_pass' } },
      { x: N.x, y: N.y, to: 'ember', spawn: { x: 17, y: 19 }, label: 'Ember Volcano' },
    ],
    npcs: [
      npc('gatekeeper', 'Warden Sil', 27, 10, 'warden', [
        'The Mystic gate stays shut while the meadow is restless.',
        'Clear out a few wild Bitbeasts and I will open it for you.',
      ], {
        quest: 'gatekeeper_favour',
        guardian: {
          quest: 'guardian_sil',
          name: 'Guardian Sil',
          team: [{ species: 'MB002', level: 9 }, { species: 'MB010', level: 9 }],
          reward: 800,
          lines: [
            'You cleared the meadow. That was the first test. This is the second.',
            'My team has guarded this gate for six years. Show me you can make it move.',
          ],
          after: ['The Meadow Badge is yours. Route 2 is east, and the gate is already open.'],
        },
      }),
      trainer('meadow_trainer', 'Youngster Pip', 11, 13, [
        'My Pebbun and I practise here every morning!',
        'You are pretty good. Take some of my allowance — I insist.',
      ], [{ species: 'MB010', level: 5 }, { species: 'MB012', level: 6 }], 250, 'villager'),
      npc('meadow_sign', 'Trail Marker', 17, 13, 'sign', [
        'NORTH: Ember Volcano. Bring water. Bring more water.',
        'EAST: Route 2, then Mystic Forest. Warden Sil holds the gate.',
        'WEST: Bitville.',
      ]),
      npc('meadow_herbalist', 'Herbalist Sef', 7, 9, 'villager', [
        'Tall grass hides Bitbeasts. Walk through it and one will find you.',
        'Weakened Bitbeasts are far easier to capture. Try a tonic on your own team first, though.',
      ]),
    ],
    chests: [
      { id: 'verdantia_chest', x: 24, y: 5, item: 'capture_orb', qty: 4 },
      { id: 'verdantia_chest2', x: 6, y: 17, item: 'small_tonic', qty: 2 },
      { id: 'verdantia_chest3', x: 30, y: 6, item: 'moon_shard', qty: 1 },
    ],
  },

  mystic: {
    id: 'mystic', name: 'Mystic Forest', subtitle: 'Where the trees keep secrets', biome: 'forest',
    levels: [6, 12], music: 'field', spawn: { x: 3, y: 11 },
    encounters: [
      { species: 'MB016', weight: 20, min: 6, max: 11 },
      { species: 'MB018', weight: 25, min: 7, max: 12 },
      { species: 'MB020', weight: 20, min: 6, max: 11 },
      { species: 'MB022', weight: 15, min: 8, max: 12 },
      { species: 'MB023', weight: 10, min: 9, max: 12 },
      { species: 'MB014', weight: 10, min: 6, max: 9 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'route2', spawn: { x: 29, y: 11 }, label: 'Route 2' },
      { x: N.x, y: N.y, to: 'frostpeak', spawn: { x: 17, y: 19 }, label: 'Frostpeak Range' },
    ],
    npcs: [
      npc('mystic_guardian', 'Guardian Ione', 25, 10, 'warden', [
        'The forest does not hand out badges. It grows them, slowly, out of everyone who walks this far.',
        'Defeat me and the Mystic Badge is yours. The trees will be watching.',
      ], {
        guardian: {
          quest: 'guardian_mystic',
          name: 'Guardian Ione',
          team: [{ species: 'MB018', level: 12 }, { species: 'MB023', level: 13 }],
          reward: 1200,
          lines: [
            'You carry the Meadow Badge. Sil does not give those to just anyone.',
            'Then let the forest see what the meadow sent it.',
          ],
          after: ['The Mystic Badge is yours. Go north when you are ready for the mountain.'],
        },
        lines: [
          'The Mystic Badge belongs to trainers who have earned the Meadow Badge first.',
          'Go back to Verdantia and speak with Guardian Sil. The forest can wait.',
        ],
      }),
      npc('mystic_monk', 'Monk Iven', 9, 10, 'monk', [
        'The moss-chapel was grown from a single Sporelord, three hundred years ago.',
        'It still remembers being a seed. Sometimes it dreams the whole forest awake.',
      ], { heal: true }),
      trainer('mystic_trainer', 'Wanderer Lo', 21, 13, [
        'The forest tests everyone. Let it test you against me first.',
        'Hm. The forest likes you. That is rare.',
      ], [{ species: 'MB018', level: 10 }, { species: 'MB022', level: 11 }], 600, 'trainer'),
      npc('mystic_shop', 'Trader Quill', 13, 9, 'shop', [
        'I trade in things the forest leaves behind. Orbs mostly.',
      ], { shop: ['capture_orb', 'harmony_ball', 'large_tonic', 'revive_seed', 'focus_ball'] }),
      npc('mystic_wisp', 'A Wispen', 26, 15, 'wispen', [
        '"You came a long way to hear a sentence you already knew."',
        'It repeats your own voice back at you, and then it is gone.',
      ]),
    ],
    chests: [
      { id: 'mystic_chest', x: 27, y: 6, item: 'harmony_ball', qty: 2 },
      { id: 'mystic_chest2', x: 6, y: 16, item: 'bog_moss', qty: 2 },
    ],
  },

  frostpeak: {
    id: 'frostpeak', name: 'Frostpeak Range', subtitle: 'The mountain that remembers winter', biome: 'snow',
    levels: [12, 19], music: 'field', spawn: { x: 17, y: 19 },
    encounters: [
      { species: 'MB024', weight: 26, min: 12, max: 17 },
      { species: 'MB026', weight: 20, min: 13, max: 18 },
      { species: 'MB028', weight: 24, min: 12, max: 17 },
      { species: 'MB030', weight: 16, min: 14, max: 19 },
      { species: 'MB025', weight: 2, min: 18, max: 20 },
    ],
    exits: [
      { x: S.x, y: S.y, to: 'mystic', spawn: { x: 17, y: 3 }, label: 'Mystic Forest' },
      { x: E.x, y: E.y, to: 'crystal', spawn: { x: 3, y: 11 }, label: 'Crystal Cave', requires: { item: 'frost_lantern' } },
    ],
    npcs: [
      npc('frost_herder', 'Herder Yssa', 11, 10, 'villager', [
        'The Snowkit herds find the safe pass before we do. Follow them, not the map.',
        'Frostdrake woke last spring. The whole range shifted a metre east. You can feel it in the ice.',
      ], { heal: true }),
      trainer('frost_trainer', 'Climber Rask', 23, 13, [
        'Nobody climbs Frostpeak without a fight. It is tradition.',
        'Good. The mountain saw that. It will remember your name.',
      ], [{ species: 'MB028', level: 16 }, { species: 'MB030', level: 17 }], 900, 'trainer'),
      npc('frost_shop', 'Quartermaster Bex', 8, 13, 'shop', [
        'Cold goods, warm prices.',
      ], { shop: ['capture_orb', 'focus_ball', 'large_tonic', 'full_tonic', 'thaw_spray', 'revive_seed', 'frost_stone'] }),
    ],
    chests: [
      { id: 'frost_chest', x: 25, y: 5, item: 'frost_lantern', qty: 1 },
      { id: 'frost_chest2', x: 6, y: 5, item: 'moon_shard', qty: 2 },
      { id: 'frost_chest3', x: 29, y: 16, item: 'large_tonic', qty: 2 },
    ],
  },

  ember: {
    id: 'ember', name: 'Ember Volcano', subtitle: 'The mountain with a heartbeat', biome: 'volcano',
    levels: [13, 20], music: 'field', spawn: { x: 17, y: 19 },
    encounters: [
      { species: 'MB031', weight: 26, min: 13, max: 18 },
      { species: 'MB034', weight: 20, min: 14, max: 19 },
      { species: 'MB036', weight: 20, min: 13, max: 18 },
      { species: 'MB033', weight: 10, min: 16, max: 20 },
      { species: 'MB007', weight: 14, min: 12, max: 17 },
      { species: 'MB032', weight: 2, min: 19, max: 22 },
    ],
    exits: [
      { x: S.x, y: S.y, to: 'verdantia', spawn: { x: 17, y: 3 }, label: 'Verdantia Meadows' },
      { x: E.x, y: E.y, to: 'techno', spawn: { x: 3, y: 11 }, label: 'Techno Harbor', requires: { item: 'ember_badge' } },
    ],
    npcs: [
      npc('ember_leader', 'Trial-Keeper Roka', 24, 10, 'leader', [
        'The Ember Trial is simple. Beat me and the mountain agrees you were here.',
        'Hah! Good. Take the badge. The stone is for your partner, not for you.',
      ], { quest: 'ember_trial', team: [{ species: 'MB032', level: 20 }, { species: 'MB033', level: 19 }], reward: 1000 }),
      npc('ember_smith', 'Smith Orun', 9, 12, 'shop', [
        'Everything here is forged or found. Or stolen from a Magmite, which is also forging.',
      ], { shop: ['capture_orb', 'storm_ball', 'large_tonic', 'burn_salve', 'atk_chip', 'def_chip', 'ember_stone', 'core_stone'] }),
      npc('ember_priest', 'Priest Anu', 15, 8, 'monk', [
        'The mountain is not angry. It is old, and it is tired, and it has a job.',
        'Cindrake keeps the first spark. When it stops circling, the spark will need somewhere else to live.',
      ], { heal: true }),
      trainer('ember_trainer', 'Forgehand Nel', 12, 15, [
        'Every trainer in Ember gets tested by the forge. Stand still.',
        'You did not even flinch. The mountain likes that.',
      ], [{ species: 'MB031', level: 17 }, { species: 'MB036', level: 18 }], 800, 'trainer'),
    ],
    chests: [
      { id: 'ember_chest', x: 27, y: 5, item: 'ember_stone', qty: 1 },
      { id: 'ember_chest2', x: 6, y: 17, item: 'amber_scale', qty: 2 },
      { id: 'ember_chest3', x: 29, y: 16, item: 'large_tonic', qty: 1 },
    ],
  },

  techno: {
    id: 'techno', name: 'Techno Harbor', subtitle: 'Where the grid meets the tide', biome: 'harbor',
    levels: [17, 24], music: 'town', spawn: { x: 3, y: 11 },
    encounters: [
      { species: 'MB037', weight: 24, min: 17, max: 22 },
      { species: 'MB039', weight: 20, min: 17, max: 22 },
      { species: 'MB041', weight: 24, min: 18, max: 23 },
      { species: 'MB043', weight: 16, min: 19, max: 24 },
      { species: 'MB040', weight: 4, min: 22, max: 25 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'ember', spawn: { x: 29, y: 11 }, label: 'Ember Volcano' },
      { x: S.x, y: S.y, to: 'swamp', spawn: { x: 17, y: 3 }, label: 'Toxic Swamp', requires: { item: 'harbor_seal' } },
    ],
    npcs: [
      npc('harbor_engineer', 'Engineer Bo', 9, 10, 'engineer', [
        'The grid has been spiking all week. Something big is chewing on the substation.',
        'A Circuitrix? Of course it is. Please go be polite to it.',
      ], { quest: 'static_trouble', heal: true }),
      npc('harbor_shop', 'Dockmaster Vey', 21, 12, 'shop', [
        'Tonics, chips, and one very overpriced Void Ball. No refunds on physics.',
      ], { shop: ['capture_orb', 'storm_ball', 'void_ball', 'large_tonic', 'full_tonic', 'spark_gel', 'spe_chip', 'storm_stone'] }),
      trainer('harbor_trainer', 'Dockhand Trell', 25, 14, [
        'My Voltrunner can outrun your whole team. Want to lose a bet?',
        'Okay. I am keeping my money, but you keep the story.',
      ], [{ species: 'MB037', level: 21 }, { species: 'MB038', level: 22 }], 1100, 'trainer'),
      npc('harbor_bell', 'The Old Bell', 17, 6, 'sign', [
        'The plaque reads: "RING ONLY IF THE TIDE IS WRONG."',
        'The tide is wrong.',
      ]),
    ],
    chests: [
      { id: 'techno_chest', x: 28, y: 5, item: 'circuit_scrap', qty: 2 },
      { id: 'techno_chest2', x: 6, y: 17, item: 'swift_ball', qty: 2 },
    ],
  },

  swamp: {
    id: 'swamp', name: 'Toxic Swamp', subtitle: 'The bog that breathes', biome: 'swamp',
    levels: [21, 28], music: 'field', spawn: { x: 17, y: 3 },
    encounters: [
      { species: 'MB044', weight: 26, min: 21, max: 26 },
      { species: 'MB046', weight: 24, min: 22, max: 27 },
      { species: 'MB048', weight: 20, min: 21, max: 26 },
      { species: 'MB049', weight: 15, min: 24, max: 28 },
      { species: 'MB045', weight: 2, min: 27, max: 30 },
    ],
    exits: [
      { x: N.x, y: N.y, to: 'techno', spawn: { x: 17, y: 18 }, label: 'Techno Harbor' },
      { x: E.x, y: E.y, to: 'desert', spawn: { x: 3, y: 11 }, label: 'Sandy Expanse', requires: { item: 'swamp_charm' } },
    ],
    npcs: [
      npc('swamp_hermit', 'The Hermit', 10, 12, 'hermit', [
        'The bog is not poisoned. It is digesting. There is a difference, and the difference is asleep under it.',
        'Wake the thing. See whether it is angry. I will be right here, behind this rock.',
      ], { quest: 'sleeping_bog' }),
      npc('swamp_shop', 'Ferrywoman Nib', 22, 10, 'shop', [
        'I sell what the swamp lets me keep.',
      ], { shop: ['capture_orb', 'harmony_ball', 'large_tonic', 'antidote', 'revive_seed', 'umbra_stone'] }),
      trainer('swamp_trainer', 'Mirewalker Oss', 15, 15, [
        'The swamp eats trainers who rush. You are rushing.',
        'Told you. Slow down. Here, take this and stop scaring my Toadstool.',
      ], [{ species: 'MB048', level: 24 }, { species: 'MB046', level: 25 }], 1300, 'trainer'),
    ],
    chests: [
      { id: 'swamp_chest', x: 27, y: 6, item: 'bog_moss', qty: 3 },
      { id: 'swamp_chest2', x: 6, y: 6, item: 'full_tonic', qty: 1 },
    ],
  },

  desert: {
    id: 'desert', name: 'Sandy Expanse', subtitle: 'An ocean with no water', biome: 'desert',
    levels: [25, 32], music: 'field', spawn: { x: 3, y: 11 }, dry: true,
    encounters: [
      { species: 'MB050', weight: 26, min: 25, max: 30 },
      { species: 'MB052', weight: 20, min: 26, max: 31 },
      { species: 'MB054', weight: 22, min: 25, max: 30 },
      { species: 'MB056', weight: 14, min: 28, max: 32 },
      { species: 'MB051', weight: 8, min: 29, max: 33 },
      { species: 'MB001', weight: 1, min: 1, max: 2 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'swamp', spawn: { x: 29, y: 11 }, label: 'Toxic Swamp' },
      { x: E.x, y: E.y, to: 'ruins', spawn: { x: 3, y: 11 }, label: 'Ancient Ruins', requires: { item: 'desert_compass' } },
    ],
    npcs: [
      npc('desert_cartographer', 'Cartographer Iza', 12, 10, 'engineer', [
        'I have surveyed this expanse for nine years. There is a door under the dunes, and it is warm.',
        'The compass is yours. Do not follow it at noon. Follow it at dusk, when the door is honest.',
      ], { quest: 'beneath_the_sands', gives: { ruin_key: 1 } }),
      npc('desert_shop', 'Nomad Sah', 20, 13, 'shop', [
        'Water is free. Everything else is negotiable.',
      ], { shop: ['capture_orb', 'swift_ball', 'focus_ball', 'large_tonic', 'full_tonic', 'revive_seed', 'core_stone'] }),
      trainer('desert_trainer', 'Dune-Runner Kesh', 25, 9, [
        'Out here, speed is the only stat that matters. Prove me wrong.',
        'You proved me wrong. The desert will remember it for a week.',
      ], [{ species: 'MB050', level: 28 }, { species: 'MB051', level: 30 }], 1500, 'trainer'),
      npc('desert_sphinx', 'The Sphinx Stone', 17, 16, 'sign', [
        'Carved text: "WHAT WALKS WITHOUT LEGS AND REMEMBERS WITHOUT A MIND?"',
        'A smaller hand has scratched underneath: "the sand. it is always the sand."',
      ]),
    ],
    chests: [
      { id: 'desert_chest', x: 28, y: 5, item: 'desert_compass', qty: 1 },
      { id: 'desert_chest2', x: 6, y: 6, item: 'star_dust', qty: 1 },
      { id: 'desert_chest3', x: 27, y: 17, item: 'large_tonic', qty: 2 },
    ],
  },

  crystal: {
    id: 'crystal', name: 'Crystal Cave', subtitle: 'Every wall is a memory', biome: 'crystal',
    levels: [26, 34], music: 'cave', spawn: { x: 3, y: 11 }, dry: true,
    encounters: [
      { species: 'MB057', weight: 30, min: 26, max: 32 },
      { species: 'MB026', weight: 20, min: 25, max: 30 },
      { species: 'MB059', weight: 12, min: 30, max: 34 },
      { species: 'MB061', weight: 12, min: 30, max: 34 },
      { species: 'MB058', weight: 5, min: 32, max: 36 },
      { species: 'MB018', weight: 21, min: 26, max: 30 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'frostpeak', spawn: { x: 29, y: 11 }, label: 'Frostpeak Range' },
      { x: S.x, y: S.y, to: 'ruins', spawn: { x: 17, y: 3 }, label: 'Ancient Ruins', requires: { item: 'ruin_key' } },
    ],
    npcs: [
      npc('crystal_oracle', 'The Oracle', 24, 10, 'monk', [
        'You will ask whether it is worth it. The answer is yes, and you will not believe me.',
        'Come back when the tower is open. I will have a different answer, and it will also be yes.',
      ], { heal: true }),
      npc('crystal_shop', 'Shardwright Pum', 9, 13, 'shop', [
        'Crystal work. Healing work. Same thing, mostly.',
      ], { shop: ['capture_orb', 'dream_ball', 'full_tonic', 'revive_seed', 'prism_stone', 'astral_stone'] }),
      trainer('crystal_trainer', 'Prism Adept Vex', 16, 6, [
        'The cave shows you what you want. It is a terrible place to fight.',
        'You kept your eyes open. Most people do not.',
      ], [{ species: 'MB059', level: 32 }, { species: 'MB057', level: 31 }], 1800, 'trainer'),
    ],
    chests: [
      { id: 'crystal_chest', x: 27, y: 16, item: 'ruin_key', qty: 1 },
      { id: 'crystal_chest2', x: 6, y: 5, item: 'star_dust', qty: 2 },
      { id: 'crystal_chest3', x: 29, y: 6, item: 'prism_stone', qty: 1 },
    ],
  },

  ruins: {
    id: 'ruins', name: 'Ancient Ruins', subtitle: 'Older inside than outside', biome: 'ruins',
    levels: [30, 40], music: 'cave', spawn: { x: 3, y: 11 }, dry: true,
    encounters: [
      { species: 'MB061', weight: 26, min: 30, max: 36 },
      { species: 'MB059', weight: 20, min: 30, max: 36 },
      { species: 'MB060', weight: 6, min: 36, max: 42 },
      { species: 'MB023', weight: 20, min: 28, max: 34 },
      { species: 'MB062', weight: 2, min: 40, max: 44 },
    ],
    exits: [
      { x: W.x, y: W.y, to: 'desert', spawn: { x: 29, y: 11 }, label: 'Sandy Expanse' },
      { x: N.x, y: N.y, to: 'tower', spawn: { x: 17, y: 19 }, label: 'Skyward Tower', requires: { item: 'tower_crest' } },
    ],
    npcs: [
      npc('ruin_guardian', 'Sealed Guardian', 18, 9, 'golem', [
        'ORDERS: KEEP THE DOOR SHUT.',
        'You carry the key. That changes the orders. Prove you can survive what is behind it.',
      ], { quest: 'tower_crest', battle: { team: [{ species: 'MB062', level: 42 }], reward: 3000, name: 'Sealed Guardian' } }),
      npc('ruin_scholar', 'Scholar Ahn', 10, 14, 'engineer', [
        'Every inscription here is a warning about the same thing: do not let it be lonely.',
        'We translated that as "do not let it out". I am no longer sure those are different sentences.',
      ], { heal: true }),
      npc('ruin_shop', 'Relic Hunter Dax', 24, 14, 'shop', [
        'Found these in a room with no dust. I am not going back for more.',
      ], { shop: ['capture_orb', 'void_ball', 'infinity_ball', 'full_tonic', 'revive_seed', 'umbra_stone', 'astral_stone'] }),
    ],
    chests: [
      { id: 'ruins_chest', x: 27, y: 6, item: 'star_dust', qty: 3 },
      { id: 'ruins_chest2', x: 6, y: 6, item: 'full_tonic', qty: 2 },
      { id: 'ruins_chest3', x: 17, y: 17, item: 'infinity_ball', qty: 1 },
    ],
  },

  tower: {
    id: 'tower', name: 'Skyward Tower', subtitle: 'The last light', biome: 'tower',
    levels: [36, 46], music: 'tower', spawn: { x: 17, y: 19 }, dry: true,
    encounters: [
      { species: 'MB059', weight: 24, min: 36, max: 42 },
      { species: 'MB042', weight: 20, min: 34, max: 40 },
      { species: 'MB013', weight: 20, min: 34, max: 40 },
      { species: 'MB061', weight: 16, min: 38, max: 44 },
      { species: 'MB065', weight: 2, min: 44, max: 48 },
      { species: 'MB067', weight: 1, min: 48, max: 50 },
    ],
    exits: [
      { x: S.x, y: S.y, to: 'ruins', spawn: { x: 17, y: 3 }, label: 'Ancient Ruins' },
    ],
    npcs: [
      npc('tower_warden', 'Warden of the Crest', 17, 9, 'warden', [
        'The tower has one room and it has been empty for eleven years.',
        'You are carrying more than a crest. You are carrying everyone who ever climbed this far.',
        'Go up. It is listening.',
      ], { heal: true }),
      npc('tower_shop', 'Skyport Vendor', 10, 13, 'shop', [
        'Last shop before the sky. Everything is marked up.',
      ], { shop: ['infinity_ball', 'void_ball', 'full_tonic', 'revive_seed', 'astral_stone'] }),
      trainer('tower_trainer', 'Ace Wren', 23, 14, [
        'I have been waiting for someone to climb this far. Let us make it worth the stairs.',
        'That was the best fight this tower has seen in a decade.',
      ], [{ species: 'MB059', level: 42 }, { species: 'MB042', level: 43 }, { species: 'MB013', level: 44 }], 3000, 'trainer'),
    ],
    chests: [
      { id: 'tower_chest', x: 27, y: 5, item: 'infinity_ball', qty: 2 },
      { id: 'tower_chest2', x: 6, y: 5, item: 'star_dust', qty: 3 },
    ],
  },
};

// Build the entity pad list the map generator needs (NPCs, chests, gates).
for (const region of Object.values(REGIONS)) {
  region.entities = [
    ...(region.npcs || []).map((n) => ({ x: n.x, y: n.y })),
    ...(region.chests || []).map((c) => ({ x: c.x, y: c.y })),
    ...(region.exits || []).map((e) => ({ x: e.x, y: e.y })),
    ...(region.spawn ? [region.spawn] : []),
  ];
}

export const REGION_LIST = Object.values(REGIONS);
export const getRegion = (id) => REGIONS[id] || REGIONS.verdantia;

/** Weighted encounter roll for a region. */
export function rollEncounter(region, rng) {
  const table = region.encounters || [];
  if (!table.length) return null;
  const total = table.reduce((sum, e) => sum + e.weight, 0);
  let roll = rng.next() * total;
  for (const entry of table) {
    roll -= entry.weight;
    if (roll <= 0) {
      const level = rng.int(entry.min, entry.max);
      return { speciesId: entry.species, level };
    }
  }
  const last = table[table.length - 1];
  return { speciesId: last.species, level: rng.int(last.min, last.max) };
}
