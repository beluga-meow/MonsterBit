import { describe, it, expect } from 'vitest';
import { env } from 'cloudflare:test';
import { getSpecies } from '../src/game/data/species.js';
import { REGIONS } from '../src/game/data/regions.js';
import { computeStats } from '../src/game/systems/stats.js';
import { captureChance } from '../src/game/systems/capture.js';
import {
  api, createPlayer, startWild, weakenFoe, nextIp,
} from './helpers.js';

async function winBattle(token, { trainerId } = {}) {
  const start = trainerId
    ? await api('/api/battle/start', {
      method: 'POST', token, body: { regionId: 'verdantia', trainerId },
    })
    : await startWild(token);
  expect(start.status, JSON.stringify(start.data)).toBe(201);
  const battleId = start.data.battleId;
  await weakenFoe(battleId);

  let turn = start.data.turn;
  let last = null;
  for (let i = 0; i < 10; i += 1) {
    last = await api('/api/battle/turn', {
      method: 'POST',
      token,
      body: { battleId, turn, action: { type: 'move', index: 0 } },
    });
    expect(last.status, JSON.stringify(last.data)).toBe(200);
    if (last.data.over) break;
    turn = last.data.turn;
  }
  expect(last.data.over).toBe(true);
  const finish = await api('/api/battle/finish', { method: 'POST', token, body: { battleId } });
  return { start, last, finish, battleId };
}

const winWild = (token) => winBattle(token);

async function captureWild(token) {
  const start = await startWild(token);
  const battleId = start.data.battleId;
  await weakenFoe(battleId, { hp: 1, status: 'sleep' });
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const result = await api('/api/capture', {
      method: 'POST',
      token,
      body: { battleId, ballId: 'capture_orb' },
    });
    if (result.status !== 200) throw new Error(JSON.stringify(result.data));
    if (result.data.captured) return { start, result };
  }
  throw new Error('capture never succeeded at ~97% over 15 attempts');
}

const validSave = () => ({
  version: 3,
  id: 'u1',
  createdAt: 1,
  updatedAt: 2,
  playtime: 100,
  trainerName: 'Tester',
  money: 800,
  region: 'verdantia',
  x: 4,
  y: 11,
  facing: 'down',
  party: [{
    uid: 'u1', speciesId: 'MB001', level: 5, exp: 0, nickname: null, hp: 10,
    status: null, moves: [], caughtAt: 1, friendship: 50,
  }],
  box: [],
  inventory: { capture_orb: 8 },
  dex: { seen: { MB001: 1 }, caught: { MB001: 1 } },
  flags: {},
  quests: {},
  achievements: {},
  stats: { battlesWon: 0, wildWins: 0, trainerWins: 0, captures: 0, evolutions: 0, steps: 0, faints: 0 },
  defeatedTrainers: {},
  settings: { music: true, sfx: true, volume: 0.5 },
  rngSeed: 42,
});

/* ------------------------------------------------------------------ public */

describe('public endpoints', () => {
  it('reports health and authority', async () => {
    const { status, data } = await api('/api/health');
    expect(status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.service).toBe('monsterbit-api');
    expect(data.species).toBe(67);
    expect(data.authority).toContain('battles');
  });

  it('serves the catalogue from D1/KV with the real species', async () => {
    const { status, data } = await api('/api/species');
    expect(status).toBe(200);
    expect(data.count).toBe(67);
    const ids = data.species.map((species) => species.id);
    expect(ids).toContain('MB001');
    expect(ids).toContain('MB068');
    expect(ids).not.toContain('MB015');
    expect(new Set(ids).size).toBe(67);
  });

  it('publishes config without secrets', async () => {
    const { status, data } = await api('/api/config');
    expect(status).toBe(200);
    expect(data.authority.battles).toBe('server');
    expect(data.authority.captures).toBe('server');
    expect(data.limits.bodyBytes).toBe(65536);
    expect(JSON.stringify(data)).not.toContain('SESSION_SECRET');
  });

  it('returns an empty leaderboard before any battle', async () => {
    const { status, data } = await api('/api/leaderboard');
    expect(status).toBe(200);
    expect(Array.isArray(data.entries)).toBe(true);
    expect(data.rankedBy).toContain('player_progress');
  });
});

/* ---------------------------------------------------------------- sessions */

describe('guest sessions', () => {
  it('creates a player, starter and starting inventory atomically', async () => {
    const player = await createPlayer({ starterId: 'MB004' });
    expect(player.playerId).toMatch(/^p_/);
    expect(player.token.split('.')).toHaveLength(2);
    expect(player.created).toBe(true);

    const state = await api('/api/state', { token: player.token });
    expect(state.status).toBe(200);
    expect(state.data.player.starterId).toBe('MB004');
    expect(state.data.party).toHaveLength(1);
    expect(state.data.party[0].speciesId).toBe('MB004');
    expect(state.data.party[0].level).toBe(5);
    expect(state.data.inventory).toMatchObject({ capture_orb: 8, small_tonic: 4, dex_license: 1 });
    expect(state.data.player.money).toBe(800);
  });

  it('rejects missing, malformed and forged tokens', async () => {
    expect((await api('/api/state')).status).toBe(401);
    expect((await api('/api/state', { token: 'garbage' })).status).toBe(401);

    const player = await createPlayer();
    const [body, signature] = player.token.split('.');
    const forged = `${body}.${'A'.repeat(signature.length)}`;
    expect((await api('/api/state', { token: forged })).status).toBe(401);
  });

  it('resumes with the device key and refuses a player-id claim', async () => {
    const player = await createPlayer();
    const resumed = await api('/api/session', {
      method: 'POST',
      body: { playerId: player.playerId, deviceKey: player.deviceKey },
    });
    expect(resumed.status).toBe(200);
    expect(resumed.data.playerId).toBe(player.playerId);
    expect(resumed.data.created).toBe(false);

    const wrongDevice = await api('/api/session', {
      method: 'POST',
      body: { playerId: player.playerId, deviceKey: 'a-different-device-key-000000' },
    });
    expect(wrongDevice.status).toBe(401);

    const claim = await api('/api/session', {
      method: 'POST',
      body: { playerId: player.playerId },
    });
    expect(claim.status).toBe(401);
    expect(claim.data.error).toBe('ACCOUNT_CLAIM_REFUSED');

    // A device key alone is enough even if the client forgets the id.
    const deviceOnly = await api('/api/session', {
      method: 'POST',
      body: { deviceKey: player.deviceKey },
    });
    expect(deviceOnly.status).toBe(200);
    expect(deviceOnly.data.playerId).toBe(player.playerId);
  });

  it('rejects an unknown starter', async () => {
    const { status, data } = await api('/api/session', {
      method: 'POST',
      body: { deviceKey: 'device-key-unknown-starter-1234', starterId: 'MB999' },
    });
    expect(status).toBe(400);
    expect(data.error).toBe('BAD_STARTER');
  });

  it('creates one player under concurrent session requests', async () => {
    const deviceKey = `concurrent-device-${Date.now()}-abcdef`;
    const [a, b] = await Promise.all([
      api('/api/session', { method: 'POST', body: { deviceKey } }),
      api('/api/session', { method: 'POST', body: { deviceKey } }),
    ]);
    expect([200, 201]).toContain(a.status);
    expect([200, 201]).toContain(b.status);
    expect(a.data.playerId).toBe(b.data.playerId);
    const row = await env.DB.prepare('select count(*) as n from players where id = ?')
      .bind(a.data.playerId).first();
    expect(row.n).toBe(1);
  });

  it('rejects expired and revoked sessions', async () => {
    const expired = await createPlayer();
    await env.DB.prepare('update sessions set expires_at = 1 where player_id = ?')
      .bind(expired.playerId).run();
    expect((await api('/api/state', { token: expired.token })).status).toBe(401);

    const revoked = await createPlayer();
    await env.DB.prepare('update sessions set revoked_at = ? where player_id = ?')
      .bind(Date.now(), revoked.playerId).run();
    expect((await api('/api/state', { token: revoked.token })).status).toBe(401);
  });
});

/* ------------------------------------------------------------ player tables */

describe('player isolation', () => {
  it('never leaks another player\'s party, inventory or battles', async () => {
    const a = await createPlayer();
    const b = await createPlayer();
    await winWild(a.token);

    const stateB = await api('/api/state', { token: b.token });
    expect(stateB.data.party).toHaveLength(1);
    expect(stateB.data.inventory.capture_orb).toBe(8);
    expect(stateB.data.progress.wins).toBe(0);

    const startA = await startWild(a.token);
    expect(startA.status).toBe(201);
    const steal = await api('/api/battle/turn', {
      method: 'POST',
      token: b.token,
      body: { battleId: startA.data.battleId, turn: 1, action: { type: 'move', index: 0 } },
    });
    expect(steal.status).toBe(404);
  });
});

/* --------------------------------------------------------------- save API */

describe('save validation', () => {
  it('stores a validated snapshot without trusting its money', async () => {
    const player = await createPlayer();
    const save = validSave();
    save.money = 9_999_999;
    const put = await api('/api/save', { method: 'PUT', token: player.token, body: save });
    expect(put.status, JSON.stringify(put.data)).toBe(200);
    expect(put.data.saved).toBe(true);
    expect(put.data.authoritative).toContain('money');

    const state = await api('/api/state', { token: player.token });
    expect(state.data.save.bytes).toBeGreaterThan(0);
    expect(state.data.player.money).toBe(800);
  });

  it.each([
    ['unknown top-level field', () => ({ ...validSave(), backdoor: true })],
    ['unknown species', () => {
      const save = validSave();
      save.party[0].speciesId = 'MB999';
      return save;
    }],
    ['more than six party members', () => {
      const save = validSave();
      save.party = Array.from({ length: 7 }, (_, i) => ({ ...validSave().party[0], uid: `u${i}` }));
      return save;
    }],
    ['negative money', () => ({ ...validSave(), money: -1 })],
    ['unknown item', () => ({ ...validSave(), inventory: { not_an_item: 1 } })],
    ['unknown quest', () => ({ ...validSave(), quests: { made_up: { progress: [], completed: false } } })],
    ['invalid move id', () => {
      const save = validSave();
      save.party[0].moves = [{ id: 'not_a_move', pp: 1, maxPp: 1 }];
      return save;
    }],
    ['HP above the level maximum', () => {
      const save = validSave();
      save.party[0].hp = 9999;
      return save;
    }],
  ])('rejects %s', async (_label, build) => {
    const player = await createPlayer();
    const { status } = await api('/api/save', { method: 'PUT', token: player.token, body: build() });
    expect(status).toBe(400);
  });

  it('rejects bodies over 64 KiB and wrong content types', async () => {
    const player = await createPlayer();
    const big = validSave();
    big.flags = { blob: 'x'.repeat(70 * 1024) };
    const oversized = await api('/api/save', { method: 'PUT', token: player.token, body: big });
    expect(oversized.status).toBe(413);
  });
});

/* ----------------------------------------------------------------- battles */

describe('server-authoritative battles', () => {
  it('starts a server-rolled wild battle with the D1 party', async () => {
    const player = await createPlayer({ starterId: 'MB007' });
    const { status, data } = await startWild(player.token);
    expect(status, JSON.stringify(data)).toBe(201);
    expect(data.isWild).toBe(true);
    expect(data.turn).toBe(1);
    expect(data.snapshot.foeTeam).toHaveLength(1);
    expect(data.snapshot.playerTeam).toHaveLength(1);
    expect(data.snapshot.playerTeam[0].speciesId).toBe('MB007');
    const region = REGIONS.verdantia.encounters.map((entry) => entry.species);
    expect(region).toContain(data.snapshot.foeTeam[0].speciesId);
  });

  it('refuses a second battle and accepts a turn exactly once', async () => {
    const player = await createPlayer();
    const start = await startWild(player.token);
    const battleId = start.data.battleId;

    const second = await startWild(player.token);
    expect(second.status).toBe(409);
    expect(second.data.error).toBe('ACTIVE_BATTLE');
    expect(second.data.battleId).toBe(battleId);

    const body = { battleId, turn: 1, action: { type: 'move', index: 0 } };
    const first = await api('/api/battle/turn', { method: 'POST', token: player.token, body });
    expect(first.status, JSON.stringify(first.data)).toBe(200);
    expect(Array.isArray(first.data.events)).toBe(true);
    expect(first.data.turn).toBeGreaterThanOrEqual(1);

    const replay = await api('/api/battle/turn', { method: 'POST', token: player.token, body });
    expect(replay.status).toBe(409);
    expect(['STALE_TURN', 'TURN_REPLAY']).toContain(replay.data.error);

    const stale = await api('/api/battle/turn', {
      method: 'POST', token: player.token, body: { battleId, turn: 99, action: { type: 'move', index: 0 } },
    });
    expect(stale.status).toBe(409);
  });

  it('rejects malformed actions and unknown battles', async () => {
    const player = await createPlayer();
    const start = await startWild(player.token);
    const battleId = start.data.battleId;
    for (const action of [
      { type: 'hack' },
      { type: 'move', index: 99 },
      { type: 'move', index: 0, extra: true },
      { type: 'item', itemId: 'nope', targetIndex: 0 },
    ]) {
      const result = await api('/api/battle/turn', {
        method: 'POST', token: player.token, body: { battleId, turn: 1, action },
      });
      expect([400, 403], JSON.stringify(action)).toContain(result.status);
    }
    const unknown = await api('/api/battle/turn', {
      method: 'POST',
      token: player.token,
      body: { battleId: 'bt_does_not_exist', turn: 1, action: { type: 'move', index: 0 } },
    });
    expect(unknown.status).toBe(404);
  });

  it('starts a trainer battle from region data', async () => {
    const player = await createPlayer();
    const trainer = REGIONS.verdantia.npcs.find((npc) => npc.role === 'trainer');
    const { status, data } = await api('/api/battle/start', {
      method: 'POST',
      token: player.token,
      body: { regionId: 'verdantia', trainerId: trainer.id },
    });
    expect(status, JSON.stringify(data)).toBe(201);
    expect(data.isWild).toBe(false);
    expect(data.snapshot.foeTeam.length).toBe(trainer.team.length);
    expect(data.snapshot.trainerName).toBe(trainer.name);
  });

  it('awards a trainer victory exactly once', async () => {
    const player = await createPlayer();
    const trainer = REGIONS.verdantia.npcs.find((npc) => npc.role === 'trainer');
    const { finish: winFinish, battleId } = await winBattle(player.token, { trainerId: trainer.id });
    expect(winFinish.status).toBe(200);

    const finish = winFinish;
    expect(finish.data.rewards.money).toBe(trainer.reward);
    expect(finish.data.rewards.xp).toBe(45);

    const again = await api('/api/battle/finish', { method: 'POST', token: player.token, body: { battleId } });
    expect(again.data.alreadyGranted).toBe(true);

    const state = await api('/api/state', { token: player.token });
    expect(state.data.player.money).toBe(800 + trainer.reward);
    expect(state.data.progress.wins).toBe(1);
    expect(state.data.progress.xp).toBe(45);
  });

  it('refuses to finish an active battle without forfeiting', async () => {
    const player = await createPlayer();
    const start = await startWild(player.token);
    const battleId = start.data.battleId;
    const early = await api('/api/battle/finish', { method: 'POST', token: player.token, body: { battleId } });
    expect(early.status).toBe(409);
    const forfeit = await api('/api/battle/finish', {
      method: 'POST', token: player.token, body: { battleId, forfeit: true },
    });
    expect(forfeit.status).toBe(200);
    expect(forfeit.data.result).toBe('escaped');
  });

  it('restores the party to full HP between battles (arena rule)', async () => {
    const player = await createPlayer();
    await winWild(player.token);
    const state = await api('/api/state', { token: player.token });
    const unit = state.data.party[0];
    expect(unit.hp).toBe(unit.maxHp);
    expect(unit.level).toBeGreaterThanOrEqual(5);
  });
});

/* ---------------------------------------------------------------- capture */

describe('server-authoritative capture', () => {
  it('owns the roll, consumes an orb and stores the capture', async () => {
    const player = await createPlayer();
    const before = await api('/api/inventory', { token: player.token });

    const { result } = await captureWild(player.token);

    const events = result.data.events.filter((event) => event.t === 'capture_attempt');
    expect(events).toHaveLength(1);
    expect(events[0].chance).toBeGreaterThan(0.8);
    expect(events[0].chance).toBeLessThanOrEqual(0.97);
    expect(result.data.captured.speciesId).toBe(result.data.snapshot.foeTeam[0].speciesId);
    expect(result.data.captured.level).toBeGreaterThanOrEqual(1);

    const state = await api('/api/state', { token: player.token });
    expect(state.data.party.length).toBe(2);
    expect(state.data.player.captures).toBe(1);
    expect(state.data.progress.captures).toBe(1);
    expect(state.data.inventory.capture_orb).toBe(8 - result.data.turn);
    expect(state.data.dex.caught[result.data.captured.speciesId]).toBe(1);
    expect(before.data.items.capture_orb).toBe(8);

    const record = await env.DB.prepare(
      'select * from capture_records where player_id = ? order by created_at desc limit 1',
    ).bind(player.playerId).first();
    expect(record).toBeTruthy();
    expect(record.caught).toBe(1);
    expect(record.battle_id).toBe(result.data.battleId);
    expect(record.chance).toBeCloseTo(events[0].chance, 5);
  });

  it('requires a server battle and refuses capture against a finished battle', async () => {
    const player = await createPlayer();
    const noBattle = await api('/api/capture', {
      method: 'POST', token: player.token, body: { ballId: 'capture_orb' },
    });
    expect(noBattle.status).toBe(400);

    const { result } = await captureWild(player.token);
    const again = await api('/api/capture', {
      method: 'POST',
      token: player.token,
      body: { battleId: result.data.battleId, ballId: 'capture_orb' },
    });
    expect(again.status).toBe(409);
    expect(again.data.error).toBe('BATTLE_OVER');
  });

  it('never accepts a client-declared capture outcome', async () => {
    const player = await createPlayer();
    const start = await startWild(player.token);
    const { status } = await api('/api/capture', {
      method: 'POST',
      token: player.token,
      body: {
        battleId: start.data.battleId,
        ballId: 'capture_orb',
        caught: true,
        chance: 1,
        hp: 1,
      },
    });
    expect(status).toBe(400);
  });

  it('matches the pure capture rules for the same target and ball', () => {
    const species = getSpecies('MB001');
    const stats = computeStats(species, 5);
    const target = {
      hp: 1, maxHp: stats.hp, status: 'sleep', capture: species.capture,
      stats, types: species.types, ability: species.ability,
    };
    const distressed = captureChance(target, { ballId: 'capture_orb', turn: 1 });
    const healthy = captureChance({ ...target, hp: stats.hp, status: null }, { ballId: 'capture_orb', turn: 1 });
    const betterBall = captureChance({ ...target, hp: stats.hp, status: null }, { ballId: 'void_ball', turn: 1 });
    expect(distressed).toBeGreaterThan(healthy);
    expect(betterBall).toBeGreaterThanOrEqual(healthy);
    expect(healthy).toBeGreaterThanOrEqual(0.01);
    expect(distressed).toBeLessThanOrEqual(0.97);
  });
});

/* ----------------------------------------------------------- shop/inventory */

describe('inventory and shop transactions', () => {
  it('buys and sells with server prices and real balances', async () => {
    const player = await createPlayer();
    const before = await api('/api/inventory', { token: player.token });
    expect(before.data.items.capture_orb).toBe(8);
    expect(before.data.money).toBe(800);

    const buy = await api('/api/shop/buy', {
      method: 'POST', token: player.token, body: { itemId: 'capture_orb', qty: 2 },
    });
    expect(buy.status, JSON.stringify(buy.data)).toBe(200);
    expect(buy.data.money).toBe(800 - 240);
    expect(buy.data.inventory.capture_orb).toBe(10);

    const idempotent = await api('/api/shop/buy', {
      method: 'POST',
      token: player.token,
      body: { itemId: 'capture_orb', qty: 2, idempotencyKey: 'buy-key-00000001' },
    });
    const retry = await api('/api/shop/buy', {
      method: 'POST',
      token: player.token,
      body: { itemId: 'capture_orb', qty: 2, idempotencyKey: 'buy-key-00000001' },
    });
    expect(idempotent.status).toBe(200);
    expect(retry.data.idempotent).toBe(true);
    const afterRetry = await api('/api/inventory', { token: player.token });
    expect(afterRetry.data.money).toBe(idempotent.data.money);

    const broke = await api('/api/shop/buy', {
      method: 'POST', token: player.token, body: { itemId: 'swift_ball', qty: 99 },
    });
    expect(broke.status).toBe(409);
    expect(broke.data.error).toBe('INSUFFICIENT_FUNDS');

    const sell = await api('/api/shop/sell', {
      method: 'POST', token: player.token, body: { itemId: 'capture_orb', qty: 1 },
    });
    expect(sell.status).toBe(200);
    expect(sell.data.money).toBe(idempotent.data.money + 60);

    const oversell = await api('/api/shop/sell', {
      method: 'POST', token: player.token, body: { itemId: 'capture_orb', qty: 99 },
    });
    expect(oversell.status).toBe(409);

    const notForSale = await api('/api/shop/buy', {
      method: 'POST', token: player.token, body: { itemId: 'dex_license', qty: 1 },
    });
    expect(notForSale.status).toBe(400);

    const unknown = await api('/api/shop/buy', {
      method: 'POST', token: player.token, body: { itemId: 'nope', qty: 1 },
    });
    expect(unknown.status).toBe(400);
  });
});

/* ------------------------------------------------------- quests/achievements */

describe('quests and achievements', () => {
  it('tracks server-witnessed defeats and pays quest rewards once', async () => {
    const player = await createPlayer();
    await winWild(player.token);
    await winWild(player.token);

    const list = await api('/api/quests', { token: player.token });
    expect(list.status).toBe(200);
    const firstFriend = list.data.quests.find((quest) => quest.id === 'first_friend');
    expect(firstFriend.progress[0]).toBeGreaterThanOrEqual(2);
    expect(firstFriend.completed).toBe(true);
    expect(firstFriend.claimable).toBe(true);

    const moneyBefore = 800;
    const claim = await api('/api/quests/claim', {
      method: 'POST', token: player.token, body: { questId: 'first_friend' },
    });
    expect(claim.status, JSON.stringify(claim.data)).toBe(200);
    expect(claim.data.rewards.money).toBe(300);
    expect(claim.data.money).toBe(moneyBefore + 300);
    expect(claim.data.inventory.capture_orb).toBe(13);

    const again = await api('/api/quests/claim', {
      method: 'POST', token: player.token, body: { questId: 'first_friend' },
    });
    expect(again.data.idempotent).toBe(true);
    const state = await api('/api/state', { token: player.token });
    expect(state.data.player.money).toBe(moneyBefore + 300);

    const unverifiable = await api('/api/quests/claim', {
      method: 'POST', token: player.token, body: { questId: 'ember_trial' },
    });
    expect(unverifiable.status).toBe(409);

    const unknown = await api('/api/quests/claim', {
      method: 'POST', token: player.token, body: { questId: 'not_a_quest' },
    });
    expect(unknown.status).toBe(404);
  });

  it('unlocks achievements from server-owned captures', async () => {
    const player = await createPlayer();
    const initial = await api('/api/achievements', { token: player.token });
    expect(initial.status).toBe(200);
    expect(initial.data.achievements.find((a) => a.id === 'first_catch').unlocked).toBe(false);

    await captureWild(player.token);

    const after = await api('/api/achievements', { token: player.token });
    const firstCatch = after.data.achievements.find((a) => a.id === 'first_catch');
    expect(firstCatch.unlocked).toBe(true);
    expect(after.data.achievements).toHaveLength(10);
  });
});

/* -------------------------------------------------------------- leaderboard */

describe('leaderboard integrity', () => {
  it('ranks only from player_progress and ignores save money', async () => {
    const low = await createPlayer();
    const high = await createPlayer();
    await winWild(low.token);
    await winWild(high.token);
    await winWild(high.token);

    const save = validSave();
    save.money = 9_999_999;
    await api('/api/save', { method: 'PUT', token: low.token, body: save });

    const board = await api('/api/leaderboard', { token: low.token });
    expect(board.status).toBe(200);
    const highEntry = board.data.entries.find((entry) => entry.playerId === high.playerId);
    const lowEntry = board.data.entries.find((entry) => entry.playerId === low.playerId);
    expect(highEntry.xp).toBe(24);
    expect(lowEntry.xp).toBe(12);
    expect(highEntry.rank).toBeLessThan(lowEntry.rank);
    expect(board.data.entries[0].xp).toBeGreaterThanOrEqual(highEntry.xp);
    expect(lowEntry).not.toHaveProperty('money');
  });
});

/* ----------------------------------------------------- requests and origin */

describe('invalid requests, origin and rate limits', () => {
  it('rejects arbitrary origins and allows production/preview', async () => {
    const player = await createPlayer();
    const evil = await api('/api/battle/start', {
      method: 'POST', token: player.token, body: { regionId: 'verdantia' }, origin: 'https://evil.example',
    });
    expect(evil.status).toBe(403);

    const lookalike = await api('/api/battle/start', {
      method: 'POST',
      token: player.token,
      body: { regionId: 'verdantia' },
      origin: 'https://monsterbit.pages.dev.evil.example',
    });
    expect(lookalike.status).toBe(403);

    const preview = await api('/api/battle/start', {
      method: 'POST',
      token: player.token,
      body: { regionId: 'verdantia' },
      origin: 'https://a1b2c3d4.monsterbit.pages.dev',
    });
    expect(preview.status).toBe(201);

    const wrongSite = await api('/api/battle/start', {
      method: 'POST',
      token: player.token,
      body: { regionId: 'verdantia' },
      headers: { 'sec-fetch-site': 'cross-site', 'cf-connecting-ip': nextIp() },
    });
    expect(wrongSite.status).toBe(403);
  });

  it('rejects unknown routes, methods and content types', async () => {
    expect((await api('/api/nope')).status).toBe(404);
    expect((await api('/api/health', { method: 'DELETE' })).status).toBe(405);
    const player = await createPlayer();
    const wrongType = await api('/api/battle/start', {
      method: 'POST',
      token: player.token,
      body: '{"regionId":"verdantia"}',
      headers: { 'content-type': 'text/plain', 'cf-connecting-ip': nextIp() },
    });
    expect(wrongType.status).toBe(415);
    const arrayBody = await api('/api/battle/start', {
      method: 'POST', token: player.token, body: [],
    });
    expect(arrayBody.status).toBe(400);
  });

  it('rate limits session creation per IP', async () => {
    const ip = '10.99.99.7';
    let limited = false;
    let last = null;
    for (let i = 0; i < 25 && !limited; i += 1) {
      last = await api('/api/session', {
        method: 'POST',
        body: { deviceKey: `rate-device-${i}-0123456789abcdef` },
        ip,
      });
      if (last.status === 429) limited = true;
    }
    expect(limited).toBe(true);
    expect(last.headers.get('retry-after')).toBeTruthy();
  });
});
