import { LEVELS } from '../ai/levels';
import { WHITE, type DrawReason, type GameStatus, type PlayedMove, type Side } from '../engine';
import { outcomeOf } from '../progress/xp';
import type { SavedGame } from '../storage/games';

export function sideName(side: Side): string {
  return side === WHITE ? 'Blancs' : 'Noirs';
}

export const DRAW_LABELS: Record<DrawReason, string> = {
  'threefold-repetition': 'la même position est apparue trois fois',
  'twenty-five-moves': '25 coups de chaque camp joués uniquement avec des dames',
  'endgame-16': 'finale contre une dame seule, 16 coups de chaque camp sans résultat',
  'endgame-5': 'finale contre une dame seule, 5 coups de chaque camp sans résultat',
};

export function statusText(status: GameStatus, turn: Side, mustCapture: boolean): string {
  switch (status.kind) {
    case 'ongoing':
      return `Trait aux ${sideName(turn)}${mustCapture ? ' · prise obligatoire' : ''}`;
    case 'win': {
      const loser: Side = status.winner === WHITE ? -1 : 1;
      return `Victoire des ${sideName(status.winner)} : les ${sideName(loser)} ne peuvent plus jouer.`;
    }
    case 'draw':
      return `Partie nulle : ${DRAW_LABELS[status.reason]}.`;
  }
}

export interface HistoryRow {
  number: number;
  white?: string;
  black?: string;
  /** Indices des demi-coups dans la partie (pour la pastille du verdict). */
  whitePly?: number;
  blackPly?: number;
}

/** Regroupe les demi-coups en lignes « 1. 32-28 19-23 ». */
export function historyRows(history: readonly PlayedMove[]): HistoryRow[] {
  const rows: HistoryRow[] = [];
  history.forEach((pm, ply) => {
    const current = rows[rows.length - 1];
    if (pm.side === WHITE || !current || current.black !== undefined) {
      if (pm.side === WHITE) rows.push({ number: rows.length + 1, white: pm.notation, whitePly: ply });
      else rows.push({ number: rows.length + 1, black: pm.notation, blackPly: ply });
    } else {
      current.black = pm.notation;
      current.blackPly = ply;
    }
  });
  return rows;
}

export interface ResultLabel {
  text: string;
  tone: 'win' | 'loss' | 'draw';
}

/** Résultat d'une partie enregistrée, en un mot (liste des parties, Accueil). */
export function resultLabel(g: SavedGame): ResultLabel {
  if (g.status === 'abandoned') return { text: 'Laissée de côté', tone: 'draw' };
  if (g.status === 'ongoing') return { text: 'En cours', tone: 'draw' };
  if (!g.result) return { text: '–', tone: 'draw' };
  if (g.mode === 'pvp') {
    return g.result.kind === 'draw' ? { text: 'Nul', tone: 'draw' } : { text: `${sideName(g.result.winner)} gagnent`, tone: 'win' };
  }
  const o = outcomeOf(g);
  return o === 'win' ? { text: 'Victoire', tone: 'win' } : o === 'draw' ? { text: 'Nul', tone: 'draw' } : { text: 'Défaite', tone: 'loss' };
}

/** « 34 coups · 3 à revoir » : nombre de coups du joueur et coups à revoir quand la partie est analysée. */
export function gameDetail(g: SavedGame): string {
  const n = Math.ceil(g.moves.length / 2);
  const parts = [`${n} coup${n > 1 ? 's' : ''}`];
  if (g.analysis) {
    const k = g.analysis.summary.instinctive;
    if (k > 0) parts.push(`${k} à revoir`);
  } else if (g.status === 'finished') {
    parts.push('analyse en cours');
  }
  if (g.replayOf) parts.push('position rejouée');
  return parts.join(' · ');
}

/** Adversaire d'une partie : le niveau de l'ordinateur, ou « Deux joueurs ». */
export const opponentLabel = (g: SavedGame): string => (g.mode === 'ai' ? LEVELS[g.level].label : 'Deux joueurs');
