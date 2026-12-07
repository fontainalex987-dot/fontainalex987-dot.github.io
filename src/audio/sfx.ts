/**
 * Sons de l'appli (étape 6) : tout est synthétisé avec Web Audio, aucun fichier, aucun droit d'auteur.
 * Code repris du prototype validé docs/prototypes/animations-et-sons.html :
 *  - déplacement : un pion posé sur du bois ;
 *  - prise : choc de bois, goutte claire, carillon (un ton plus haut à chaque prise d'une rafle) ;
 *  - dame : deux notes de corde pincée et un tintement ;
 *  - musique d'ambiance : bourdon grave, corde pincée type oud en gamme hijaz, percussion très légère.
 */
export interface AudioSettings {
  /** Effets sonores. */
  sound: boolean;
  /** Musique d'ambiance (désactivée par défaut). */
  music: boolean;
  /** Courte vibration sur téléphone. */
  vibration: boolean;
  /** Volumes de 0 à 100. */
  fxVolume: number;
  musicVolume: number;
}

export const DEFAULT_AUDIO: AudioSettings = { sound: true, music: false, vibration: true, fxVolume: 80, musicVolume: 50 };

let settings: AudioSettings = { ...DEFAULT_AUDIO };

type Ctx = AudioContext;
let AC: Ctx | null = null;
let FX: GainNode;
let MUS: GainNode;
let REV: ConvolverNode;

/** Gamme hijaz (demi-tons depuis la tonique) et fréquence d'une note. */
export const HIJAZ = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16, 17, 19];
export const hz = (semitones: number, base: number): number => base * Math.pow(2, semitones / 12);

/** Hauteur d'une prise dans une rafle : un ton plus haut à chaque prise. */
export const captureRatio = (n: number): number => Math.pow(2, ((n - 1) * 2) / 12);

/** Texte du compteur d'une rafle (« Double prise ×2 », « Rafle de 3 pions ! »). */
export function comboText(n: number): string | null {
  if (n < 2) return null;
  return n === 2 ? 'Double prise ×2' : `Rafle de ${n} pions !`;
}

function ctx(): Ctx {
  if (!AC) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    AC = new Ctor();
    FX = AC.createGain();
    FX.gain.value = settings.fxVolume / 100;
    FX.connect(AC.destination);
    MUS = AC.createGain();
    MUS.gain.value = 0;
    MUS.connect(AC.destination);
    REV = AC.createConvolver();
    const L = AC.sampleRate * 3;
    const ir = AC.createBuffer(2, L, AC.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3);
    }
    REV.buffer = ir;
    const rg = AC.createGain();
    rg.gain.value = 0.35;
    REV.connect(rg).connect(AC.destination);
  }
  if (AC.state === 'suspended') void AC.resume();
  return AC;
}

function env(g: GainNode, t: number, a: number, peak: number, dec: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

function osc(f: number, t: number, a: number, peak: number, dec: number, type: OscillatorType = 'sine', f2?: number, out?: AudioNode, rev?: boolean) {
  const c = ctx();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
  env(g, t, a, peak, dec);
  o.connect(g).connect(out ?? FX);
  if (rev) g.connect(REV);
  o.start(t);
  o.stop(t + a + dec + 0.05);
}

function noise(t: number, dur: number, peak: number, type: BiquadFilterType, f: number, q = 1, f2?: number, out?: AudioNode, rev?: boolean) {
  const c = ctx();
  const n = Math.ceil(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = buf;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  fl.Q.value = q;
  const g = c.createGain();
  env(g, t, 0.003, peak, dur);
  s.connect(fl).connect(g).connect(out ?? FX);
  if (rev) g.connect(REV);
  s.start(t);
  s.stop(t + dur + 0.05);
}

const PLUCKS = new Map<number, AudioBuffer>();
/** Corde pincée (Karplus-Strong). */
function pluckBuffer(f: number): AudioBuffer {
  const k = Math.round(f);
  const cached = PLUCKS.get(k);
  if (cached) return cached;
  const c = ctx();
  const sr = c.sampleRate;
  const len = Math.floor(sr * 2.4);
  const b = c.createBuffer(1, len, sr);
  const d = b.getChannelData(0);
  const N = Math.floor(sr / f);
  for (let i = 0; i < N; i++) d[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin((i / N) * Math.PI));
  for (let i = N; i < len; i++) d[i] = 0.4985 * (d[i - N] + d[i - N + 1 >= i ? i - 1 : i - N + 1]);
  PLUCKS.set(k, b);
  return b;
}

function pluck(f: number, t: number, vol: number, out?: AudioNode, rev = true) {
  const c = ctx();
  const s = c.createBufferSource();
  s.buffer = pluckBuffer(f);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2600;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(lp).connect(g).connect(out ?? FX);
  if (rev) g.connect(REV);
  s.start(t);
  s.stop(t + 2.4);
}

function vibrate(pattern: number) {
  if (!settings.vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // appareil sans vibration
  }
}

/** Un son ne doit jamais faire échouer le jeu. */
function safe(fn: () => void) {
  if (!settings.sound || typeof window === 'undefined') return;
  try {
    fn();
  } catch {
    // audio indisponible : tant pis
  }
}

export const sfx = {
  /** Pion posé sur du bois : légèrement différent à chaque coup. */
  move() {
    safe(() => {
      ctx();
      const t = AC!.currentTime;
      const r = 1 + (Math.random() - 0.5) * 0.08;
      osc(170 * r, t, 0.002, 0.55, 0.13, 'sine', 95 * r);
      noise(t, 0.05, 0.5, 'bandpass', 1150 * r, 5);
      noise(t, 0.012, 0.25, 'highpass', 4200, 0.7);
      noise(t + 0.004, 0.09, 0.12, 'lowpass', 500, 1);
    });
  },
  /** Prise : `n` = numéro de la prise dans la rafle (1 pour une prise simple). */
  capture(n = 1) {
    safe(() => {
      ctx();
      const t = AC!.currentTime;
      const k = captureRatio(n);
      osc(150, t, 0.002, 0.6, 0.12, 'sine', 80);
      noise(t, 0.05, 0.55, 'bandpass', 1000, 5);
      osc(700 * k, t + 0.05, 0.004, 0.28, 0.16, 'sine', 1500 * k, undefined, true);
      noise(t + 0.05, 0.32, 0.09, 'bandpass', 3500, 2, 900, undefined, true);
      osc(1760 * k, t + 0.11, 0.004, 0.1, 0.9, 'sine', undefined, undefined, true);
      osc(2637 * k, t + 0.15, 0.004, 0.06, 0.7, 'sine', undefined, undefined, true);
      pluck(hz(HIJAZ[(n + 3) % HIJAZ.length], 293.66), t + 0.09, 0.35);
      vibrate(18);
    });
  },
  /** Dame : deux notes de corde et un tintement, moins d'une seconde. */
  crown() {
    safe(() => {
      ctx();
      const t = AC!.currentTime;
      pluck(hz(7, 293.66), t, 0.4);
      pluck(hz(12, 293.66), t + 0.09, 0.45);
      osc(1175, t + 0.14, 0.004, 0.07, 0.6, 'sine', undefined, undefined, true);
      osc(1760, t + 0.18, 0.004, 0.04, 0.5, 'sine', undefined, undefined, true);
      vibrate(25);
    });
  },
  win() {
    safe(() => {
      ctx();
      const t = AC!.currentTime;
      [0, 4, 7, 12].forEach((s, i) => pluck(hz(s + 12, 293.66), t + i * 0.09, 0.35));
    });
  },
  soft() {
    safe(() => {
      ctx();
      pluck(hz(5, 293.66), AC!.currentTime, 0.22);
    });
  },
  tap() {
    safe(() => {
      ctx();
      noise(AC!.currentTime, 0.02, 0.18, 'bandpass', 2400, 3);
    });
  },
};

// ---------- Musique d'ambiance ----------
const BEAT = 60 / 66;
let musicOn = false;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let nextBeat = 0;
let beatN = 0;
let degree = 4;
let phraseLeft = 0;
let restBeats = 0;
let drone: (OscillatorNode)[] = [];

function schedule() {
  const c = AC!;
  while (nextBeat < c.currentTime + 0.4) {
    const t = nextBeat;
    const bar = beatN % 8;
    if (bar === 0 || bar === 3) osc(90, t, 0.004, 0.16, 0.35, 'sine', 55, MUS);
    if (bar === 2 || bar === 6) noise(t, 0.06, 0.05, 'bandpass', 2600, 3, undefined, MUS);
    if (restBeats > 0) restBeats--;
    else {
      if (phraseLeft <= 0) phraseLeft = 4 + Math.floor(Math.random() * 5);
      const step = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
      degree = Math.max(0, Math.min(HIJAZ.length - 1, degree + step));
      const f = hz(HIJAZ[degree], 146.83);
      pluck(f, t, 0.32, MUS);
      if (Math.random() < 0.35) pluck(f, t + BEAT / 2, 0.18, MUS);
      if (--phraseLeft <= 0) {
        restBeats = 2 + Math.floor(Math.random() * 4);
        if (Math.random() < 0.6) degree = Math.random() < 0.5 ? 0 : 4;
      }
    }
    nextBeat += BEAT;
    beatN++;
  }
}

export function startMusic() {
  if (musicOn || typeof window === 'undefined') return;
  try {
    const c = ctx();
    musicOn = true;
    const t = c.currentTime;
    MUS.gain.cancelScheduledValues(t);
    MUS.gain.setValueAtTime(MUS.gain.value, t);
    MUS.gain.linearRampToValueAtTime((settings.musicVolume / 100) * 0.84, t + 3);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    lp.connect(MUS);
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 0.07;
    lg.gain.value = 160;
    lfo.connect(lg).connect(lp.frequency);
    lfo.start();
    ([
      [73.42, 'triangle', 0.1],
      [110, 'sine', 0.06],
      [146.83, 'sine', 0.035],
    ] as const).forEach(([f, ty, v]) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = ty;
      o.frequency.value = f;
      g.gain.value = v;
      o.connect(g).connect(lp);
      o.start();
      drone.push(o);
    });
    drone.push(lfo);
    nextBeat = t + 0.5;
    beatN = 0;
    musicTimer = setInterval(schedule, 100);
  } catch {
    musicOn = false;
  }
}

export function stopMusic() {
  if (!musicOn || !AC) return;
  musicOn = false;
  if (musicTimer) clearInterval(musicTimer);
  const t = AC.currentTime;
  MUS.gain.cancelScheduledValues(t);
  MUS.gain.setValueAtTime(MUS.gain.value, t);
  MUS.gain.linearRampToValueAtTime(0, t + 1.5);
  const d = drone;
  drone = [];
  setTimeout(() => d.forEach((o) => { try { o.stop(); } catch { /* déjà arrêté */ } }), 1700);
}

export const isMusicPlaying = () => musicOn;

/** Applique les réglages (volumes, interrupteurs). La musique ne démarre qu'après un geste de l'utilisateur (règle des navigateurs). */
export function applyAudioSettings(next: AudioSettings) {
  settings = { ...next };
  if (AC) {
    FX.gain.value = settings.fxVolume / 100;
    if (musicOn) MUS.gain.value = (settings.musicVolume / 100) * 0.84;
  }
  if (!settings.music) stopMusic();
}

export const currentAudioSettings = (): AudioSettings => ({ ...settings });
