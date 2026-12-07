import { useMemo, useState } from 'react';
import type { MoveFacts } from '../../analysis/analyze';
import { CHECK_LOSS } from '../../analysis/thresholds';
import { generateMoves, moveToString, parseFEN, type Move } from '../../engine';
import { check, type LessonExercise } from '../../learn/gen';
import { Board, type BoardArrow } from '../Board';
import { clickSquare, pendingCaptures, targetSquares, type Selection } from '../selection';
import { Hib, Star, c } from './kit';

export interface ExerciseResult {
  exercise: LessonExercise;
  /** 3 du premier coup sans indice, 2 avec une erreur ou un indice, 1 au-delà. */
  stars: number;
  errors: number;
  hinted: boolean;
  /** Trouvé (sinon la solution a été montrée ou l'épreuve a compté l'erreur). */
  solved: boolean;
}

/** Étoiles d'un exercice : 3 du premier coup, un indice ou une erreur coûte une étoile. */
export function starsFor(errors: number, hinted: boolean): number {
  return Math.max(1, 3 - errors - (hinted ? 1 : 0));
}

export interface ExercisePlayerProps {
  exercise: LessonExercise;
  /** Indice permis (pas dans les épreuves). */
  allowHint: boolean;
  /** Un seul essai : la première erreur termine l'exercice (épreuves). */
  singleTry?: boolean;
  /** Juge un coup avec le moteur dans le Web Worker (exercices « trouve le coup »). */
  judge: (fen: string, move: string) => Promise<MoveFacts | null>;
  onFinish: (result: ExerciseResult) => void;
}

const NO = new Set<number>();

/** Un exercice sur le vrai plateau : on cherche, le coach explique chaque erreur, on réessaie sans pénalité de temps. */
export function ExercisePlayer({ exercise, allowHint, singleTry = false, judge, onFinish }: ExercisePlayerProps) {
  const position = useMemo(() => parseFEN(exercise.fen), [exercise]);
  const legal = useMemo(() => generateMoves(position), [position]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [errors, setErrors] = useState(0);
  const [hinted, setHinted] = useState(false);
  const [phase, setPhase] = useState<'play' | 'judging' | 'right' | 'wrong' | 'shown'>('play');
  const [message, setMessage] = useState<string | null>(null);
  const a = exercise.answer;

  const finish = (solved: boolean) => onFinish({ exercise, stars: solved ? starsFor(errors, hinted) : 1, errors, hinted, solved });

  const right = (extra = '') => {
    setMessage(`Trouvé ! ${extra}${exercise.explain}`);
    setPhase('right');
  };
  const wrong = (text: string) => {
    const n = errors + 1;
    setErrors(n);
    setMessage(text);
    setPhase('wrong');
    setSelection(null);
    setPicked([]);
  };

  const tryMove = (move: Move) => {
    setSelection(null);
    if (a.type !== 'move') return;
    if (check(exercise, { move })) return right();
    if (a.judged) {
      setPhase('judging');
      void judge(exercise.fen, moveToString(move, legal)).then((f) => {
        if (f && f.loss < CHECK_LOSS) right('Ce coup vaut le meilleur. ');
        else wrong(`${moveToString(move, legal)} ne gagne pas ce qu’il faut. Regarde ce que l’adversaire est obligé de prendre, puis ce que tu peux prendre ensuite.`);
      });
      return;
    }
    wrong('Ce n’est pas le bon coup. Relis la consigne, regarde les prises possibles et réessaie.');
  };

  const onSquare = (sq: number) => {
    if (phase !== 'play' && phase !== 'wrong') return;
    if (phase === 'wrong') setPhase('play');
    if (a.type === 'squares') {
      setPicked((p) => (p.includes(sq) ? p.filter((x) => x !== sq) : [...p, sq]));
      return;
    }
    if (a.type !== 'move') return;
    const r = clickSquare(position, legal, selection, sq);
    if (r.kind === 'play') tryMove(r.move);
    else setSelection(r.selection);
  };

  const validateSquares = () => {
    if (check(exercise, { squares: picked })) right();
    else wrong(picked.length < (a.type === 'squares' ? a.squares.length : 0) ? 'Il en manque. Regarde bien chaque pion adverse et ce qu’il peut sauter.' : 'Il y en a trop, ou pas les bonnes. Réessaie.');
  };

  const answerChoice = (i: number) => (check(exercise, { choice: i }) ? right() : wrong('Pas tout à fait. Regarde ce que l’adversaire peut prendre juste après le coup.'));
  const answerNumber = (n: number) => (check(exercise, { number: n }) ? right() : wrong('Pas tout à fait : compte les pions pris jusqu’au bout de la suite.'));

  const hint = () => {
    setHinted(true);
    setMessage('Indice : regarde la pièce qui brille.');
  };

  const showSolution = () => {
    setPhase('shown');
    setMessage(`Voici la réponse. ${exercise.explain}`);
  };

  const marks = new Map<number, string>();
  if (a.type === 'squares') for (const s of picked) marks.set(s, 'mark-played');
  if (phase === 'shown') {
    if (a.type === 'squares') for (const s of a.squares) marks.set(s, 'mark-best');
    if (a.type === 'move') for (const s of a.accepted[0].path) marks.set(s, 'mark-best');
  }
  const arrows: BoardArrow[] = phase === 'shown' && a.type === 'move' ? [{ path: a.accepted[0].path, kind: 'ok' }] : [];
  const hintSquare =
    hinted && phase !== 'right' && phase !== 'shown'
      ? exercise.focus ?? (a.type === 'move' ? a.accepted[0].from : a.type === 'squares' ? a.squares[0] : null)
      : null;
  const interactive = (a.type === 'move' || a.type === 'squares') && (phase === 'play' || (phase === 'wrong' && !singleTry));

  const done = phase === 'right' || phase === 'shown';
  const stars = starsFor(errors, hinted);

  return (
    <div className={c('fbody')}>
      <div className={c('bhost')} style={{ ['--board' as string]: 'var(--lesson-board)' }}>
        <Board
          position={position}
          selectedPath={selection?.path ?? []}
          targets={a.type === 'move' && interactive ? targetSquares(legal, selection) : NO}
          pendingCaptures={a.type === 'move' && interactive ? pendingCaptures(legal, selection) : NO}
          mustCaptureFrom={NO}
          hintSquare={hintSquare}
          lastMove={null}
          flipped={false}
          showNumbers
          disabled={!interactive}
          onSquareClick={onSquare}
          marks={marks}
          arrows={arrows}
        />
      </div>

      <div className={c('panel glass')}>
        <div className={c('who')}>
          <Hib size={30} />
          <span>Ton coach</span>
        </div>
        <h2 className={c('ch')}>{exercise.prompt}</h2>
        {message && (
          <p className={c('cp')} style={{ color: phase === 'wrong' ? 'var(--v3-bad)' : undefined }}>
            {message}
          </p>
        )}
        {phase === 'judging' && <p className={c('cp')}>Je regarde ton coup…</p>}

        {a.type === 'squares' && !done && (
          <button type="button" className={c('btn')} disabled={picked.length === 0} onClick={validateSquares}>
            Valider ({picked.length})
          </button>
        )}
        {a.type === 'choice' && !done && (
          <div className={c('ca')}>
            {a.options.map((o, i) => (
              <button key={o} type="button" className={c('btn ghost')} onClick={() => answerChoice(i)}>
                {o}
              </button>
            ))}
          </div>
        )}
        {a.type === 'number' && !done && (
          <div className={c('ca')}>
            {a.options.map((n) => (
              <button key={n} type="button" className={c('btn ghost')} onClick={() => answerNumber(n)}>
                {n > 0 && a.options.some((x) => x < 0) ? `+${n}` : n}
              </button>
            ))}
          </div>
        )}

        {!done && (
          <div className={c('ca')}>
            {allowHint && !hinted && a.type !== 'choice' && a.type !== 'number' && (
              <button type="button" className={c('btn ghost')} onClick={hint}>
                Indice (−1 étoile)
              </button>
            )}
            {phase === 'wrong' && errors >= 2 && !singleTry && (
              <button type="button" className={c('btn ghost')} onClick={showSolution}>
                Voir la solution
              </button>
            )}
            {phase === 'wrong' && singleTry && (
              <button type="button" className={c('btn')} onClick={showSolution}>
                Voir la réponse
              </button>
            )}
          </div>
        )}

        {done && (
          <>
            {phase === 'right' && (
              <div className={c('sb')} aria-label={`${stars} étoiles`}>
                {[0, 1, 2].map((i) => (
                  <Star key={i} filled={i < stars} size={30} />
                ))}
              </div>
            )}
            <button type="button" className={c('btn full')} onClick={() => finish(phase === 'right')}>
              Suite
            </button>
          </>
        )}
      </div>
    </div>
  );
}
