import { WHITE, type DrawReason, type GameStatus, type PlayedMove, type Side } from '../engine';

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
