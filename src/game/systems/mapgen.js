/**
 * Deterministic tile-map generator.
 *
 * Maps are generated from a region recipe + seed so they stay identical between
 * sessions without shipping huge ASCII blobs, while still producing a connected,
 * walkable layout with roads, water and encounter grass.
 */
import { createRng } from './rng.js';

export const TILE_SIZE = 16;
export const MAP_W = 34;
export const MAP_H = 22;
export const ROAD_Y = 11;

const SOLID = new Set(['solid', 'water']);
export const isSolid = (tile) => SOLID.has(tile);
export const isEncounterTile = (tile) => tile === 'tall';

const key = (x, y) => `${x},${y}`;

/** Breadth-first reachability over walkable tiles. */
function reachable(tiles, start) {
  const seen = new Set();
  const queue = [start];
  seen.add(key(start.x, start.y));
  while (queue.length) {
    const { x, y } = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      if (isSolid(tiles[ny][nx])) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

export function generateMap(region, seed = 1) {
  const rng = createRng(seed);
  const tiles = Array.from({ length: MAP_H }, () => Array.from({ length: MAP_W }, () => 'grass'));
  const set = (x, y, tile) => {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return;
    tiles[y][x] = tile;
  };
  const get = (x, y) => tiles[y]?.[x];

  // Border.
  for (let x = 0; x < MAP_W; x++) { set(x, 0, 'solid'); set(x, MAP_H - 1, 'solid'); }
  for (let y = 0; y < MAP_H; y++) { set(0, y, 'solid'); set(MAP_W - 1, y, 'solid'); }

  if (region.interior) {
    // Interiors are rooms, not terrain: a wooden floor, a solid wall ring one
    // tile inside the border, a carpet in the middle and a counter along the
    // back wall. No random scatter, roads, water or tall grass.
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) set(x, y, 'path');
    }
    for (let x = 1; x < MAP_W - 1; x++) { set(x, 1, 'solid'); set(x, MAP_H - 2, 'solid'); }
    for (let y = 1; y < MAP_H - 1; y++) { set(1, y, 'solid'); set(MAP_W - 2, y, 'solid'); }
    for (let y = 8; y <= 15; y++) for (let x = 10; x <= 24; x++) set(x, y, 'accent');
    // Counters along the back wall, with a gap in the middle to walk through.
    for (let x = 5; x <= 12; x++) set(x, 3, 'solid');
    for (let x = 22; x <= 29; x++) set(x, 3, 'solid');
    // Doorways: the door tile and the floor in front of it always stay open.
    for (const exit of region.exits || []) {
      set(exit.x, exit.y, 'path');
      set(exit.x, exit.y - 1, 'path');
      set(exit.x, exit.y + 1, 'path');
    }
  } else {
    // Natural scatter.
    const hasEncounters = (region.encounters || []).length > 0;
    for (let y = 2; y < MAP_H - 2; y++) {
      for (let x = 2; x < MAP_W - 2; x++) {
        const roll = rng.next();
        if (roll < 0.16) set(x, y, 'solid');
        else if (roll < 0.44) set(x, y, hasEncounters ? 'tall' : 'accent');
        else if (roll < 0.48) set(x, y, 'accent');
      }
    }

    // Water feature (skip for cities and ruins).
    if (!region.safe && !region.dry) {
      const cx = 6 + Math.floor(rng.next() * (MAP_W - 14));
      const cy = 4 + Math.floor(rng.next() * (MAP_H - 12));
      for (let y = -2; y <= 2; y++) {
        for (let x = -3; x <= 3; x++) {
          if ((x * x) / 9 + (y * y) / 4 <= 1) set(cx + x, cy + y, 'water');
        }
      }
    }

    // Roads: main east-west route and north-south route.
    for (let x = 1; x < MAP_W - 1; x++) { set(x, ROAD_Y, 'path'); set(x, ROAD_Y + 1, 'path'); }
    for (let y = 1; y < MAP_H - 1; y++) { set(17, y, 'path'); }
    if (region.safe) {
      for (let y = 8; y <= 14; y++) for (let x = 13; x <= 21; x++) set(x, y, 'accent');
      for (let x = 13; x <= 21; x++) set(x, ROAD_Y, 'path');
    }
  }

  // Carve a connection from each gate / entity to the road network.
  const carveToRoad = (x, y) => {
    let cx = x;
    let cy = y;
    while (cy !== ROAD_Y && cy !== ROAD_Y + 1) {
      cy += Math.sign(ROAD_Y - cy) || 1;
      if (get(cx, cy) === 'solid' || get(cx, cy) === 'water') set(cx, cy, 'path');
      else set(cx, cy, 'path');
    }
    while (cx !== 17) {
      cx += Math.sign(17 - cx) || 1;
      set(cx, cy, 'path');
    }
  };

  // Clear entity pads so NPCs, chests and gates are always reachable.
  const pads = (region.entities || []).map((e) => ({ x: e.x, y: e.y }));
  for (const pad of pads) {
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        if (isSolid(get(pad.x + x, pad.y + y)) || get(pad.x + x, pad.y + y) === 'grass') set(pad.x + x, pad.y + y, 'path');
      }
    }
    // Rooms are already open; carving to the road would drill through walls.
    if (!region.interior) carveToRoad(pad.x, pad.y);
  }
  // Ensure the middle of the map stays walkable so the two halves connect.
  if (!region.interior) for (let y = 1; y < MAP_H - 1; y++) set(17, y, 'path');

  const spawn = region.spawn || { x: 4, y: ROAD_Y };
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) set(spawn.x + x, spawn.y + y, 'path');

  // Connectivity pass: anything unreachable becomes solid scenery.
  const reach = reachable(tiles, spawn);
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (!isSolid(get(x, y)) && !reach.has(key(x, y))) set(x, y, 'solid');
    }
  }

  // Collect walkable spots away from the spawn for deterministic entity placement.
  const spots = [];
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (!isSolid(get(x, y)) && (x !== spawn.x || y !== spawn.y)) spots.push({ x, y });
    }
  }

  return { w: MAP_W, h: MAP_H, tiles, spawn, spots, seed, region: region.id };
}

/** Nth walkable tile, used to place wild-flavoured props deterministically. */
export function spotAt(map, index) {
  return map.spots[(index * 37) % map.spots.length];
}

export function tilesAt(map, x, y) {
  return map.tiles[y]?.[x] ?? 'solid';
}
