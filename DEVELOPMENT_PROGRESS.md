# MonsterBit — Development Progress

Last updated: 2026-12-01
Status: **offline single-player vertical slice**. Phase 1 (BitBeast rebrand, character creator,
Bitville interiors, intro scene) is complete and tested; Phases 2–6 are not started.

---

## 1. Repository audit (what was actually there)

The starting repository was a starter scaffold, not a working game.

**Architecture found**

- Vite + Phaser 3 + `@supabase/supabase-js`, JavaScript, no TypeScript.
- `src/index.html` loaded `/src/main.js`, but `main.js` was at the repository root —
  **the build could not resolve its entry module.**
- `main.js` imported `./services/supabase.js`, `./services/auth.js`, `./game/engine.js`,
  `./game/data/creatures.js` and `engine.js` imported `./scenes/WorldScene.js`.
  **None of those paths existed** (the real files sat at the root, un-nested).
- One Phaser scene, procedural graphics only, no tiles, no collisions, no NPC logic beyond a
  proximity trigger.

**Working features**

- Supabase client wrapper with a configuration guard.
- Email/password auth calls and a `profiles` read/upsert helper.
- A single-file Phaser scene that drew a flat map and moved a container with WASD.
- Basic CSS layout for an auth card and three tabs.

**Broken / incomplete**

- Production build (`npm run build`) failed on the missing entry module and unresolved imports.
- The “battle” was a DOM modal that subtracted a hard-coded number from a CSS width; no engine,
  no stats, no elements, no rewards.
- MonsterDex was four hard-coded cards with emoji instead of sprites.
- Party panel was an empty state.
- No save/load, no capture, no encounters, no inventory, no shops, no quests, no audio.
- `game-screen` was unreachable without Supabase credentials, and no `.env` was present.

**Database status**

- `001_initial_schema.sql` existed (profiles, monsters, player_monsters, items,
  player_inventory, player_locations, quests, player_quests) with RLS that correctly denies
  client writes to gameplay tables.
- It was in the repository root, while the README told users to run
  `supabase/migrations/001_initial_schema.sql`.
- No tables for battle history, achievements, trainer progression or full saves.

**Asset status**

- No sprite, tile, font, music or sound assets. Emoji and CSS gradients only.

**Security concerns found**

- Frontend wrote directly to `player_monsters`, `player_inventory` and `player_locations`
  (no INSERT policies existed, so the calls would fail rather than leak — but the design
  assumed client authority).
- No rate limiting, no server endpoints, no validation. Nothing trusted the client more than
  RLS allowed, but there was no path to real authoritative gameplay.

**Implementation order chosen**

1. Fix the build and restructure into real modules. 2. Pure game systems (types → stats →
damage → battle → capture). 3. Species/region/item content. 4. Procedural pixel rendering.
5. Phaser overworld. 6. UI screens. 7. Audio. 8. Tests, browser verification, documentation.

---

## 2. Completed

### Foundation
- [x] Moved `index.html` to the Vite root; deleted the duplicated root JS files.
- [x] Rebuilt the tree into `data/ systems/ render/ scenes/ state/ ui/`.
- [x] `vite.config.js` binds `0.0.0.0` for previews and only allows an explicitly supplied
  host (`VITE_ALLOWED_HOST`), never a wildcard domain.
- [x] `npm test` added (no test framework dependency).

### Core gameplay
- [x] Tile-map generator with guaranteed connectivity and clear pads for every NPC, chest and
  gate. Verified by test across all 11 regions.
- [x] Phaser overworld: 4-direction movement, running, tile collision, camera follow, tile
  round-pixels, NPC proximity prompts, chest state, gate travel with item requirements,
  region banners, step-based encounters.
- [x] Dialogue system with speaker tabs and multi-line queues.
- [x] Mobile D-pad, run and action buttons using pointer events.

### Battle engine (`src/game/systems/battle.js`)
- [x] Physical/special split, STAB, 15-type chart with immunities, criticals, randomised 0.85–1.0
  roll, ability modifiers.
- [x] Priority and speed ordering (paralysis and stat stages affect speed).
- [x] Status: burn (attack drop + residual), poison (residual), paralysis (25% skip, half speed),
  freeze (20% thaw), sleep (1–3 turns), plus immunity rules per element/ability.
- [x] Stat stages −6..+6, multi-hit, recoil, drain, self-heal, status moves.
- [x] Switching, items, capture, running (blocked vs trainers), EXP to all living party members
  with reduced share for non-active units, level-ups, move learning.
- [x] Trainer battles with sequential foe teams and money rewards.

### Capture
- [x] 8 original devices (Capture, Swift, Focus, Harmony, Storm, Dream, Void, Infinity) with
  distinct pixel icons, multipliers and situational bonuses.
- [x] Probability from HP ratio, species capture rate, status, ball, turn count and ball
  specialisation; 1–97% clamp; shake animation and sound.

### Content
- [x] 15 elemental types + full effectiveness chart.
- [x] 67 moves, 19 abilities, 24 items across 6 categories.
- [x] **67 original species** — unique stats, typing, ability, learnset, evolution, capture rate,
  habitat, dex text and backstory. Zero recolours; procedural sprite silhouettes.
- [x] 11 regions with encounter tables, NPCs, trainers, quests, shops, healers, chests and
  gated connections.
- [x] 7 quests, 10 achievements.

### UI
- [x] Title, new game with starter selection, continue, optional account panel.
- [x] MonsterDex: search, element filter, four sorts, seen/caught/unknown filters, full detail
  page with stats, ability, learnset, evolution, capture difficulty, matchups and lore.
- [x] Party: reorder, storage, evolve button, heal, HP/EXP bars, move list.
- [x] Bag with category tabs and target selection for healing/revive/evolution stones.
- [x] Shop buy + material selling, money display.
- [x] Quest journal (active/available/completed with per-step progress).
- [x] World map with visited/locked state and key requirements.
- [x] Options (music, SFX, volume, controls, save, export, import).
- [x] Achievements, trainer profile, save/load with delete.
- [x] Evolution sequence with sprite swap and glow animation.

### Presentation
- [x] Procedural pixel-art generator: 10 body archetypes, ~40 trait painters, type palettes,
  rarity flourishes, deterministic markings.
- [x] 11 biome tilesets (grass, tall grass, path, obstacle, water, accents) drawn to canvas.
- [x] Chiptune engine: 7 themes, 15 SFX, autoplay-safe unlock, persisted settings.
- [x] Battle animations: lunge, hurt flash, faint, capture shakes, HP/EXP tweening.

### Data & tooling
- [x] `supabase/migrations/002_gameplay_schema.sql`: species catalogue, owned Bitbeasts, battle
  records, achievements, cloud-save table, trainer columns, RLS with read-own-only policies and
  explicit notes on the trusted-server phase.
- [x] README rewritten to describe the real project and its real gaps.

---

## 3. Known issues / limitations

1. **Client-authoritative play.** Battles, captures and rewards run in the browser. The logic is
   isolated in pure modules so it can be replayed server-side, but no Worker endpoint exists
   yet, so a player can modify localStorage. This is the single biggest remaining gap.
2. **Roster is 67/1,024 (6.5%).** Reality, not a target claim. No species is duplicated.
3. **Sprites are generated, not hand-drawn.** Silhouettes are distinct per archetype/trait
   combination, but a third-stage quadruped can read similarly to another quadruped.
4. **Balance is first-pass.** Damage, EXP and capture curves pass tests but have not been tuned
   against long play sessions.
5. **No multiplayer/trading/leaderboards.** Schema space is reserved; nothing is claimed live.
6. **No cloud saves.** Optional Supabase sign-in only identifies a trainer.
7. **iOS Safari not tested on real hardware.** Only desktop Chromium and a 390×844 viewport were
   exercised; audio unlock on older iOS may need an extra gesture.
8. **Chunk size warning** from bundling all of Phaser (~1.9 MB pre-gzip, 465 kB gzipped). Fine for
   now; a lazy-loaded Phaser chunk would cut the initial payload.
9. **Sprite-art cache** holds every species viewed in the MonsterDex for the session; with 1,024
   species this should become an LRU.

---

## 4. Testing results

### Automated — `npm test` (26 checks, all passing)

Data integrity (15 elements, chart multiplier validity, every element has a strength and a
weakness, 67 species all reference real moves/abilities/regions/evolutions, every region has
NPCs/encounters/exits), stat growth, EXP curve invertibility, EXP gain scaling, STAB/typing
damage, immunity = 0, status immunity, residual damage, capture monotonicity and legendary
resistance, battle turn resolution + EXP award, capture orb consumption, trainer battle
restrictions, healing items, new-game state, inventory/money guards, quest idempotency,
evolution application, battle↔save round-trip, party healing, and map connectivity for all 11
regions including entity pads.

### Manual browser verification (Chromium, dev server)

- Title screen renders; no console errors.
- New Game → starter selection → world loads (Phaser canvas, tiles, NPCs, chests, gate, player).
- Intro dialogue advances with keyboard and action button.
- Walking into tall grass produced a wild encounter.
- Battle screen: cards, sprites, HP/EXP bars, move menu, type-effectiveness message, turn
  resolution back to the action menu.
- Bag in battle: capture orb consumed, shake sequence, “broke free”, foe counter-attacks —
  battle continues correctly.
- Run action ends a wild battle.
- Continue after reload restores trainer, money, party and region.
- MonsterDex: 67 entries, 1 caught, silhouettes for unknown, detail page with all sections.
- Party and Bag panels render; heal action present.
- 390×844 viewport: no horizontal overflow, D-pad/action buttons visible, world still playable.

### Not verified

- Supabase migrations were not executed against a live project (no credentials in this
  environment). SQL is unverified beyond review.
- No physical iOS/Android devices; no Firefox/Safari runs.
- No automated browser test suite.

---

## 5. Files changed

- Added: `src/game/{systems,data,render,state,scenes}/*`, `src/ui/{battle,menus}.js`,
  `scripts/test.mjs`, `supabase/migrations/002_gameplay_schema.sql`, `DEVELOPMENT_PROGRESS.md`.
- Rewritten: `index.html`, `src/main.js`, `src/styles.css`, `README.md`, `vite.config.js`,
  `package.json` (test script).
- Moved: `auth.js → src/services/auth.js`, `supabase.js → src/services/supabase.js`,
  `001_initial_schema.sql → supabase/migrations/`.
- Removed: root `engine.js`, `WorldScene.js`, `src/game/data/creatures.js` (superseded).

---

## 6. Next development steps (in order)

1. **Trusted server** — move `systems/` into a Cloudflare Worker; add `POST /api/battle/start`,
   `POST /api/battle/turn`, `POST /api/capture`, `POST /api/shop/buy`, each verifying the Supabase
   JWT and writing with the service role. Replay turn logs and reject impossible states.
2. **Cloud saves** — enable `game_saves` writes through a validating RPC, keep localStorage as the
   offline cache, resolve conflicts by `updatedAt`.
3. **Roster production** — add species in region batches of 12, each with a distinct archetype +
   trait set, and a balance pass per rarity tier.
4. **Art upgrade path** — allow `species.spriteUrl` to override the generator; hand-draw the
   starters and legendaries first.
5. **Balance telemetry** — log turn counts and capture attempts per encounter locally to tune
   EXP and orb prices.
6. **Content** — remaining badge quests, special encounter conditions (time of day, weather),
   post-game tower floors.
7. **Accessibility & performance** — focus traps in modals, reduced-motion preference, Phaser
   code-splitting, LRU sprite cache.
8. **Automated browser tests** — a small Playwright spec covering new game → encounter → capture →
   save → reload.

---

## 7. Resume instructions

If work continues in a later session:

1. Read this file, then run `npm install && npm test && npm run build`.
2. Start `npm run dev` and confirm the world loads before editing.
3. Keep game rules in `src/game/systems/` free of DOM/Phaser imports — that separation is what
   makes the server phase possible.
4. Add a test in `scripts/test.mjs` for every rule change; the suite runs in under a second.
5. Update this file's testing section with what was actually run.


---

## 8. Phase 1 — BitBeast rebrand, character creator, Bitville interiors (2026-12-01)

Branch: `feat/bitbeast-phase1`, cut from `main` (`0218c79`). The Cloudflare branch
(`feat/server-authoritative-api`) was **not** touched.

### Offline-only cleanup (required by the single-player rule)

- Removed `src/services/auth.js`, `src/services/supabase.js`, `supabase/`, `deploy/worker.js`,
  `wrangler.toml`, `sites.manifest.json` and the `@supabase/supabase-js` + `wrangler`
  dependencies. No login button, cloud sync, leaderboard, trading or online battle code remains.
- Saves are local (`localStorage` in `state/save.js`); export/import stays in Options.

### Rebrand

- Monsters are **BitBeasts**, the dex is the **BitDex**, the player is a **Rookie Trainer**.
- Capture items are **MonsterBall / SuperBall / MoonBall** tiers (existing specialist balls keep
  their names). Item ids are unchanged, so old saves keep working.
- Starters renamed: **Sproutbit** (Grass, MB001), **Dripbit** (Water, MB004), **Embit**
  (Fire, MB007). The starting town is **Bitville**; the professor is **Professor Pixel**;
  the rivals are **Rook** and **Pixie**.

### Character creator (`src/game/data/appearance.js`)

- Eight independent parts: skin tone (6), hair style (4), hair colour (8), shirt (6), pants (5),
  cap (4 styles), cap colour (5), shoes (4). Live pixel preview, RANDOMISE button.
- Layered renderer (`drawTrainer`) so each part recolours separately; the same sprite is used in
  the creator preview and the overworld, cached per outfit.
- Name field validates length, characters and a reserved-word blacklist; names are normalised
  and stored on the save.
- `SAVE_VERSION` 4. `migrate()` adds a valid default appearance to older saves without touching
  their name, party, inventory or progress.

### Bitville interiors (`src/game/data/regions.js`)

- `home` (Mom heals, TV), `room` (the adventure starts here, gift box), `hospital`
  (Nurse Bibi, free healing), `mart` (Shopkeeper Fenn, MonsterBalls + tonics), `lab`
  (Professor Pixel, Assistant Wren).
- New `interior` tileset (wall painter + rug accent) and a door on every side so all interiors
  are two-way connected to Bitville. Interiors are `safe` and have no wild encounters.

### Intro scene (`src/main.js`)

- New game starts in the bedroom. Rook and Pixie arrive, the gift box is explained, Pixie
  challenges the player with the starter that beats theirs, and Mom heals the team afterwards.
- One-shot: `flags.intro_started` / `flags.intro_done`; losing still continues the story.

### Tests

15 new checks in `scripts/test.mjs` (41 total): appearance option integrity, normalisation of
missing/unknown fields, palette resolution, cache keys, option cycling, name validation and
blacklist, new-game appearance + starting region + MonsterBalls, v3→v4 save migration,
Bitville/interior connectivity (both directions), interior services, walkable door spawns,
starter names/types and MonsterBall tiers.

### Verified

| Command | Result |
| --- | --- |
| `npm ci` | exit 0 (lockfile in sync after dependency removal) |
| `node scripts/test.mjs` | 41/41 checks passed, exit 0 |
| `npm run build` | 33 modules, 1,688 kB (407 kB gzip), exit 0 |
| `npm run dev` | served on 0.0.0.0:3000, `/` and `/src/main.js` 200 |

Not run: click-through of the creator/intro in a browser, Android build, device testing.

### Not started (Phases 2–6)

Quest chapters 1–11 and the Lunara region map, Guardian 1–2 and the rest of the league,
double/triple/rotation battles, day-night/seasons/weather, the full 40-species Lunara roster,
the emulator frame, PWA/Capacitor packaging and the APK workflow.
