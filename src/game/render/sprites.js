/**
 * Procedural pixel-art generation.
 *
 * Every Bitbeast is composed from a body archetype, a type-derived palette and
 * its own trait list, with a per-species hash for variation. That gives each
 * species a distinct silhouette without shipping hundreds of hand-drawn PNGs,
 * and no two entries are recolours of the same shape.
 */
import { PixelGrid, shade, mix, hashString } from './pixel.js';
import { TYPE_META } from '../data/types.js';
import { getSpecies } from '../data/species.js';
import { appearancePalette } from '../data/appearance.js';

const INK = '#171320';

export function paletteFor(species) {
  const h = hashString(species.id);
  const primary = TYPE_META[species.types[0]]?.color || '#8fa3b8';
  const secondary = species.types[1] ? TYPE_META[species.types[1]].color : primary;
  const warm = (h % 7) / 70; // small deterministic hue/value nudge
  const body = mix(primary, '#2b2338', 0.34 + warm);
  return {
    outline: shade(mix(primary, INK, 0.78), -0.15),
    shadow: shade(body, -0.42),
    dark: shade(body, -0.22),
    body,
    light: mix(body, '#ffffff', 0.28),
    bright: mix(primary, '#ffffff', 0.18),
    accent: primary,
    accent2: secondary,
    belly: mix(primary, '#f1e2c2', 0.66),
    eye: INK,
    eyeWhite: '#f8f3e2',
    horn: mix('#e8dcc0', primary, 0.25),
    glow: shade(primary, 0.45),
  };
}

/* ------------------------------------------------------------------ helpers */

function tri(g, x, y, w, h, color, dir = 1) {
  for (let j = 0; j < h; j++) {
    const width = Math.max(1, Math.round(w * (1 - j / h)));
    for (let i = 0; i < width; i++) g.set(dir > 0 ? x + i : x - i, y + j, color);
  }
}

function eye(g, x, y, pal, size = 2) {
  g.rect(x, y, size, size, pal.eyeWhite);
  g.set(x + (size > 1 ? 1 : 0), y, pal.eye);
  g.set(x + (size > 1 ? 1 : 0), y + Math.min(1, size - 1), pal.eye);
}

function drawEyes(g, pal, cx, y, spacing = 4, size = 2) {
  eye(g, cx - spacing, y, pal, size);
  eye(g, cx + spacing - (size - 1), y, pal, size);
}

function shadowBase(g, pal, x = 16, y = 29, rx = 9, ry = 2) {
  g.ellipse(x, y, rx, ry, [pal.shadow]);
}

/* -------------------------------------------------------------- archetypes */

const ARCHETYPES = {
  quad(g, pal, seed) {
    const earType = seed % 3;
    g.ellipse(25, 18, 4, 3, [pal.dark, pal.body]);
    g.ellipse(30, 15, 2, 2, [pal.accent2]);
    shadowBase(g, pal);
    g.rect(9, 25, 3, 4, pal.dark); g.rect(13, 25, 3, 3, pal.dark);
    g.rect(19, 25, 3, 3, pal.dark); g.rect(23, 25, 3, 4, pal.dark);
    g.ellipse(16, 21, 10, 6, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 15, 5, 4, [pal.dark, pal.belly]);
    g.ellipse(16, 11, 8, 7, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 16, 4, 3, [pal.belly]);
    g.rect(14, 16, 5, 1, pal.outline);
    if (earType === 0) { tri(g, 9, 4, 4, 5, pal.dark, 1); tri(g, 23, 4, 4, 5, pal.dark, -1); }
    if (earType === 1) { g.rect(9, 2, 3, 5, pal.dark); g.rect(20, 2, 3, 5, pal.dark); }
    if (earType === 2) { g.ellipse(9, 6, 2, 3, [pal.dark]); g.ellipse(22, 6, 2, 3, [pal.dark]); }
    drawEyes(g, pal, 16, 9, 4);
    return { headY: 7, headX: 16 };
  },

  biped(g, pal) {
    shadowBase(g, pal, 16, 29, 7, 2);
    g.rect(11, 26, 4, 4, pal.dark);
    g.rect(18, 26, 4, 4, pal.dark);
    g.ellipse(16, 20, 7, 8, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 20, 4, 5, [pal.belly]);
    g.rect(7, 16, 3, 8, pal.dark);
    g.rect(23, 16, 3, 8, pal.dark);
    g.ellipse(16, 9, 7, 6, [pal.dark, pal.body, pal.light]);
    g.rect(13, 12, 7, 3, pal.belly);
    g.rect(14, 13, 5, 1, pal.outline);
    drawEyes(g, pal, 16, 7, 3);
    return { headY: 5, headX: 16 };
  },

  serpent(g, pal) {
    for (let i = 0; i < 9; i++) {
      const x = 8 + i * 1.7 + Math.sin(i * 0.9) * 2.2;
      const y = 27 - i * 2.1;
      const r = 5.2 - i * 0.32;
      g.ellipse(x, y, r, r * 0.9, [pal.dark, pal.body, pal.light]);
    }
    g.ellipse(23, 8, 6, 5, [pal.dark, pal.body, pal.light]);
    g.ellipse(25, 10, 3, 2, [pal.belly]);
    drawEyes(g, pal, 22, 6, 3);
    return { headY: 4, headX: 23 };
  },

  flyer(g, pal) {
    const wing = pal.accent2;
    for (let i = 0; i < 8; i++) {
      g.ellipse(17 + i * 1.2, 14 - i * 1.4, 2.4, 6 - i * 0.4, [pal.shadow, wing, shade(wing, 0.25)]);
      g.ellipse(15 - i * 1.2, 14 - i * 1.4, 2.4, 6 - i * 0.4, [pal.shadow, wing, shade(wing, 0.25)]);
    }
    shadowBase(g, pal, 16, 29, 6, 2);
    g.ellipse(16, 18, 5, 7, [pal.dark, pal.body, pal.light]);
    g.ellipse(16, 20, 3, 4, [pal.belly]);
    g.rect(13, 24, 2, 3, pal.dark); g.rect(18, 24, 2, 3, pal.dark);
    g.ellipse(16, 9, 6, 5, [pal.dark, pal.body, pal.light]);
    g.rect(13, 11, 6, 2, pal.belly);
    drawEyes(g, pal, 16, 8, 3);
    return { headY: 5, headX: 16 };
  },

  blob(g, pal) {
    shadowBase(g, pal, 16, 29, 10, 2);
    g.ellipse(16, 21, 11, 8, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 22, 7, 5, [pal.belly]);
    g.ellipse(9, 27, 2, 2, [pal.dark]);
    g.ellipse(23, 27, 2, 2, [pal.dark]);
    g.ellipse(16, 15, 7, 6, [pal.dark, pal.body, pal.light]);
    g.rect(13, 17, 6, 2, pal.belly);
    g.rect(14, 18, 4, 1, pal.outline);
    drawEyes(g, pal, 16, 12, 4);
    return { headY: 10, headX: 16 };
  },

  insect(g, pal) {
    g.ellipse(16, 24, 6, 5, [pal.dark, pal.body, pal.light]);
    g.ellipse(16, 18, 7, 5, [pal.dark, pal.body, pal.light]);
    g.ellipse(16, 12, 6, 5, [pal.dark, pal.body, pal.light]);
    for (let i = 0; i < 3; i++) {
      g.rect(8 + i, 20 + i * 2, 3, 1, pal.dark);
      g.rect(21 + i, 20 + i * 2, 3, 1, pal.dark);
    }
    g.rect(12, 2, 1, 5, pal.dark); g.rect(19, 2, 1, 5, pal.dark);
    g.ellipse(12, 1, 1, 1, [pal.accent2]); g.ellipse(19, 1, 1, 1, [pal.accent2]);
    drawEyes(g, pal, 16, 10, 3, 2);
    return { headY: 7, headX: 16 };
  },

  golem(g, pal) {
    shadowBase(g, pal, 16, 29, 10, 2);
    g.rect(10, 26, 4, 4, pal.dark); g.rect(18, 26, 4, 4, pal.dark);
    g.rect(8, 13, 16, 13, pal.body);
    g.rect(8, 13, 16, 3, pal.light);
    g.rect(8, 23, 16, 3, pal.dark);
    g.rect(4, 15, 4, 9, pal.dark); g.rect(24, 15, 4, 9, pal.dark);
    g.rect(11, 6, 10, 8, pal.body);
    g.rect(11, 6, 10, 2, pal.light);
    g.rect(13, 11, 6, 2, pal.belly);
    g.rect(16, 16, 1, 7, pal.outline);
    drawEyes(g, pal, 16, 9, 3, 2);
    return { headY: 6, headX: 16 };
  },

  specter(g, pal) {
    for (let y = 16; y < 29; y++) {
      const t = (y - 16) / 13;
      const w = Math.max(2, Math.round(8 * (1 - t * 0.65)));
      for (let x = 16 - w; x <= 16 + w; x++) {
        if ((x + y) % 5 === 0 && t > 0.4) continue;
        g.set(x, y, y > 24 ? pal.shadow : pal.body);
      }
    }
    g.ellipse(16, 12, 8, 7, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 13, 4, 3, [pal.shadow]);
    drawEyes(g, pal, 16, 11, 3, 2);
    return { headY: 8, headX: 16 };
  },

  aquatic(g, pal) {
    shadowBase(g, pal, 16, 29, 9, 2);
    tri(g, 27, 20, 5, 5, pal.accent2, 1);
    g.ellipse(16, 21, 10, 6, [pal.dark, pal.body, pal.light], { dither: true });
    g.ellipse(16, 23, 6, 3, [pal.belly]);
    g.ellipse(16, 13, 7, 6, [pal.dark, pal.body, pal.light]);
    g.rect(13, 15, 6, 2, pal.belly);
    g.ellipse(24, 14, 3, 4, [pal.accent2]);
    g.ellipse(8, 14, 3, 4, [pal.accent2]);
    drawEyes(g, pal, 16, 11, 3);
    return { headY: 8, headX: 16 };
  },

  crystal(g, pal) {
    shadowBase(g, pal, 16, 29, 8, 2);
    tri(g, 16, 3, 6, 10, pal.bright, 1);
    tri(g, 16, 7, 10, 9, pal.body, -1);
    g.rect(9, 15, 14, 9, pal.body);
    g.rect(9, 15, 14, 2, pal.light);
    g.rect(9, 22, 14, 2, pal.dark);
    tri(g, 6, 12, 4, 8, pal.accent2, 1);
    tri(g, 26, 12, 4, 8, pal.accent2, -1);
    g.rect(11, 24, 3, 4, pal.dark); g.rect(18, 24, 3, 4, pal.dark);
    g.rect(12, 17, 8, 3, pal.belly);
    drawEyes(g, pal, 16, 16, 3, 2);
    return { headY: 12, headX: 16 };
  },
};

/* ------------------------------------------------------------------- traits */

const TRAIT_PAINTERS = {
  horns(g, pal, head) {
    tri(g, head.headX - 6, head.headY - 2, 3, 5, pal.horn, 1);
    tri(g, head.headX + 6, head.headY - 2, 3, 5, pal.horn, -1);
  },
  antlers(g, pal, head) {
    for (const dir of [-1, 1]) {
      const x = head.headX + dir * 5;
      for (let i = 0; i < 5; i++) g.set(x + dir * i, head.headY - 3 - i, pal.horn);
      for (let i = 0; i < 3; i++) g.set(x + dir * (i + 2), head.headY - 4 - i * 2, pal.horn);
    }
  },
  crown(g, pal, head) {
    for (let i = -1; i <= 1; i++) tri(g, head.headX + i * 3 - 1, head.headY - 6, 2, 4, pal.glow, 1);
    g.rect(head.headX - 4, head.headY - 2, 9, 1, pal.glow);
  },
  crest(g, pal, head) {
    tri(g, head.headX, head.headY - 5, 3, 4, pal.accent2, 1);
    g.rect(head.headX - 3, head.headY - 2, 7, 1, pal.accent2);
  },
  ears(g, pal, head) {
    g.rect(head.headX - 6, head.headY - 2, 3, 4, pal.dark);
    g.rect(head.headX + 4, head.headY - 2, 3, 4, pal.dark);
    g.rect(head.headX - 6, head.headY - 1, 2, 2, pal.belly);
    g.rect(head.headX + 5, head.headY - 1, 2, 2, pal.belly);
  },
  bolt_ears(g, pal, head) {
    for (const dir of [-1, 1]) {
      const x = head.headX + dir * 5;
      g.rect(x, head.headY - 4, 1, 3, pal.accent2);
      g.rect(x + dir, head.headY - 6, 1, 3, pal.accent2);
    }
  },
  fangs(g, pal, head) {
    g.set(head.headX - 2, head.headY + 5, pal.eyeWhite);
    g.set(head.headX + 2, head.headY + 5, pal.eyeWhite);
  },
  mane(g, pal, head) {
    for (let i = 0; i < 7; i++) {
      g.ellipse(head.headX - 7 + i * 2.2, head.headY + 3 + Math.sin(i) * 2, 3, 4, [pal.accent]);
    }
  },
  mushroomcaps(g, pal, head) {
    for (const [x, y, r] of [[head.headX - 4, head.headY - 4, 3], [head.headX + 4, head.headY - 5, 3], [head.headX, head.headY - 7, 4]]) {
      g.ellipse(x, y, r, r * 0.7, [shade(pal.accent2, -0.2), pal.accent2]);
      g.rect(x - 1, y, 2, 3, pal.belly);
    }
  },
  sprout(g, pal, head) {
    g.rect(head.headX, head.headY - 5, 1, 3, '#4d8a3f');
    g.ellipse(head.headX - 2, head.headY - 6, 2, 1, ['#4d8a3f', '#7cc25c']);
    g.ellipse(head.headX + 2, head.headY - 7, 2, 1, ['#4d8a3f', '#7cc25c']);
  },
  shards(g, pal) {
    for (const [x, y, h] of [[8, 12, 6], [23, 11, 7], [13, 6, 5], [19, 5, 4]]) {
      tri(g, x, y, 3, h, pal.bright, 1);
    }
  },
  spikes(g, pal) {
    for (let i = 0; i < 4; i++) tri(g, 9 + i * 4, 15 + (i % 2), 2, 3, pal.horn, 1);
  },
  armor(g, pal) {
    g.rect(10, 18, 12, 1, pal.light);
    g.rect(10, 21, 12, 1, pal.dark);
    g.rect(15, 14, 2, 8, pal.dark);
  },
  armorOre(g, pal) {
    g.ellipse(12, 20, 3, 2, [pal.accent2]);
    g.ellipse(20, 18, 3, 2, [pal.accent2]);
    g.ellipse(16, 23, 2, 2, [pal.shade || pal.shadow]);
  },
  lava_cracks(g, pal) {
    for (let i = 0; i < 6; i++) g.set(10 + ((i * 5) % 12), 17 + ((i * 3) % 7), '#ff9a3c');
    for (let i = 0; i < 4; i++) g.set(9 + i * 3, 22 - (i % 2), '#ffd166');
  },
  circuits(g, pal) {
    for (let i = 0; i < 5; i++) g.set(10 + i * 2, 19 + (i % 2), '#7cf0e0');
    g.set(15, 17, '#7cf0e0'); g.set(19, 21, '#7cf0e0');
  },
  runes(g, pal) {
    for (const [x, y] of [[11, 17], [14, 19], [18, 17], [21, 20], [16, 22]]) g.set(x, y, '#9ad7ff');
  },
  gear(g, pal) {
    g.ellipse(16, 20, 4, 4, [pal.dark, pal.accent2]);
    g.rect(16, 15, 1, 2, pal.accent2);
    g.rect(16, 23, 1, 2, pal.accent2);
    g.rect(11, 20, 2, 1, pal.accent2);
    g.rect(20, 20, 2, 1, pal.accent2);
  },
  plating(g, pal) {
    for (let y = 15; y < 24; y += 3) g.rect(9, y, 13, 1, mix(pal.light, '#c9d6e2', 0.4));
  },
  drips(g, pal) {
    for (let i = 0; i < 5; i++) g.rect(7 + i * 4, 28 + (i % 2), 2, 1, pal.shade || pal.dark);
  },
  belly(g, pal) {
    g.ellipse(16, 22, 5, 4, [pal.belly]);
  },
  wings(g, pal) {
    for (let i = 0; i < 5; i++) {
      g.ellipse(7 - i * 0.6, 16 - i * 1.6, 3.5, 7 - i * 0.7, [pal.shadow, pal.accent2, shade(pal.accent2, 0.3)]);
      g.ellipse(25 + i * 0.6, 16 - i * 1.6, 3.5, 7 - i * 0.7, [pal.shadow, pal.accent2, shade(pal.accent2, 0.3)]);
    }
  },
  moth_wings(g, pal) {
    for (const dir of [-1, 1]) {
      g.ellipse(16 + dir * 9, 13, 6, 7, [pal.shadow, pal.accent, pal.bright]);
      g.ellipse(16 + dir * 11, 20, 4, 4, [pal.shadow, pal.accent2]);
      g.ellipse(16 + dir * 9, 12, 2, 2, [pal.eyeWhite]);
    }
  },
  metal_wings(g, pal) {
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 4; i++) g.rect(16 + dir * (6 + i * 2), 12 + i * 2, 2, 6, mix(pal.accent2, '#dfe9f5', 0.4));
    }
  },
  antennae(g, pal, head) {
    for (const dir of [-1, 1]) {
      g.set(head.headX + dir * 4, head.headY - 4, pal.dark);
      g.set(head.headX + dir * 5, head.headY - 6, pal.accent2);
    }
  },
  tail_fire(g, pal) {
    g.ellipse(27, 14, 3, 4, ['#ff7a2f', '#ffb347']);
    g.ellipse(28, 9, 2, 3, ['#ffd166', '#fff3c4']);
  },
  tail_tuft(g, pal) {
    g.ellipse(27, 22, 3, 3, [pal.dark, pal.accent2]);
  },
  tail_fin(g, pal) {
    tri(g, 26, 20, 5, 5, pal.accent2, 1);
  },
  tail_wire(g, pal) {
    g.rect(26, 20, 1, 5, pal.accent2);
    g.set(27, 24, pal.glow);
  },
  shadow_tail(g, pal) {
    for (let i = 0; i < 5; i++) g.ellipse(25 + i, 20 - i, 2.4, 2.4, [pal.shadow]);
  },
  wisp_tail(g, pal) {
    for (let i = 0; i < 6; i++) g.set(16 + Math.sin(i) * 3, 26 + i, mix(pal.accent2, INK, i / 8));
  },
  ribbons(g, pal) {
    for (let i = 0; i < 8; i++) g.set(20 + i, 18 - Math.round(Math.sin(i * 0.7) * 3), pal.accent2);
  },
  float(g) {
    // Art is drawn a little higher; the scene adds the hover shadow.
  },
  aura(g, pal) {
    for (let a = 0; a < 12; a++) {
      const x = Math.round(16 + Math.cos((a / 12) * Math.PI * 2) * 13);
      const y = Math.round(17 + Math.sin((a / 12) * Math.PI * 2) * 11);
      if (!g.has(x, y)) g.set(x, y, pal.glow);
    }
  },
  glow(g, pal) {
    for (const [x, y] of [[11, 8], [21, 8], [16, 4], [8, 16], [24, 16]]) {
      if (!g.has(x, y)) g.set(x, y, pal.bright);
    }
  },
  embers(g, pal) {
    for (let i = 0; i < 6; i++) {
      const x = 6 + ((i * 7) % 22);
      const y = 4 + ((i * 5) % 10);
      if (!g.has(x, y)) g.set(x, y, '#ffb347');
    }
  },
  snow(g, pal) {
    for (let i = 0; i < 7; i++) {
      const x = 4 + ((i * 9) % 25);
      const y = 2 + ((i * 6) % 12);
      if (!g.has(x, y)) g.set(x, y, '#eaf7ff');
    }
  },
  sand(g, pal) {
    for (let i = 0; i < 8; i++) {
      const x = 4 + ((i * 11) % 25);
      const y = 6 + ((i * 7) % 14);
      if (!g.has(x, y)) g.set(x, y, '#e2c48a');
    }
  },
  eye_ring(g, pal) {
    for (let a = 0; a < 8; a++) {
      const x = Math.round(16 + Math.cos((a / 8) * Math.PI * 2) * 9);
      const y = Math.round(19 + Math.sin((a / 8) * Math.PI * 2) * 6);
      g.set(x, y, pal.glow);
    }
    g.set(16, 19, pal.accent);
  },
  hood(g, pal, head) {
    for (let y = head.headY - 4; y < head.headY + 6; y++) {
      const w = 8 - Math.abs(y - head.headY - 1) * 0.5;
      for (let x = Math.round(head.headX - w); x <= Math.round(head.headX + w); x++) {
        if (y < head.headY + 2) g.set(x, y, pal.dark);
      }
    }
  },
  eyes_many(g, pal, head) {
    for (const [x, y] of [[-5, 1], [-3, -2], [4, 1], [6, -1]]) {
      g.set(head.headX + x, head.headY + y, pal.eye);
      g.set(head.headX + x + 1, head.headY + y, pal.eyeWhite);
    }
  },
  scarf(g, pal, head) {
    g.rect(head.headX - 6, head.headY + 6, 12, 2, pal.accent2);
    g.rect(head.headX + 4, head.headY + 7, 4, 2, pal.accent2);
  },
  steam(g, pal) {
    for (let i = 0; i < 5; i++) {
      g.ellipse(22 + (i % 2) * 2, 12 - i * 2, 2, 1, [mix(pal.belly, '#ffffff', 0.5)]);
    }
  },
  thruster(g, pal) {
    g.ellipse(16, 29, 4, 2, ['#7cf0e0', '#d9fffb']);
  },
  claws(g, pal) {
    g.set(7, 23, pal.horn);
    g.set(24, 23, pal.horn);
  },
};

/* ------------------------------------------------------------------ assembly */

export function drawCreature(species) {
  const g = new PixelGrid(32);
  const pal = paletteFor(species);
  const seed = hashString(species.id);
  const draw = ARCHETYPES[species.body] || ARCHETYPES.quad;
  const head = draw(g, pal, seed) || { headX: 16, headY: 8 };

  const traits = species.traits || [];
  for (const trait of traits) TRAIT_PAINTERS[trait]?.(g, pal, head);

  // Rarity flourishes.
  const tier = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5, mythic: 6, divine: 7, ultimate: 8 }[species.rarity] || 1;
  if (tier >= 5) TRAIT_PAINTERS.aura(g, pal);
  if (tier >= 4) {
    for (let i = 0; i < tier; i++) {
      const x = 3 + ((seed >> (i * 3)) % 26);
      const y = 2 + ((seed >> (i * 5)) % 8);
      if (!g.has(x, y)) g.set(x, y, '#fff6c9');
    }
  }

  // Deterministic markings for extra identity.
  if (seed % 3 === 0) g.pattern(pal.body, pal.accent, 4, seed % 4);
  if (seed % 5 === 0) g.recolor(pal.belly, mix(pal.belly, pal.accent2, 0.35));

  // Secondary type tinting on light pixels.
  if (species.types[1] && seed % 2 === 0) {
    g.recolor(pal.light, mix(pal.light, pal.accent2, 0.4));
  }

  g.outline(pal.outline);
  return g;
}

/** 32x32 logical creature art at the given pixel scale. */
export function creatureCanvas(speciesOrId, scale = 4) {
  const species = typeof speciesOrId === 'string' ? getSpecies(speciesOrId) : speciesOrId;
  if (!species) return null;
  return drawCreature(species).toCanvas(scale);
}

const dataUrlCache = new Map();
const canvasCache = new Map();

export function creatureDataUrl(speciesOrId, scale = 4) {
  const species = typeof speciesOrId === 'string' ? getSpecies(speciesOrId) : speciesOrId;
  if (!species) return '';
  const key = `${species.id}:${scale}`;
  if (!dataUrlCache.has(key)) {
    const canvas = creatureCanvas(species, scale);
    canvasCache.set(key, canvas);
    dataUrlCache.set(key, canvas.toDataURL());
  }
  return dataUrlCache.get(key);
}

export function creatureImage(speciesOrId, scale = 4, alt = '') {
  const species = typeof speciesOrId === 'string' ? getSpecies(speciesOrId) : speciesOrId;
  const img = document.createElement('img');
  img.src = creatureDataUrl(species, scale);
  img.alt = alt || `${species?.name || 'Bitbeast'} sprite`;
  img.className = 'pixel-img';
  img.draggable = false;
  return img;
}

/** Register a Phaser texture for a species (lazy, cached by key). */
export function ensureCreatureTexture(scene, species, scale = 3) {
  const key = `creature:${species.id}:${scale}`;
  if (scene.textures.exists(key)) return key;
  const canvas = creatureCanvas(species, scale);
  scene.textures.addCanvas(key, canvas);
  return key;
}

/* ------------------------------------------------------------- trainer art */

const PLAYER_PALETTES = {
  player: { skin: '#f0c9a2', hair: '#5a3b2e', shirt: '#e2564a', pants: '#2f5d9a', accent: '#ffd166' },
  villager: { skin: '#e8bd94', hair: '#3b2a22', shirt: '#8fb56a', pants: '#4a5b6b', accent: '#e8dcc0' },
  professor: { skin: '#f2d3b3', hair: '#d8d4cc', shirt: '#e9e4d6', pants: '#4b5566', accent: '#7bd0d8' },
  warden: { skin: '#e6bb92', hair: '#2f3b2f', shirt: '#4f7a4a', pants: '#33463a', accent: '#c9e07a' },
  healer: { skin: '#f4d6bb', hair: '#9a6a4a', shirt: '#f6f2e4', pants: '#c76b7e', accent: '#ff9fb2' },
  shop: { skin: '#e8c39d', hair: '#4a3326', shirt: '#d9a441', pants: '#4b3f33', accent: '#ffe9a3' },
  rival: { skin: '#eec7a2', hair: '#2b2b3d', shirt: '#5b5bb5', pants: '#2c2c3f', accent: '#c9c9f0' },
  trainer: { skin: '#e9c19b', hair: '#3a2a2a', shirt: '#b04a4a', pants: '#3a3f4a', accent: '#f0d060' },
  monk: { skin: '#e5c1a0', hair: '#c9c4b8', shirt: '#c7b58a', pants: '#6b5c45', accent: '#fff2c9' },
  engineer: { skin: '#e2b992', hair: '#38424f', shirt: '#5f8ea6', pants: '#39424e', accent: '#7cf0e0' },
  leader: { skin: '#e9bd96', hair: '#8a3620', shirt: '#c0392b', pants: '#3b2418', accent: '#ffb347' },
  hermit: { skin: '#cfa985', hair: '#6d6a5b', shirt: '#6a6b4a', pants: '#3f4432', accent: '#a9c47f' },
  golem: { skin: '#b8a88a', hair: '#8c7f6a', shirt: '#9b8f76', pants: '#6d6353', accent: '#9ad7ff' },
  wispen: { skin: '#cbb4e0', hair: '#7a5fa8', shirt: '#9b86c9', pants: '#5a4a7a', accent: '#e6d4ff' },
  wild: { skin: '#cccccc', hair: '#888888', shirt: '#aaaaaa', pants: '#777777', accent: '#ffffff' },
};

/**
 * 16x16 trainer sprite. `frame` alternates legs for the walk cycle.
 *
 * One shared body is used for NPCs and for the player, so custom parts
 * (skin, hair style, hair colour, shirt, pants, cap, shoes) recolour cleanly
 * and the creator preview matches the overworld exactly.
 */
export function drawTrainer(p, dir = 'down', frame = 0, style = {}) {
  const g = new PixelGrid(16);
  const ink = '#241c2a';
  const legOffset = frame % 2 === 0 ? 0 : 1;
  const hairStyle = style.hairStyle || 'short';
  const cap = style.cap || 'none';
  const capColor = style.capColor || p.accent;
  const shoeColor = style.shoes || ink;

  // Legs + shoes (feet sit on the bottom tile edge)
  g.rect(5, 12, 2, 3 - legOffset, p.pants);
  g.rect(9, 12, 2, 2 + legOffset, p.pants);
  g.rect(4, 15, 3, 1, shoeColor);
  g.rect(9, 15, 3, 1, shoeColor);
  if (shoeColor !== ink) g.rect(4, 14, 3, 1, shade(shoeColor, -0.3));
  // Body
  g.rect(4, 7, 8, 6, p.shirt);
  g.rect(4, 7, 8, 1, shade(p.shirt, 0.2));
  g.rect(4, 12, 8, 1, p.pants);
  // Arms
  g.rect(2, 8, 2, 4, p.shirt);
  g.rect(12, 8, 2, 4, p.shirt);
  g.rect(2, 11, 2, 1, p.skin);
  g.rect(12, 11, 2, 1, p.skin);
  // Head
  g.rect(4, 1, 8, 6, p.skin);
  // Hair base + style
  g.rect(4, 0, 8, 2, p.hair);
  g.rect(3, 1, 1, 3, p.hair);
  g.rect(12, 1, 1, 3, p.hair);
  if (hairStyle === 'long') {
    g.rect(3, 2, 1, 6, p.hair);
    g.rect(12, 2, 1, 6, p.hair);
    g.rect(4, 6, 2, 2, p.hair);
    g.rect(10, 6, 2, 2, p.hair);
  } else if (hairStyle === 'pigtails') {
    g.ellipse(2, 2, 2, 2, [p.hair, shade(p.hair, 0.12)]);
    g.ellipse(13, 2, 2, 2, [p.hair, shade(p.hair, 0.12)]);
    g.rect(4, 0, 8, 2, p.hair);
  } else if (hairStyle === 'spiky') {
    for (let i = 0; i < 4; i++) {
      g.set(4 + i * 2, 0, shade(p.hair, 0.18));
      g.set(5 + i * 2, 0, p.hair);
      g.set(4 + i * 2, 1, p.hair);
    }
  }
  // Cap / beanie / visor sits over the hair.
  if (cap === 'cap' || cap === 'beanie') {
    g.rect(3, 0, 10, 3, capColor);
    g.rect(3, 0, 10, 1, shade(capColor, 0.22));
  }
  if (cap === 'cap') g.rect(3, 3, 10, 1, shade(capColor, -0.28));
  if (cap === 'beanie') {
    g.rect(3, 3, 10, 1, '#f3ecdc');
    g.rect(7, -0, 2, 1, shade(capColor, 0.35));
  }
  if (cap === 'visor') {
    g.rect(3, 1, 10, 1, shade(capColor, -0.15));
    g.rect(3, 3, 10, 1, shade(capColor, -0.35));
  }

  // Face, per direction.
  if (dir === 'up') {
    g.rect(4, 1, 8, 5, p.hair);
    if (cap !== 'none') g.rect(3, 0, 10, 4, capColor);
    if (cap === 'beanie') g.rect(3, 4, 10, 1, '#f3ecdc');
  } else if (dir === 'left') {
    g.rect(3, 3, 2, 2, p.skin);
    g.set(4, 3, ink);
    g.rect(9, 3, 1, 2, ink);
  } else if (dir === 'right') {
    g.rect(11, 3, 2, 2, p.skin);
    g.set(11, 3, ink);
    g.rect(6, 3, 1, 2, ink);
  } else {
    g.rect(6, 3, 1, 2, ink);
    g.rect(9, 3, 1, 2, ink);
    g.set(5, 5, shade(p.skin, -0.15));
    g.rect(7, 5, 2, 1, shade(p.skin, -0.2));
  }
  // Scarf / accent
  g.rect(4, 7, 8, 1, p.accent);
  g.outline(ink);
  return g;
}

export function trainerCanvas(kind = 'player', dir = 'down', frame = 0) {
  return drawTrainer(PLAYER_PALETTES[kind] || PLAYER_PALETTES.player, dir, frame).toCanvas(1);
}

/** Player sprite built from the saved character-creator options. */
export function trainerCanvasFromAppearance(appearance, dir = 'down', frame = 0) {
  return drawTrainer(appearancePalette(appearance), dir, frame).toCanvas(1);
}

/** Data URL of the player sprite, used by the creator preview and profile card. */
export function appearanceDataUrl(appearance, scale = 4, dir = 'down') {
  return drawTrainer(appearancePalette(appearance), dir, 0).toCanvas(scale).toDataURL();
}

/** Capture-device icons, 16x16 logical. */
export function ballCanvas(icon = 'orb', scale = 3) {
  const g = new PixelGrid(16);
  const schemes = {
    orb: ['#2b3a67', '#4fd1e0', '#eaf6ff'],
    orb2: ['#1f4f6d', '#7be0ff', '#eaf6ff'],
    orb3: ['#3a2a5c', '#b08cff', '#f0e9ff'],
    orb4: ['#274a3c', '#8fe6b4', '#eafff2'],
    orb5: ['#4a3d0f', '#ffd94a', '#fffbe0'],
    orb6: ['#3a2450', '#d89bff', '#f7e9ff'],
    orb7: ['#1a1030', '#8a5cff', '#c9b3ff'],
    orb8: ['#123a4a', '#ffd166', '#ffffff'],
  };
  const [dark, mid, light] = schemes[icon] || schemes.orb;
  g.ellipse(8, 8, 7, 7, [dark, mid, light]);
  g.rect(2, 7, 13, 2, dark);
  g.ellipse(8, 8, 2, 2, [light, dark]);
  g.set(8, 8, light);
  g.set(6, 5, '#ffffff');
  g.outline('#0d0a16');
  return g.toCanvas(scale);
}

export { PLAYER_PALETTES };
