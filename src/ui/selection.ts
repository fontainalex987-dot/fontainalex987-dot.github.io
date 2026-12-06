import type { Move, Position } from '../engine';

/**
 * Sélection en cours sur le plateau : la pièce choisie et, pour une rafle,
 * les cases intermédiaires déjà indiquées (path[0] = case de départ).
 */
export interface Selection {
  from: number;
  path: number[];
}

export type ClickResult =
  | { kind: 'select'; selection: Selection | null; message?: string }
  | { kind: 'play'; move: Move };

export const MSG_MUST_CAPTURE = 'Prise obligatoire : choisissez une pièce qui peut prendre.';
export const MSG_STUCK = 'Cette pièce ne peut pas bouger.';
export const MSG_AMBIGUOUS =
  'Plusieurs rafles mènent à cette case : cliquez d’abord une case intermédiaire du chemin.';

/** Coups encore compatibles avec la sélection. */
export function candidates(legal: readonly Move[], sel: Selection): Move[] {
  return legal.filter((m) => m.from === sel.from && sel.path.every((sq, i) => m.path[i] === sq));
}

/** Cases sur lesquelles on peut cliquer : prochaine case du chemin et arrivée finale. */
export function targetSquares(legal: readonly Move[], sel: Selection | null): Set<number> {
  const out = new Set<number>();
  if (!sel) return out;
  const k = sel.path.length;
  for (const m of candidates(legal, sel)) {
    if (m.path.length > k) out.add(m.path[k]);
    out.add(m.to);
  }
  return out;
}

/** Pièces qui seront prises par la rafle en cours, pour les montrer pendant la sélection. */
export function pendingCaptures(legal: readonly Move[], sel: Selection | null): Set<number> {
  const out = new Set<number>();
  if (!sel) return out;
  const cands = candidates(legal, sel);
  // On ne montre que les prises communes à toutes les rafles restantes.
  if (cands.length === 0) return out;
  for (const sq of cands[0].captures) {
    if (cands.every((m) => m.captures.includes(sq))) out.add(sq);
  }
  return out;
}

/** Pièces qui peuvent jouer (départs des coups légaux). */
export function movableSquares(legal: readonly Move[]): Set<number> {
  return new Set(legal.map((m) => m.from));
}

/**
 * Traite un clic sur une case.
 * - 1er clic sur une pièce jouable : sélection.
 * - clic sur l'arrivée d'un coup unique : on joue.
 * - pour une rafle ambiguë, les clics sur les cases intermédiaires précisent le chemin.
 */
export function clickSquare(
  pos: Position,
  legal: readonly Move[],
  sel: Selection | null,
  sq: number,
): ClickResult {
  const movable = movableSquares(legal);

  if (sel) {
    const cands = candidates(legal, sel);
    const k = sel.path.length;
    const last = sel.path[k - 1];

    // Re-clic sur la dernière case indiquée : on joue la rafle qui s'arrête exactement là.
    if (k > 1 && sq === last) {
      const exact = cands.filter((m) => m.path.length === k);
      if (exact.length === 1) return { kind: 'play', move: exact[0] };
    }

    const finals = cands.filter((m) => m.to === sq);
    if (finals.length === 1) return { kind: 'play', move: finals[0] };

    const through = cands.filter((m) => m.path.length > k && m.path[k] === sq);
    if (through.length > 0) {
      const next: Selection = { from: sel.from, path: [...sel.path, sq] };
      const remaining = candidates(legal, next);
      const endingHere = remaining.filter((m) => m.to === sq && m.path.length === k + 1);
      if (remaining.length === 1 && endingHere.length === 1) return { kind: 'play', move: endingHere[0] };
      return { kind: 'select', selection: next, message: finals.length > 1 ? MSG_AMBIGUOUS : undefined };
    }

    if (finals.length > 1) return { kind: 'select', selection: sel, message: MSG_AMBIGUOUS };

    if (sq !== sel.from && movable.has(sq)) return { kind: 'select', selection: { from: sq, path: [sq] } };
    return { kind: 'select', selection: null };
  }

  if (movable.has(sq)) return { kind: 'select', selection: { from: sq, path: [sq] } };

  const piece = pos.board[sq];
  if (piece !== 0 && Math.sign(piece) === pos.turn) {
    const mustCapture = legal.length > 0 && legal[0].captures.length > 0;
    return { kind: 'select', selection: null, message: mustCapture ? MSG_MUST_CAPTURE : MSG_STUCK };
  }
  return { kind: 'select', selection: null };
}
