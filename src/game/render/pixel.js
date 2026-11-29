/**
 * Tiny pixel-art raster helpers. Everything is drawn on a logical grid and then
 * scaled with nearest-neighbour sampling so the game stays crisp at any size.
 */

/* ------------------------------------------------------------------ colours */

export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const value = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export const rgbToHex = (r, g, b) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

export function shade(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  if (amount >= 0) {
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  }
  const k = 1 + amount;
  return rgbToHex(r * k, g * k, b * k);
}

export function mix(a, b, t) {
  const c1 = hexToRgb(a);
  const c2 = hexToRgb(b);
  return rgbToHex(c1.r + (c2.r - c1.r) * t, c1.g + (c2.g - c1.g) * t, c1.b + (c2.b - c1.b) * t);
}

/** Small deterministic hash so a species always looks the same. */
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/* -------------------------------------------------------------------- grid */

export class PixelGrid {
  constructor(size = 32) {
    this.size = size;
    this.cells = new Map();
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  set(x, y, color) {
    if (!color || !this.inside(x, y)) return;
    this.cells.set(y * this.size + x, color);
  }

  get(x, y) {
    if (!this.inside(x, y)) return null;
    return this.cells.get(y * this.size + x) || null;
  }

  has(x, y) {
    return Boolean(this.get(x, y));
  }

  rect(x, y, w, h, color) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }

  /** Filled ellipse with a simple 3-tone light ramp for depth. */
  ellipse(cx, cy, rx, ry, ramp, opts = {}) {
    const { skip = null, dither = false } = opts;
    const colors = Array.isArray(ramp) ? ramp : [ramp];
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d > 1) continue;
        if (skip && skip(x, y)) continue;
        let color = colors[0];
        if (colors.length > 1) {
          const light = nx * -0.55 + ny * -0.85;
          if (light > 0.45) color = colors[colors.length - 1];
          else if (light < -0.35) color = colors[0];
          else color = colors[Math.floor(colors.length / 2)] || colors[0];
          if (dither && (x + y) % 2 === 0 && colors.length > 2 && color === colors[Math.floor(colors.length / 2)]) {
            color = colors[colors.length - 1];
          }
        }
        this.set(x, y, color);
      }
    }
  }

  /** Mirror the left half onto the right half for clean symmetry. */
  mirrorX() {
    const mid = this.size / 2;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < Math.floor(mid); x++) {
        const color = this.get(x, y);
        const mirror = this.size - 1 - x;
        if (color) this.set(mirror, y, color);
        else this.cells.delete(y * this.size + mirror);
      }
    }
  }

  /** Add a 1px outline around every filled cluster. */
  outline(color) {
    const additions = [];
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (this.has(x, y)) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (this.has(x + dx, y + dy)) { additions.push([x, y]); break; }
        }
      }
    }
    for (const [x, y] of additions) this.set(x, y, color);
  }

  /** Recolour existing pixels of one colour (used for markings). */
  recolor(from, to) {
    for (const [key, color] of this.cells) {
      if (color === from) this.cells.set(key, to);
    }
  }

  /** Sprinkle a pattern over existing pixels that match a colour. */
  pattern(from, to, step = 3, offset = 0) {
    for (const [key, color] of this.cells) {
      if (color !== from) continue;
      const x = key % this.size;
      const y = Math.floor(key / this.size);
      if ((x + y + offset) % step === 0) this.cells.set(key, to);
    }
  }

  drawTo(ctx, scale, offsetX = 0, offsetY = 0) {
    for (const [key, color] of this.cells) {
      const x = key % this.size;
      const y = Math.floor(key / this.size);
      ctx.fillStyle = color;
      ctx.fillRect(offsetX + x * scale, offsetY + y * scale, scale, scale);
    }
  }

  toCanvas(scale = 4) {
    const canvas = document.createElement('canvas');
    canvas.width = this.size * scale;
    canvas.height = this.size * scale;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    this.drawTo(ctx, scale);
    return canvas;
  }
}
