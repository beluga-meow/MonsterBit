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
import { creatureDataUrl, appearanceDataUrl } from './game/render/sprites.js';
import { audio } from './game/render/audio.js';
import { startGame } from './game/engine.js';
import {
  newGame, healParty, addItem, advanceQuests, pendingEvolution, evolveOwned,
  refreshAchievements, itemCount, markSeen, trainerTitle, startQuest, questStatus,
} from './game/state/gameState.js';
import { saveGame, loadActiveGame, listSaves, loadSettings, saveSettings } from './game/state/save.js';
import { BattleUI } from './ui/battle.js';
import {
  openDex, openParty, openBag, openQuests, openMap, openSettings, openAchievements,
  openProfile, openSaveMenu, openShop, showPanel, closePanel, isPanelOpen,
  openLicenseExam,
} from './ui/menus.js';
import {
  SKIN_TONES, HAIR_STYLES, HAIR_COLORS, SHIRTS, PANTS, CAPS, CAP_COLORS, SHOES,
  defaultAppearance, normalizeAppearance, sanitizeTrainerName,
} from './game/data/appearance.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let state = null;
let game = null;
let battleUI = null;
let currentRegion = getRegion('verdantia');
let selectedStarter = 'MB001';
let dialogue = null;
let evolutionOpen = false;
let appearance = defaultAppearance();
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

function save() {
  if (state) saveGame(state);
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

function startWildBattle(speciesId, level) {
  const species = getSpecies(speciesId);
  if (!species) return;
  markSeen(state, speciesId);
  battleUI.setReturnMusic(currentRegion.music);
  const started = battleUI.start({
    foeUnits: makeFoeUnits([{ species: speciesId, level }]),
    isWild: true,
    trainerName: 'Wild Bitbeast',
    money: 0,
  });
  if (!started) return;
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
  if (summary?.quest === 'intro_pixie') finishIntro();
  for (const quest of summary?.questsCompleted || []) {
    toast(`Quest complete: ${quest.title}`);
    audio.sfx('victory');
  }
  await checkEvolutions();
  const gained = refreshAchievements(state);
  for (const achievement of gained) toast(`Achievement: ${achievement.name}`);
  if (summary?.quest === 'ember_leader' && summary.result === 'victory') {
    state.flags.ember_badge = true;
  }
  save();
  refreshHud();
  refreshWorldMarks();
}

/* ----------------------------------------------------------------- world */

function refreshWorldMarks() {
  game?.scene.getScene('World')?.refreshQuestMarks?.();
}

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
  refreshWorldMarks();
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
  if (npc.exam) {
    if (npc.quest) {
      if (!state.quests[npc.quest]) startQuest(state, npc.quest);
      advance({ type: 'talk', target: npc.id });
    }
    refreshWorldMarks();
    if (state.flags.dex_license) {
      say(npc.name, npc.afterLines || npc.lines || ['You are certified.']);
      return;
    }
    say(npc.name, npc.lines || ['Ready for your exam?'], () => openLicenseExam(state, menuCtx));
    return;
  }
  if (npc.guardian) {
    const guardian = npc.guardian;
    const status = questStatus(state, guardian.quest);
    if (status === 'completed') {
      say(npc.name, guardian.after || ['You already earned that badge.']);
      return;
    }
    if (status !== 'locked') {
      if (!state.quests[guardian.quest]) startQuest(state, guardian.quest);
      advance({ type: 'talk', target: npc.id });
      refreshWorldMarks();
      say(npc.name, guardian.lines || npc.lines || ['Show me what you have learned.'], () => {
        startTrainerBattle(guardian.name || npc.name, guardian.team, guardian.reward || 0, npc.id);
      });
      return;
    }
    // The guardian is still sealed behind their trial: fall through.
  }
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
      const questId = npc.quest;
      if (!state.quests[questId]) startQuest(state, questId);
      advance({ type: 'talk', target: npc.id });
      refreshWorldMarks();
    }
    if (npc.gives && !state.flags[`gift:${npc.id}`]) {
      state.flags[`gift:${npc.id}`] = true;
      for (const [itemId, qty] of Object.entries(npc.gives)) addItem(state, itemId, qty);
    }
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
      ${[['profile', 'TRAINER PROFILE'], ['party', 'PARTY · BITBEASTS'], ['bag', 'BAG'], ['dex', 'BITDEX'], ['quests', 'QUEST JOURNAL'], ['map', 'WORLD MAP'], ['achievements', 'ACHIEVEMENTS'], ['options', 'OPTIONS'], ['save', 'SAVE / LOAD']]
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
  if (!state.flags?.intro_done) runIntro();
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

/* -------------------------------------------------------------- character */

function previewAppearance() {
  $('creator-preview').src = appearanceDataUrl(appearance, 5);
}

function renderCreator() {
  appearance = normalizeAppearance(appearance);
  previewAppearance();
  const rows = [
    ['skin', 'SKIN', SKIN_TONES, true],
    ['hairStyle', 'HAIR', HAIR_STYLES, false],
    ['hairColor', 'HAIR COLOUR', HAIR_COLORS, true],
    ['shirt', 'SHIRT', SHIRTS, true],
    ['pants', 'PANTS', PANTS, true],
    ['cap', 'CAP', CAPS, false],
    ['capColor', 'CAP COLOUR', CAP_COLORS, true],
    ['shoes', 'SHOES', SHOES, true],
  ];
  $('creator-options').innerHTML = rows.map(([field, label, list, swatch]) => `
    <div class="creator-row">
      <span class="creator-label">${label}</span>
      <div class="creator-swatches" role="group" aria-label="${label}">
        ${list.map((option) => (swatch
          ? `<button class="swatch ${appearance[field] === option.id ? 'selected' : ''}" data-field="${field}" data-value="${option.id}" style="--swatch:${option.color}" title="${option.label}" aria-label="${option.label}" aria-pressed="${appearance[field] === option.id}"><span></span></button>`
          : `<button class="chip-option ${appearance[field] === option.id ? 'selected' : ''}" data-field="${field}" data-value="${option.id}" aria-pressed="${appearance[field] === option.id}">${option.label}</button>`)).join('')}
      </div>
    </div>`).join('');
  $('creator-options').querySelectorAll('[data-field]').forEach((button) => {
    button.addEventListener('click', () => {
      appearance[button.dataset.field] = button.dataset.value;
      audio.sfx('blip');
      renderCreator();
    });
  });
}

function randomAppearance() {
  const pick = (list) => list[Math.floor(Math.random() * list.length)].id;
  appearance = normalizeAppearance({
    skin: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES),
    hairColor: pick(HAIR_COLORS),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    cap: pick(CAPS),
    capColor: pick(CAP_COLORS),
    shoes: pick(SHOES),
  });
  renderCreator();
}

function beginNewGame() {
  const checked = sanitizeTrainerName($('input-trainer').value);
  if (!checked.ok) {
    $('creator-name-error').textContent = checked.reason;
    audio.sfx('cancel');
    $('input-trainer').focus();
    return;
  }
  $('creator-name-error').textContent = '';
  state = newGame({ trainerName: checked.name, starterId: selectedStarter, appearance });
  save();
  enterGame();
}

/* ------------------------------------------------------------------ intro */

/** Pixie always brings the starter that has the edge on yours. */
const PIXIE_COUNTER = { MB001: 'MB007', MB004: 'MB001', MB007: 'MB004' };

function runIntro() {
  if (state.flags.intro_started) return;
  state.flags.intro_started = true;
  const starter = getSpecies(state.party[0]?.speciesId || selectedStarter);
  setTimeout(() => {
    say('Rook', [
      `${state.trainerName}. You actually opened the gift box.`,
      `Pixel left three BitBeasts and you took the ${starter.types[0]} one. Predictable.`,
      'Pixie has been staring at hers for an hour. I will be outside.',
    ], () => {
      say('Pixie', [
        'Rook is like that with everyone. Please do not take it personally.',
        'Um. While we are both here — battle me? Just one BitBeast. I need to know if I can actually do this.',
      ], () => {
        startTrainerBattle('Pixie', [{ species: PIXIE_COUNTER[starter.id] || 'MB004', level: 5 }], 200, 'intro_pixie');
      });
    });
  }, 800);
}

function finishIntro() {
  if (state.flags.intro_done) return;
  state.flags.intro_done = true;
  healParty(state);
  save();
  refreshHud();
  setTimeout(() => {
    say('Mom', [
      'A battle in the house. Of course.',
      'Put them on the table — I will patch everyone up. Free of charge, I am your mother.',
      'Now go on. Pixel is in the lab, and the meadow is west of town.',
    ]);
  }, 500);
}

/* ---------------------------------------------------------------- wiring */

$('btn-new').addEventListener('click', () => {
  audio.unlock();
  audio.sfx('select');
  $('creator-name-error').textContent = '';
  renderCreator();
  buildStarters();
  showScreen('newgame');
});
$('btn-randomize').addEventListener('click', () => { audio.unlock(); audio.sfx('select'); randomAppearance(); });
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
  };
}

boot();
