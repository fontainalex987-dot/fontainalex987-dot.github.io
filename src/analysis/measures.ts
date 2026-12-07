import type { GameAnalysis, MoveAnalysis } from './analyze';
import { mistakeOf } from './review';
import type { MistakeCase } from './feedback';

/**
 * Mesures d'une partie, calculées par le moteur et gardées avec la partie (étape 5) :
 * perte moyenne par coup, gaffes pour 100 coups, erreurs par type et par phase.
 */
export type Phase = 'opening' | 'middle' | 'endgame';
export const PHASES: Phase[] = ['opening', 'middle', 'endgame'];
export const PHASE_LABELS: Record<Phase, string> = { opening: 'Ouverture', middle: 'Milieu de partie', endgame: 'Finale' };

export type ErrorType = MistakeCase | 'other';

export interface PhaseMeasure {
  moves: number;
  blunders: number;
  /** Somme des pertes (en centièmes de pion, chaque coup plafonné). */
  loss: number;
}

export interface GameMeasures {
  /** Coups du joueur mesurés (hors coups forcés). */
  moves: number;
  blunders: number;
  /** Somme des pertes par coup, en centièmes de pion (plafonnée à 3 pions par coup). */
  loss: number;
  byType: Partial<Record<ErrorType, number>>;
  byPhase: Record<Phase, PhaseMeasure>;
}

/** Une perte plus grande qu'une dame et demie est une prise de partie perdue : on ne la laisse pas fausser la moyenne. */
export const LOSS_CAP = 300;
/** Ouverture : les 10 premiers coups. Finale : 12 pièces ou moins. */
export const OPENING_MOVES = 10;
export const ENDGAME_PIECES = 12;

const countPieces = (fen: string) => (fen.match(/\d+/g) ?? []).length;

export function phaseOf(m: Pick<MoveAnalysis, 'moveNumber' | 'fenBefore'>): Phase {
  if (countPieces(m.fenBefore) <= ENDGAME_PIECES) return 'endgame';
  return m.moveNumber <= OPENING_MOVES ? 'opening' : 'middle';
}

const emptyPhases = (): Record<Phase, PhaseMeasure> => ({
  opening: { moves: 0, blunders: 0, loss: 0 },
  middle: { moves: 0, blunders: 0, loss: 0 },
  endgame: { moves: 0, blunders: 0, loss: 0 },
});

export function measureAnalysis(a: Pick<GameAnalysis, 'moves'>): GameMeasures {
  const moves = a.moves.filter((m) => m.verdict !== 'forced');
  const out: GameMeasures = { moves: moves.length, blunders: 0, loss: 0, byType: {}, byPhase: emptyPhases() };
  for (const m of moves) {
    const loss = Math.min(LOSS_CAP, Math.max(0, m.loss));
    const phase = out.byPhase[phaseOf(m)];
    phase.moves++;
    phase.loss += loss;
    out.loss += loss;
    if (m.verdict === 'instinctive') {
      out.blunders++;
      phase.blunders++;
      const type: ErrorType = mistakeOf(m) ?? 'other';
      out.byType[type] = (out.byType[type] ?? 0) + 1;
    }
  }
  return out;
}
