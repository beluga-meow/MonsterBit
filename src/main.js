/**
 * MonsterBit application shell.
 * Owns screen flow, the Phaser world, dialogue, and the glue between menus,
 * battles and the save file.
 */
import './styles.css';
import { getSpecies, SPECIES } from './game/data/species.js';
import { getItem } from './game/data/items.js';
import { getRegion } from './game/data/regions.js';
import { createUnit } from './game/systems/battle.js';
import { creatureDataUrl } from './game/render/sprites.js';
import { audio } from './game/render/audio.js';
import { startGame } from './game/engine.js';
import {
  newGame, healParty, addItem, advanceQuests, pendingEvolution, evolveOwned,
  refreshAchievements, itemCount, markSeen, trainerTitle, startQuest,
} from './game/state/gameState.js';
import { saveGame, loadActiveGame, listSaves, loadSettings, saveSettings } from './game/state/save.js';
import { BattleUI } from './ui/battle.js';
import {
  openDex, openParty, openBag, openQuests, openMap, openSettings, openAchievements,
  openProfile, openSaveMenu, openShop, showPanel, closePanel, isPanelOpen,
} from './ui/menus.js';
import { supabase, isConfigured } from './services/supabase.js';
import { signIn, signUp, getProfile, saveProfile } from './services/auth.js';
import {
  CLOUD_ENABLED, cloudAvailable, cloudBattleStart, cloudPlayerId, cloudSave,
} from './services/api.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let state = null;
let game = null;
let battleUI = null;
let currentRegion = getRegion('verdantia');
let selectedStarter = 'MB001';
let dialogue = null;
let evolutionOpen = false;
let currentUser = null;
let toastTimer = null;

const STARTERS = ['MB001', 'MB004', 'MB007'];

/* ------------------------------------------------------------------ utils */

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3200);
}

function showScreen(name) {
  for (const id of ['screen-title', 'screen-newgame', 'screen-game']) {
    $(id).classList.toggle('hidden', id !== `screen-${name}`);
  }
}

function refreshHud() {
  if (!state) return;
  $('hud-name').textContent = state.trainerName;
  $('hud-title').textContent = trainerTitle(state);
  $('hud-money').textContent = state.money.toLocaleString();
  $('hud-region').textContent = getRegion(state.region).name;
}

let cloudSaveTimer = null;
function save() {
  if (!state) return;
  saveGame(state);
  // Best-effort snapshot sync. The server validates it and never takes money,
  // EXP or inventory from it; offline play is unaffected when this fails.
  if (CLOUD_ENABLED && cloudPlayerId()) {
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => { cloudSave(state).catch(() => {}); }, 2500);
  }
}

/* --------------------------------------------------------------- dialogue */

function say(speaker, lines, onDone = null) {
  const list = Array.isArray(lines) ? lines : [lines];
  dialogue = { lines: list, index: 0, speaker, onDone };
  $('dialogue-speaker').textContent = speaker || '';
  $('dialogue-speaker').style.display = speaker ? 'block' : 'none';
  $('dialogue').classList.remove('hidden');
  $('dialogue-text').textContent = list[0];
  audio.sfx('blip');
}

function advanceDialogue() {
  if (!dialogue) return;
  dialogue.index += 1;
  if (dialogue.index >= dialogue.lines.length) {
    const done = dialogue.onDone;
    dialogue = null;
    $('dialogue').classList.add('hidden');
    done?.();
    return;
  }
  $('dialogue-text').textContent = dialogue.lines[dialogue.index];
  audio.sfx('blip');
}

$('dialogue').addEventListener('click', advanceDialogue);

/* -------------------------------------------------------------- evolution */

function animateEvolution(unit) {
  return new Promise((resolve) => {
    const from = getSpecies(unit.speciesId);
    evolutionOpen = true;
    const el = $('evolution');
    $('evo-old').textContent = from.name.toUpperCase();
    $('evo-sprite').src = creatureDataUrl(from, 6);
    $('evo-new').classList.add('hidden');
    $('evo-continue').classList.add('hidden');
    el.classList.remove('hidden');
    audio.sfx('evolve');

    setTimeout(() => {
      const result = evolveOwned(state, unit);
      if (!result) {
        el.classList.add('hidden');
        evolutionOpen = false;
        resolve();
        return;
      }
      $('evo-sprite').src = creatureDataUrl(result.to, 6);
      $('evo-new').innerHTML = `It evolved into <b>${result.to.name}</b>!`;
      $('evo-new').classList.remove('hidden');
      $('evo-continue').classList.remove('hidden');
      audio.sfx('victory');
      const finish = () => {
        $('evo-continue').removeEventListener('click', finish);
        el.classList.add('hidden');
        evolutionOpen = false;
        state.dex.caught[result.to.id] = (state.dex.caught[result.to.id] || 0) + 1;
        state.dex.seen[result.to.id] = (state.dex.seen[result.to.id] || 0) + 1;
        refreshAchievements(state);
        save();
        refreshHud();
        resolve();
      };
      $('evo-continue').addEventListener('click', finish);
    }, 1700);
  });
}

async function checkEvolutions() {
  for (const unit of state.party) {
    if (pendingEvolution(unit)) {
      await animateEvolution(unit);
    }
  }
}

/* ---------------------------------------------------------------- battles */

function makeFoeUnits(team, rngSeed = Date.now()) {
  return team.map((entry, index) => {
    const species = getSpecies(entry.speciesId || entry.species);
    if (!species) throw new Error(`Unknown foe species ${entry.species || entry.speciesId}`);
    return createUnit(species, entry.level, { seed: rngSeed + index });
  });
}

let startingBattle = false;

async function startWildBattle(speciesId, level) {
  if (startingBattle) return;
  startingBattle = true;
  try {
    // Online: the Worker rolls the encounter and owns the battle. Any failure
    // falls through to the identical local engine so the game never blocks.
    if (CLOUD_ENABLED && await cloudAvailable()) {
      try {
        const localStarter = state.party[0]?.speciesId;
        const serverBattle = await cloudBattleStart({
          regionId: state.region,
          starterId: STARTERS.includes(localStarter) ? localStarter : 'MB001',
        });
        battleUI.setReturnMusic(currentRegion.music);
        if (battleUI.start({ serverBattle, isWild: true })) return;
      } catch {
        /* offline, unbound or rejected: play locally */
      }
    }

    const species = getSpecies(speciesId);
    if (!species) return;
    markSeen(state, speciesId);
    battleUI.setReturnMusic(currentRegion.music);
    battleUI.start({
      foeUnits: makeFoeUnits([{ species: speciesId, level }]),
      isWild: true,
      trainerName: 'Wild Bitbeast',
      money: 0,
    });
  } finally {
    startingBattle = false;
  }
}

function startTrainerBattle(name, team, money, questTarget = null) {
  battleUI.setReturnMusic(currentRegion.music);
  battleUI.start({
    foeUnits: makeFoeUnits(team, Date.now()),
    isWild: false,
    trainerName: name,
    money,
    quest: questTarget,
  });
}

async function onBattleFinish(summary) {
  if (summary?.result === 'defeat') {
    const scene = game?.scene.getScene('World');
    scene?.travelTo('city');
  }
  await checkEvolutions();
  const gained = refreshAchievements(state);
  for (const achievement of gained) toast(`Achievement: ${achievement.name}`);
  if (summary?.quest === 'ember_leader' && summary.result === 'victory') {
    state.flags.ember_badge = true;
  }
  save();
  refreshHud();
}

/* ----------------------------------------------------------------- world */

function advance(event) {
  const completed = advanceQuests(state, event);
  for (const quest of completed) {
    toast(`Quest complete: ${quest.title}`);
    audio.sfx('victory');
  }
  if (completed.length) {
    refreshAchievements(state);
    save();
    refreshHud();
  }
  return completed;
}

const worldHandlers = {
  getState: () => state,
  isBusy: () => isPanelOpen() || Boolean(dialogue) || evolutionOpen || Boolean(battleUI?.isActive) || $('screen-game').classList.contains('hidden'),
  onMove: (x, y, facing) => {
    state.x = Math.round(x * 100) / 100;
    state.y = Math.round(y * 100) / 100;
    state.facing = facing;
  },
  onEncounter: (encounter) => startWildBattle(encounter.speciesId, encounter.level),
  onMessage: (text) => toast(text),
  onChest: (chest) => {
    state.flags[`chest:${chest.id}`] = true;
    addItem(state, chest.item, chest.qty);
    const item = getItem(chest.item);
    audio.sfx('coin');
    toast(`Found ${item?.name || chest.item} ×${chest.qty}!`);
    advance({ type: 'item', target: chest.item });
    save();
    refreshHud();
  },
  onExit: (exit) => {
    if (exit.requires?.item && itemCount(state, exit.requires.item) < 1) {
      const item = getItem(exit.requires.item);
      say('Gate', [`The way to ${getRegion(exit.to).name} is sealed.`, `It needs a ${item?.name || exit.requires.item}.`]);
      return;
    }
    const region = getRegion(state.region);
    if (region.safe) audio.sfx('cancel');
    state.region = exit.to;
    state.x = exit.spawn.x;
    state.y = exit.spawn.y;
    save();
    game?.scene.getScene('World')?.travelTo(exit.to);
  },
  onNpc: (npc) => interactNpc(npc),
  onRegionChange: (region) => {
    currentRegion = region;
    state.region = region.id;
    state.flags[`visited_${region.id}`] = true;
    $('region-banner-name').textContent = region.name.toUpperCase();
    $('region-banner-sub').textContent = region.subtitle;
    const banner = $('region-banner');
    banner.classList.remove('hidden');
    setTimeout(() => banner.classList.add('hidden'), 2600);
    refreshHud();
    advance({ type: 'region', target: region.id });
    save();
  },
};

function interactNpc(npc) {
  audio.sfx('blip');
  if (npc.shop) {
    say(npc.name, npc.lines || ['Take a look.']);
    dialogue.onDone = () => openShop(state, npc, menuCtx);
    return;
  }
  if (npc.battle) {
    if (state.defeatedTrainers[npc.id]) {
      say(npc.name, ['You already won that one. The mountain remembers.']);
      return;
    }
    say(npc.name, npc.lines || ['Let us battle!']);
    dialogue.onDone = () => {
      state.defeatedTrainers[npc.id] = true;
      startTrainerBattle(npc.battle.name || npc.name, npc.battle.team, npc.battle.reward || 0, npc.id);
    };
    return;
  }
  if (npc.team) {
    if (state.defeatedTrainers[npc.id]) {
      say(npc.name, ['Good luck out there, trainer.']);
      return;
    }
    say(npc.name, npc.lines || ['Let us battle!']);
    dialogue.onDone = () => {
      state.defeatedTrainers[npc.id] = true;
      startTrainerBattle(npc.name, npc.team, npc.reward || 0, npc.id);
    };
    return;
  }
  if (npc.role === 'npc' || npc.role === undefined) {
    if (npc.heal) healParty(state);
    if (npc.quest) {
      advance({ type: 'talk', target: npc.id });
      const questId = npc.quest;
      if (!state.quests[questId]) startQuest(state, questId);
    }
    if (npc.gives && !state.flags[`gift:${npc.id}`]) {
      state.flags[`gift:${npc.id}`] = true;
      for (const [itemId, qty] of Object.entries(npc.gives)) addItem(state, itemId, qty);
    }
    advance({ type: 'talk', target: npc.id });
    if (npc.heal) save();
    say(npc.name, npc.lines || ['…']);
    return;
  }
  say(npc.name, npc.lines || ['…']);
}

/* ------------------------------------------------------------------ menus */

const menuCtx = {
  toast,
  save,
  refreshHud,
  saveSettings: () => saveSettings(state.settings),
  evolve: async (unit) => { await animateEvolution(unit); },
  advanceQuest: (event) => advance(event),
  loadState: (loaded) => {
    state = loaded;
    saveGame(state);
    closePanel();
    showScreen('game');
    startWorld();
    refreshHud();
    toast(`Loaded ${state.trainerName}'s save.`);
  },
};

function openMainMenu() {
  audio.sfx('select');
  const html = `
    <div class="party-list">
      ${[['profile', 'TRAINER PROFILE'], ['party', 'PARTY'], ['bag', 'BAG'], ['dex', 'MONSTERDEX'], ['quests', 'QUEST JOURNAL'], ['map', 'WORLD MAP'], ['achievements', 'ACHIEVEMENTS'], ['options', 'OPTIONS'], ['save', 'SAVE / LOAD']]
        .map(([id, label]) => `<button class="menu-button" data-menu="${id}" style="text-align:left">${label}</button>`).join('')}
    </div>`;
  showPanel('MENU', html, [{ label: 'RETURN TO WORLD', className: 'primary', onClick: closePanel }]);
  $('modal-body').querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', () => {
    audio.sfx('select');
    const which = b.dataset.menu;
    if (which === 'profile') openProfile(state, menuCtx);
    if (which === 'party') openParty(state, menuCtx);
    if (which === 'bag') openBag(state, menuCtx);
    if (which === 'dex') openDex(state, menuCtx);
    if (which === 'quests') openQuests(state, menuCtx);
    if (which === 'map') openMap(state, menuCtx);
    if (which === 'achievements') openAchievements(state, menuCtx);
    if (which === 'options') openSettings(state, menuCtx);
    if (which === 'save') openSaveMenu(state, menuCtx);
  }));
}

/* ------------------------------------------------------------------- boot */

function startWorld() {
  if (!game) {
    game = startGame('game-container', worldHandlers);
  } else {
    game.scene.getScene('World')?.scene.restart({ regionId: state.region });
  }
  currentRegion = getRegion(state.region);
  audio.applySettings(state.settings);
}

function enterGame() {
  showScreen('game');
  if (!battleUI || battleUI.state !== state) {
    battleUI = new BattleUI({ state, onFinish: onBattleFinish, onToast: toast });
  }
  startWorld();
  refreshHud();
  save();
  setTimeout(() => {
    const canvas = document.querySelector('#game-container canvas');
    canvas?.setAttribute('aria-label', 'MonsterBit world map');
  }, 300);
}

function buildStarters() {
  const grid = $('starter-grid');
  grid.innerHTML = STARTERS.map((id) => {
    const species = getSpecies(id);
    return `<button class="starter ${id === selectedStarter ? 'selected' : ''}" data-starter="${id}">
      <img src="${creatureDataUrl(species, 4)}" alt="${species.name}" />
      <div>
        <strong>${species.name}</strong>
        <small>${species.types.join(' / ')}</small>
        <div class="type-row">${species.types.map((t) => `<span class="type-chip" style="color:#cfe0ff">${t}</span>`).join('')}</div>
      </div>
    </button>`;
  }).join('');
  grid.querySelectorAll('[data-starter]').forEach((b) => b.addEventListener('click', () => {
    selectedStarter = b.dataset.starter;
    audio.sfx('blip');
    buildStarters();
  }));
}

function beginNewGame() {
  const name = $('input-trainer').value.trim() || 'Trainer';
  state = newGame({ trainerName: name, starterId: selectedStarter });
  addItem(state, 'capture_orb', 5);
  save();
  enterGame();
  const starter = getSpecies(selectedStarter);
  setTimeout(() => {
    say('Professor Vela', [
      `${starter.name} chose you. Try not to make it regret that.`,
      'Walk into tall grass to meet wild Bitbeasts. Weaken them, then throw a Capture Orb.',
      'The MonsterDex is in your menu. Warden Sil, east of the city, is waiting for a capable trainer.',
    ]);
  }, 700);
}

/* ------------------------------------------------------------ account/auth */

function openAccount() {
  const configured = isConfigured;
  const html = `
    <p class="panel-sub">${configured
      ? 'Sign in to keep your trainer identity with this browser. Cloud saves are not enabled on this build.'
      : 'Cloud accounts need VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env. The game is fully playable without them — progress saves in this browser.'}</p>
    ${configured ? `
      <label class="field"><span>EMAIL</span><input id="account-email" type="email" autocomplete="email" /></label>
      <label class="field"><span>PASSWORD</span><input id="account-password" type="password" autocomplete="current-password" minlength="8" /></label>
      <label class="field"><span>TRAINER NAME (NEW ACCOUNT)</span><input id="account-username" type="text" maxlength="16" /></label>
      <p class="panel-sub" id="account-message"></p>` : ''}`;
  showPanel('TRAINER ACCOUNT', html, configured ? [
    { label: 'LOG IN', onClick: async () => {
      const msg = $('account-message');
      msg.textContent = 'Signing in…';
      try {
        const { data } = await signIn($('account-email').value.trim(), $('account-password').value);
        currentUser = data.user;
        const profile = await getProfile(currentUser.id).catch(() => null);
        msg.textContent = `Signed in as ${profile?.username || currentUser.email}.`;
        $('btn-account').textContent = (profile?.username || 'TRAINER').toUpperCase();
        $('title-note').textContent = `Signed in as ${profile?.username || currentUser.email}.`;
      } catch (error) {
        msg.textContent = error.message || 'Sign in failed.';
      }
    } },
    { label: 'CREATE ACCOUNT', onClick: async () => {
      const msg = $('account-message');
      try {
        const username = $('account-username').value.trim() || 'Trainer';
        const { data } = await signUp($('account-email').value.trim(), $('account-password').value, username);
        if (data.session) {
          await saveProfile(data.user.id, username);
          currentUser = data.user;
          msg.textContent = 'Account ready and signed in.';
          $('title-note').textContent = `Signed in as ${username}.`;
        } else {
          msg.textContent = 'Account created. Check your email to confirm, then log in.';
        }
      } catch (error) {
        msg.textContent = error.message || 'Registration failed.';
      }
    } },
    { label: 'CLOSE', onClick: closePanel },
  ] : [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
}

/* ---------------------------------------------------------------- wiring */

$('btn-new').addEventListener('click', () => {
  audio.unlock();
  audio.sfx('select');
  buildStarters();
  showScreen('newgame');
});
$('btn-new-back').addEventListener('click', () => { audio.sfx('cancel'); showScreen('title'); });
$('btn-new-start').addEventListener('click', () => { audio.unlock(); audio.sfx('select'); beginNewGame(); });
$('btn-continue').addEventListener('click', () => {
  audio.unlock();
  const saved = loadActiveGame();
  if (!saved) { toast('No save found.'); return; }
  state = saved;
  audio.sfx('select');
  enterGame();
});
$('btn-options').addEventListener('click', () => {
  if (!state) {
    const settings = loadSettings();
    showPanel('OPTIONS', `
      <div class="setting-row"><span>Music</span><button class="toggle ${settings.music ? 'on' : ''}" id="title-music">${settings.music ? 'ON' : 'OFF'}</button></div>
      <div class="setting-row"><span>Sound effects</span><button class="toggle ${settings.sfx ? 'on' : ''}" id="title-sfx">${settings.sfx ? 'ON' : 'OFF'}</button></div>
      <div class="setting-row"><span>Volume</span><input id="title-volume" type="range" min="0" max="1" step="0.05" value="${settings.volume}" /></div>
      <div class="setting-row"><span>Controls</span><small style="color:var(--muted)">WASD / Arrows · Shift to run · E or Space to interact</small></div>`,
    [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
    const persist = () => { saveSettings(settings); audio.applySettings(settings); };
    $('title-music').addEventListener('click', (event) => {
      settings.music = !settings.music;
      event.target.classList.toggle('on', settings.music);
      event.target.textContent = settings.music ? 'ON' : 'OFF';
      persist();
    });
    $('title-sfx').addEventListener('click', (event) => {
      settings.sfx = !settings.sfx;
      event.target.classList.toggle('on', settings.sfx);
      event.target.textContent = settings.sfx ? 'ON' : 'OFF';
      persist();
    });
    $('title-volume').addEventListener('input', (event) => { settings.volume = Number(event.target.value); persist(); });
    return;
  }
  openSettings(state, menuCtx);
});
$('btn-title-dex').addEventListener('click', () => {
  // Preview dex: everything is visible from the title screen.
  const previewState = state || {
    dex: { seen: {}, caught: {} },
    inventory: {}, party: [], box: {}, flags: {}, quests: {}, achievements: {}, settings: {},
  };
  if (!state) {
    for (const species of SPECIES) previewState.dex.seen[species.id] = 1;
  }
  openDex(previewState, { toast });
});
$('btn-account').addEventListener('click', () => { audio.unlock(); openAccount(); });
$('btn-menu').addEventListener('click', openMainMenu);
document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
  audio.sfx('select');
  const which = b.dataset.open;
  if (which === 'dex') openDex(state, menuCtx);
  if (which === 'party') openParty(state, menuCtx);
  if (which === 'bag') openBag(state, menuCtx);
  if (which === 'quests') openQuests(state, menuCtx);
  if (which === 'map') openMap(state, menuCtx);
}));
$('modal-close').addEventListener('click', () => { audio.sfx('cancel'); closePanel(); });

/* Touch controls */
function bindHold(el, onDown, onUp) {
  const down = (event) => { event.preventDefault(); el.classList.add('active'); onDown(); audio.unlock(); };
  const up = (event) => { event?.preventDefault?.(); el.classList.remove('active'); onUp(); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
}

const virtual = { up: false, down: false, left: false, right: false, run: false };
function pushVirtual() {
  game?.scene.getScene('World')?.setVirtualInput(virtual);
}

document.querySelectorAll('[data-dir]').forEach((el) => {
  const dir = el.dataset.dir;
  bindHold(el, () => { virtual[dir] = true; pushVirtual(); }, () => { virtual[dir] = false; pushVirtual(); });
});
bindHold($('btn-run'), () => { virtual.run = true; pushVirtual(); }, () => { virtual.run = false; pushVirtual(); });
$('btn-action').addEventListener('click', () => {
  audio.unlock();
  if (dialogue) { advanceDialogue(); return; }
  if (isPanelOpen()) return;
  game?.scene.getScene('World')?.pressAction();
});

window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (!dialogue) return;
  if (event.key === 'e' || event.key === 'E' || event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    advanceDialogue();
  }
});

document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
window.addEventListener('beforeunload', () => save());

/* ------------------------------------------------------------------- init */

function boot() {
  const settings = loadSettings();
  audio.applySettings(settings);
  const saves = listSaves();
  if (saves.length) {
    $('btn-continue').classList.remove('hidden');
    $('title-note').textContent = `Continue ${saves[0].trainerName}'s adventure · ${saves[0].party?.length || 0} Bitbeasts`;
  }
  if (isConfigured && supabase) {
    supabase.auth.getSession().then(({ data }) => {
      if (data?.session?.user) {
        currentUser = data.session.user;
        $('btn-account').textContent = (currentUser.email || 'SIGNED IN').toUpperCase();
      }
    });
  }
  setInterval(() => {
    if (state && !$('screen-game').classList.contains('hidden')) {
      state.playtime += 10;
    }
  }, 10000);
  setInterval(() => { if (state) save(); }, 60000);
  window.__MONSTERBIT__ = {
    get state() { return state; },
    get game() { return game; },
    toast,
    cloud: { enabled: CLOUD_ENABLED, available: null, playerId: null },
  };
  // Wild battles and captures are server-authoritative when this API answers;
  // offline play is unchanged when it does not.
  cloudAvailable().then((available) => {
    window.__MONSTERBIT__.cloud.available = available;
    window.__MONSTERBIT__.cloud.playerId = cloudPlayerId();
  });
}

boot();
