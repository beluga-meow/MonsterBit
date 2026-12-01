/**
 * Battle presentation layer. All rules live in systems/battle.js; this module
 * only translates the engine's event stream into pixel-art UI, sound and CSS
 * animation, then writes the result back into the save.
 */
import { Battle } from '../game/systems/battle.js';
import { createRng } from '../game/systems/rng.js';
import { hydrateBattle } from '../game/battleSnapshot.js';
import { getMove } from '../game/data/moves.js';
import { getItem } from '../game/data/items.js';
import { TYPE_META } from '../game/data/types.js';
import { STATUS_LABELS } from '../game/systems/damage.js';
import { expForLevel } from '../game/systems/stats.js';
import { creatureDataUrl } from '../game/render/sprites.js';
import { itemIcon } from '../game/render/icons.js';
import { audio } from '../game/render/audio.js';
import {
  toBattleUnit, fromBattleUnit, markSeen, markCaught, addToParty, createOwned,
  addMoney, healParty, advanceQuests,
} from '../game/state/gameState.js';
import { cloudBattleTurn, cloudBattleFinish } from '../services/api.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class BattleUI {
  constructor({ state, onFinish, onToast }) {
    this.state = state;
    this.onFinish = onFinish;
    this.onToast = onToast || (() => {});
    this.battle = null;
    this.server = null;
    this.awaiting = 'busy';
    this.root = document.getElementById('battle');
    this.logEl = document.getElementById('battle-log-text');
    this.actionsEl = document.getElementById('battle-actions');
    this.submenuEl = document.getElementById('battle-submenu');
    this.foeSprite = document.getElementById('foe-sprite');
    this.playerSprite = document.getElementById('player-sprite');
    this.foeWrap = document.getElementById('foe-sprite-wrap');
    this.playerWrap = document.getElementById('player-sprite-wrap');

    this.actionsEl.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-battle-action]');
      if (!btn || this.awaiting !== 'action') return;
      audio.sfx('select');
      const action = btn.dataset.battleAction;
      if (action === 'fight') this.showMoves();
      else if (action === 'bag') this.showBag();
      else if (action === 'party') this.showParty(false);
      else if (action === 'run') this.submit({ type: 'run' });
    });

    this.submenuEl.addEventListener('click', (event) => {
      const back = event.target.closest('[data-sub-back]');
      if (back) { audio.sfx('cancel'); this.showActions(); return; }
      const move = event.target.closest('[data-move]');
      if (move && this.awaiting === 'move') {
        audio.sfx('select');
        this.submit({ type: 'move', index: Number(move.dataset.move) });
        return;
      }
      const item = event.target.closest('[data-item]');
      if (item && this.awaiting === 'bag') {
        audio.sfx('select');
        const itemId = item.dataset.item;
        const def = getItem(itemId);
        if (def?.kind === 'capture') this.submit({ type: 'capture', ballId: itemId });
        else this.submit({ type: 'item', itemId, targetIndex: this.battle.activePlayer });
        return;
      }
      const unit = event.target.closest('[data-unit]');
      if (unit && this.awaiting === 'party') {
        audio.sfx('select');
        this.submit({ type: 'switch', index: Number(unit.dataset.unit) });
      }
    });
  }

  get isActive() {
    return !this.root.classList.contains('hidden');
  }

  /* ------------------------------------------------------------- lifecycle */

  start({ foeUnits = [], isWild, trainerName, trainerSprite, money = 0, canFlee = true, quest = null, serverBattle = null }) {
    this.server = null;
    this.result = null;
    this.caughtInfo = null;

    // Server-authoritative wild battle: render the snapshot the Worker owns.
    if (serverBattle?.snapshot) {
      this.battle = hydrateBattle(serverBattle.snapshot, 1);
      this.server = { battleId: serverBattle.battleId, turn: serverBattle.turn ?? 1 };
      this.rewardMoney = 0;
      this.isWild = Boolean(serverBattle.isWild);
      this.quest = quest;
      this.canFlee = this.isWild;
      for (const unit of this.battle.foeTeam) markSeen(this.state, unit.speciesId);
      this.root.classList.remove('hidden');
      this.root.dataset.wild = String(this.isWild);
      this.renderAll();
      this.showActions();
      audio.playMusic('battle');
      this.setLog(this.isWild
        ? `A wild ${this.battle.foe.name} appeared!`
        : `${trainerName} challenges you!`);
      return true;
    }

    const rng = createRng((Date.now() ^ (this.state.playtime * 97)) >>> 0);
    const playerTeam = this.state.party.map((unit) => toBattleUnit(unit, rng));
    if (!playerTeam.some((u) => !u.fainted)) {
      this.onToast('Your whole team has fainted. Visit a healer.');
      return false;
    }
    this.activeIndex = playerTeam.findIndex((u) => !u.fainted);
    this.battle = new Battle({
      playerTeam,
      foeTeam: foeUnits,
      isWild,
      rng,
      inventory: this.state.inventory,
      trainerName: isWild ? 'Wild Bitbeast' : trainerName,
      trainerSprite: trainerSprite || 'wild',
    });
    this.rewardMoney = money;
    this.isWild = isWild;
    this.quest = quest;
    this.canFlee = canFlee;
    this.result = null;
    this.caughtInfo = null;
    for (const unit of foeUnits) markSeen(this.state, unit.speciesId);

    this.root.classList.remove('hidden');
    this.root.dataset.wild = String(isWild);
    this.renderAll();
    this.showActions();
    audio.playMusic('battle');
    this.setLog(isWild ? `A wild ${this.battle.foe.name} appeared!` : `${trainerName} challenges you!`);
    return true;
  }

  async finish() {
    this.root.classList.add('hidden');
    this.battle = null;
    this.server = null;
    audio.playMusic(this.lastMusic || 'field');
    await this.onFinish?.({
      result: this.result,
      caught: this.caughtInfo,
      isWild: this.isWild,
      quest: this.quest,
    });
  }

  /* ---------------------------------------------------------------- render */

  renderAll() {
    if (!this.battle) return;
    const { player, foe } = this.battle;
    if (player) this.renderUnit(player, 'player');
    if (foe) this.renderUnit(foe, 'foe');
  }

  renderUnit(unit, side) {
    const species = unit.species;
    const prefix = side === 'player' ? 'player' : 'foe';
    document.getElementById(`${prefix}-name`).textContent = unit.name;
    document.getElementById(`${prefix}-level`).textContent = unit.level;
    const ratio = Math.max(0, unit.hp / unit.maxHp);
    const bar = document.getElementById(`${prefix}-hp`);
    bar.style.width = `${Math.round(ratio * 1000) / 10}%`;
    bar.className = ratio <= 0.22 ? 'low' : ratio <= 0.5 ? 'mid' : '';
    document.getElementById(`${prefix}-hp-text`).textContent = `${Math.max(0, Math.round(unit.hp))} / ${unit.maxHp}`;
    const status = document.getElementById(`${prefix}-status`);
    status.textContent = unit.status ? String(STATUS_LABELS[unit.status] || unit.status).toUpperCase() : '';
    status.style.color = unit.status ? '#ffb3b3' : '';
    const sprite = side === 'player' ? this.playerSprite : this.foeSprite;
    const url = creatureDataUrl(species, 5);
    if (sprite.dataset.species !== species.id) {
      sprite.src = url;
      sprite.alt = `${species.name} sprite`;
      sprite.dataset.species = species.id;
      sprite.style.filter = unit.status === 'poison' ? 'hue-rotate(70deg) saturate(1.3)' : '';
    }
    if (side === 'player') {
      const need = expForLevel(unit.level + 1) - expForLevel(unit.level);
      const got = Math.max(0, unit.exp - expForLevel(unit.level));
      const pct = unit.level >= 100 ? 100 : Math.min(100, (got / Math.max(1, need)) * 100);
      document.getElementById('player-exp').style.width = `${pct}%`;
    }
  }

  setLog(text) {
    this.logEl.textContent = text;
  }

  showActions() {
    this.awaiting = 'action';
    this.actionsEl.classList.remove('hidden');
    this.submenuEl.classList.add('hidden');
    this.submenuEl.innerHTML = '';
  }

  showMoves() {
    if (!this.battle) return;
    this.awaiting = 'move';
    const unit = this.battle.player;
    this.actionsEl.classList.add('hidden');
    this.submenuEl.classList.remove('hidden');
    this.submenuEl.innerHTML = `
      <h4>CHOOSE A MOVE</h4>
      ${unit.moves.map((slot, index) => {
        const move = getMove(slot.id);
        const color = TYPE_META[move.type]?.color || '#fff';
        return `<button class="move-button" data-move="${index}" ${slot.pp <= 0 ? 'disabled' : ''}>
          <span>${move.name}</span>
          <span class="pp" style="color:${color}">${move.type.slice(0, 3).toUpperCase()} · ${move.cat === 'status' ? '—' : move.power} · ${slot.pp}/${slot.maxPp}</span>
        </button>`;
      }).join('')}
      <button class="submenu-item" data-sub-back>← BACK</button>`;
  }

  showBag() {
    this.awaiting = 'bag';
    const entries = Object.entries(this.state.inventory).filter(([, qty]) => qty > 0);
    const usable = entries.filter(([id]) => {
      const item = getItem(id);
      return item && ['capture', 'heal', 'battle', 'revive'].includes(item.kind) && item.kind !== 'evolve';
    });
    this.actionsEl.classList.add('hidden');
    this.submenuEl.classList.remove('hidden');
    this.submenuEl.innerHTML = `
      <h4>BAG ${this.isWild ? '' : '· CAPTURE DISABLED VS TRAINERS'}</h4>
      ${usable.length ? usable.map(([id, qty]) => {
        const item = getItem(id);
        return `<button class="submenu-item" data-item="${id}">
          <span>${item.name}</span><small>×${qty}</small>
        </button>`;
      }).join('') : '<p class="empty-note">No usable items.</p>'}
      <button class="submenu-item" data-sub-back>← BACK</button>`;
  }

  showParty(forced) {
    this.awaiting = 'party';
    const team = this.battle.playerTeam;
    this.actionsEl.classList.add('hidden');
    this.submenuEl.classList.remove('hidden');
    this.submenuEl.innerHTML = `
      <h4>${forced ? 'SEND OUT WHICH BITBEAST?' : 'SWITCH TO'}</h4>
      ${team.map((unit, index) => {
        const active = index === this.battle.activePlayer;
        const disabled = unit.fainted || active;
        return `<button class="submenu-item" data-unit="${index}" ${disabled ? 'disabled' : ''}>
          <span>${unit.name} <small>Lv ${unit.level}</small></span>
          <small>${Math.round(unit.hp)}/${unit.maxHp}${unit.fainted ? ' · FAINTED' : active ? ' · ACTIVE' : ''}</small>
        </button>`;
      }).join('')}
      ${forced ? '' : '<button class="submenu-item" data-sub-back>← BACK</button>'}`;
  }

  /* ----------------------------------------------------------------- turns */

  submit(action) {
    if (!this.battle || this.battle.over) return;
    this.awaiting = 'busy';
    this.actionsEl.classList.add('hidden');
    this.submenuEl.classList.add('hidden');
    if (this.server) {
      this.submitServer(action);
      return;
    }
    const events = this.battle.act(action);
    this.playEvents(events).then(() => this.afterTurn());
  }

  /**
   * Online path: the Worker decides the turn. A server response of any kind is
   * final, even an error; only a network failure asks the player to retry.
   */
  async submitServer(action) {
    const payload = action.type === 'move'
      ? { type: 'move', index: action.index }
      : action.type === 'switch'
        ? { type: 'switch', index: action.index }
        : action.type === 'item'
          ? { type: 'item', itemId: action.itemId, targetIndex: action.targetIndex ?? this.battle.activePlayer }
          : action.type === 'capture'
            ? { type: 'capture', ballId: action.ballId }
            : { type: 'run' };
    try {
      const result = await cloudBattleTurn(this.server.battleId, this.server.turn, payload);
      this.server.turn = result.turn;
      this.battle = hydrateBattle(result.snapshot, 1);
      this.result = result.result || null;
      await this.playEvents(result.events);
      await this.afterTurn();
    } catch (error) {
      if (error?.status) {
        this.setLog(error.message || 'The server rejected that action.');
      } else {
        this.setLog('Connection lost — try that action again.');
      }
      this.showActions();
    }
  }

  async afterTurn() {
    if (!this.battle) return;
    this.renderAll();
    if (this.battle.over) {
      await sleep(400);
      await this.endBattle();
      return;
    }
    if (this.battle.needsSwitch) {
      this.showParty(true);
      return;
    }
    this.showActions();
  }

  async playEvents(events) {
    for (const ev of events) {
      if (!this.battle && ev.t !== 'end') continue;
      switch (ev.t) {
        case 'message':
          this.setLog(ev.text);
          await sleep(ev.text.length > 60 ? 760 : 520);
          break;
        case 'move':
          this.animateAttack(ev.side);
          await sleep(260);
          break;
        case 'damage': {
          const wrap = ev.side === 'player' ? this.playerWrap : this.foeWrap;
          wrap.classList.remove('hurt');
          void wrap.offsetWidth;
          wrap.classList.add('hurt');
          this.flash();
          audio.sfx(ev.effectiveness > 1 ? 'super' : 'hit');
          this.renderAll();
          await sleep(420);
          break;
        }
        case 'heal':
          audio.sfx('heal');
          this.renderAll();
          await sleep(320);
          break;
        case 'status':
          this.renderAll();
          await sleep(260);
          break;
        case 'stat':
          audio.sfx('blip');
          await sleep(200);
          break;
        case 'faint': {
          const wrap = ev.side === 'player' ? this.playerWrap : this.foeWrap;
          wrap.classList.add('faint');
          audio.sfx('faint');
          await sleep(680);
          wrap.classList.remove('faint');
          break;
        }
        case 'exp':
          this.renderAll();
          await sleep(150);
          break;
        case 'levelup':
          audio.sfx('levelup');
          this.setLog(`${ev.name} grew to level ${ev.level}!`);
          await sleep(700);
          this.renderAll();
          break;
        case 'capture_attempt': {
          this.setLog(`The ${getItem(ev.ball)?.name || 'orb'} pulls ${this.battle?.foe.name || 'it'} inside!`);
          audio.sfx('capture');
          await sleep(720);
          break;
        }
        case 'capture_shake':
          audio.sfx('shake');
          await sleep(460);
          break;
        case 'switch':
        case 'foe_sendout':
          this.renderAll();
          if (ev.t === 'foe_sendout') this.foeWrap.classList.add('enter');
          await sleep(360);
          this.foeWrap.classList.remove('enter');
          break;
        case 'end':
          this.result = ev.result;
          break;
        default:
          break;
      }
    }
  }

  animateAttack(side) {
    const wrap = side === 'player' ? this.playerWrap : this.foeWrap;
    const cls = side === 'player' ? 'attack-player' : 'attack-foe';
    wrap.classList.remove(cls);
    void wrap.offsetWidth;
    wrap.classList.add(cls);
    setTimeout(() => wrap.classList.remove(cls), 400);
  }

  flash() {
    const fx = document.getElementById('battle-fx');
    const div = document.createElement('div');
    div.className = 'hit-flash';
    fx.appendChild(div);
    setTimeout(() => div.remove(), 260);
  }

  /* ------------------------------------------------------------- aftermath */

  async endBattle() {
    if (!this.battle) return;
    const result = this.result || this.battle.result;
    // Close the authoritative battle exactly once; rewards are gated server-side.
    if (this.server) {
      await cloudBattleFinish(this.server.battleId, {
        idempotencyKey: `finish_${this.server.battleId}`,
      }).catch(() => {});
      this.server = null;
    }
    for (const unit of this.battle.playerTeam) fromBattleUnit(this.state, unit);

    if (result === 'caught' && this.battle.caughtUnit) {
      const caught = this.battle.caughtUnit;
      const owned = createOwned(caught.speciesId, caught.level, { hp: Math.max(1, Math.round(caught.hp)) });
      addToParty(this.state, owned);
      markCaught(this.state, caught.speciesId);
      this.state.stats.captures += 1;
      this.caughtInfo = owned;
      advanceQuests(this.state, { type: 'catch', target: caught.speciesId });
      this.onToast(`${caught.name} joined your team!`);
    }

    if (result === 'victory') {
      this.state.stats.battlesWon += 1;
      this.state.stats.trainerXp = (this.state.stats.trainerXp || 0) + (this.isWild ? 12 : 45);
      if (this.isWild) this.state.stats.wildWins += 1;
      else {
        this.state.stats.trainerWins += 1;
        if (this.rewardMoney) addMoney(this.state, this.rewardMoney);
      }
      for (const unit of this.battle.foeTeam) {
        advanceQuests(this.state, { type: 'defeat', target: unit.speciesId });
        advanceQuests(this.state, { type: 'defeat', target: 'any' });
      }
      if (this.quest) advanceQuests(this.state, { type: 'defeat', target: this.quest });
    }

    if (result === 'defeat') {
      this.state.stats.faints += 1;
      const loss = Math.min(this.state.money, Math.floor(this.state.money * 0.1));
      this.state.money -= loss;
      healParty(this.state);
      this.state.region = 'city';
      this.state.x = 4;
      this.state.y = 11;
      this.onToast(loss ? `You blacked out and lost ₡${loss}.` : 'You blacked out and woke up in Celestia City.');
    }

    const summary = {
      result,
      caught: this.caughtInfo,
      isWild: this.isWild,
      quest: this.quest,
    };
    this.root.classList.add('hidden');
    this.battle = null;
    audio.playMusic('field');
    this.onFinish?.(summary);
  }

  /** Used by the shell to remember which overworld theme to restore. */
  setReturnMusic(theme) {
    this.lastMusic = theme;
  }
}
