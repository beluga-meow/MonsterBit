/**
 * Pixel item icons for the bag, shop and battle UI.
 */
import { PixelGrid } from './pixel.js';
import { ballCanvas } from './sprites.js';

const INK = '#141020';

function potion(big, full) {
  const g = new PixelGrid(16);
  const w = big ? 8 : 6;
  const x = Math.round(8 - w / 2);
  const liquid = full ? '#7ee08a' : big ? '#f0a05a' : '#e06a6a';
  g.rect(x, 6, w, 8, '#d9e6ef');
  g.rect(x + 1, 7, w - 2, 6, liquid);
  g.rect(x, 6, w, 1, '#f4fbff');
  g.rect(7, 2, 2, 4, '#b9cdd9');
  g.rect(6, 1, 4, 2, '#8fa6b5');
  g.set(x + 2, 8, '#ffffff');
  g.outline(INK);
  return g.toCanvas(3);
}

function vial(color) {
  const g = new PixelGrid(16);
  g.rect(6, 3, 4, 9, '#d9e6ef');
  g.rect(7, 5, 2, 6, color);
  g.rect(6, 2, 4, 2, '#8fa6b5');
  g.outline(INK);
  return g.toCanvas(3);
}

function chip(color) {
  const g = new PixelGrid(16);
  g.rect(3, 4, 10, 8, '#2f3a4a');
  g.rect(4, 5, 8, 6, '#4a5a6e');
  g.rect(6, 7, 4, 2, color);
  for (let i = 0; i < 3; i++) { g.rect(3 + i * 3, 2, 1, 2, '#8fa6b5'); g.rect(3 + i * 3, 12, 1, 2, '#8fa6b5'); }
  g.outline(INK);
  return g.toCanvas(3);
}

export function itemIconCanvas(itemId, icon) {
  if (!icon && itemId) icon = itemId;
  if (typeof icon === 'string' && icon.startsWith('orb')) return ballCanvas(icon, 3);

  switch (icon) {
    case 'potion': return potion(false, false);
    case 'potion2': return potion(true, false);
    case 'potion3': return potion(true, true);
    case 'vial': return vial('#8fd08a');
    case 'seed': {
      const g = new PixelGrid(16);
      g.ellipse(8, 9, 4, 5, ['#4a7d3a', '#7cc25c', '#c8f0a0']);
      g.rect(7, 3, 2, 3, '#4a7d3a');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'chip': return chip('#7cf0e0');
    case 'dex': {
      const g = new PixelGrid(16);
      g.rect(2, 3, 12, 10, '#2b3a67');
      g.rect(3, 4, 10, 8, '#4fd1e0');
      g.rect(4, 6, 8, 1, '#eaf6ff');
      g.rect(4, 8, 6, 1, '#eaf6ff');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'key': {
      const g = new PixelGrid(16);
      g.rect(3, 6, 7, 2, '#e8c15a');
      g.rect(9, 4, 4, 6, '#e8c15a');
      g.rect(10, 6, 2, 2, '#8a7020');
      g.rect(3, 5, 2, 4, '#e8c15a');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'badge': {
      const g = new PixelGrid(16);
      g.ellipse(8, 8, 6, 6, ['#8a5a1a', '#e8c15a', '#fff0b0']);
      g.rect(8, 4, 1, 4, '#8a5a1a');
      g.rect(6, 8, 5, 1, '#8a5a1a');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'charm': {
      const g = new PixelGrid(16);
      g.ellipse(8, 8, 5, 5, ['#2f6b3c', '#5fc46a']);
      g.rect(7, 2, 2, 3, '#c9e07a');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'compass': {
      const g = new PixelGrid(16);
      g.ellipse(8, 8, 7, 7, ['#3a3a4a', '#8fa6b5', '#e2eef7']);
      g.rect(7, 4, 2, 5, '#e2564a');
      g.rect(7, 8, 2, 4, '#2b3a67');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'lantern': {
      const g = new PixelGrid(16);
      g.rect(5, 5, 6, 8, '#4a6a86');
      g.rect(6, 6, 4, 6, '#8fe3ef');
      g.rect(6, 3, 4, 2, '#8fa6b5');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'crest': {
      const g = new PixelGrid(16);
      g.rect(4, 3, 8, 10, '#e8c15a');
      g.rect(6, 5, 4, 6, '#4a5a8e');
      g.rect(7, 7, 2, 2, '#eaf6ff');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'scale': {
      const g = new PixelGrid(16);
      g.ellipse(8, 9, 5, 4, ['#b8651a', '#e8a04a', '#ffd9a0']);
      g.rect(3, 5, 2, 3, '#e8a04a');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'shard': {
      const g = new PixelGrid(16);
      for (let j = 0; j < 9; j++) {
        const w = Math.max(1, 5 - j);
        for (let i = 0; i < w; i++) g.set(8 - Math.floor(w / 2) + i, 3 + j, '#b8d8f0');
      }
      g.set(8, 4, '#ffffff');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'scrap': {
      const g = new PixelGrid(16);
      g.rect(3, 5, 10, 7, '#7a8894');
      g.rect(5, 7, 3, 3, '#3a4a58');
      g.rect(9, 8, 2, 2, '#f5d547');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'moss': {
      const g = new PixelGrid(16);
      g.ellipse(7, 9, 5, 4, ['#3f6a2a', '#6fa348', '#a8d070']);
      g.ellipse(11, 6, 3, 2, ['#3f6a2a', '#6fa348']);
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'dust': {
      const g = new PixelGrid(16);
      g.set(6, 5, '#ffe9a3'); g.set(10, 8, '#fff6c9'); g.set(7, 11, '#ffd166');
      g.set(4, 9, '#fff6c9'); g.set(12, 5, '#ffe9a3');
      g.ellipse(8, 8, 1, 1, ['#ffffff']);
      return g.toCanvas(3);
    }
    case 'mushroom': {
      const g = new PixelGrid(16);
      g.ellipse(8, 7, 5, 4, ['#a84a3a', '#e07a63']);
      g.rect(7, 9, 3, 5, '#e8dcc0');
      g.outline(INK);
      return g.toCanvas(3);
    }
    case 'gear': {
      const g = new PixelGrid(16);
      g.ellipse(8, 8, 5, 5, ['#5a6470', '#a8b6c6']);
      g.ellipse(8, 8, 2, 2, ['#2f3a44']);
      g.rect(7, 1, 2, 3, '#a8b6c6');
      g.rect(7, 12, 2, 3, '#a8b6c6');
      g.outline(INK);
      return g.toCanvas(3);
    }
    default: {
      // Element stones: faceted gem tinted by the icon suffix.
      const tint = {
        stone_fire: '#f2703a', stone_water: '#48a9e6', stone_grass: '#5fc46a',
        stone_storm: '#f5d547', stone_ice: '#8fe3ef', stone_crystal: '#c39bf0',
        stone_dark: '#8a7bb8', stone_metal: '#a8b6c6', stone_cosmic: '#f0a6ff',
      }[icon] || (typeof icon === 'string' && icon.startsWith('stone') ? '#c39bf0' : '#a8b6c6');
      const g = new PixelGrid(16);
      for (let j = 0; j < 10; j++) {
        const w = Math.max(1, Math.round(7 * (1 - Math.abs(j - 4) / 7)));
        for (let i = 0; i < w; i++) g.set(8 - Math.floor(w / 2) + i, 3 + j, j < 4 ? '#ffffff' : tint);
      }
      g.set(7, 6, '#ffffff');
      g.outline(INK);
      return g.toCanvas(3);
    }
  }
}

const cache = new Map();
export function itemIconDataUrl(itemId) {
  if (!cache.has(itemId)) {
    const canvas = itemIconCanvas(itemId, itemId);
    cache.set(itemId, canvas.toDataURL());
  }
  return cache.get(itemId);
}

const glyphByName = new Map();
export function itemIcon(itemId, item) {
  const key = item?.icon || itemId;
  if (!glyphByName.has(key)) {
    const img = document.createElement('img');
    img.src = itemIconDataUrl(key);
    img.alt = '';
    img.className = 'pixel-img item-icon';
    img.draggable = false;
    glyphByName.set(key, img);
  }
  return glyphByName.get(key).cloneNode();
}
