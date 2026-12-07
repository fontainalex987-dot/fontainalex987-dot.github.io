import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { playMoveEffects } from './boardFx';
import flowerSrc from '../assets/fleur-seule.png';
import pieceBlack from '../assets/piece-noir.png';
import pieceGold from '../assets/piece-or.png';
import { coordToSquare, isKing, squareToCoord, type Move, type Position } from '../engine';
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
  /** Flèches tracées sur le plateau (réponse dangereuse en rouge, coup plus sûr en vert). */
  arrows?: readonly BoardArrow[];
  /**
   * Active sons et animations (partie en cours) : nombre de demi-coups joués. Quand il augmente, le dernier coup
   * (`lastMove`) est animé et sonorisé. Absent = plateau muet (analyse, leçons).
   */
  effectKey?: number;
}

export interface BoardArrow {
  /** Cases suivies par la flèche (départ, étapes, arrivée). */
  path: readonly number[];
  kind: 'bad' | 'ok';
}

export function Board(props: BoardProps) {
  const { position, selectedPath, targets, pendingCaptures, mustCaptureFrom, lastMove, flipped } = props;
  // Un écran peut masquer les numéros (leçons) ; le réglage du Profil les masque partout.
  const showNumbers = props.showNumbers && usePrefs().showNumbers;
  const lastSquares = new Set(lastMove ? lastMove.path : []);
  const boardRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const previous = useRef<{ key: number; position: Position } | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = { key: props.effectKey ?? -1, position };
    if (props.effectKey === undefined || !before || props.effectKey <= before.key || !lastMove || !boardRef.current) return;
    const promoted = Math.abs(before.position.board[lastMove.from]) === 1 && Math.abs(position.board[lastMove.to]) === 2;
    playMoveEffects({ board: boardRef.current, frame: frameRef.current, move: lastMove, promoted });
  }, [props.effectKey, position, lastMove]);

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
          data-sq={sq}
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
    <div className="board-frame" ref={frameRef}>
      <img className="corner-flower tl" src={flowerSrc} alt="" />
      <img className="corner-flower br" src={flowerSrc} alt="" />
      <div className="board" role="grid" aria-label="Damier" ref={boardRef}>
        {cells}
        {props.arrows && props.arrows.length > 0 && <ArrowLayer arrows={props.arrows} flipped={flipped} />}
      </div>
      {props.overlay}
    </div>
  );
}


/** Centre d'une case en pourcentage du plateau (0 à 100), selon l'orientation. */
function centerOf(sq: number, flipped: boolean): { x: number; y: number } {
  const { r, c } = squareToCoord(sq);
  const vr = flipped ? 9 - r : r;
  const vc = flipped ? 9 - c : c;
  return { x: (vc + 0.5) * 10, y: (vr + 0.5) * 10 };
}

/** Flèches par-dessus le plateau : ne captent aucun clic. */
function ArrowLayer({ arrows, flipped }: { arrows: readonly BoardArrow[]; flipped: boolean }) {
  return (
    <svg className="arrow-layer" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        {(['bad', 'ok'] as const).map((k) => (
          <marker key={k} id={`arrowhead-${k}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto">
            <path d="M0 0L10 5L0 10z" className={`arrow-head ${k}`} />
          </marker>
        ))}
      </defs>
      {arrows.map((a, i) => {
        const pts = a.path.map((sq) => centerOf(sq, flipped));
        if (pts.length < 2) return null;
        // La pointe s'arrête avant le centre de la dernière case, pour ne pas cacher la pièce.
        const last = pts[pts.length - 1];
        const prev = pts[pts.length - 2];
        const len = Math.hypot(last.x - prev.x, last.y - prev.y) || 1;
        const end = { x: last.x - ((last.x - prev.x) / len) * 2.4, y: last.y - ((last.y - prev.y) / len) * 2.4 };
        const d = ['M', pts[0].x, pts[0].y, ...pts.slice(1, -1).flatMap((p) => ['L', p.x, p.y]), 'L', end.x, end.y].join(' ');
        return <path key={i} d={d} className={`arrow-line ${a.kind}`} markerEnd={`url(#arrowhead-${a.kind})`} />;
      })}
    </svg>
  );
}
