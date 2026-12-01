# MonsterBit — Development Progress

Last updated: 2026-11-30
Status: **playable game with a server-authoritative Cloudflare backend**, not a finished
1,024-species release. Game rules are shared; online wild battles/captures/rewards are decided
by the Worker and stored in D1, with the identical local engine as the offline fallback.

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

## 2b. Cloudflare backend — complete v2 (2026-11-30)

The slice-1 Worker was replaced by the full backend. Game rules are imported **unchanged**
from `src/game/systems/*`; the Worker never re-implements damage, capture, stats or EXP.

### Schema and seed

- [x] `migrations/0001_init.sql` — `players`, `sessions`, `bitbeast_species`,
  `owned_bitbeasts`, `inventory`, `quests_progress`, `achievements`, `battle_records`,
  `battle_turns`, `capture_records`, `game_saves`, `player_progress`, `rate_limits`,
  `idempotency_keys`. FKs, CHECKs (level 1–100, hp ≤ max_hp, money ≥ 0, qty 0–9999),
  unique indexes and a partial unique index that allows only one active battle per player.
- [x] `scripts/export-seed.mjs` generates `worker/seed.sql` + `worker/seed-meta.json` from
  `src/game/data/species.js`: exactly 67 species, MB001/MB068 present, MB015 absent, no
  duplicates, with stats/types/capture/evolution/learn/body/traits/signature.
- [x] `scripts/verify-seed.mjs` independently re-checks the seed and fingerprint (11 checks).

### Auth and sessions

- [x] HMAC-SHA256 guest tokens (WebCrypto) **plus** a D1 `sessions` row: hashed token,
  integer expiry (30 days), `revoked_at`, device hash binding and last-seen. A player id alone
  is never a credential.
- [x] `POST /api/session`: resumes only via a valid bearer token or a matching device key;
  refuses unauthenticated `playerId` claims (`ACCOUNT_CLAIM_REFUSED`); server-generates ids;
  atomic player + starter + inventory + progress creation; concurrent same-device requests
  collapse to one player (unique index + re-read).
- [x] Device keys are stored as `sha256("mb.device." + key)`; tokens as
  `sha256("mb.session." + token)`, so a database leak cannot be replayed.

### Server-authoritative gameplay

- [x] `POST /api/battle/start` rolls encounters server-side (region table + CSPRNG) or loads a
  trainer team from `regions.js`; builds the party from D1; persists the full battle snapshot
  and PRNG position; one active battle per player.
- [x] `POST /api/battle/turn` rehydrates the same `Battle` class, applies one action, persists
  the new snapshot/PRNG state, consumes inventory and appends `battle_turns` with
  `UNIQUE(battle_id, turn)`. Replayed/stale turns return 409; the client cannot supply damage,
  HP, capture outcomes or rewards.
- [x] `POST /api/capture` is bound to a `battleId`; HP/status/level come from the stored battle.
  The species row comes from D1, the roll is CSPRNG-backed, the orb is consumed, and the
  capture + party insertion + dex/progress rows are written in one D1 batch.
- [x] `POST /api/battle/finish` grants money/EXP once (`rewards_granted` + idempotency key),
  persists levels/EXP/moves, restores party HP (arena rule), updates `player_progress` and
  advances server-witnessed quest objectives.
- [x] `PUT /api/save` validates a ≤64 KiB snapshot with a strict whitelist (top-level fields,
  units, species/move/item/quest/achievement ids, stat/inventory/dex bounds). Documented as
  client-owned data: its money/EXP never feed shops, rewards or the leaderboard.
- [x] Shop buy/sell with server prices, conditional balance/inventory updates, compensation on
  failure, and idempotency keys; `GET /api/inventory`.
- [x] Quests: progress only from server-witnessed defeat/catch events plus inventory checks at
  claim time; claims pay once. Achievements and the leaderboard derive only from D1.
- [x] Origin allowlist (exact production, anchored preview regex, explicit dev origin), body
  size/content-type/unknown-field rejection, KV rate limits per route and identity.

### Frontend integration

- [x] `src/ui/battle.js` renders server snapshots and events for wild battles. It hydrates the
  shared battle object on every turn, sends only action intent, and calls `/battle/finish`.
- [x] `src/main.js` starts server wild battles first and falls back to the identical local
  engine on any failure; best-effort `PUT /api/save` sync after local saves.
- [x] `src/services/api.js` — full route client, `CLOUD_ENABLED` (`VITE_CLOUD_API`), 2 s health
  probe cache, session resume by device key, 401 retry, active-battle forfeit-and-retry.

### Tests

- [x] `vitest.config.js` + `@cloudflare/vitest-pool-workers` (workerd, local D1/KV from
  `wrangler.toml`); migrations and seed are applied per test file through `?raw` imports.
- [x] `test/schema.test.js` (10) — tables, FK enforcement, bounds, `UNIQUE(battle_id, turn)`,
  exact seed contents, dex numbering, unique names, region/quest references, seed manifest.
- [x] `test/api.test.js` (39) — sessions/concurrency/expiry/revocation/device binding, player
  isolation, save validation, battle start/turn/replay/reward-once, capture roll + storage,
  capture maths, shop transactions + idempotency, quest claim, achievements, leaderboard,
  origins, invalid requests and rate limiting.

## 3. Known issues / limitations (honest)

1. **Cloud saves are snapshots, not authority.** Money/EXP in a save never affect server
   progression. There is no merge/conflict resolution.
2. **Two ledgers while online.** The local save is still advanced so offline play continues;
   server state is separate. Consolidating them is the next architecture step.
3. **Quest steps without provenance.** `talk`/`region` steps cannot be verified server-side, so
   quests containing them are not claimable online. `first_friend` (two defeats) is.
4. **Trainer battles in the UI are local.** The endpoint supports and tests them; the world
   currently sends only wild battles to the server.
5. **Evolution and region-arrival achievements** are not derivable from server tables yet.
6. **67/1,024 species**, generated sprites, first-pass balance (unchanged from slice 1).
7. **No remote deployment was performed.** No Cloudflare credentials were used; D1/KV ids in
   `wrangler.toml` are placeholders, and preview/production isolation is configured but unproven
   on remote infrastructure.
8. **Browser integration was verified earlier against a local Worker** (server capture + offline
   fallback). After the final runner restart the servers were not restarted, so the final code
   was checked by build + Worker tests, not a fresh browser run.

## 4. Testing results (actual, 2026-11-30)

| Command | Result |
| --- | --- |
| `npm test` | 26/26 logic + 49/49 Worker checks, exit 0 |
| `npx vitest run` | 2 files, 49/49 passed, exit 0 |
| `npm run test:seed` | 11/11 checks passed, exit 0 |
| `npx vite build` | 79 modules, 1,917.78 kB (467.23 kB gzip), exit 0 |
| `wrangler d1 migrations apply monsterbit --local` | 0001_init.sql, 23 commands, exit 0 |
| `wrangler d1 execute ... --file worker/seed.sql` | success, exit 0 |
| `GET /api/health` on `wrangler dev` | 200, 67 species, KV ok |
| Vite proxy `POST /api/session` | 201 |

**Unrun:** remote D1/KV migrations, any deployment, Pages preview deploy, production
verification, physical devices, Firefox/Safari.

## 5. Files changed

- Added: `migrations/0001_init.sql`, `worker/{index,auth,http,validate,data,battle,game,quests,achievements,ratelimit}.js`,
  `worker/seed.sql`, `worker/seed-meta.json`, `pages/wrangler.toml`,
  `pages/functions/api/[[path]].js`, `src/game/battleSnapshot.js`, `src/services/api.js`,
  `test/{setup,helpers,schema.test,api.test}.js`, `vitest.config.js`,
  `scripts/{export-seed,verify-seed}.mjs`, `wrangler.toml`.
- Updated: `src/ui/battle.js`, `src/main.js`, `src/game/systems/battle.js` (server outcome
  parameter only), `package.json`, `README.md`.
- Removed: slice-1 `worker/migrations`, `scripts/worker-test.mjs`, `wrangler.api.toml`.

## 6. Next development steps (in order)

1. **Single source of progression** — make server state canonical, replace local battle rewards
   with a reconciliation step, then widen cloud saves to resume online.
2. **Quest provenance routes** — server-side NPC interaction and region-arrival events so all
   quests are claimable.
3. **Trainer battles online** — send `trainerId` from the world and use the existing endpoint.
4. **Evolutions server-side** — level/stone evolution as an authoritative mutation + achievement.
5. **Deployment** — create real D1/KV resources for preview and production, apply migrations,
   set secrets, deploy the Worker and Pages, and run the auth/battle/capture checks on the live
   origin.
6. **Roster and art** — continue species batches and optional hand-drawn sprite overrides.

## 7. Resume instructions

1. `npm ci`, then `npm run db:migrate && npm run db:seed`, then `npm test && npm run build`.
2. Start `npm run dev:api` and `npm run dev`; confirm `/api/health` reports 67 species.
3. Keep `src/game/systems/` free of DOM/Worker imports — both sides import them unchanged.
4. Every rule change belongs in a Worker test (`test/`) and, if pure, in `scripts/test.mjs`.
5. Never put a real `SESSION_SECRET` or database id in git; use `wrangler secret`.
