/**
 * Chiptune audio engine built on the Web Audio API — no audio files required.
 *
 * Music is a short sequenced loop per theme; sound effects are synthesised.
 * The context only starts after a user gesture, which keeps browser autoplay
 * rules happy.
 */

const NOTE_INDEX = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

function noteToFreq(note) {
  if (!note) return 0;
  const match = /^([A-G]#?)(-?\d)$/.exec(note);
  if (!match) return 0;
  const semitone = NOTE_INDEX[match[1]];
  const octave = Number(match[2]);
  const midi = (octave + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

const THEMES = {
  title: {
    bpm: 92, leadWave: 'square', bassWave: 'triangle',
    lead: [['A4', 0.5], ['C5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 0.5], ['G4', 1], [null, 0.5], ['E4', 0.5], ['G4', 0.5], ['A4', 0.5], ['C5', 0.5], ['B4', 0.5], ['G4', 0.5], ['A4', 1.5], [null, 0.5]],
    bass: [['A2', 1], ['A2', 1], ['F2', 1], ['F2', 1], ['C3', 1], ['C3', 1], ['E2', 1], ['E2', 1]],
  },
  town: {
    bpm: 112, leadWave: 'square', bassWave: 'triangle',
    lead: [['G4', 0.5], ['B4', 0.5], ['D5', 0.5], ['B4', 0.5], ['C5', 0.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5], ['A4', 0.5], ['C5', 0.5], ['E5', 0.5], ['G5', 0.5], ['F5', 1], [null, 0.5], ['D5', 0.5], ['B4', 0.5], ['G4', 0.5]],
    bass: [['G2', 1], ['E2', 1], ['C3', 1], ['D3', 1], ['G2', 1], ['E2', 1], ['A2', 1], ['D3', 1]],
  },
  field: {
    bpm: 124, leadWave: 'square', bassWave: 'triangle',
    lead: [['D5', 0.5], ['E5', 0.5], ['G5', 0.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5], ['G4', 1], ['A4', 0.5], ['B4', 0.5], ['D5', 0.5], ['E5', 0.5], ['G5', 1], [null, 0.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5]],
    bass: [['G2', 0.5], ['G2', 0.5], ['D3', 0.5], ['D3', 0.5], ['E3', 0.5], ['E3', 0.5], ['C3', 0.5], ['C3', 0.5], ['G2', 0.5], ['G2', 0.5], ['D3', 0.5], ['D3', 0.5], ['A2', 0.5], ['A2', 0.5], ['D3', 0.5], ['D3', 0.5]],
  },
  cave: {
    bpm: 78, leadWave: 'triangle', bassWave: 'sine',
    lead: [['A4', 1], [null, 0.5], ['C5', 0.5], ['B4', 1], [null, 0.5], ['G4', 0.5], ['E4', 1], [null, 1], ['D4', 1], [null, 0.5], ['F4', 0.5], ['E4', 2]],
    bass: [['A2', 2], ['F2', 2], ['C3', 2], ['E2', 2]],
  },
  tower: {
    bpm: 84, leadWave: 'sine', bassWave: 'triangle',
    lead: [['F5', 1], ['E5', 1], ['C5', 1.5], [null, 0.5], ['D5', 1], ['B4', 1], ['G4', 2], ['A4', 1], ['C5', 1], ['F5', 2]],
    bass: [['F2', 2], ['D3', 2], ['G2', 2], ['C3', 2]],
  },
  battle: {
    bpm: 148, leadWave: 'square', bassWave: 'sawtooth', drums: true,
    lead: [['E5', 0.25], ['E5', 0.25], ['G5', 0.25], ['E5', 0.25], ['D5', 0.5], ['B4', 0.5], ['C5', 0.25], ['C5', 0.25], ['E5', 0.25], ['C5', 0.25], ['B4', 0.5], ['G4', 0.5], ['A4', 0.25], ['A4', 0.25], ['C5', 0.25], ['A4', 0.25], ['G4', 0.5], ['E4', 0.5]],
    bass: [['E2', 0.5], ['E2', 0.5], ['E2', 0.5], ['E2', 0.5], ['C2', 0.5], ['C2', 0.5], ['D2', 0.5], ['D2', 0.5], ['A2', 0.5], ['A2', 0.5], ['E2', 0.5], ['E2', 0.5], ['B2', 0.5], ['B2', 0.5], ['E2', 0.5], ['E2', 0.5]],
  },
  victory: {
    bpm: 132, leadWave: 'square', bassWave: 'triangle',
    lead: [['C5', 0.5], ['E5', 0.5], ['G5', 0.5], ['C6', 1], ['G5', 0.5], ['C6', 1.5], ['A5', 0.5], ['C6', 0.5], ['E6', 1]],
    bass: [['C3', 1], ['G2', 1], ['C3', 1], ['F2', 1], ['G2', 1], ['C3', 2]],
  },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.settings = { music: true, sfx: true, volume: 0.55 };
    this.currentTheme = null;
    this.timer = null;
    this.started = false;
  }

  /** Must be called from a user gesture handler. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.settings.volume;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.settings.music ? 0.5 : 0;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.settings.sfx ? 0.8 : 0;
    this.sfxGain.connect(this.master);
    this.started = true;
    if (this.currentTheme) {
      const theme = this.currentTheme;
      this.currentTheme = null;
      this.playMusic(theme);
    }
  }

  applySettings(settings = {}) {
    this.settings = { ...this.settings, ...settings };
    if (!this.ctx) return;
    this.master.gain.value = this.settings.volume;
    this.musicGain.gain.value = this.settings.music ? 0.5 : 0;
    this.sfxGain.gain.value = this.settings.sfx ? 0.8 : 0;
    if (!this.settings.music) this.stopMusic();
  }

  stopMusic() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const theme = this.currentTheme;
    this.currentTheme = null;
    if (this.ctx) {
      setTimeout(() => {
        // Existing oscillators stop on their own schedule; no hard cut needed.
      }, 0);
    }
    this.playing = theme;
  }

  playMusic(name) {
    if (!name) return;
    if (!this.ctx) { this.currentTheme = name; return; }
    if (this.currentTheme === name && this.timer) return;
    if (this.timer) clearTimeout(this.timer);
    this.currentTheme = name;
    this.loopTheme(name);
  }

  loopTheme(name) {
    if (this.currentTheme !== name || !this.settings.music || !this.ctx) return;
    const theme = THEMES[name] || THEMES.field;
    const beat = 60 / theme.bpm;
    const start = this.ctx.currentTime + 0.06;
    const lead = this.scheduleLine(theme.lead, start, beat, theme.leadWave || 'square', 0.16, 'music');
    const bass = this.scheduleLine(theme.bass, start, beat, theme.bassWave || 'triangle', 0.2, 'music');
    if (theme.drums) this.scheduleDrums(start, beat, theme.lead.length);
    const duration = Math.max(lead, bass) * 1000;
    this.timer = setTimeout(() => this.loopTheme(name), Math.max(500, duration - 120));
  }

  scheduleLine(notes, start, beat, wave, gainValue, bus) {
    let t = start;
    for (const [note, beats] of notes) {
      const dur = beats * beat;
      if (note) this.tone(noteToFreq(note), t, dur * 0.92, wave, gainValue, bus);
      t += dur;
    }
    return t - start;
  }

  scheduleDrums(start, beat, steps) {
    for (let i = 0; i < steps; i++) {
      const t = start + i * beat;
      if (i % 2 === 0) this.noiseBurst(t, 0.07, 0.12, 'music');
      if (i % 4 === 2) this.noiseBurst(t, 0.05, 0.08, 'music', 1400);
    }
  }

  bus(name) {
    return name === 'music' ? this.musicGain : this.sfxGain;
  }

  tone(freq, when, duration, wave = 'square', gainValue = 0.2, busName = 'sfx', detune = 0) {
    if (!this.ctx || !freq) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(gainValue, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    osc.connect(gain);
    gain.connect(this.bus(busName));
    osc.start(when);
    osc.stop(when + duration + 0.02);
  }

  noiseBurst(when, duration = 0.1, gainValue = 0.2, busName = 'sfx', filterFreq = 800) {
    if (!this.ctx) return;
    const frames = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, frames, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bus(busName));
    src.start(when);
  }

  sweep(fromFreq, toFreq, duration = 0.3, wave = 'square', gainValue = 0.16) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(fromFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), now + duration);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  sfx(name) {
    if (!this.ctx || !this.settings.sfx) return;
    const now = this.ctx.currentTime;
    switch (name) {
      case 'blip': this.tone(noteToFreq('E5'), now, 0.06, 'square', 0.1); break;
      case 'select': this.tone(noteToFreq('B5'), now, 0.08, 'square', 0.12); break;
      case 'cancel': this.tone(noteToFreq('A4'), now, 0.1, 'square', 0.1); break;
      case 'hit':
        this.noiseBurst(now, 0.16, 0.28, 'sfx', 1000);
        this.tone(noteToFreq('E3'), now, 0.12, 'square', 0.16);
        break;
      case 'super':
        this.noiseBurst(now, 0.22, 0.3, 'sfx', 1800);
        this.tone(noteToFreq('C5'), now, 0.18, 'sawtooth', 0.14);
        break;
      case 'faint': this.sweep(noteToFreq('A4'), noteToFreq('A2'), 0.45, 'triangle', 0.16); break;
      case 'heal':
        this.tone(noteToFreq('E5'), now, 0.12, 'triangle', 0.14);
        this.tone(noteToFreq('B5'), now + 0.1, 0.18, 'triangle', 0.14);
        break;
      case 'capture':
        ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => this.tone(noteToFreq(n), now + i * 0.08, 0.14, 'square', 0.13));
        break;
      case 'shake': this.tone(noteToFreq('G4'), now, 0.05, 'square', 0.09); break;
      case 'levelup':
        ['G5', 'B5', 'D6', 'G6'].forEach((n, i) => this.tone(noteToFreq(n), now + i * 0.07, 0.2, 'square', 0.13));
        break;
      case 'evolve': this.sweep(noteToFreq('C5'), noteToFreq('C7'), 0.9, 'sine', 0.18); break;
      case 'encounter':
        this.tone(noteToFreq('E5'), now, 0.09, 'square', 0.15);
        this.tone(noteToFreq('F5'), now + 0.1, 0.09, 'square', 0.15);
        this.tone(noteToFreq('E5'), now + 0.2, 0.09, 'square', 0.15);
        this.tone(noteToFreq('B5'), now + 0.3, 0.24, 'square', 0.15);
        break;
      case 'victory':
        ['C5', 'E5', 'G5', 'C6', 'G5', 'C6'].forEach((n, i) => this.tone(noteToFreq(n), now + i * 0.12, 0.25, 'square', 0.14));
        break;
      case 'coin':
        this.tone(noteToFreq('B5'), now, 0.07, 'square', 0.1);
        this.tone(noteToFreq('E6'), now + 0.07, 0.14, 'square', 0.1);
        break;
      case 'step': this.tone(noteToFreq('C3'), now, 0.03, 'triangle', 0.04); break;
      default: break;
    }
  }
}

export const audio = new AudioEngine();
