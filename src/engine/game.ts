import { applyMove, generateMoves, sameMove, type Move } from './moves';
import { INTERNATIONAL, assertSupported, type Rules } from './rules';
import { moveToString, parseMove } from './notation';
import {
  BLACK,
  WHITE,
  countMaterial,
  initialPosition,
  isKing,
  positionKey,
  type Position,
  type Side,
} from './position';

export type DrawReason =
  /** La même position (même trait) apparaît pour la 3e fois. */
  | 'threefold-repetition'
  /** 25 coups de chaque camp sans prise ni mouvement de pion (uniquement des dames). */
  | 'twenty-five-moves'
  /** 3 pièces dont au moins une dame contre une dame seule : nulle après 16 coups de chaque camp. */
  | 'endgame-16'
  /** 2 pièces au plus dont une dame contre une dame seule : nulle après 5 coups de chaque camp. */
  | 'endgame-5';

export type GameStatus =
  | { kind: 'ongoing' }
  | { kind: 'win'; winner: Side; reason: 'no-moves' | 'resignation' }
  | { kind: 'draw'; reason: DrawReason };

export interface PlayedMove {
  move: Move;
  /** Notation du coup (« 32-28 », « 28x17 »). */
  notation: string;
  side: Side;
  /** Vrai si c'est une dame qui a joué. */
  byKing: boolean;
}

/** Une partie : suite de positions, coups joués, annulation, fin de partie. */
export class Game {
  private readonly positions: Position[];
  private readonly played: PlayedMove[] = [];
  private legalCache: Move[] | null = null;
  /** Camp qui a abandonné, s'il y en a un. */
  private resignedSide: Side | null = null;

  constructor(
    start: Position = initialPosition(),
    /** Règles du jeu (internationales par défaut). */
    readonly rules: Readonly<Rules> = INTERNATIONAL,
  ) {
    assertSupported(rules);
    this.positions = [start];
  }

  get position(): Position {
    return this.positions[this.positions.length - 1];
  }

  get startPosition(): Position {
    return this.positions[0];
  }

  get history(): readonly PlayedMove[] {
    return this.played;
  }

  get turn(): Side {
    return this.position.turn;
  }

  legalMoves(): Move[] {
    if (!this.legalCache) this.legalCache = generateMoves(this.position, this.rules);
    return this.legalCache;
  }

  /** Joue un coup (objet Move ou texte « 32-28 »). Lève une erreur si le coup est illégal. */
  play(input: Move | string): PlayedMove {
    const status = this.status();
    if (status.kind !== 'ongoing') throw new Error('La partie est terminée.');
    const legal = this.legalMoves();
    const move =
      typeof input === 'string'
        ? parseMove(this.position, input)
        : (legal.find((m) => sameMove(m, input) && samePath(m, input)) ??
          legal.find((m) => sameMove(m, input)) ??
          null);
    if (!move) throw new Error(`Coup illégal : ${typeof input === 'string' ? input : moveToString(input)}`);
    const before = this.position;
    const record: PlayedMove = {
      move,
      notation: moveToString(move, legal),
      side: before.turn,
      byKing: isKing(before.board[move.from]),
    };
    this.positions.push(applyMove(before, move, this.rules));
    this.played.push(record);
    this.legalCache = null;
    return record;
  }

  /** Abandon d'un camp : l'adversaire gagne. */
  resign(side: Side): void {
    if (this.status().kind !== 'ongoing') throw new Error('La partie est terminée.');
    this.resignedSide = side;
  }

  /** Retire un abandon. Renvoie vrai s'il y en avait un. */
  cancelResignation(): boolean {
    const had = this.resignedSide !== null;
    this.resignedSide = null;
    return had;
  }

  /** Annule le dernier demi-coup (et un éventuel abandon). Renvoie le coup annulé, ou undefined. */
  undo(): PlayedMove | undefined {
    if (this.resignedSide !== null) this.resignedSide = null;
    if (this.played.length === 0) return undefined;
    this.positions.pop();
    this.legalCache = null;
    return this.played.pop();
  }

  status(): GameStatus {
    const pos = this.position;
    if (this.resignedSide !== null) {
      return { kind: 'win', winner: this.resignedSide === WHITE ? BLACK : WHITE, reason: 'resignation' };
    }
    if (this.legalMoves().length === 0) {
      return { kind: 'win', winner: pos.turn === WHITE ? BLACK : WHITE, reason: 'no-moves' };
    }

    const key = positionKey(pos);
    let occurrences = 0;
    for (const p of this.positions) if (positionKey(p) === key) occurrences++;
    if (occurrences >= 3) return { kind: 'draw', reason: 'threefold-repetition' };

    const limit = endgameLimit(pos);
    if (limit > 0) {
      const signature = materialSignature(pos);
      let start = this.positions.length - 1;
      while (
        start > 0 &&
        endgameLimit(this.positions[start - 1]) === limit &&
        materialSignature(this.positions[start - 1]) === signature
      ) {
        start--;
      }
      const plies = this.positions.length - 1 - start;
      if (plies >= 2 * limit) return { kind: 'draw', reason: limit === 16 ? 'endgame-16' : 'endgame-5' };
    }

    let kingOnlyPlies = 0;
    for (let i = this.played.length - 1; i >= 0; i--) {
      const pm = this.played[i];
      if (!pm.byKing || pm.move.captures.length > 0) break;
      kingOnlyPlies++;
    }
    if (kingOnlyPlies >= 50) return { kind: 'draw', reason: 'twenty-five-moves' };

    return { kind: 'ongoing' };
  }
}

/**
 * Finales réglementées (une dame seule en défense) :
 * 16 coups chacun si l'attaquant a 3 pièces dont au moins une dame,
 * 5 coups chacun s'il a 1 ou 2 pièces dont au moins une dame. Sinon 0.
 */
export function endgameLimit(pos: Position): number {
  const w = countMaterial(pos, WHITE);
  const b = countMaterial(pos, BLACK);
  for (const [strong, weak] of [
    [w, b],
    [b, w],
  ]) {
    if (weak.kings === 1 && weak.men === 0 && strong.kings >= 1) {
      const n = strong.kings + strong.men;
      if (n === 3) return 16;
      if (n <= 2) return 5;
    }
  }
  return 0;
}

function materialSignature(pos: Position): string {
  const w = countMaterial(pos, WHITE);
  const b = countMaterial(pos, BLACK);
  return `${w.men + w.kings}/${b.men + b.kings}`;
}

function samePath(a: Move, b: Move): boolean {
  return a.path.length === b.path.length && a.path.every((sq, i) => sq === b.path[i]);
}
