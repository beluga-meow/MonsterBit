import Phaser from 'phaser';
import { getRegion, rollEncounter } from '../data/regions.js';
import { generateMap, isSolid, isEncounterTile, TILE_SIZE } from '../systems/mapgen.js';
import { ensureTileTexture } from '../render/tiles.js';
import { trainerCanvas, trainerCanvasFromAppearance } from '../render/sprites.js';
import { appearanceKey, normalizeAppearance } from '../data/appearance.js';
import { questMarkerFor } from '../state/gameState.js';
import { hashString } from '../render/pixel.js';
import { createRng } from '../systems/rng.js';
import { audio } from '../render/audio.js';

const WALK_SPEED = 78;
const RUN_SPEED = 132;
const DIRS = ['down', 'left', 'right', 'up'];

export class WorldScene extends Phaser.Scene {
  constructor(handlers = {}) {
    super('World');
    this.handlers = handlers;
    this.map = null;
    this.region = null;
    this.virtual = { up: false, down: false, left: false, right: false, run: false };
    this.walkTimer = 0;
    this.walkFrame = 0;
    this.locked = false;
    this.encounterCooldown = 0;
    this.stepDistance = 0;
    this.exitCooldown = 1200;
    this.nearest = null;
    this.rng = createRng(1234);
  }

  init(data) {
    this.startRegion = data?.regionId || null;
  }

  create() {
    const state = this.handlers.getState?.();
    this.playerAppearance = normalizeAppearance(state?.appearance);
    this.appearanceKey = appearanceKey(this.playerAppearance);
    const regionId = this.startRegion || state?.region || 'verdantia';
    const region = getRegion(regionId);
    this.region = region;
    this.rng = createRng(hashString(region.id) + (state?.playtime || 0));
    const map = generateMap(region, hashString(region.id));
    this.map = map;

    this.buildTerrain(map, region);
    this.buildGates(region);
    this.buildChests(region, state);
    this.buildNpcs(region, state);
    this.buildPlayer(state);
    this.buildHud(region);

    this.physics.world.setBounds(0, 0, map.w * TILE_SIZE, map.h * TILE_SIZE);
    this.cameras.main.setBounds(0, 0, map.w * TILE_SIZE, map.h * TILE_SIZE);
    this.cameras.main.startFollow(this.player, true, 0.18, 0.18);
    this.cameras.main.setZoom(2);
    // The scene instance survives scene.restart(), and a door sets locked = true
    // before restarting — which kills the timer that would clear it. Reset here
    // or the player cannot move after their first region transition.
    this.locked = false;
    this.exitCooldown = 1200;
    this.encounterCooldown = 900;
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.fadeIn(260, 8, 10, 20);

    this.keys = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      up2: Phaser.Input.Keyboard.KeyCodes.UP,
      down2: Phaser.Input.Keyboard.KeyCodes.DOWN,
      left2: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right2: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      action: Phaser.Input.Keyboard.KeyCodes.E,
      action2: Phaser.Input.Keyboard.KeyCodes.SPACE,
      action3: Phaser.Input.Keyboard.KeyCodes.ENTER,
      run: Phaser.Input.Keyboard.KeyCodes.SHIFT,
    });

    audio.playMusic(region.music || 'field');
    this.handlers.onRegionChange?.(region);
  }

  /* -------------------------------------------------------------- build */

  buildTerrain(map, region) {
    const kinds = ['grass', 'tall', 'path', 'solid', 'water', 'accent'];
    const keys = {};
    for (const kind of kinds) keys[kind] = ensureTileTexture(this, region.biome, kind);

    const rt = this.add.renderTexture(0, 0, map.w * TILE_SIZE, map.h * TILE_SIZE).setOrigin(0, 0);
    rt.setDepth(0);
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const tile = map.tiles[y][x];
        rt.draw(keys[tile] || keys.grass, x * TILE_SIZE, y * TILE_SIZE);
      }
    }
    this.terrain = rt;
  }

  buildGates(region) {
    this.gateObjects = [];
    for (const exit of region.exits || []) {
      const x = exit.x * TILE_SIZE + TILE_SIZE / 2;
      const y = exit.y * TILE_SIZE + TILE_SIZE / 2;
      const g = this.add.container(x, y);
      const arch = this.add.rectangle(0, -6, 14, 18, 0x1a1a2a, 0.85).setStrokeStyle(1, 0x8fa6b5);
      const glow = this.add.rectangle(0, 4, 10, 8, 0x7cf0e0, 0.45);
      g.add([arch, glow]);
      g.setDepth(2);
      this.tweens.add({ targets: glow, alpha: { from: 0.2, to: 0.65 }, duration: 1200, yoyo: true, repeat: -1 });
      this.gateObjects.push({ exit, container: g });
    }
  }

  buildChests(region, state) {
    this.chests = [];
    for (const chest of region.chests || []) {
      const opened = Boolean(state?.flags?.[`chest:${chest.id}`]);
      const x = chest.x * TILE_SIZE + TILE_SIZE / 2;
      const y = chest.y * TILE_SIZE + TILE_SIZE / 2;
      const c = this.add.container(x, y);
      const lid = this.add.rectangle(0, -6, 12, 4, opened ? 0x6b5a3a : 0xd8a13a).setStrokeStyle(1, 0x241c2a);
      const box = this.add.rectangle(0, -1, 12, 7, opened ? 0x4a3f2a : 0xb47b28).setStrokeStyle(1, 0x241c2a);
      c.add([box, lid]);
      if (!opened) {
        lid.y = -6;
        this.tweens.add({ targets: [lid], y: -7, duration: 900, yoyo: true, repeat: -1 });
      } else {
        lid.y = -9;
        lid.angle = -12;
      }
      c.setDepth(3);
      this.chests.push({ chest, container: c, opened });
    }
  }

  trainerTexture(kind, dir, frame) {
    const custom = kind === 'player';
    const key = custom
      ? `trainer:player:${this.appearanceKey}:${dir}:${frame}`
      : `trainer:${kind}:${dir}:${frame}`;
    if (!this.textures.exists(key)) {
      const canvas = custom
        ? trainerCanvasFromAppearance(this.playerAppearance, dir, frame)
        : trainerCanvas(kind, dir, frame);
      this.textures.addCanvas(key, canvas);
    }
    return key;
  }

  buildNpcs(region, state) {
    this.npcs = [];
    for (const npc of region.npcs || []) {
      const x = npc.x * TILE_SIZE + TILE_SIZE / 2;
      const y = npc.y * TILE_SIZE + TILE_SIZE / 2;
      const sprite = this.add.image(x, y, this.trainerTexture(npc.sprite || 'villager', 'down', 0));
      sprite.setOrigin(0.5, 0.8);
      sprite.setDepth(5);
      // Quest givers keep their "!" visible from anywhere on the map; other
      // NPCs only show the prompt when the player is close enough to talk.
      const questMark = questMarkerFor(state, npc);
      const mark = this.add.text(x, y - 26, questMark || '!', {
        fontFamily: 'monospace', fontSize: '10px', color: '#ffe9a3', fontStyle: 'bold',
        stroke: '#241c2a', strokeThickness: 3,
      }).setOrigin(0.5).setDepth(6).setAlpha(questMark ? 1 : 0);
      this.npcs.push({ npc, sprite, mark, questMark });
    }
  }

  buildPlayer(state) {
    const dir = state?.facing || 'down';
    const key = this.trainerTexture('player', dir, 0);
    const x = (state?.x ?? this.map.spawn.x) * TILE_SIZE + TILE_SIZE / 2;
    const y = (state?.y ?? this.map.spawn.y) * TILE_SIZE + TILE_SIZE / 2;
    this.player = this.add.image(x, y, key).setOrigin(0.5, 0.85).setDepth(10);
    this.playerDir = dir;
    this.playerFrame = 0;

    this.shadow = this.add.ellipse(x, y + 1, 12, 4, 0x000000, 0.28).setDepth(9);
  }

  buildHud(region) {
    const label = this.add.text(12, 10, `${region.name.toUpperCase()}`, {
      fontFamily: 'monospace', fontSize: '9px', color: '#ffe9a3', fontStyle: 'bold',
      backgroundColor: '#141624cc', padding: { x: 6, y: 4 },
    }).setScrollFactor(0).setDepth(50);
    this.hudLabel = label;
    this.time.delayedCall(2600, () => this.tweens.add({ targets: label, alpha: 0, duration: 600 }));
  }

  /* ------------------------------------------------------------ movement */

  blockedAt(x, y) {
    const halfW = 5;
    const feet = y - 2;
    const points = [
      [x - halfW, feet - 6], [x + halfW, feet - 6],
      [x - halfW, feet], [x + halfW, feet],
    ];
    for (const [px, py] of points) {
      const tx = Math.floor(px / TILE_SIZE);
      const ty = Math.floor(py / TILE_SIZE);
      const tile = this.map.tiles[ty]?.[tx];
      if (!tile || isSolid(tile)) return true;
    }
    for (const npc of this.npcs) {
      if (Math.abs(npc.sprite.x - x) < 11 && Math.abs(npc.sprite.y - y) < 12) return true;
    }
    for (const chest of this.chests) {
      if (Math.abs(chest.container.x - x) < 10 && Math.abs(chest.container.y - y) < 10) return true;
    }
    return false;
  }

  setVirtualInput(input) {
    this.virtual = { ...this.virtual, ...input };
  }

  pressAction() {
    this.interact();
  }

  readDirection() {
    const k = this.keys;
    const v = this.virtual;
    let dx = 0;
    let dy = 0;
    if (k.left.isDown || k.left2.isDown || v.left) dx -= 1;
    if (k.right.isDown || k.right2.isDown || v.right) dx += 1;
    if (k.up.isDown || k.up2.isDown || v.up) dy -= 1;
    if (k.down.isDown || k.down2.isDown || v.down) dy += 1;
    return { dx, dy };
  }

  setPlayerTexture(dir, frame) {
    if (dir !== this.playerDir || frame !== this.playerFrame) {
      this.playerDir = dir;
      this.playerFrame = frame;
      this.player.setTexture(this.trainerTexture('player', dir, frame));
    }
  }

  update(time, delta) {
    if (!this.player) return;
    const busy = this.handlers.isBusy?.() || this.locked;
    const { dx, dy } = busy ? { dx: 0, dy: 0 } : this.readDirection();

    if (Phaser.Input.Keyboard.JustDown(this.keys.action) || Phaser.Input.Keyboard.JustDown(this.keys.action2)
      || Phaser.Input.Keyboard.JustDown(this.keys.action3)) {
      if (!busy) this.interact();
    }

    const running = this.keys.run.isDown || this.virtual.run;
    const speed = running ? RUN_SPEED : WALK_SPEED;
    const dt = Math.min(delta, 50) / 1000;
    let moved = false;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy) || 1;
      const vx = (dx / len) * speed * dt;
      const vy = (dy / len) * speed * dt;
      const nextX = this.player.x + vx;
      const nextY = this.player.y + vy;
      if (!this.blockedAt(nextX, this.player.y)) {
        this.player.x = nextX;
        moved = Math.abs(vx) > 0.01;
      }
      if (!this.blockedAt(this.player.x, nextY)) {
        this.player.y = nextY;
        moved = moved || Math.abs(vy) > 0.01;
      }
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
      this.walkTimer += delta;
      const frame = Math.floor(this.walkTimer / (running ? 100 : 150)) % 2;
      this.setPlayerTexture(dir, frame);
      this.stepDistance += Math.hypot(vx, vy);
      if (this.stepDistance > 3) {
        this.stepDistance = 0;
        this.handlers.onMove?.(this.player.x / TILE_SIZE, this.player.y / TILE_SIZE, dir);
      }
    } else {
      this.walkTimer = 0;
      this.setPlayerTexture(this.playerDir, 0);
    }

    this.shadow.setPosition(this.player.x, this.player.y + 1);
    this.player.setDepth(this.player.y + 10);

    this.encounterCooldown = Math.max(0, this.encounterCooldown - delta);
    this.exitCooldown = Math.max(0, this.exitCooldown - delta);

    const tileX = Math.floor(this.player.x / TILE_SIZE);
    const tileY = Math.floor((this.player.y - 4) / TILE_SIZE);
    const tile = this.map.tiles[tileY]?.[tileX];

    if (moved && isEncounterTile(tile) && this.encounterCooldown <= 0 && !this.handlers.isBusy?.()) {
      if (this.rng.chance(0.16)) {
        const encounter = rollEncounter(this.region, this.rng);
        if (encounter) {
          this.encounterCooldown = 4000;
          this.locked = true;
          audio.sfx('encounter');
          this.cameras.main.flash(180, 255, 255, 255);
          this.handlers.onEncounter?.(encounter, this.region);
          this.time.delayedCall(900, () => { this.locked = false; });
        }
      }
    }

    // Gates.
    if (this.exitCooldown <= 0) {
      for (const { exit } of this.gateObjects) {
        if (Math.abs(this.player.x - (exit.x * TILE_SIZE + 8)) < 8
          && Math.abs(this.player.y - (exit.y * TILE_SIZE + 8)) < 10) {
          this.exitCooldown = 1200;
          this.locked = true;
          this.handlers.onExit?.(exit, this.region);
          this.time.delayedCall(700, () => { this.locked = false; });
          break;
        }
      }
    }

    // Interaction prompt.
    let nearest = null;
    let nearestDist = 30;
    for (const npc of this.npcs) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, npc.sprite.x, npc.sprite.y);
      if (d < nearestDist) { nearest = npc; nearestDist = d; }
    }
    for (const chest of this.chests) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, chest.container.x, chest.container.y);
      if (d < nearestDist) { nearest = { ...chest, isChest: true }; nearestDist = d; }
    }
    if (this.nearest !== nearest) {
      this.nearest?.mark?.setAlpha(this.nearest.questMark ? 1 : 0);
      this.nearest = nearest;
      if (nearest && !nearest.isChest) {
        nearest.mark.setAlpha(1);
      } else if (nearest?.isChest && !nearest.opened) {
        this.tweens.add({ targets: nearest.container, scaleX: 1.15, scaleY: 1.15, duration: 300, yoyo: true, repeat: 1 });
      }
    }
    for (const person of this.npcs) {
      if (person.questMark) person.mark.y = person.sprite.y - 26 + Math.sin(time / 260) * 2;
    }
  }

  interact() {
    if (!this.nearest) {
      this.handlers.onMessage?.('Nothing here.');
      return;
    }
    if (this.nearest.isChest) {
      if (this.nearest.opened) {
        this.handlers.onMessage?.('The chest is empty.');
        return;
      }
      this.nearest.opened = true;
      const lid = this.nearest.container.list[1];
      lid.y = -9;
      lid.angle = -12;
      this.handlers.onChest?.(this.nearest.chest);
      return;
    }
    this.handlers.onNpc?.(this.nearest.npc, this.region);
  }

  /** Called by the app shell when the player changes region. */
  travelTo(regionId) {
    this.cameras.main.fadeOut(240, 8, 10, 20);
    this.time.delayedCall(260, () => this.scene.restart({ regionId }));
  }

  refresh() {
    this.scene.restart({ regionId: this.region.id });
  }

  /** Recompute quest markers after accepting or completing a quest. */
  refreshQuestMarks() {
    const state = this.handlers.getState?.();
    for (const npc of this.npcs) {
      const marker = questMarkerFor(state, npc.npc);
      npc.questMark = marker;
      npc.mark.setText(marker || '!');
      npc.mark.setAlpha(marker ? 1 : 0);
    }
  }
}
