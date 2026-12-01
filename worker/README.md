# MonsterBit API Worker

Server-authoritative backend for MonsterBit. The pure rules in `src/game/systems/*` are
imported **unchanged** by the Worker, so damage, capture maths, stats and EXP have exactly
one implementation shared with the browser game.

## Status

**Implemented and tested. Not deployed.** There is no remote D1 database, no KV namespace,
no `SESSION_SECRET` and no Worker or Pages deployment behind this code. The D1/KV ids in the
Worker config are all-zero placeholders until someone provisions real resources.

Every route below is implemented in this directory and exercised by `worker/tests` /
`test/api.test.js` against a local D1 + KV inside workerd. Earlier revisions of this file
described battle, capture, shop and quest handlers as authenticated `501` stubs; that is no
longer true and has not been true since the v2 backend landed.

| Method | Path | Auth | Behaviour |
| --- | --- | --- | --- |
| GET | `/api/health` | public | capability probe + species count |
| GET | `/api/config` | public | limits and authority map |
| GET | `/api/species` | public | 67 species from D1, cached in KV |
| GET | `/api/leaderboard` | public | ranks from `player_progress` only |
| POST | `/api/session` | public | guest create/resume, HMAC token + D1 session row |
| GET | `/api/state` | bearer | server snapshot |
| PUT | `/api/save` | bearer | validated snapshot, ≤ 64 KiB |
| POST | `/api/battle/start` | bearer | server-rolled wild/trainer battle |
| POST | `/api/battle/turn` | bearer | one authoritative turn |
| POST | `/api/battle/finish` | bearer | idempotent rewards |
| POST | `/api/capture` | bearer | capture inside a stored server battle |
| GET | `/api/inventory` | bearer | server inventory + money |
| POST | `/api/shop/buy` | bearer | server prices, idempotency key |
| POST | `/api/shop/sell` | bearer | server prices, idempotency key |
| GET | `/api/quests` | bearer | definitions + server progress |
| POST | `/api/quests/claim` | bearer | once-only reward payout |
| GET | `/api/achievements` | bearer | derived from server tables |

## Authority

- Client-supplied damage, HP, capture results, rewards, EXP, currency, item ownership, quest
  completion and battle outcomes are never trusted.
- Encounters come from the shared encounter roller with a server CSPRNG; the battle snapshot
  and PRNG position live in D1 between turns. Each consumed turn is appended to `battle_turns`
  under `UNIQUE(battle_id, turn)`, so replays and branches are rejected with 409.
- `/api/capture` requires a `battleId`; HP, status and level come from the stored battle.
- Rewards are gated by `battle_records.rewards_granted`; shop mutations use idempotency keys.
- Guest tokens are `HMAC-SHA256(payload)` **plus** a D1 `sessions` row (hashed token, integer
  expiry, `revoked_at`, device hash). A player id alone is never a credential.

## Configuration

The Worker config is the **repository-root** `wrangler.toml` (`main = "worker/index.js"`,
`name = "monsterbit-api"`, `[env.preview]` for the isolated preview Worker). The Pages project
config is separate and lives at `pages/wrangler.toml`, because `wrangler pages deploy` has no
`--config` flag and is run with `--cwd pages` against `../dist`.

```bash
npm run db:migrate   # wrangler d1 migrations apply monsterbit --local
npm run db:seed      # export + execute worker/seed.sql into local D1
npm run dev:api      # Worker on 127.0.0.1:8787
```

## Migrations and seed path

`schema` and `seed` are deliberately separate:

- `migrations/0001_init.sql` — the schema, applied by `wrangler d1 migrations apply`.
- `worker/seed.sql` — the 67-species catalogue, **generated** by `scripts/export-seed.mjs` and
  independently checked by `scripts/verify-seed.mjs`; applied with
  `wrangler d1 execute ... --file worker/seed.sql`.

Every reference in this repository points at `worker/seed.sql`. There is intentionally no
`0002_seed_species.sql` migration: a regenerated file is not a migration, and re-running it as
one would fight the generator. Tests import the same file with Vite's `?raw` loader.
