import type { CSSProperties, ReactNode } from 'react';
import flowerSrc from '../assets/fleur-seule.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { coordToSquare, isKing, type Move, type Position } from '../engine';
import { usePrefs } from './prefs';

export interface BoardProps {
  position: Position;
  /** Case de départ et cases intermédiaires déjà choisies. */
  selectedPath: number[];
  targets: Set<number>;
  /** Pièces qui seront prises par la rafle en cours de sélection. */
  pendingCaptures: Set<number>;
  /** Pièces qui doivent prendre (mises en évidence quand la prise est obligatoire). */
  mustCaptureFrom: Set<number>;
  /** Case montrée par l'indice. */
  hintSquare: number | null;
  lastMove: Move | null;
  flipped: boolean;
  showNumbers: boolean;
  disabled: boolean;
  onSquareClick: (sq: number) => void;
  /** Contenu affiché par-dessus le plateau (fin de partie). */
  overlay?: ReactNode;
  /** Classes supplémentaires par case (écran d'analyse : coup joué, meilleur coup). */
  marks?: ReadonlyMap<number, string>;
}

export function Board(props: BoardProps) {
  const { position, selectedPath, targets, pendingCaptures, mustCaptureFrom, lastMove, flipped } = props;
  // Un écran peut masquer les numéros (leçons) ; le réglage du Profil les masque partout.
  const showNumbers = props.showNumbers && usePrefs().showNumbers;
  const lastSquares = new Set(lastMove ? lastMove.path : []);

  const cells = [];
  for (let vr = 0; vr < 10; vr++) {
    for (let vc = 0; vc < 10; vc++) {
      const r = flipped ? 9 - vr : vr;
      const c = flipped ? 9 - vc : vc;
      // Position dans la texture de marbre : continue sur tout le plateau, comme dans la maquette.
      const style = { '--r': vr, '--c': vc } as CSSProperties;
      const sq = coordToSquare(r, c);
      if (!sq) {
        cells.push(<div key={`${r}-${c}`} className="sq light" style={style} aria-hidden="true" />);
        continue;
      }
      const piece = position.board[sq];
      const classes = ['sq', 'dark'];
      if (selectedPath[0] === sq) classes.push('selected');
      else if (selectedPath.includes(sq)) classes.push('via');
      if (targets.has(sq)) classes.push('target');
      if (lastSquares.has(sq)) classes.push('last');
      if (props.hintSquare === sq) classes.push('hint');
      if (!props.disabled && mustCaptureFrom.has(sq) && selectedPath.length === 0) classes.push('must');
      const mark = props.marks?.get(sq);
      if (mark) classes.push(mark);

      let label = `Case ${sq}`;
      if (piece !== 0) label += `, ${piece > 0 ? 'blanc' : 'noir'}${isKing(piece) ? ' (dame)' : ''}`;
      if (mark === 'danger') label += ', en danger';
      if (mark === 'threat') label += ', arrivée de la prise adverse';

      cells.push(
        <button
          key={sq}
          type="button"
          className={classes.join(' ')}
          style={style}
          onClick={() => props.onSquareClick(sq)}
          disabled={props.disabled}
          aria-label={label}
        >
          {showNumbers && <span className="num">{sq}</span>}
          {piece !== 0 && (
            <span
              className={['piece', isKing(piece) ? 'king' : '', pendingCaptures.has(sq) ? 'doomed' : '']
                .filter(Boolean)
                .join(' ')}
            >
              {isKing(piece) && <img className="under" src={piece > 0 ? pieceGold : pieceBlack} alt="" />}
              <img src={piece > 0 ? pieceGold : pieceBlack} alt="" />
              {isKing(piece) && (
                <svg className={`crown ${piece > 0 ? 'on-gold' : 'on-black'}`} viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z" />
                </svg>
              )}
            </span>
          )}
          {targets.has(sq) && <span className="diamond" />}
          {mark === 'threat' && <span className="diamond threat" aria-hidden="true" />}
        </button>,
      );
    }
  }

  return (
    <div className="board-frame">
      <img className="corner-flower tl" src={flowerSrc} alt="" />
      <img className="corner-flower br" src={flowerSrc} alt="" />
      <div className="board" role="grid" aria-label="Damier">
        {cells}
      </div>
      {props.overlay}
    </div>
  );
}

