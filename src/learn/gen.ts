import {
  BLACK,
  INTERNATIONAL,
  WHITE,
  WHITE_KING,
  WHITE_MAN,
  BLACK_MAN,
  NEIGHBOR,
  applyMove,
  generateMoves,
  initialPosition,
  moveToString,
  parseFEN as parseFen,
  rowOf,
  sameMove,
  toFEN,
  type Move,
  type Position,
} from '../engine';
import { CHALLENGES } from './challenges';
import type { ExerciseKind } from './curriculum';

/**
 * Exercices des leçons et des épreuves (docs/LECONS-ET-EPREUVES.md).
 * Chaque position est construite ou tirée au hasard (graine fixe : mêmes positions pour les tests), puis
 * VALIDÉE PAR LE MOTEUR de l'appli avant d'être proposée : la réponse attendue est calculée par les règles
 * (génération de coups, prise majoritaire, suite forcée), jamais écrite à la main. Aucun exercice n'est publié
 * sans cette validation (tests/lessons-gen.test.ts rejoue toute la réserve).
 */

export type Answer =
  /** Le joueur joue un coup : juste s'il est l'un de ceux-ci (comparaison de valeur, pas de notation). */
  | { type: 'move'; accepted: Move[]; /** Juger avec le moteur (valeur égale à celle du meilleur coup). */ judged?: boolean }
  /** Le joueur touche des cases : juste si l'ensemble est exactement celui-ci. */
  | { type: 'squares'; squares: number[] }
  /** Le joueur choisit une réponse. */
  | { type: 'choice'; options: string[]; correct: number }
  /** Le joueur donne un nombre. */
  | { type: 'number'; value: number; options: number[] };

export interface LessonExercise {
  id: string;
  lessonId: string;
  kind: ExerciseKind;
  prompt: string;
  fen: string;
  answer: Answer;
  /** Case à mettre en valeur au début (la pièce à jouer). */
  focus?: number;
  /** Cases marquées pour l'explication (par exemple le coup juste). */
  explain: string;
  /** Les chiffres de cases sont indispensables pour cet exercice. */
  needsNumbers?: boolean;
}

// ---------- Hasard à graine fixe ----------
export function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const int = (r: Rand, a: number, b: number) => a + Math.floor(r() * (b - a + 1));
const pickOne = <T,>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)];

/** Cases foncées des rangées a à b (0 = haut). */
function squaresInRows(a: number, b: number): number[] {
  const out: number[] = [];
  for (let s = 1; s <= 50; s++) if (rowOf(s) >= a && rowOf(s) <= b) out.push(s);
  return out;
}

function sample(r: Rand, list: readonly number[], n: number, taken: Set<number>): number[] {
  const out: number[] = [];
  const pool = list.filter((s) => !taken.has(s));
  while (out.length < n && pool.length) {
    const i = Math.floor(r() * pool.length);
    out.push(pool[i]);
    taken.add(pool[i]);
    pool.splice(i, 1);
  }
  return out;
}

function position(whites: number[], blacks: number[], opts: { whiteKings?: number[]; blackKings?: number[]; turn?: 1 | -1 } = {}): Position {
  const board = new Int8Array(51);
  for (const s of whites) board[s] = WHITE_MAN;
  for (const s of blacks) board[s] = BLACK_MAN;
  for (const s of opts.whiteKings ?? []) board[s] = WHITE_KING;
  for (const s of opts.blackKings ?? []) board[s] = -2;
  return { board, turn: opts.turn ?? WHITE };
}

const fen = (p: Position) => toFEN(p);
const nb = (sqn: number, d: number) => NEIGHBOR[sqn][d];
const matches = (accepted: readonly Move[], m: Move) => accepted.some((a) => sameMove(a, m));
const notation = (pos: Position, m: Move) => moveToString(m, generateMoves(pos));

/** Pièces blanches et noires sur le damier. */
function countSides(p: Position): { w: number; b: number } {
  let w = 0;
  let b = 0;
  for (let s = 1; s <= 50; s++) {
    if (p.board[s] > 0) w++;
    else if (p.board[s] < 0) b++;
  }
  return { w, b };
}

/** Suite forcée : tant que le camp qui a le trait n'a qu'un seul coup, on le joue (au plus `max` demi-coups). */
function forcedLine(start: Position, max = 8): { moves: Move[]; end: Position } {
  const moves: Move[] = [];
  let pos = start;
  for (let i = 0; i < max; i++) {
    const legal = generateMoves(pos);
    if (legal.length !== 1) break;
    moves.push(legal[0]);
    pos = applyMove(pos, legal[0]);
  }
  return { moves, end: pos };
}

type Gen = (r: Rand, n: number) => Omit<LessonExercise, 'id' | 'lessonId'> | null;

// ---------- Chapitre I : les règles ----------
const g11: Gen = (r) => {
  const target = int(r, 1, 50);
  return { kind: 'B', prompt: `Touche la case ${target}.`, fen: fen(initialPosition()), answer: { type: 'squares', squares: [target] }, explain: `La case ${target} est ici. Les cases sont numérotées de 1 (en haut à gauche) à 50 (en bas à droite).`, needsNumbers: true };
};

const g12: Gen = (r) => {
  for (let t = 0; t < 400; t++) {
    const taken = new Set<number>();
    const [s] = sample(r, squaresInRows(3, 8), 1, taken);
    const others = sample(r, squaresInRows(6, 9), int(r, 1, 3), taken);
    const blacks = sample(r, squaresInRows(0, 4), int(r, 2, 3), taken);
    const pos = position([s, ...others], blacks);
    const legal = generateMoves(pos);
    if (legal.some((m) => m.captures.length)) continue;
    const dest = legal.filter((m) => m.from === s).map((m) => m.to);
    if (dest.length < 1) continue;
    return { kind: 'B', prompt: 'Touche toutes les cases où ce pion peut aller.', fen: fen(pos), focus: s, answer: { type: 'squares', squares: dest.sort((a, b) => a - b) }, explain: 'Un pion avance d’une case, en diagonale, vers l’avant, sur une case libre.' };
  }
  return null;
};

/** Une prise simple : un pion blanc, un pion noir collé, la case derrière libre. */
function simpleCapture(r: Rand, backward: boolean, spare: number): Omit<LessonExercise, 'id' | 'lessonId'> | null {
  for (let t = 0; t < 600; t++) {
    const taken = new Set<number>();
    const [s] = sample(r, squaresInRows(2, 7), 1, taken);
    const d = backward ? int(r, 2, 3) : int(r, 0, 1);
    const over = nb(s, d);
    const land = over ? nb(over, d) : 0;
    if (!over || !land) continue;
    taken.add(over);
    taken.add(land);
    const whites = [s, ...sample(r, squaresInRows(5, 9), spare, taken)];
    const blacks = [over, ...sample(r, squaresInRows(0, 3), int(r, 1, 3), taken)];
    const pos = position(whites, blacks);
    const legal = generateMoves(pos);
    if (!legal.length || legal.some((m) => !m.captures.length)) continue;
    if (!legal.every((m) => m.from === s)) continue;
    const wasBackward = rowOf(land) > rowOf(s);
    if (wasBackward !== backward) continue;
    return {
      kind: 'B',
      prompt: backward ? 'Prends le pion noir. Oui, on peut prendre en arrière.' : 'Prends le pion noir.',
      fen: fen(pos),
      focus: s,
      answer: { type: 'move', accepted: legal },
      explain: backward ? 'Un pion prend en avant et en arrière : on saute par-dessus le pion collé si la case derrière est libre.' : 'On saute par-dessus un pion adverse collé à soi si la case derrière lui est libre.',
    };
  }
  return null;
}

const g13: Gen = (r, n) => simpleCapture(r, n % 4 === 1, 0);
const g14: Gen = (r) => {
  const ex = simpleCapture(r, false, 2);
  return ex && { ...ex, prompt: 'Quel coup joues-tu ? Regarde bien : tu as plusieurs pions.', explain: 'Si tu peux prendre, tu dois prendre : les autres coups ne sont pas permis.' };
};

/** Positions tirées au hasard jusqu'à ce que `ok` accepte les coups légaux. */
function search(r: Rand, build: (r: Rand) => Position, ok: (legal: Move[], pos: Position) => boolean, tries = 4000): { pos: Position; legal: Move[] } | null {
  for (let t = 0; t < tries; t++) {
    const pos = build(r);
    const legal = generateMoves(pos);
    if (legal.length && ok(legal, pos)) return { pos, legal };
  }
  return null;
}

const randomMen = (r: Rand, nw: number, nbk: number, kings: number[] = []): Position => {
  const taken = new Set<number>(kings);
  return position(sample(r, squaresInRows(3, 9), nw, taken), sample(r, squaresInRows(1, 8), nbk, taken), { whiteKings: kings });
};

const g15: Gen = (r, n) => {
  const hit = search(r, (rr) => randomMen(rr, int(rr, 1, 2), int(rr, 3, 4)), (legal) => legal.every((m) => m.captures.length >= 2) && legal.length <= 2);
  if (!hit) return null;
  const { pos, legal } = hit;
  const count = legal[0].captures.length;
  const base = { fen: fen(pos), focus: legal[0].from };
  if (n % 2 === 1)
    return { ...base, kind: 'E', prompt: 'Cette rafle est jouée jusqu’au bout. Combien de pions prend-elle ?', answer: { type: 'number', value: count, options: [1, 2, 3, 4] }, explain: `Après une prise, on continue tant qu’on peut prendre : ici ${count} pions. Les pions pris ne sont retirés qu’à la fin.` };
  return { ...base, kind: 'B', prompt: 'Joue la rafle jusqu’au bout.', answer: { type: 'move', accepted: legal }, explain: 'Après une prise, si tu peux encore prendre, tu continues. On ne saute jamais deux fois le même pion.' };
};

const g16: Gen = (r) => {
  const hit = search(
    r,
    (rr) => randomMen(rr, int(rr, 2, 3), int(rr, 3, 5)),
    (legal, pos) => {
      const best = legal[0].captures.length;
      if (best < 2) return false;
      const all = generateMoves(pos, { ...INTERNATIONAL, majorityCapture: false });
      return all.some((m) => m.captures.length < best);
    },
  );
  if (!hit) return null;
  return { kind: 'B', prompt: 'Plusieurs prises sont possibles. Joue celle qui est obligatoire.', fen: fen(hit.pos), answer: { type: 'move', accepted: hit.legal }, explain: 'S’il y a plusieurs prises, tu dois prendre le plus de pièces possible : c’est la prise majoritaire.' };
};

const g17: Gen = (r) => {
  const hit = search(
    r,
    (rr) => {
      const taken = new Set<number>();
      const [k] = sample(rr, squaresInRows(3, 8), 1, taken);
      return position(sample(rr, squaresInRows(6, 9), int(rr, 0, 2), taken), sample(rr, squaresInRows(1, 7), int(rr, 2, 4), taken), { whiteKings: [k] });
    },
    (legal) => legal.every((m) => m.captures.length >= 1 && Math.abs(rowOf(m.path[1]) - rowOf(m.from)) >= 2),
  );
  if (!hit) return null;
  return { kind: 'B', prompt: 'Prends avec la dame. Elle va aussi loin qu’elle veut en diagonale.', fen: fen(hit.pos), focus: hit.legal[0].from, answer: { type: 'move', accepted: hit.legal }, explain: 'La dame se déplace et prend à distance : elle saute un pion adverse même s’il est loin, si la case juste derrière est libre.' };
};

const g18: Gen = (r, n) => {
  const w = sample(r, squaresInRows(3, 9), 2, new Set());
  const kind = n % 3;
  if (kind === 0) {
    // Les noirs n'ont plus aucun pion : les Blancs ont gagné.
    return { kind: 'D', prompt: 'Les noirs n’ont plus aucune pièce. La partie est…', fen: fen(position(w, [], { turn: BLACK })), answer: { type: 'choice', options: ['Gagnée', 'Perdue', 'Nulle'], correct: 0 }, explain: 'On gagne quand l’adversaire n’a plus de pièce ou ne peut plus jouer.' };
  }
  if (kind === 1) {
    // Les blancs n'ont plus aucune pièce.
    return { kind: 'D', prompt: 'Tu joues les blancs, et tu n’as plus aucune pièce. La partie est…', fen: fen(position([], sample(r, squaresInRows(0, 6), 3, new Set()), { turn: WHITE })), answer: { type: 'choice', options: ['Gagnée', 'Perdue', 'Nulle'], correct: 1 }, explain: 'Sans pièce (ou sans coup possible), on perd.' };
  }
  const p = position([], [], { whiteKings: [sample(r, squaresInRows(2, 7), 1, new Set())[0]], blackKings: [sample(r, squaresInRows(0, 1), 1, new Set())[0]] });
  return { kind: 'D', prompt: 'Une dame contre une dame, et 5 coups chacun sans prise. La partie est…', fen: fen(p), answer: { type: 'choice', options: ['Gagnée', 'Perdue', 'Nulle'], correct: 2 }, explain: 'Une dame contre une dame : nulle après 5 coups de chaque camp.' };
};

// ---------- Chapitre II : ne plus perdre de pions ----------
/** Pièces blanches que les noirs peuvent prendre au prochain coup (le trait aux noirs). */
function threatened(pos: Position): number[] {
  const flipped: Position = { board: pos.board, turn: BLACK };
  const caps = generateMoves(flipped).filter((m) => m.captures.length);
  return [...new Set(caps.flatMap((m) => m.captures))].sort((a, b) => a - b);
}

const g21: Gen = (r) => {
  const hit = search(r, (rr) => randomMen(rr, int(rr, 3, 5), int(rr, 3, 4)), (_l, pos) => {
    const t = threatened(pos);
    return t.length >= 1 && t.length <= 2;
  }, 6000);
  if (!hit) return null;
  const t = threatened(hit.pos);
  return { kind: 'C', prompt: 'Touche tes pions que l’adversaire peut prendre à son prochain coup.', fen: fen({ board: hit.pos.board, turn: WHITE }), answer: { type: 'squares', squares: t }, explain: 'Un pion avancé avec une case vide derrière lui peut être pris : l’adversaire saute par-dessus.' };
};

/** Le coup `m` laisse-t-il perdre un pion tout de suite (prise noire sans reprise) ? */
function losesPawn(pos: Position, m: Move): boolean {
  const after = applyMove(pos, m);
  const replies = generateMoves(after).filter((x) => x.captures.length);
  if (!replies.length) return false;
  return replies.every((x) => {
    const recapture = generateMoves(applyMove(after, x)).filter((y) => y.captures.length);
    return recapture.length === 0;
  });
}

const g22: Gen = (r, n) => {
  const wantDanger = n % 2 === 0;
  for (let t = 0; t < 4000; t++) {
    const pos = randomMen(r, int(r, 3, 5), int(r, 3, 4));
    const legal = generateMoves(pos);
    if (!legal.length || legal[0].captures.length) continue;
    const m = pickOne(r, legal);
    const after = applyMove(pos, m);
    const replies = generateMoves(after).filter((x) => x.captures.length);
    const danger = losesPawn(pos, m);
    if (danger !== wantDanger || (!danger && replies.length)) continue;
    return {
      kind: 'D',
      prompt: `Ce coup est-il sûr ? Les blancs jouent ${notation(pos, m)}.`,
      fen: fen(pos),
      focus: m.from,
      answer: { type: 'choice', options: ['Sûr', 'Perd un pion'], correct: danger ? 1 : 0 },
      explain: danger ? `Après ${notation(pos, m)}, l’adversaire peut prendre et tu ne reprends pas : tu perds un pion.` : `Après ${notation(pos, m)}, l’adversaire ne peut rien prendre.`,
    };
  }
  return null;
};

/** Coups qui forcent un échange 1 contre 1 (l'adversaire doit prendre, puis on reprend). */
function exchangeMoves(pos: Position): Move[] {
  return generateMoves(pos).filter((m) => {
    if (m.captures.length) return false;
    const after = applyMove(pos, m);
    const replies = generateMoves(after);
    if (!replies.length || !replies.every((x) => x.captures.length === 1)) return false;
    return replies.every((x) => {
      const back = generateMoves(applyMove(after, x));
      return back.length > 0 && back.every((y) => y.captures.length === 1);
    });
  });
}

const g23: Gen = (r) => {
  const hit = search(r, (rr) => randomMen(rr, int(rr, 3, 5), int(rr, 3, 5)), (legal, pos) => {
    if (legal[0].captures.length) return false;
    const ex = exchangeMoves(pos);
    return ex.length === 1;
  }, 8000);
  if (!hit) return null;
  const ex = exchangeMoves(hit.pos);
  return { kind: 'A', prompt: 'Provoque un échange : donne un pion, et reprends-en un tout de suite.', fen: fen(hit.pos), answer: { type: 'move', accepted: ex }, explain: 'Un échange 1 contre 1 ne coûte rien : l’adversaire est obligé de prendre, puis tu reprends. Il peut te libérer.' };
};

const g24: Gen = (r) => {
  const hit = search(r, (rr) => randomMen(rr, int(rr, 2, 3), int(rr, 3, 5)), (legal, pos) => {
    if (legal.length < 2 || !legal[0].captures.length) return false;
    const safe = legal.filter((m) => !losesPawn(pos, m));
    return safe.length === 1 && legal.length - safe.length >= 1;
  }, 8000);
  if (!hit) return null;
  const safe = hit.legal.filter((m) => !losesPawn(hit.pos, m));
  const bad = hit.legal.find((m) => losesPawn(hit.pos, m))!;
  return { kind: 'A', prompt: 'Tu as le choix entre plusieurs prises. Choisis celle qui ne te fait rien perdre.', fen: fen(hit.pos), answer: { type: 'move', accepted: safe }, explain: `Prends en regardant où ton pion atterrit : ${notation(hit.pos, bad)} te fait perdre un pion juste après.` };
};

const g25: Gen = (r) => {
  const hit = search(r, (rr) => randomMen(rr, int(rr, 3, 5), int(rr, 3, 5)), (legal, pos) => {
    if (!legal[0].captures.length || legal.length !== 1) return false;
    const line = forcedLine(pos);
    return line.moves.length >= 3 && line.moves.length <= 6;
  }, 8000);
  if (!hit) return null;
  const line = forcedLine(hit.pos);
  const start = countSides(hit.pos);
  const end = countSides(line.end);
  const balance = (start.b - end.b) - (start.w - end.w); // pions pris par les blancs - pions pris par les noirs
  return { kind: 'E', prompt: `Suite forcée de ${line.moves.length} coups. À la fin, quel est le bilan pour les blancs ? (pions pris moins pions perdus)`, fen: fen(hit.pos), answer: { type: 'number', value: balance, options: [-2, -1, 0, 1, 2] }, explain: `Compte jusqu’au bout de la suite forcée, pas seulement le premier coup : les blancs prennent ${start.b - end.b} et perdent ${start.w - end.w}, soit ${balance > 0 ? '+' : ''}${balance}.` };
};

// ---------- Chapitre III : sacrifices (positions vérifiées) ----------
const gain = (min: number, max: number): Gen => (r) => {
  const list = CHALLENGES.filter((c) => c.gain >= min && c.gain <= max);
  if (!list.length) return null;
  const ch = pickOne(r, list);
  const pos = parseFen(ch.fen);
  const legal = generateMoves(pos);
  const best = legal.filter((m) => moveToString(m, legal) === ch.line[0]);
  if (!best.length) return null;
  return { kind: 'A', prompt: ch.goal, fen: ch.fen, focus: best[0].from, answer: { type: 'move', accepted: best, judged: true }, explain: `Le coup juste est ${ch.line[0]} : un pion donné force l’adversaire à prendre et ouvre ta rafle.` };
};

/** Générateur de chaque leçon disponible. Les autres leçons n'ont pas encore de réserve d'exercices validés. */
export const GENERATORS: Record<string, Gen> = {
  '1.1': g11,
  '1.2': g12,
  '1.3': g13,
  '1.4': g14,
  '1.5': g15,
  '1.6': g16,
  '1.7': g17,
  '1.8': g18,
  '2.1': g21,
  '2.2': g22,
  '2.3': g23,
  '2.4': g24,
  '2.5': g25,
  '2.6': g24,
  '3.1': gain(1, 1),
  '3.2': gain(2, 9),
};

/** Leçons qui ont des exercices validés par le moteur. */
export const hasExercises = (lessonId: string): boolean => lessonId in GENERATORS;

/** Exercice n°`n` d'une leçon (graine fixe) ; null si la leçon n'a pas de réserve. */
export function exerciseFor(lessonId: string, n: number): LessonExercise | null {
  const gen = GENERATORS[lessonId];
  if (!gen) return null;
  const r = rng(lessonId.split('.').reduce((a, b) => a * 100 + Number(b), 7) * 1000 + n);
  const ex = gen(r, n);
  return ex ? { ...ex, id: `${lessonId}#${n}`, lessonId } : null;
}

export const POOL_SIZE = 15;

/** Réserve d'une leçon : au moins 15 positions différentes. */
export function pool(lessonId: string, size = POOL_SIZE): LessonExercise[] {
  const out: LessonExercise[] = [];
  const seen = new Set<string>();
  for (let n = 0; out.length < size && n < size * 6; n++) {
    const ex = exerciseFor(lessonId, n);
    if (ex && !seen.has(ex.fen + ex.prompt)) {
      seen.add(ex.fen + ex.prompt);
      out.push(ex);
    }
  }
  return out;
}

/** Tirage de `count` exercices d'une leçon, différents à chaque fois (graine `seed`). */
export function draw(lessonId: string, count: number, seed: number): LessonExercise[] {
  const p = pool(lessonId);
  const r = rng(seed);
  const list = [...p];
  const out: LessonExercise[] = [];
  while (out.length < count && list.length) out.push(list.splice(Math.floor(r() * list.length), 1)[0]);
  return out;
}

/** Épreuve : `count` exercices mélangés de toutes les leçons du chapitre qui ont une réserve. */
export function examSet(lessonIds: readonly string[], count: number, seed: number): LessonExercise[] {
  const ids = lessonIds.filter(hasExercises);
  if (!ids.length) return [];
  const r = rng(seed);
  const pools = ids.map((id) => [...pool(id)]);
  const out: LessonExercise[] = [];
  let i = 0;
  while (out.length < count && pools.some((p) => p.length)) {
    const p = pools[i++ % pools.length];
    if (p.length) out.push(p.splice(Math.floor(r() * p.length), 1)[0]);
  }
  // mélange : l'épreuve ne donne pas le titre de la leçon
  for (let k = out.length - 1; k > 0; k--) {
    const j = Math.floor(r() * (k + 1));
    [out[k], out[j]] = [out[j], out[k]];
  }
  return out;
}

/** Vérifie la réponse du joueur à un exercice (hors exercices jugés par le moteur de recherche). */
export function check(ex: LessonExercise, given: { move?: Move; squares?: number[]; choice?: number; number?: number }): boolean {
  const a = ex.answer;
  if (a.type === 'move') return given.move ? matches(a.accepted, given.move) : false;
  if (a.type === 'squares') {
    const g = [...(given.squares ?? [])].sort((x, y) => x - y);
    return g.length === a.squares.length && g.every((s, i) => s === a.squares[i]);
  }
  if (a.type === 'choice') return given.choice === a.correct;
  return given.number === a.value;
}

/** Le coup juste d'un exercice à coup, en notation (pour la révision espacée). */
export function solutionOf(ex: LessonExercise): string | null {
  if (ex.answer.type !== 'move') return null;
  const pos = parseFen(ex.fen);
  return moveToString(ex.answer.accepted[0], generateMoves(pos));
}

