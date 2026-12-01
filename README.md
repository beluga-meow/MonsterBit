# MonsterBit

An original, browser-based monster-collecting RPG built with **Vite + Phaser 3**, with a
Cloudflare Workers + D1 backend. Explore tile-based regions, battle with a real turn-based
engine, capture Bitbeasts with crystal-tech orbs, evolve them, and fill the MonsterDex.

Everything — sprites, tilesets, music, sound effects and creature data — is generated or
authored in this repository. No third-party game assets are used.

## Quick start

```bash
npm ci
npm run dev      # http://localhost:5173 (Vite proxies /api to 127.0.0.1:8787)
npm test         # 26 logic checks + 49 Worker/DB checks
npm run build    # production build in dist/
npm run test:seed
```

No backend is required to play: the game is local-first, saves to `localStorage`, and
falls back to the identical local engine whenever the API is missing or unreachable.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD / arrow keys | on-screen D-pad |
| Run | Shift | RUN button |
| Interact / advance dialogue | E, Space, Enter | A button |
| Menus | HUD buttons / MENU | HUD buttons / MENU |

## What is implemented

- **World** — 11 configured regions (Celestia City, Verdantia Meadows, Mystic Forest,
  Frostpeak Range, Ember Volcano, Techno Harbor, Toxic Swamp, Sandy Expanse, Crystal Cave,
  Ancient Ruins, Skyward Tower) from a deterministic tile-map generator with connectivity
  guarantees, NPCs, chests, keyed gates and step-based encounters.
- **Battle engine** — turn order, physical/special split, STAB, 15-element chart, crits,
  status conditions, stat stages, abilities, PP, EXP, switching, items, fleeing, capture and
  trainer battles. The pure engine in `src/game/systems/` runs **unchanged** in the Worker.
- **Roster** — **67 original species** (MB001–MB068, MB015 intentionally absent) with stats,
  typing, abilities, learnsets, evolutions, capture rates, dex text and procedural sprites.
- **Server-authoritative backend** — see below. Encounters, battle HP/damage, capture rolls,
  rewards, EXP, inventory, shops, quests, achievements and the leaderboard are decided by the
  Worker and stored in D1. SQLite checks and unique constraints enforce the invariants.
- **UI** — title, new game, world HUD, MonsterDex, party/storage, bag, shop, quest journal,
  map, options, achievements, profile, save/load, evolution sequence, dialogue and battle.
- **Audio / mobile** — chiptune sequencer, synthesised SFX, responsive touch controls.

## Cloudflare architecture

```
browser ── same-origin /api/* ──► Pages Function (pages/functions/api/[[path]].js)
                                        │ service binding MONSTERBIT_API
                                        ▼
                              Worker monsterbit-api
                               ├── D1  (authoritative game state)
                               └── KV  (rate-limit counters + species cache)
```

- **D1** is authoritative for players, sessions, parties, inventory, battles, captures, quests,
  achievements, saves and `player_progress` (leaderboard).
- **KV** holds fast fixed-window rate-limit counters and the species catalogue cache.
- The Pages Function forwards the original request untouched, so there is no CORS surface and
  the browser only ever sees `https://monsterbit.pages.dev/api/*`.
- Preview and production use **separate D1 databases, KV namespaces and `SESSION_SECRET`s**
  (`[env.preview]` in `wrangler.toml`). Never point preview at production data.

### Routes

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/health` | public | capability + species probe |
| GET | `/api/config` | public | limits and authority map |
| GET | `/api/species` | public | 67 species from D1, cached in KV |
| GET | `/api/leaderboard` | public | ranks from `player_progress` only |
| POST | `/api/session` | public | guest create/resume, HMAC token |
| GET | `/api/state` | bearer | server snapshot |
| PUT | `/api/save` | bearer | validated ≤64 KiB snapshot |
| POST | `/api/battle/start` | bearer | server-rolled wild/trainer battle |
| POST | `/api/battle/turn` | bearer | one authoritative turn |
| POST | `/api/battle/finish` | bearer | idempotent rewards |
| POST | `/api/capture` | bearer | capture inside a server battle |
| GET | `/api/inventory` | bearer | server inventory + money |
| POST | `/api/shop/buy` | bearer | server prices, idempotency key |
| POST | `/api/shop/sell` | bearer | server prices, idempotency key |
| GET | `/api/quests` | bearer | definitions + server progress |
| POST | `/api/quests/claim` | bearer | once-only reward payout |
| GET | `/api/achievements` | bearer | derived from server tables |

### Server authority

- The server never accepts client damage, enemy HP, capture success, rewards, EXP, currency,
  item ownership, quest completion or battle outcome.
- Encounters come from `rollEncounter` + server CSPRNG. The whole battle snapshot and PRNG
  state live in D1 between turns. Every consumed turn is logged in `battle_turns` with
  `UNIQUE(battle_id, turn)`, so replayed or branched turns are rejected.
- `/api/capture` requires a `battleId`; HP/status/level come from the stored battle, not the
  body. `caught`, `chance`, `shakes` and the target species are server-produced.
- Rewards are gated by `battle_records.rewards_granted`; purchases/sales use idempotency keys.
- Bodies are capped at 64 KiB, require `application/json`, reject unknown fields, and every
  route is rate-limited.
- Guest tokens are `HMAC-SHA256(payload)` **plus** a D1 `sessions` row (hashed token, expiry,
  `revoked_at`, device binding). A player id alone is never a credential; resume works only
  with a valid token or a matching device key.

### Bindings inventory

| Binding | Type | Used for |
| --- | --- | --- |
| `DB` | D1 | all authoritative state (`migrations/`) |
| `RATE_LIMIT` | KV | fixed-window rate limits |
| `SPECIES_CACHE` | KV | `/api/species` catalogue cache (1 h) |
| `SESSION_SECRET` | secret | guest token HMAC (≥16 chars) |
| `MONSTERBIT_API` | service binding | Pages Functions → Worker |
| `ENVIRONMENT` | var | `production` / `preview` / `development` |
| `DEV_ORIGIN` | var (dev only) | exact cloud-preview origin allowlist |

## Local backend development

```bash
# one-time: apply schema and seed to the local D1 in .wrangler/
npm run db:migrate
npm run db:seed

npm run dev:api    # Worker on 127.0.0.1:8787 with a local session secret
npm run dev        # Vite on :5173, proxies /api to :8787
```

`npm run dev:pages` builds and runs the Pages Function + assets on :8788 (service bindings
to the local Worker need the Worker running).

Set `VITE_CLOUD_API=false` to force the frontend offline path.

## Cloudflare deployment (requires your credentials; nothing here deploys automatically)

```bash
# 1. Production + preview storage (run once)
npx wrangler d1 create monsterbit
npx wrangler d1 create monsterbit-preview
npx wrangler kv namespace create RATE_LIMIT
npx wrangler kv namespace create SPECIES_CACHE
npx wrangler kv namespace create RATE_LIMIT --env preview
npx wrangler kv namespace create SPECIES_CACHE --env preview
# paste the returned ids into wrangler.toml (placeholders are all-zero ids)

# 2. Secrets — never commit them
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SESSION_SECRET --env preview

# 3. Migrations + seed, once per environment
npx wrangler d1 migrations apply monsterbit --remote
node scripts/export-seed.mjs
npx wrangler d1 execute monsterbit --remote --file worker/seed.sql
# repeat with --env preview and database monsterbit-preview

# 4. Deploy
npm run deploy:api                 # monsterbit-api
npx wrangler deploy --env preview  # monsterbit-api-preview
npm run deploy:web                 # builds dist/ and deploys the Pages project
```

`wrangler pages deploy` has no `--config` flag, so the Pages project config lives in
`pages/wrangler.toml` and the deploy runs from that directory against `../dist` (see
`npm run deploy:web`). Configure the `MONSTERBIT_API` service binding for preview builds in
the Pages dashboard if you want preview deployments to hit the preview Worker.

Origin allowlist: `https://monsterbit.pages.dev` exactly, anchored
`https://<label>.monsterbit.pages.dev` previews, and (only outside production) localhost or an
explicit `DEV_ORIGIN`. Cross-site browser requests are rejected via `Sec-Fetch-Site`.

## What is **not** implemented

- **67 of the 1,024 planned species.** Content work, not an engine gap.
- **Cloud saves are snapshots, not authority.** `PUT /api/save` validates and stores the
  client snapshot (ids, bounds, 64 KiB), but money/EXP inside it do **not** feed shops, rewards
  or the leaderboard; those come from D1. Conflict resolution/merge is not implemented.
- **Some quest steps cannot be claimed server-side.** Defeat/catch/item objectives are verified
  from server tables or inventory; `talk` and `region` steps have no server-side provenance,
  so quests containing them (`gatekeeper_favour`, `ember_trial`, …) return `QUEST_INCOMPLETE`
  on claim. `first_friend` is fully claimable.
- **Two progression ledgers.** Wild battles run server-side when online and the local save is
  still updated so offline play continues; the two are intentionally separate until cloud saves
  become authoritative. Server battles are arena-style (party HP restored between battles).
- **Trainer battles in the UI are local.** `POST /api/battle/start` supports `trainerId` and is
  tested, but the world only routes wild battles through the server today.
- **Evolution and region-arrival achievements** are not derivable from server data yet.
- **No multiplayer, trading or real-time features.**
- **No physical iOS/Android or Firefox/Safari verification.**

## Project layout

```
migrations/0001_init.sql     D1 schema (FKs, checks, unique indexes)
worker/                      API Worker: router, auth, validation, battle, game routes
worker/seed.sql              generated catalogue seed (67 species)
pages/                       Pages project config + /api service-binding proxy
src/game/systems/            pure rules (rng, stats, damage, capture, battle, mapgen)
src/game/battleSnapshot.js   shared serialize/hydrate for server-authoritative battles
src/services/api.js          typed-ish API client, CLOUD flag, offline fallback
test/                        vitest + @cloudflare/vitest-pool-workers (local D1/KV)
scripts/export-seed.mjs      seed generator from src/game/data/species.js
scripts/verify-seed.mjs      static seed integrity checks
scripts/test.mjs             26 pure-logic checks
```

## Testing (actual results)

```
npm test       26/26 logic checks, 49/49 Worker checks (vitest 4.1 + pool-workers, workerd)
npx vitest run 49/49 passed (2 files)
npm run test:seed  11/11 seed checks passed
npx vite build     built successfully (467 kB gzip)
npx wrangler d1 migrations apply monsterbit --local   0001_init.sql applied (23 commands)
```

Worker tests cover: session creation/concurrency, token forgery/expiry/revocation, device
binding, player isolation, save validation (unknown fields, bounds, bad ids, >64 KiB),
battle start/state/replay rejection, capture maths + persistence, duplicate reward prevention,
inventory/shop transactions and idempotency, quest claims, achievements, leaderboard integrity,
invalid bodies/content types/methods, origin allowlist, rate limiting, migrations and seed
integrity.

Not run in this environment: remote D1/KV, Pages preview, production deployment, deployment
verification. Browser checks were not repeated after the final runner restart; the online
integration was exercised earlier against a local Worker and Vite proxy.
