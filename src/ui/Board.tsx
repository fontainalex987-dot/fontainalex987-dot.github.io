import { coordToSquare, isKing, type Move, type Position } from '../engine';

export interface BoardProps {
  position: Position;
  /** Case de départ et cases intermédiaires déjà choisies. */
  selectedPath: number[];
  targets: Set<number>;
  /** Pièces qui seront prises par la rafle en cours de sélection. */
  pendingCaptures: Set<number>;
  /** Pièces qui doivent prendre (mises en évidence quand la prise est obligatoire). */
  mustCaptureFrom: Set<number>;
  lastMove: Move | null;
  flipped: boolean;
  showNumbers: boolean;
  disabled: boolean;
  onSquareClick: (sq: number) => void;
}

export function Board(props: BoardProps) {
  const { position, selectedPath, targets, pendingCaptures, mustCaptureFrom, lastMove, flipped, showNumbers } =
    props;
  const lastSquares = new Set(lastMove ? lastMove.path : []);

  const cells = [];
  for (let vr = 0; vr < 10; vr++) {
    for (let vc = 0; vc < 10; vc++) {
      const r = flipped ? 9 - vr : vr;
      const c = flipped ? 9 - vc : vc;
      const sq = coordToSquare(r, c);
      if (!sq) {
        cells.push(<div key={`${r}-${c}`} className="sq light" aria-hidden="true" />);
        continue;
      }
      const piece = position.board[sq];
      const classes = ['sq', 'dark'];
      if (selectedPath[0] === sq) classes.push('selected');
      else if (selectedPath.includes(sq)) classes.push('via');
      if (targets.has(sq)) classes.push('target');
      if (lastSquares.has(sq)) classes.push('last');
      if (!props.disabled && mustCaptureFrom.has(sq) && selectedPath.length === 0) classes.push('must');

      let label = `Case ${sq}`;
      if (piece !== 0) label += `, ${piece > 0 ? 'blanc' : 'noir'}${isKing(piece) ? ' (dame)' : ''}`;

      cells.push(
        <button
          key={sq}
          type="button"
          className={classes.join(' ')}
          onClick={() => props.onSquareClick(sq)}
          disabled={props.disabled}
          aria-label={label}
        >
          {showNumbers && <span className="num">{sq}</span>}
          {piece !== 0 && (
            <span
              className={[
                'piece',
                piece > 0 ? 'white' : 'black',
                isKing(piece) ? 'king' : '',
                pendingCaptures.has(sq) ? 'doomed' : '',
              ].join(' ')}
            >
              {isKing(piece) && <span className="crown">♛</span>}
            </span>
          )}
          {targets.has(sq) && piece === 0 && <span className="dot" />}
        </button>,
      );
    }
  }

  return (
    <div className="board" role="grid" aria-label="Damier">
      {cells}
    </div>
  );
}
