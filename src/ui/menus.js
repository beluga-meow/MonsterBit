/**
 * All out-of-battle menus: BitDex, party, bag, shop, quests, world map,
 * settings, achievements, profile and save management. Pixel-art HTML panels,
 * driven entirely by the save state.
 */
import { SPECIES, getSpecies, rarityTier } from '../game/data/species.js';
import { TYPES, TYPE_META, strengthsOf, weaknessesOf } from '../game/data/types.js';
import { getMove } from '../game/data/moves.js';
import { getItem } from '../game/data/items.js';
import { getAbility } from '../game/data/abilities.js';
import { QUESTS, ACHIEVEMENT_LIST } from '../game/data/quests.js';
import { chapterProgress } from '../game/data/chapters.js';
import { REGION_LIST, getRegion } from '../game/data/regions.js';
import { STAT_KEYS, STAT_NAMES, computeStats, expForLevel, expToNextLevel } from '../game/systems/stats.js';
import { creatureDataUrl } from '../game/render/sprites.js';
import { itemIcon } from '../game/render/icons.js';
import {
  addItem, removeItem, addMoney, spendMoney, caughtCount, seenCount,
  healParty, swapParty, moveToBox, moveFromBox, questStatus, startQuest, activeQuests,
  completedQuests, rosterCount, pendingEvolution, trainerTitle, trainerLevel, maxLevelOf, PARTY_LIMIT,
} from '../game/state/gameState.js';
import { listSaves, loadGame, deleteSave, exportSave, importSave } from '../game/state/save.js';
import { audio } from '../game/render/audio.js';

const modal = document.getElementById('modal');
const titleEl = document.getElementById('modal-title');
const bodyEl = document.getElementById('modal-body');
const actionsEl = document.getElementById('modal-actions');
const closeEl = document.getElementById('modal-close');

let onCloseHook = null;

export function isPanelOpen() {
  return !modal.classList.contains('hidden');
}

export function closePanel() {
  modal.classList.add('hidden');
  bodyEl.innerHTML = '';
  actionsEl.innerHTML = '';
  const hook = onCloseHook;
  onCloseHook = null;
  hook?.();
}

closeEl.addEventListener('click', () => { audio.sfx('cancel'); closePanel(); });
modal.addEventListener('click', (event) => { if (event.target === modal) closePanel(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && isPanelOpen()) { audio.sfx('cancel'); closePanel(); }
});

export function showPanel(title, html, actions = [], { onClose = null, bodyClass = '' } = {}) {
  modal.classList.remove('hidden');
  titleEl.textContent = title;
  bodyEl.className = `modal-body ${bodyClass}`.trim();
  bodyEl.innerHTML = html;
  actionsEl.innerHTML = '';
  for (const action of actions) {
    const button = document.createElement('button');
    button.className = `menu-button ${action.className || ''}`.trim();
    button.textContent = action.label;
    button.addEventListener('click', () => { audio.sfx('select'); action.onClick?.(); });
    actionsEl.appendChild(button);
  }
  onCloseHook = onClose;
  bodyEl.scrollTop = 0;
  return bodyEl;
}

const pct = (value, max) => `${Math.max(2, Math.min(100, Math.round((value / max) * 100)))}%`;

function typeChips(types) {
  return types.map((t) => {
    const meta = TYPE_META[t];
    return `<span class="type-chip" style="color:${meta.color};background:${meta.soft}">${t.toUpperCase()}</span>`;
  }).join('');
}

function hpBar(unit) {
  const species = getSpecies(unit.speciesId);
  const max = computeStats(species, unit.level).hp;
  const ratio = Math.max(0, unit.hp / max);
  const cls = ratio <= 0.22 ? 'low' : ratio <= 0.5 ? 'mid' : '';
  return `<div class="hp-bar"><i class="${cls}" style="width:${pct(unit.hp, max)}"></i></div>`;
}

/* ------------------------------------------------------------------- dex */

const dexView = { mode: 'all', type: 'all', sort: 'id', query: '', selected: null };

export function openDex(state, ctx = {}) {
  dexView.selected = null;
  renderDex(state, ctx);
}

function renderDex(state, ctx) {
  const caught = caughtCount(state);
  const seen = seenCount(state);
  let list = SPECIES.filter((s) => {
    if (dexView.type !== 'all' && !s.types.includes(dexView.type)) return false;
    if (dexView.query) {
      const q = dexView.query.toLowerCase();
      if (!s.name.toLowerCase().includes(q) && !s.id.toLowerCase().includes(q)) return false;
    }
    if (dexView.mode === 'caught') return Boolean(state.dex.caught[s.id]);
    if (dexView.mode === 'seen') return Boolean(state.dex.seen[s.id]) && !state.dex.caught[s.id];
    if (dexView.mode === 'unseen') return !state.dex.seen[s.id];
    return true;
  });
  if (dexView.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  else if (dexView.sort === 'rarity') list = [...list].sort((a, b) => rarityTier(b.rarity) - rarityTier(a.rarity));
  else if (dexView.sort === 'element') list = [...list].sort((a, b) => a.types[0].localeCompare(b.types[0]));

  const html = `
    <div class="dex-tools">
      <input id="dex-search" type="search" placeholder="Search name or ID…" value="${dexView.query}" aria-label="Search the BitDex" />
      <select id="dex-type" aria-label="Filter by element">
        <option value="all">ALL ELEMENTS</option>
        ${TYPES.map((t) => `<option value="${t}" ${dexView.type === t ? 'selected' : ''}>${t.toUpperCase()}</option>`).join('')}
      </select>
      <select id="dex-sort" aria-label="Sort">
        <option value="id" ${dexView.sort === 'id' ? 'selected' : ''}>SORT: ID</option>
        <option value="name" ${dexView.sort === 'name' ? 'selected' : ''}>SORT: NAME</option>
        <option value="rarity" ${dexView.sort === 'rarity' ? 'selected' : ''}>SORT: RARITY</option>
        <option value="element" ${dexView.sort === 'element' ? 'selected' : ''}>SORT: ELEMENT</option>
      </select>
    </div>
    <div class="tabs">
      ${[['all', `ALL ${SPECIES.length}`], ['caught', `CAUGHT ${caught}`], ['seen', `SEEN ${seen}`], ['unseen', 'UNKNOWN']]
        .map(([mode, label]) => `<button class="tab-button ${dexView.mode === mode ? 'active' : ''}" data-dex-mode="${mode}">${label}</button>`).join('')}
    </div>
    <div class="dex-grid">
      ${list.map((species) => {
        const isCaught = Boolean(state.dex.caught[species.id]);
        const isSeen = Boolean(state.dex.seen[species.id]);
        return `<button class="dex-card ${isCaught ? 'caught' : ''} ${isSeen ? '' : 'locked'}" data-species="${species.id}">
          <span class="dex-id">${species.id}</span>
          <img src="${creatureDataUrl(species, 3)}" alt="${isSeen ? species.name : 'Unknown Bitbeast'}" style="${isSeen ? '' : 'filter:brightness(0.15) contrast(0.6);'}" />
          <strong>${isSeen ? species.name : '???'}</strong>
          <small class="rarity-${species.rarity}">${isSeen ? species.rarity.toUpperCase() : 'UNDISCOVERED'}</small>
        </button>`;
      }).join('') || '<p class="empty-note">No entries match this filter.</p>'}
    </div>`;

  showPanel('BITDEX', html, [
    { label: 'CLOSE', onClick: closePanel },
  ]);

  bodyEl.querySelector('#dex-search').addEventListener('input', (event) => {
    dexView.query = event.target.value;
    renderDex(state, ctx);
    const input = bodyEl.querySelector('#dex-search');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
  bodyEl.querySelector('#dex-type').addEventListener('change', (event) => { dexView.type = event.target.value; renderDex(state, ctx); });
  bodyEl.querySelector('#dex-sort').addEventListener('change', (event) => { dexView.sort = event.target.value; renderDex(state, ctx); });
  bodyEl.querySelectorAll('[data-dex-mode]').forEach((btn) => btn.addEventListener('click', () => {
    dexView.mode = btn.dataset.dexMode;
    renderDex(state, ctx);
  }));
  bodyEl.querySelectorAll('[data-species]').forEach((btn) => btn.addEventListener('click', () => {
    audio.sfx('blip');
    const species = getSpecies(btn.dataset.species);
    if (!state.dex.seen[species.id]) {
      ctx.toast?.('You have not encountered this Bitbeast yet.');
      return;
    }
    renderDexDetail(state, species, ctx);
  }));
}

function renderDexDetail(state, species, ctx) {
  const caught = Boolean(state.dex.caught[species.id]);
  const ability = getAbility(species.ability);
  const evo = species.evolve ? getSpecies(species.evolve.into) : null;
  const baseTotal = STAT_KEYS.reduce((sum, k) => sum + species.base[k], 0);
  const html = `
    <button class="mini-button" id="dex-back">← BACK TO DEX</button>
    <div class="dex-detail" style="margin-top:12px">
      <div>
        <img src="${creatureDataUrl(species, 5)}" alt="${species.name}" />
        <div style="margin-top:8px;font-size:10px;color:var(--muted)">${species.id} · ${species.rarity.toUpperCase()}</div>
        <div style="margin-top:6px">${typeChips(species.types)}</div>
      </div>
      <div>
        <h3 style="margin:0 0 4px;font-size:18px;color:var(--gold)">${species.name}</h3>
        <div style="font-size:10px;color:var(--muted);letter-spacing:.08em">${caught ? 'CAUGHT' : 'SEEN ONLY'} · ${species.region.toUpperCase()} · BASE TOTAL ${baseTotal}</div>
        <p class="dex-lore" style="margin-top:10px">${species.dex}</p>
        <div class="dex-stats">
          ${STAT_KEYS.map((k) => `<div><span>${STAT_NAMES[k]}</span><b>${species.base[k]}</b></div>`).join('')}
        </div>
        <p class="dex-lore"><b style="color:var(--cyan)">ABILITY · ${ability?.name || '—'}</b><br><em>${ability?.desc || ''}</em></p>
        <p class="dex-lore"><b style="color:var(--cyan)">HABITAT</b><br>${species.habitat}</p>
        <p class="dex-lore"><b style="color:var(--cyan)">LEARNSET</b><br>${species.learn.map(([lvl, id]) => `Lv${lvl} ${getMove(id)?.name || id}`).join(' · ')}</p>
        ${evo ? `<p class="dex-lore"><b style="color:var(--cyan)">EVOLUTION</b><br>Evolves into <b>${evo.name}</b> at level ${species.evolve.level}.</p>` : '<p class="dex-lore"><b style="color:var(--cyan)">EVOLUTION</b><br>Does not evolve.</p>'}
        <p class="dex-lore"><b style="color:var(--cyan)">CAPTURE DIFFICULTY</b><br>${species.capture >= 180 ? 'Easy' : species.capture >= 100 ? 'Moderate' : species.capture >= 45 ? 'Hard' : species.capture >= 15 ? 'Very hard' : 'Legendary'} (rate ${species.capture}/255)</p>
        <p class="dex-lore" style="margin-top:10px;border-top:2px solid #ffffff14;padding-top:10px"><em>${species.story}</em></p>
        <p class="dex-lore"><b style="color:var(--cyan)">STRONG VS</b> ${strengthsOf(species.types[0]).map((t) => t).join(', ') || '—'}<br>
        <b style="color:var(--red)">WEAK VS</b> ${weaknessesOf(species.types[0]).slice(0, 6).join(', ') || '—'}</p>
      </div>
    </div>`;
  showPanel(`${species.name.toUpperCase()} · ${species.id}`, html, [{ label: 'CLOSE', onClick: closePanel }]);
  bodyEl.querySelector('#dex-back').addEventListener('click', () => renderDex(state, ctx));
}

/* ----------------------------------------------------------------- party */

export function openParty(state, ctx = {}) {
  const render = () => {
    const html = `
      <div class="party-list">
        ${state.party.map((unit, index) => {
          const species = getSpecies(unit.speciesId);
          const stats = computeStats(species, unit.level);
          const evo = pendingEvolution(unit);
          return `<div class="party-card ${unit.hp <= 0 ? 'fainted' : ''}">
            <img src="${creatureDataUrl(species, 4)}" alt="${species.name}" />
            <div>
              <div class="name-row"><strong>${unit.nickname || species.name}</strong><span>Lv ${unit.level}</span></div>
              <div class="meta">${typeChips(species.types)} · ${unit.hp <= 0 ? 'FAINTED' : `${Math.round(unit.hp)}/${stats.hp} HP`}${evo ? ' · READY TO EVOLVE' : ''}</div>
              ${hpBar(unit)}
              <div class="meta">Moves: ${unit.moves.map((m) => getMove(m.id)?.name || m.id).join(' · ')}</div>
            </div>
            <div class="card-buttons">
              ${evo ? '<button class="mini-button" data-evolve="' + index + '">EVOLVE</button>' : ''}
              <button class="mini-button" data-up="${index}" ${index === 0 ? 'disabled' : ''}>▲</button>
              <button class="mini-button" data-down="${index}" ${index === state.party.length - 1 ? 'disabled' : ''}>▼</button>
              <button class="mini-button" data-box="${index}" ${state.party.length <= 1 ? 'disabled' : ''}>BOX</button>
            </div>
          </div>`;
        }).join('')}
      </div>
      ${state.box.length ? `<h4 style="font-size:11px;letter-spacing:.14em;color:var(--gold);margin:16px 0 8px">STORAGE (${state.box.length})</h4>
      <div class="party-list">${state.box.map((unit, index) => {
        const species = getSpecies(unit.speciesId);
        return `<div class="party-card">
          <img src="${creatureDataUrl(species, 4)}" alt="${species.name}" />
          <div><div class="name-row"><strong>${unit.nickname || species.name}</strong><span>Lv ${unit.level}</span></div>
          <div class="meta">${typeChips(species.types)}</div></div>
          <div class="card-buttons"><button class="mini-button" data-frombox="${index}" ${state.party.length >= PARTY_LIMIT ? 'disabled' : ''}>ADD</button></div>
        </div>`;
      }).join('')}</div>` : ''}
      <p class="panel-sub" style="margin-top:14px">A full party holds ${PARTY_LIMIT}. Extra captures go to storage. Evolve at the level shown in the BitDex.</p>`;

    showPanel(`PARTY · BITBEASTS · ${state.party.length}/${PARTY_LIMIT}`, html, [
      { label: 'HEAL PARTY', onClick: () => { healParty(state); ctx.toast?.('Your party was healed.'); ctx.save?.(); render(); } },
      { label: 'CLOSE', className: 'primary', onClick: closePanel },
    ]);

    bodyEl.querySelectorAll('[data-up]').forEach((b) => b.addEventListener('click', () => {
      audio.sfx('blip');
      swapParty(state, Number(b.dataset.up), Number(b.dataset.up) - 1); ctx.save?.(); render();
    }));
    bodyEl.querySelectorAll('[data-down]').forEach((b) => b.addEventListener('click', () => {
      audio.sfx('blip');
      swapParty(state, Number(b.dataset.down), Number(b.dataset.down) + 1); ctx.save?.(); render();
    }));
    bodyEl.querySelectorAll('[data-evolve]').forEach((b) => b.addEventListener('click', async () => {
      audio.sfx('select');
      closePanel();
      await ctx.evolve?.(state.party[Number(b.dataset.evolve)]);
      ctx.refreshHud?.();
    }));
    bodyEl.querySelectorAll('[data-box]').forEach((b) => b.addEventListener('click', () => {
      audio.sfx('cancel');
      if (moveToBox(state, Number(b.dataset.box))) { ctx.save?.(); render(); }
    }));
    bodyEl.querySelectorAll('[data-frombox]').forEach((b) => b.addEventListener('click', () => {
      if (moveFromBox(state, Number(b.dataset.frombox))) { ctx.save?.(); render(); }
    }));
  };
  render();
  ctx.refreshHud?.();
}

/* ------------------------------------------------------------------- bag */

const bagTab = { kind: 'capture' };

export function openBag(state, ctx = {}) {
  const render = (pickingItem = null) => {
    const kinds = [['capture', 'ORBS'], ['heal', 'HEALING'], ['battle', 'BATTLE'], ['evolve', 'STONES'], ['key', 'KEY ITEMS'], ['material', 'MATERIALS']];
    const entries = Object.entries(state.inventory)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ item: getItem(id), id, qty }))
      .filter(({ item }) => item && item.kind === bagTab.kind)
      .sort((a, b) => a.item.name.localeCompare(b.item.name));

    if (pickingItem) {
      const item = getItem(pickingItem);
      const html = `
        <p class="panel-sub">Use <b>${item.name}</b> on which party member?</p>
        <div class="party-list">${state.party.map((unit, index) => {
          const species = getSpecies(unit.speciesId);
          const stats = computeStats(species, unit.level);
          return `<button class="item-row" data-target="${index}" style="width:100%;text-align:left">
            <img class="item-icon" src="${creatureDataUrl(species, 3)}" alt="" />
            <span><strong>${unit.nickname || species.name}</strong><small>Lv ${unit.level} · ${Math.round(unit.hp)}/${stats.hp} HP${unit.status ? ` · ${unit.status}` : ''}</small></span>
            <span class="qty">›</span>
          </button>`;
        }).join('')}</div>`;
      showPanel(item.name.toUpperCase(), html, [{ label: 'CANCEL', onClick: () => render() }]);
      bodyEl.querySelectorAll('[data-target]').forEach((b) => b.addEventListener('click', () => {
        const index = Number(b.dataset.target);
        useItemOutsideBattle(state, pickingItem, index, ctx);
        render();
      }));
      return;
    }

    const html = `
      <div class="tabs">
        ${kinds.map(([kind, label]) => `<button class="tab-button ${bagTab.kind === kind ? 'active' : ''}" data-bag-tab="${kind}">${label}</button>`).join('')}
      </div>
      <div class="item-list">
        ${entries.length ? entries.map(({ item, id, qty }) => `
          <div class="item-row">
            <img class="item-icon" src="${itemIconData(id, item)}" alt="" />
            <span><strong>${item.name}</strong><small>${item.desc}</small></span>
            <span style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
              <span class="qty">×${qty}</span>
              ${['heal', 'revive', 'evolve'].includes(item.kind) ? `<button class="mini-button" data-use="${id}">USE</button>` : ''}
            </span>
          </div>`).join('') : '<p class="empty-note">Nothing in this pocket yet.</p>'}
      </div>`;

    showPanel('BAG', html, [
      { label: 'CLOSE', className: 'primary', onClick: closePanel },
    ]);
    bodyEl.querySelectorAll('[data-bag-tab]').forEach((b) => b.addEventListener('click', () => {
      audio.sfx('blip');
      bagTab.kind = b.dataset.bagTab;
      render();
    }));
    bodyEl.querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => {
      audio.sfx('select');
      render(b.dataset.use);
    }));
  };
  render();
}

// Cache icons by item id for the bag rows.
const iconCache = new Map();
function itemIconData(id, item) {
  if (!iconCache.has(id)) {
    const el = itemIcon(id, item);
    iconCache.set(id, el.src);
  }
  return iconCache.get(id);
}

function useItemOutsideBattle(state, itemId, index, ctx) {
  const item = getItem(itemId);
  const unit = state.party[index];
  if (!item || !unit) return;
  const species = getSpecies(unit.speciesId);
  const max = computeStats(species, unit.level).hp;

  if (item.kind === 'heal') {
    if (item.cure) {
      if (unit.status !== item.cure) { ctx.toast?.('It would have no effect.'); return; }
      unit.status = null;
      removeItem(state, itemId, 1);
      audio.sfx('heal');
      ctx.toast?.(`${unit.nickname || species.name} recovered.`);
    } else {
      if (unit.hp >= max && !item.full) { ctx.toast?.('HP is already full.'); return; }
      if (unit.hp <= 0) { ctx.toast?.('Use a Revive Seed first.'); return; }
      const before = unit.hp;
      unit.hp = item.full ? max : Math.min(max, unit.hp + item.heal);
      removeItem(state, itemId, 1);
      if (item.full) unit.status = null;
      audio.sfx('heal');
      ctx.toast?.(`${unit.nickname || species.name} recovered ${Math.round(unit.hp - before)} HP.`);
    }
    ctx.save?.();
    ctx.refreshHud?.();
    return;
  }

  if (item.kind === 'revive') {
    if (unit.hp > 0) { ctx.toast?.('It would have no effect.'); return; }
    unit.hp = Math.max(1, Math.floor(max * item.revive));
    unit.status = null;
    removeItem(state, itemId, 1);
    audio.sfx('heal');
    ctx.toast?.(`${unit.nickname || species.name} was revived.`);
    ctx.save?.();
    return;
  }

  if (item.kind === 'evolve') {
    if (!item.for.includes(species.types[0])) { ctx.toast?.(`${item.name} does not resonate with ${species.name}.`); return; }
    if (!pendingEvolution(unit, true)) { ctx.toast?.(`${species.name} is not ready to evolve.`); return; }
    removeItem(state, itemId, 1);
    ctx.evolve?.(unit);
    ctx.save?.();
  }
}

/* ------------------------------------------------------------------ shop */

export function openShop(state, npc, ctx = {}) {
  const stock = (npc.shop || []).map((id) => getItem(id)).filter(Boolean);
  const render = () => {
    const html = `
      <div class="shop-money"><span>YOUR CREDITS</span><b>₡${state.money}</b></div>
      <div class="tabs"><button class="tab-button active">BUY</button><button class="tab-button" id="shop-sell">SELL MATERIALS</button></div>
      <div class="item-list">
        ${stock.map((item) => `<div class="item-row">
          <img class="item-icon" src="${itemIconData(item.id, item)}" alt="" />
          <span><strong>${item.name}</strong><small>${item.desc}</small></span>
          <span style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
            <span class="qty">₡${item.price}</span>
            <button class="mini-button" data-buy="${item.id}">BUY</button>
          </span>
        </div>`).join('')}
      </div>`;
    showPanel(npc.name?.toUpperCase() || 'SHOP', html, [{ label: 'LEAVE', onClick: closePanel }]);

    bodyEl.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
      const item = getItem(b.dataset.buy);
      if (!spendMoney(state, item.price)) { audio.sfx('cancel'); ctx.toast?.('Not enough credits.'); return; }
      addItem(state, item.id, 1);
      audio.sfx('coin');
      ctx.toast?.(`Bought ${item.name}.`);
      ctx.save?.();
      ctx.refreshHud?.();
      render();
    }));
    bodyEl.querySelector('#shop-sell').addEventListener('click', () => {
      const sellable = Object.entries(state.inventory)
        .map(([id, qty]) => ({ item: getItem(id), qty }))
        .filter(({ item, qty }) => item && item.kind === 'material' && qty > 0);
      showPanel('SELL MATERIALS', `
        <div class="shop-money"><span>YOUR CREDITS</span><b>₡${state.money}</b></div>
        ${sellable.length ? `<div class="item-list">${sellable.map(({ item, qty }) => `
          <div class="item-row">
            <img class="item-icon" src="${itemIconData(item.id, item)}" alt="" />
            <span><strong>${item.name}</strong><small>${item.desc}</small></span>
            <span style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
              <span class="qty">×${qty} · ₡${item.sell}</span>
              <button class="mini-button" data-sell="${item.id}">SELL 1</button>
            </span>
          </div>`).join('')}</div>` : '<p class="empty-note">You have no materials to sell.</p>'}`,
      [{ label: 'BACK', onClick: render }]);
      bodyEl.querySelectorAll('[data-sell]').forEach((b) => b.addEventListener('click', () => {
        const item = getItem(b.dataset.sell);
        if (!removeItem(state, item.id, 1)) return;
        addMoney(state, item.sell);
        audio.sfx('coin');
        ctx.save?.();
        ctx.refreshHud?.();
        openShop(state, npc, ctx);
      }));
    });
  };
  render();
}

/* ------------------------------------------------------- license exam */

const LICENSE_QUESTIONS = [
  {
    prompt: 'A wild BitBeast is healthy and full of energy. What improves your capture chance?',
    options: ['Weaken it in battle first', 'Throw a MonsterBall immediately', 'Faint it, then throw a MonsterBall'],
    answer: 0,
  },
  {
    prompt: 'Which element is super effective against a Grass BitBeast?',
    options: ['Water', 'Fire', 'Earth'],
    answer: 1,
  },
  {
    prompt: 'What should every trainer do before challenging a Guardian?',
    options: ['Release their whole party', 'Sell all their orbs', 'Heal and stock up in town'],
    answer: 2,
  },
];

/** The Bitville licensing examination: three questions, two must be correct. */
export function openLicenseExam(state, ctx = {}) {
  if (state.flags.dex_license) {
    showPanel('MONSTERDEX LICENSE', `
      <p class="panel-sub">Your license is already on file.</p>
      <div class="quest-card"><h4>✔ ${state.trainerName} · LICENSED TRAINER</h4>
      <p>Route 1 is open west of Bitville. The BitDex records every BitBeast you meet.</p></div>`,
    [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
    return;
  }

  const answers = LICENSE_QUESTIONS.map(() => -1);
  let notice = '';

  function submit() {
    if (answers.some((answer) => answer < 0)) {
      audio.sfx('cancel');
      notice = 'Answer all three questions before submitting.';
      render();
      return;
    }
    const correct = answers.filter((answer, index) => answer === LICENSE_QUESTIONS[index].answer).length;
    if (correct < 2) {
      audio.sfx('cancel');
      answers.fill(-1);
      notice = `FAILED · ${correct}/3 correct. Examiner Orla slides the paper back. Try again.`;
      render();
      return;
    }
    state.flags.dex_license = true;
    if (!state.inventory.dex_license) addItem(state, 'dex_license', 1);
    ctx.advanceQuest?.({ type: 'exam', target: 'dex_exam' });
    audio.sfx('victory');
    ctx.save?.();
    ctx.refreshHud?.();
    showPanel('LICENSE ISSUED', `
      <p class="panel-sub">PASSED · ${correct}/3 correct.</p>
      <div class="quest-card">
        <h4>MONSTERDEX LICENSE ISSUED</h4>
        <p>Examiner Orla stamps the card and hands you a fresh case of MonsterBalls.</p>
        <div class="quest-step done"><span>✔ ${state.trainerName} · Licensed Rookie Trainer</span></div>
        <div class="quest-step done"><span>✔ Route 1 is open west of Bitville</span></div>
      </div>`, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
  }

  function render() {
    const html = `
      <p class="panel-sub">Bitville Licensing Office · pass with at least 2 of 3 correct answers.</p>
      ${LICENSE_QUESTIONS.map((question, index) => `
        <div class="quest-card">
          <h4>QUESTION ${index + 1} · ${question.prompt}</h4>
          <div class="exam-options">
            ${question.options.map((option, optionIndex) => `
              <button class="mini-button" data-exam-q="${index}" data-exam-a="${optionIndex}"
                style="${answers[index] === optionIndex ? 'border-color:var(--gold);color:var(--gold)' : ''}">${option}</button>`).join('')}
          </div>
        </div>`).join('')}
      ${notice ? `<p class="empty-note" style="color:var(--gold)">${notice}</p>` : ''}`;

    showPanel('MONSTERDEX LICENSE EXAM', html, [
      { label: 'SUBMIT ANSWERS', className: 'primary', onClick: submit },
      { label: 'LEAVE', onClick: closePanel },
    ]);
    bodyEl.querySelectorAll('[data-exam-q]').forEach((button) => button.addEventListener('click', () => {
      audio.sfx('blip');
      answers[Number(button.dataset.examQ)] = Number(button.dataset.examA);
      notice = '';
      render();
    }));
  }

  render();
}

/* ---------------------------------------------------------------- quests */

export function openQuests(state, ctx = {}) {
  const active = activeQuests(state);
  const done = completedQuests(state);
  const available = Object.values(QUESTS).filter((q) => questStatus(state, q.id) === 'available');

  const stepHtml = (quest, progress) => quest.steps.map((step, i) => {
    const have = progress?.[i] || 0;
    const doneStep = have >= step.count;
    return `<div class="quest-step ${doneStep ? 'done' : ''}"><span>${doneStep ? '✔' : '□'} ${step.label}</span><span>${have}/${step.count}</span></div>`;
  }).join('');

  const rewardsHtml = (quest) => {
    const items = Object.entries(quest.rewards?.items || {}).map(([id, qty]) => `${getItem(id)?.name || id} ×${qty}`);
    return `₡${quest.rewards?.money || 0}${items.length ? ' · ' + items.join(' · ') : ''}`;
  };

  const journey = chapterProgress(state);
  const chapter = journey.find((entry) => !entry.completed) || journey[journey.length - 1];
  const journeyHtml = `
    <h4 style="font-size:11px;letter-spacing:.14em;color:var(--gold);margin:0 0 8px">JOURNEY · CHAPTER ${chapter.number} OF ${journey.length}</h4>
    <div class="quest-card">
      <h4>${chapter.title}</h4>
      <p>${chapter.summary}</p>
      ${chapter.objectives.map((objective) => `<div class="quest-step ${objective.done ? 'done' : ''}">
        <span>${objective.done ? '✔' : '□'} ${objective.label}</span>
      </div>`).join('')}
      <div class="quest-rewards">CHAPTERS COMPLETE · ${journey.filter((entry) => entry.completed).length}/${journey.length}</div>
    </div>`;

  const html = `
    ${journeyHtml}
    <h4 style="font-size:11px;letter-spacing:.14em;color:var(--gold);margin:16px 0 8px">ACTIVE (${active.length})</h4>
    ${active.length ? active.map((q) => `<div class="quest-card">
      <h4>${q.title}</h4><p>${q.desc}</p>
      ${stepHtml(q, q.state.progress)}
      <div class="quest-rewards">REWARD · ${rewardsHtml(q)}</div>
    </div>`).join('') : '<p class="empty-note">No active quests. Talk to people with a “!” marker.</p>'}
    ${available.length ? `<h4 style="font-size:11px;letter-spacing:.14em;color:var(--gold);margin:16px 0 8px">AVAILABLE</h4>
      ${available.map((q) => `<div class="quest-card"><h4>${q.title}</h4><p>${q.desc}</p>
      <button class="mini-button" data-start="${q.id}">ACCEPT QUEST</button></div>`).join('')}` : ''}
    ${done.length ? `<h4 style="font-size:11px;letter-spacing:.14em;color:var(--muted);margin:16px 0 8px">COMPLETED (${done.length})</h4>
      ${done.map((q) => `<div class="quest-card" style="opacity:.7"><h4>✔ ${q.title}</h4>${stepHtml(q, q.state.progress)}</div>`).join('')}` : ''}`;

  showPanel('QUEST JOURNAL', html, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
  bodyEl.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => {
    if (startQuest(state, b.dataset.start)) {
      audio.sfx('select');
      ctx.toast?.('Quest accepted.');
      ctx.save?.();
      ctx.advanceQuest?.({ type: 'talk', target: 'quest_board' });
      openQuests(state, ctx);
    }
  }));
}

/* ------------------------------------------------------------- world map */

export function openMap(state, ctx = {}) {
  const order = ['city', 'exam', 'route1', 'verdantia', 'route2', 'mystic', 'frostpeak', 'ember', 'techno', 'swamp', 'desert', 'crystal', 'ruins', 'tower'];
  const html = `<p class="panel-sub">Regions unlock through quests, keys and exploration. Use the gates at the edges of each map.</p>
    <div class="map-grid">
      ${order.map((id) => {
        const region = getRegion(id);
        const current = state.region === id;
        const visited = current || state.flags[`visited_${id}`];
        const exits = region.exits || [];
        const locks = exits.filter((e) => e.requires?.item && !state.inventory[e.requires.item]).map((e) => getItem(e.requires.item)?.name || e.requires.item);
        return `<div class="map-node ${current ? 'current' : ''} ${visited ? '' : 'locked'}">
          <strong>${visited ? region.name : '???'}</strong>
          <small>${visited ? region.subtitle : 'Not yet visited'}</small>
          <small>Lv ${region.levels[0]}–${region.levels[1]}${region.safe ? ' · SAFE' : ''}</small>
          ${visited && locks.length ? `<small style="color:var(--gold)">Needs: ${[...new Set(locks)].join(', ')}</small>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  showPanel('WORLD MAP', html, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
}

/* -------------------------------------------------------------- settings */

export function openSettings(state, ctx = {}) {
  const render = () => {
    const s = state.settings;
    const html = `
      <div class="setting-row"><span>Music</span><button class="toggle ${s.music ? 'on' : ''}" data-toggle="music">${s.music ? 'ON' : 'OFF'}</button></div>
      <div class="setting-row"><span>Sound effects</span><button class="toggle ${s.sfx ? 'on' : ''}" data-toggle="sfx">${s.sfx ? 'ON' : 'OFF'}</button></div>
      <div class="setting-row"><span>Volume</span><input id="volume" type="range" min="0" max="1" step="0.05" value="${s.volume}" /></div>
      <div class="setting-row"><span>Controls</span><small style="color:var(--muted)">WASD / Arrows move · Shift runs · E / Space interacts</small></div>
      <div class="setting-row"><span>Save game</span><button class="mini-button" id="settings-save">SAVE NOW</button></div>
      <div class="setting-row"><span>Export save</span><button class="mini-button" id="settings-export">COPY JSON</button></div>
      <div class="setting-row"><span>Import save</span><button class="mini-button" id="settings-import">PASTE JSON</button></div>`;
    showPanel('OPTIONS', html, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
    bodyEl.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.toggle;
      state.settings[key] = !state.settings[key];
      audio.applySettings(state.settings);
      ctx.saveSettings?.();
      ctx.save?.();
      render();
    }));
    bodyEl.querySelector('#volume').addEventListener('input', (event) => {
      state.settings.volume = Number(event.target.value);
      audio.applySettings(state.settings);
      ctx.saveSettings?.();
    });
    bodyEl.querySelector('#settings-save').addEventListener('click', () => {
      ctx.save?.();
      ctx.toast?.('Game saved.');
    });
    bodyEl.querySelector('#settings-export').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(exportSave(state));
        ctx.toast?.('Save JSON copied to clipboard.');
      } catch {
        ctx.toast?.('Clipboard unavailable in this browser.');
      }
    });
    bodyEl.querySelector('#settings-import').addEventListener('click', () => {
      const text = window.prompt('Paste a MonsterBit save JSON:');
      if (!text) return;
      const result = importSave(text);
      if (result?.error) { ctx.toast?.(`Import failed: ${result.error}`); return; }
      ctx.loadState?.(result);
    });
  };
  render();
}

/* ---------------------------------------------------------- achievements */

export function openAchievements(state, ctx = {}) {
  const unlocked = Object.keys(state.achievements).length;
  const html = `<p class="panel-sub">${unlocked} of ${ACHIEVEMENT_LIST.length} unlocked.</p>
    <div class="quest-list">
      ${ACHIEVEMENT_LIST.map((a) => `<div class="quest-card" style="${state.achievements[a.id] ? '' : 'opacity:.6'}">
        <h4>${state.achievements[a.id] ? '🏆 ' : '□ '}${a.name}</h4>
        <p>${a.desc}</p>
      </div>`).join('')}
    </div>`;
  showPanel('ACHIEVEMENTS', html, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
}

/* --------------------------------------------------------------- profile */

export function openProfile(state, ctx = {}) {
  const caught = caughtCount(state);
  const seen = seenCount(state);
  const total = rosterCount();
  const hours = Math.floor(state.playtime / 3600);
  const minutes = Math.floor((state.playtime % 3600) / 60);
  const html = `
    <div class="dex-detail">
      <div style="text-align:center">
        <div class="hud-avatar" style="width:84px;height:84px;font-size:24px;margin:0 auto 10px">MB</div>
        <strong style="font-size:16px">${state.trainerName}</strong>
        <div style="font-size:10px;color:var(--gold);letter-spacing:.1em;margin-top:4px">${trainerTitle(state)}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:4px">TRAINER LV ${trainerLevel(state)}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:8px">₡${state.money}</div>
      </div>
      <div>
        <div class="dex-stats">
          <div><span>Dex caught</span><b>${caught}/${total}</b></div>
          <div><span>Dex seen</span><b>${seen}/${total}</b></div>
          <div><span>Battles won</span><b>${state.stats.battlesWon}</b></div>
          <div><span>Trainer wins</span><b>${state.stats.trainerWins}</b></div>
          <div><span>Captures</span><b>${state.stats.captures}</b></div>
          <div><span>Evolutions</span><b>${state.stats.evolutions}</b></div>
          <div><span>Playtime</span><b>${hours}h ${minutes}m</b></div>
          <div><span>Best level</span><b>${maxLevelOf(state)}</b></div>
        </div>
        <p class="dex-lore">Badges: ${['meadow_badge', 'mystic_badge', 'ember_badge', 'harbor_seal', 'swamp_charm', 'desert_compass', 'tower_crest']
          .filter((id) => state.inventory[id]).map((id) => getItem(id)?.name || id).join(' · ') || 'None yet'}</p>
        <p class="dex-lore"><em>${state.flags.visited_tower ? 'You have climbed the Skyward Tower.' : state.flags.visited_ruins ? 'You have walked the Ancient Ruins.' : 'Your journey is still being written.'}</em></p>
      </div>
    </div>`;
  showPanel('TRAINER PROFILE', html, [{ label: 'CLOSE', className: 'primary', onClick: closePanel }]);
}

/* ------------------------------------------------------------- save menu */

export function openSaveMenu(state, ctx = {}) {
  const render = () => {
    const saves = listSaves();
    const html = `
      <p class="panel-sub">Saves live in this browser. Export a JSON file to move a run to another device.</p>
      <div class="item-list">
        ${saves.map((save) => `<div class="item-row">
          <span class="hud-avatar" style="width:30px;height:30px;font-size:9px">MB</span>
          <span>
            <strong>${save.trainerName}</strong>
            <small>${getRegion(save.region).name} · ${save.party?.length || 0} Bitbeasts · ${new Date(save.updatedAt || Date.now()).toLocaleString()}</small>
          </span>
          <span style="display:flex;flex-direction:column;gap:4px">
            <button class="mini-button" data-load="${save.id}">LOAD</button>
            <button class="mini-button" data-del="${save.id}">DELETE</button>
          </span>
        </div>`).join('') || '<p class="empty-note">No saves yet.</p>'}
      </div>`;
    showPanel('SAVE / LOAD', html, [
      { label: 'SAVE NOW', className: 'primary', onClick: () => { ctx.save?.(); render(); } },
      { label: 'CLOSE', onClick: closePanel },
    ]);
    bodyEl.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
      const loaded = loadGame(b.dataset.load);
      if (loaded) ctx.loadState?.(loaded);
    }));
    bodyEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (window.confirm('Delete this save permanently?')) {
        deleteSave(b.dataset.del);
        render();
        ctx.toast?.('Save deleted.');
      }
    }));
  };
  render();
}

