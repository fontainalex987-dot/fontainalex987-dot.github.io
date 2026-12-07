import { comboText, sfx } from '../audio/sfx';
import type { Move } from '../engine';

/**
 * Animations du plateau (étape 6), reprises du prototype validé : déplacement qui glisse, hibiscus qui s'ouvre
 * sur chaque pion pris (quelques pétales, léger tremblement), compteur de rafle, dame courte et sobre.
 * Toutes durent moins d'une seconde et ne bloquent jamais le jeu : elles se superposent au plateau
 * (éléments temporaires hors du flux), le coup est déjà joué quand elles démarrent.
 * `prefers-reduced-motion` : aucune animation, mais les sons restent.
 */

/** Durée du glissement d'un pion pour une case (ms). */
export const STEP_MS = 170;

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Pétales ----------
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  life: number;
  age: number;
  color: string;
  flip: number;
  kind: 'petal' | 'spark';
}

let canvas: HTMLCanvasElement | null = null;
let g2d: CanvasRenderingContext2D | null = null;
let parts: Particle[] = [];
let looping = false;

function ensureCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    g2d = canvas.getContext('2d');
  }
  if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  return g2d;
}

const PETALS = ['#E02E48', '#A80E28', '#FF6F80', '#C4162F'];

function spawn(x: number, y: number, n: number, kind: Particle['kind'], speed: number, size: number, life: number) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.9);
    parts.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - (kind === 'petal' ? 1 : 0),
      rot: Math.random() * 6.283,
      vr: (Math.random() - 0.5) * 0.3,
      size: size * (0.6 + Math.random() * 0.8),
      life,
      age: 0,
      color: PETALS[Math.floor(Math.random() * PETALS.length)],
      flip: Math.random() * 6.283,
      kind,
    });
  }
  if (!looping) {
    looping = true;
    requestAnimationFrame(tick);
  }
}

function tick() {
  const ctx = ensureCanvas();
  if (!ctx || !canvas) {
    looping = false;
    return;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  parts = parts.filter((p) => p.age < p.life);
  for (const p of parts) {
    p.age++;
    p.vx *= 0.985;
    p.vy += 0.14;
    p.vy *= 0.985;
    p.x += p.vx + (p.kind === 'petal' ? Math.sin(p.age * 0.07 + p.flip) * 0.7 : 0);
    p.y += p.vy;
    p.rot += p.vr;
    p.flip += 0.1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (p.life - p.age) / 25);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.kind === 'petal') {
      ctx.scale(1, 0.55 + 0.45 * Math.cos(p.flip));
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, 6.283);
      ctx.fill();
    } else {
      ctx.fillStyle = '#FFE08A';
      ctx.shadowColor = '#FFD76A';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.28, 0, 6.283);
      ctx.fill();
    }
    ctx.restore();
  }
  if (parts.length) requestAnimationFrame(tick);
  else {
    looping = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

// ---------- Éléments temporaires ----------
function temp(className: string, rect: DOMRect, html: string, ms: number, extra?: (el: HTMLElement) => void): HTMLElement {
  const el = document.createElement('div');
  el.className = className;
  el.style.left = `${rect.left + rect.width / 2}px`;
  el.style.top = `${rect.top + rect.height / 2}px`;
  el.style.width = `${rect.width}px`;
  el.style.height = `${rect.height}px`;
  el.innerHTML = html;
  extra?.(el);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
  return el;
}

const HIB = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><use href="#hib" width="24" height="24"/></svg>';

/** Un hibiscus s'ouvre sur la case du pion pris, avec quelques pétales. */
function bloom(rect: DOMRect) {
  temp('fx-bloom', rect, HIB, 900);
  spawn(rect.left + rect.width / 2, rect.top + rect.height / 2, 7, 'petal', 4.2, Math.max(6, rect.width * 0.16), 80);
}

/** Dame : anneau doré, étincelles, le mot « Dame » sous la pièce. */
function crownBurst(rect: DOMRect) {
  temp('fx-ring', rect, '', 800);
  temp('fx-dame', rect, '<span>Dame</span>', 1100);
  spawn(rect.left + rect.width / 2, rect.top + rect.height / 2, 14, 'spark', 4, Math.max(8, rect.width * 0.2), 50);
}

function cellRect(board: HTMLElement, sq: number): DOMRect | null {
  return board.querySelector(`[data-sq="${sq}"]`)?.getBoundingClientRect() ?? null;
}

export interface MoveEffectOptions {
  /** Élément `.board` (les cases portent `data-sq`). */
  board: HTMLElement;
  /** Cadre du plateau (il tremble à chaque prise). */
  frame: HTMLElement | null;
  move: Move;
  /** Le pion qui vient de jouer est devenu dame. */
  promoted: boolean;
}

/**
 * Joue le son et l'animation d'un coup qui vient d'être joué. Le plateau affiche déjà la position d'arrivée :
 * on fait glisser la pièce depuis sa case de départ (par toutes les cases d'une rafle).
 */
export function playMoveEffects({ board, frame, move, promoted }: MoveEffectOptions): void {
  const reduce = reducedMotion();
  const caps = move.captures.length;
  const steps = Math.max(1, move.path.length - 1);
  const total = steps * STEP_MS;

  // 1. La pièce glisse du départ à l'arrivée en suivant le chemin.
  if (!reduce) {
    const toRect = cellRect(board, move.to);
    const piece = board.querySelector(`[data-sq="${move.to}"] .piece`) as HTMLElement | null;
    if (toRect && piece) {
      const frames: Keyframe[] = move.path
        .map((sq) => cellRect(board, sq))
        .filter((r): r is DOMRect => r !== null)
        .map((r, i, all) => ({ transform: `translate(${r.left - toRect.left}px, ${r.top - toRect.top}px)`, offset: all.length > 1 ? i / (all.length - 1) : 0, zIndex: '8' }));
      if (frames.length > 1) piece.animate(frames, { duration: total, easing: 'ease-in-out' });
    }
  }

  // 2. Sons et hibiscus : une prise à chaque case d'arrivée de la rafle.
  if (caps === 0) {
    setTimeout(() => sfx.move(), reduce ? 0 : Math.round(total * 0.7));
  } else {
    move.captures.forEach((sq, i) => {
      const at = reduce ? i * 140 : Math.round(STEP_MS * (i + 1) * 0.9);
      setTimeout(() => {
        sfx.capture(i + 1);
        if (!reduce) {
          const r = cellRect(board, sq);
          if (r) bloom(r);
        }
      }, at);
    });
    if (!reduce && frame) {
      frame.classList.remove('fx-shake');
      void frame.offsetWidth;
      frame.classList.add('fx-shake');
      setTimeout(() => frame.classList.remove('fx-shake'), 400);
    }
    const text = comboText(caps);
    if (text && !reduce && frame) {
      const b = frame.getBoundingClientRect();
      const el = document.createElement('div');
      el.className = 'fx-combo';
      el.textContent = text;
      el.style.left = `${b.left + b.width / 2}px`;
      el.style.top = `${b.top + 14}px`;
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    }
  }

  // 3. Dame : courte et sobre, juste après l'arrivée.
  if (promoted) {
    setTimeout(
      () => {
        sfx.crown();
        if (!reduce) {
          const r = cellRect(board, move.to);
          if (r) crownBurst(r);
        }
      },
      reduce ? 200 : total + 80,
    );
  }
}
