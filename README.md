# MonsterBit

An original, browser-based monster-collecting RPG built with **Vite + Phaser 3**, with a
Supabase/Cloudflare deployment path. Explore tile-based regions, battle with a real
turn-based engine, capture Bitbeasts with crystal-tech orbs, evolve them, and fill the
MonsterDex.

Everything — sprites, tilesets, music, sound effects and creature data — is generated or
authored in this repository. No third-party game assets are used.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # logic test suite (no framework required)
npm run build    # production build in dist/
```

No environment variables are required to play. Saves are stored in `localStorage` and can
be exported/imported as JSON from **Options → Export save**.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | WASD / arrow keys | on-screen D-pad |
| Run | Shift | RUN button |
| Interact / advance dialogue | E, Space, Enter | A button |
| Menus | HUD buttons / MENU | HUD buttons / MENU |

## What is actually implemented

- **World** — 11 hand-configured regions (Celestia City, Verdantia Meadows, Mystic Forest,
  Frostpeak Range, Ember Volcano, Techno Harbor, Toxic Swamp, Sandy Expanse, Crystal Cave,
  Ancient Ruins, Skyward Tower) built from a deterministic tile-map generator with
  connectivity guarantees, collision, NPCs, chests, gates with key requirements and
  step-based wild encounters.
- **Battle engine** — speed/priority turn order, physical vs special split, STAB,
  15-element effectiveness chart with immunities, critical hits, status conditions
  (burn/poison/paralyze/freeze/sleep), stat stages, abilities, multi-hit/recoil/drain moves,
  PP, EXP and level-ups, switching, items, fleeing, capture and trainer battles.
- **Capture** — 8 original capture devices with distinct visuals, ball multipliers,
  situational bonuses, status bonuses and rarity-based difficulty.
- **Roster** — **67 original species**, each with unique stats, typing, ability, learnset,
  evolution line (where applicable), capture rate, habitat, MonsterDex entry and backstory,
  plus a procedurally-generated sprite with its own silhouette (no recolours).
- **Progression** — levels, EXP curve, move learning, evolution (level and evolution-stone),
  trainer level/XP, money, inventory stacking, shops, quests, achievements.
- **UI** — title, new game, world HUD, MonsterDex (search/filter/sort/detail), party and
  storage, bag, shop, quest journal, world map, options, achievements, trainer profile,
  save/load, evolution sequence, dialogue boxes, battle screen.
- **Audio** — Web Audio chiptune sequencer with seven themes and synthesised sound effects,
  with music/SFX toggles and volume control. Starts only after a user gesture.
- **Mobile** — responsive layout, touch D-pad/action buttons, tested at a 390 px viewport.

## What is **not** implemented yet

Be aware of these gaps before treating this as a finished commercial release:

- **67 of the 1,024 planned species.** The remaining roster is content work, not a code gap.
  The species table is data-driven, so new entries need no engine changes.
- **The client is authoritative for battles and captures.** The battle/capture/EXP/currency
  rules are in pure, UI-free modules (`src/game/systems/*`) that can be moved into a
  Cloudflare Worker unchanged, but **no server endpoints are deployed**, so a determined
  player can edit localStorage. `supabase/migrations/002_gameplay_schema.sql` defines the
  tables and RLS for that phase.
- **No cloud saves, trading, multiplayer battles or leaderboards.** The unused Supabase
  project tables exist; no feature claims them as working.
- **67 sprites are procedurally rendered**, not hand-pixelled per species. The generator
  supports ten body archetypes and ~40 trait decorations; hand-drawn art can replace any
  species by swapping the texture source.
- **No automated browser tests.** Browser checks were manual (see `DEVELOPMENT_PROGRESS.md`).

## Project layout

```
index.html                  app shell markup
src/main.js                 screen flow, world handlers, dialogue, encounters
src/styles.css              pixel-art UI system
src/game/
  data/                     types, moves, abilities, species, items, regions, quests
  systems/                  rng, stats, damage, capture, battle, mapgen  (pure logic)
  render/                   pixel grid, creature/tile sprite generation, icons, audio
  scenes/WorldScene.js      Phaser overworld (tiles, NPCs, gates, encounters)
  state/                    game state rules + localStorage saves
  engine.js                 Phaser bootstrap
src/ui/
  battle.js                 battle presentation over systems/battle.js
  menus.js                  dex, party, bag, shop, quests, map, options, save
src/services/               optional Supabase auth client
supabase/migrations/        database schema and RLS policies
scripts/test.mjs            26 logic checks (run with npm test)
```

## Optional: Supabase accounts

Copy `.env.example` to `.env` and fill in your project URL and **anon/publishable** key,
then run both SQL migrations in the Supabase SQL editor. Never put a service-role key in
the frontend or commit `.env`.

The current build uses Supabase only for optional trainer sign-in. The game does not depend
on it and works fully offline.

## Deployment

The build is a static site in `dist/`:

```bash
npm run build
npx wrangler pages deploy dist
```

**The repository root is source code, not a website.** Serving `main` directly (GitHub
Pages' default branch deployment, for example) returns the raw `index.html`, whose module
imports and CSS are Vite-only, so the page renders as unstyled text with no game. Deploy
`dist/` instead: `.github/workflows/pages.yml` builds, tests and publishes it, and needs
**Settings → Pages → Source: GitHub Actions** selected once.

Set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` in the Pages project only if you want
the optional account panel. `wrangler.toml` already points at `./dist`.

## Testing

`npm test` runs the pure-logic suite: type chart validity, every species entry, region
encounter data, map connectivity, stat/EXP curves, damage and immunity, status rules,
capture probability, full battle turns, inventory and money guards, quest reward
idempotency, evolution and save round-tripping.
