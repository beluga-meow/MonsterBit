/**
 * Procedural 16x16 biome tilesets. Tiles are drawn once per biome into Phaser
 * canvas textures and reused by every map instance.
 */
import { PixelGrid, shade, mix, hashString } from './pixel.js';
import { TILE_SIZE } from '../systems/mapgen.js';

export const BIOMES = {
  meadow: { base: '#5d9c52', alt: '#528f4a', noise: '#6cae5e', tall: '#3f7c3c', tip: '#93cf72', path: '#c3a878', pathAlt: '#b0956a', water: '#4f9fd4', waterAlt: '#3b86ba', solid: 'tree', accent: 'flower', rock: '#8d8b7e' },
  forest: { base: '#3f6f45', alt: '#37623d', noise: '#497c4d', tall: '#2b5633', tip: '#78b46a', path: '#8c7350', pathAlt: '#7a6244', water: '#3b7f86', waterAlt: '#2f6b72', solid: 'tree', accent: 'mushroom', rock: '#6f7466' },
  snow: { base: '#dbe9ef', alt: '#cfe0e8', noise: '#eef8fc', tall: '#b8d4de', tip: '#ffffff', path: '#a9bfca', pathAlt: '#9bb2bd', water: '#8fd2e8', waterAlt: '#6fbcda', solid: 'pine', accent: 'ice', rock: '#9aa8b0' },
  volcano: { base: '#4a3b3b', alt: '#423434', noise: '#574645', tall: '#6b3b2f', tip: '#ff9a3c', path: '#5f4f4a', pathAlt: '#544540', water: '#e2571f', waterAlt: '#b83a12', solid: 'rock', accent: 'ember', rock: '#6a5a55' },
  harbor: { base: '#6a7480', alt: '#616b76', noise: '#77828e', tall: '#556069', tip: '#8d99a5', path: '#8d97a1', pathAlt: '#7d8791', water: '#33668f', waterAlt: '#28547a', solid: 'container', accent: 'bolt', rock: '#586069' },
  swamp: { base: '#4c5a3a', alt: '#445134', noise: '#586a44', tall: '#3a4a2c', tip: '#8fae4f', path: '#5a4f3a', pathAlt: '#4c4231', water: '#4f6b3f', waterAlt: '#3e5632', solid: 'deadtree', accent: 'puddle', rock: '#5c5c4a' },
  desert: { base: '#d9bb84', alt: '#cfb079', noise: '#e6cb95', tall: '#c2a06a', tip: '#eddcae', path: '#bda072', pathAlt: '#ac9066', water: '#59b7c9', waterAlt: '#409ba8', solid: 'cactus', accent: 'dune', rock: '#b09a76' },
  crystal: { base: '#3b3552', alt: '#342f4a', noise: '#463f61', tall: '#5b4c86', tip: '#c39bf0', path: '#5b5474', pathAlt: '#4f4867', water: '#6fd7e8', waterAlt: '#4fb8cc', solid: 'crystal', accent: 'shard', rock: '#5a5470' },
  ruins: { base: '#6e6a5e', alt: '#656155', noise: '#7a7568', tall: '#5a564b', tip: '#9a9484', path: '#89836f', pathAlt: '#79735f', water: '#4a7d80', waterAlt: '#3a6669', solid: 'pillar', accent: 'rubble', rock: '#7c7668' },
  tower: { base: '#7fa8d6', alt: '#749cc9', noise: '#96bdE6', tall: '#a9c9ea', tip: '#eaf4ff', path: '#c7d9ec', pathAlt: '#b2c6dd', water: '#a8d8f0', waterAlt: '#8bc4e4', solid: 'cloud', accent: 'star', rock: '#9db4cc' },
  city: { base: '#8f9a90', alt: '#859186', noise: '#9ea89e', tall: '#6f7d6f', tip: '#b6c2b6', path: '#b9a58c', pathAlt: '#a89478', water: '#5aa8d0', waterAlt: '#4490b8', solid: 'building', accent: 'flower', rock: '#7d857d' },
  interior: { base: '#9c8a72', alt: '#94826b', noise: '#a9977e', tall: '#7f6e58', tip: '#cbbb9f', path: '#c4a98a', pathAlt: '#b39a7d', water: '#6fc7e8', waterAlt: '#54afd2', solid: 'wall', accent: 'rug', rock: '#867761' },
};

function noise(g, colors, seed, density = 0.18) {
  let h = seed;
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      if ((h % 1000) / 1000 < density) g.set(x, y, colors[(h >> 7) % colors.length]);
    }
  }
}

function tree(g, b, seed) {
  g.ellipse(7.5, 5.5, 6, 4.5, [shade(b.base, -0.35), mix('#2f6b3c', b.base, 0.4), '#79b96a']);
  g.ellipse(11, 9, 4, 3.5, [shade(b.base, -0.3), '#3d7c46', '#6aa95c']);
  g.rect(6, 10, 3, 6, '#5b4630');
  g.rect(6, 10, 1, 6, '#7a6044');
  g.set(4, 13, '#4a3a26'); g.set(9, 12, '#4a3a26');
}

function pine(g, b) {
  g.ellipse(8, 12, 6, 2, [b.base]);
  tri(g, 8, 1, 6, 6, '#2f5d4a');
  tri(g, 8, 5, 7, 6, '#37694f');
  tri(g, 8, 9, 8, 5, '#3f7757');
  for (let i = 0; i < 4; i++) g.set(8 + (i % 2), 8 + i * 2, '#e8f6ff');
  g.rect(7, 13, 2, 3, '#5b4630');
}

function tri(g, x, y, w, h, color) {
  for (let j = 0; j < h; j++) {
    const width = Math.max(1, Math.round(w * (1 - j / h)));
    for (let i = 0; i < width; i++) g.set(x - Math.floor(width / 2) + i, y + j, color);
  }
}

function rock(g, b) {
  g.ellipse(8, 10, 6, 5, [shade(b.rock, -0.35), b.rock, shade(b.rock, 0.25)]);
  g.ellipse(6, 8, 2, 1.2, [shade(b.rock, 0.4)]);
  if (b.water === '#e2571f') { g.set(6, 11, '#ff9a3c'); g.set(9, 12, '#ff7a2f'); }
}

function crystal(g, b) {
  tri(g, 6, 3, 4, 11, '#a487d8');
  tri(g, 11, 5, 3, 9, '#7f63b8');
  tri(g, 8, 7, 3, 7, '#cbb0f5');
  g.rect(2, 12, 12, 4, shade(b.base, -0.2));
  g.set(6, 6, '#f0e2ff'); g.set(11, 8, '#e2ccff');
}

function deadtree(g, b) {
  g.rect(7, 5, 2, 11, '#4a4034');
  g.rect(3, 7, 5, 1, '#4a4034');
  g.rect(8, 4, 5, 1, '#4a4034');
  g.rect(2, 6, 1, 3, '#4a4034');
  g.rect(12, 3, 1, 3, '#4a4034');
  g.set(7, 5, '#5c5040');
}

function cactus(g, b) {
  g.rect(7, 4, 3, 11, '#4f8d52');
  g.rect(7, 4, 1, 11, '#63a866');
  g.rect(3, 7, 4, 2, '#4f8d52');
  g.rect(3, 5, 1, 4, '#4f8d52');
  g.rect(11, 9, 3, 2, '#4f8d52');
  g.rect(13, 7, 1, 4, '#4f8d52');
  g.set(9, 6, '#e8e0a0');
}

function container(g, b) {
  g.rect(1, 4, 14, 10, '#a8552f');
  g.rect(1, 4, 14, 1, '#c56b40');
  for (let i = 0; i < 14; i += 3) g.rect(1 + i, 6, 1, 7, '#8e4425');
  g.rect(1, 12, 14, 2, '#5e5b55');
}

function pillar(g, b) {
  g.rect(4, 3, 8, 12, '#a49c88');
  g.rect(4, 3, 8, 2, '#c0b8a2');
  g.rect(4, 12, 8, 3, '#8a8472');
  g.rect(6, 5, 1, 8, '#b8b09a');
  g.rect(10, 6, 1, 7, '#98927e');
}

function cloud(g, b) {
  g.ellipse(6, 9, 5, 3, ['#dfeeff', '#ffffff']);
  g.ellipse(11, 8, 4, 3, ['#dfeeff', '#ffffff']);
  g.ellipse(8, 12, 6, 2, ['#cfe3f7']);
}

function building(g, b) {
  g.rect(1, 4, 14, 12, '#c8b9a4');
  g.rect(1, 4, 14, 1, '#e0d2bd');
  g.rect(1, 2, 14, 2, '#8a4a3a');
  g.rect(3, 7, 3, 4, '#5c7a94');
  g.rect(9, 7, 3, 4, '#5c7a94');
  g.rect(6, 12, 4, 4, '#7a5a42');
}

function wall(g, b) {
  g.rect(0, 0, 16, 16, '#7c6b57');
  g.rect(0, 0, 16, 2, '#9c8a72');
  g.rect(0, 7, 16, 1, '#63544a');
  g.rect(0, 13, 16, 1, '#63544a');
  g.rect(4, 8, 8, 4, '#d9c9a4');
  g.rect(5, 9, 6, 2, '#8fae7a');
  g.rect(3, 2, 2, 3, '#b9a88c');
  g.rect(11, 2, 2, 3, '#b9a88c');
  g.rect(0, 14, 16, 2, '#54483d');
}

const SOLID_PAINTERS = { tree, pine, rock, crystal, deadtree, cactus, container, pillar, cloud, building, wall };

function accent(g, b, seed) {
  const style = b.accent;
  let h = seed;
  const rnd = () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) / 4294967296);
  if (style === 'flower') {
    for (let i = 0; i < 3; i++) {
      const x = 2 + Math.floor(rnd() * 12);
      const y = 3 + Math.floor(rnd() * 11);
      g.set(x, y, '#f6e7a0'); g.set(x, y + 1, '#e2d27a');
    }
  } else if (style === 'mushroom') {
    g.ellipse(6, 9, 2, 1.4, ['#c05a4a', '#e07a63']);
    g.rect(6, 10, 1, 2, '#e8dcc0');
    g.ellipse(11, 12, 2, 1.4, ['#c05a4a', '#e07a63']);
  } else if (style === 'ice') {
    g.rect(3, 10, 4, 3, '#c8eef8'); g.set(3, 10, '#ffffff');
  } else if (style === 'ember') {
    g.set(5, 9, '#ffb347'); g.set(9, 12, '#ff7a2f'); g.set(7, 6, '#ffd166');
  } else if (style === 'bolt') {
    g.rect(7, 6, 2, 3, '#f5d547'); g.rect(5, 9, 2, 3, '#f5d547');
  } else if (style === 'puddle') {
    g.ellipse(6, 11, 4, 2, ['#3e5632', '#5c7a46']);
    g.ellipse(12, 5, 3, 2, ['#3e5632', '#5c7a46']);
  } else if (style === 'dune') {
    g.ellipse(5, 10, 5, 2, [mix(b.base, '#b08d54', 0.5)]);
    g.ellipse(11, 5, 4, 2, [mix(b.base, '#b08d54', 0.5)]);
  } else if (style === 'shard') {
    tri(g, 5, 8, 3, 5, '#c39bf0'); tri(g, 11, 6, 2, 4, '#a07ad0');
  } else if (style === 'rubble') {
    g.rect(3, 10, 3, 2, '#8e887a'); g.rect(9, 7, 2, 2, '#8e887a');
  } else if (style === 'rug') {
    g.rect(2, 3, 12, 10, mix(b.base, '#c46a5a', 0.55));
    g.rect(3, 4, 10, 8, mix(b.base, '#e2a48c', 0.5));
    g.rect(5, 6, 6, 4, mix(b.base, '#f0d6b0', 0.45));
  } else if (style === 'star') {
    g.set(4, 4, '#ffffff'); g.set(11, 9, '#ffffff'); g.set(7, 12, '#eaf4ff');
  }
}

export function drawTile(biomeKey, kind) {
  const b = BIOMES[biomeKey] || BIOMES.meadow;
  const g = new PixelGrid(TILE_SIZE);
  const seed = hashString(`${biomeKey}:${kind}`);
  g.rect(0, 0, TILE_SIZE, TILE_SIZE, b.base);
  if (kind === 'grass' || kind === 'accent' || kind === 'tall' || kind === 'path' || kind === 'solid') {
    noise(g, [b.alt, b.noise, shade(b.base, 0.08)], seed, kind === 'path' ? 0.1 : 0.2);
  }
  if (kind === 'tall') {
    for (let i = 0; i < 11; i++) {
      const x = 1 + ((seed >> (i * 3)) % 14);
      const h = 5 + ((seed >> (i * 2)) % 6);
      for (let j = 0; j < h; j++) g.set(x, 15 - j, j > h - 4 ? b.tip : b.tall);
      g.set(x - 1, 15 - Math.floor(h / 2), b.tall);
    }
    g.rect(0, 14, 16, 2, shade(b.tall, -0.25));
  } else if (kind === 'path') {
    noise(g, [b.pathAlt, shade(b.path, 0.1)], seed, 0.16);
    g.set(2, 3, b.pathAlt); g.set(11, 12, b.pathAlt);
  } else if (kind === 'solid') {
    (SOLID_PAINTERS[b.solid] || rock)(g, b, seed);
  } else if (kind === 'water') {
    g.rect(0, 0, 16, 16, b.water);
    for (let y = 2; y < 16; y += 4) {
      for (let x = (y % 8); x < 16; x += 6) {
        g.rect(x, y, 3, 1, mix(b.water, '#ffffff', 0.35));
      }
    }
    g.rect(0, 15, 16, 1, b.waterAlt);
  } else if (kind === 'accent') {
    accent(g, b, seed);
  }
  return g;
}

/** Create/return the Phaser texture key for a biome tile. */
export function ensureTileTexture(scene, biomeKey, kind) {
  const key = `tile:${biomeKey}:${kind}`;
  if (scene.textures.exists(key)) return key;
  const canvas = drawTile(biomeKey, kind).toCanvas(1);
  scene.textures.addCanvas(key, canvas);
  return key;
}

export const TILE_TEXTURE_SCALE = 2; // 16px tile drawn at 32px texture
