import { useMemo, useState } from 'react';
import type { MoveFacts } from '../../analysis/analyze';
import { applyMove, generateMoves, moveToString, parseFEN } from '../../engine';
import { CHAPTERS, lessonById } from '../../learn/curriculum';
import { draw, examSet, hasExercises, pool, type LessonExercise } from '../../learn/gen';
import { Board, type BoardArrow } from '../Board';
import { ExercisePlayer, type ExerciseResult } from './ExercisePlayer';
import { Hib, Icon, Star, Stars, c } from './kit';

export type PlayerMode = { type: 'lesson'; lessonId: string } | { type: 'exam'; chapter: number };

export interface LessonPlayerProps {
  mode: PlayerMode;
  judge: (fen: string, move: string) => Promise<MoveFacts | null>;
  onClose: () => void;
  /** Leçon réussie (au moins 3 exercices sur 4, au plus un avec indice) : étoiles de 1 à 3. */
  onLessonDone: (lessonId: string, stars: number) => void;
  /** Épreuve terminée. */
  onExamDone: (chapter: number, score: number, passed: boolean) => void;
  /** Un exercice raté : il reviendra plus tard (révision espacée). */
  onMissed: (exercise: LessonExercise) => void;
}

export const LESSON_EXERCISES = 4;
export const EXAM_EXERCISES = 10;
export const CATCHUP_EXERCISES = 3;

/** Réussite d'une leçon : 3 exercices sur 4 au moins (2 étoiles ou plus), dont au plus un avec indice. */
export function lessonPassed(results: readonly ExerciseResult[]): boolean {
  const ok = results.filter((r) => r.solved && r.stars >= 2).length;
  const hints = results.filter((r) => r.hinted).length;
  return ok >= 3 && hints <= 1;
}

/** Étoiles de la leçon : moyenne des étoiles des exercices, de 1 à 3. */
export function lessonStars(results: readonly ExerciseResult[]): number {
  if (!results.length) return 1;
  const mean = results.reduce((n, r) => n + (r.solved ? r.stars : 1), 0) / results.length;
  return Math.min(3, Math.max(1, Math.round(mean)));
}

type Phase = 'retain' | 'demo' | 'exercises' | 'summary' | 'catchup';

const NO = new Set<number>();

/** Démonstration en 3 temps, commentée par le coach, sur le vrai plateau. */
function Demo({ exercise, retain, onDone }: { exercise: LessonExercise; retain: string; onDone: () => void }) {
  const [beat, setBeat] = useState(0);
  const start = useMemo(() => parseFEN(exercise.fen), [exercise]);
  const a = exercise.answer;
  const first = a.type === 'move' ? a.accepted[0] : null;
  const shown = beat >= 1 && first ? applyMove(start, first) : start;
  const marks = new Map<number, string>();
  if (beat >= 1 && a.type === 'squares') for (const s of a.squares) marks.set(s, 'mark-best');
  const arrows: BoardArrow[] = beat === 1 && first ? [{ path: first.path, kind: 'ok' }] : [];
  const texts = [
    { title: 'Voici la position', text: exercise.prompt },
    {
      title: 'Voici la réponse',
      text: `${first ? `Le coup : ${moveToString(first, generateMoves(start))}. ` : a.type === 'choice' ? `Réponse : ${a.options[a.correct]}. ` : a.type === 'number' ? `Réponse : ${a.value}. ` : ''}${exercise.explain}`,
    },
    { title: 'À retenir', text: retain },
  ];
  return (
    <div className={c('fbody')}>
      <div className={c('bhost')} style={{ ['--board' as string]: 'var(--lesson-board)' }}>
        <Board
          position={shown}
          selectedPath={[]}
          targets={NO}
          pendingCaptures={NO}
          mustCaptureFrom={NO}
          hintSquare={beat === 0 ? (exercise.focus ?? null) : null}
          lastMove={beat >= 1 ? first : null}
          flipped={false}
          showNumbers
          disabled
          onSquareClick={() => {}}
          marks={marks}
          arrows={arrows}
          effectKey={beat}
        />
      </div>
      <div className={c('panel glass')}>
        <div className={c('who')}>
          <Hib size={30} />
          <span>Démonstration · temps {beat + 1} sur 3</span>
        </div>
        <h2 className={c('ch')}>{texts[beat].title}</h2>
        <p className={c('cp')}>{texts[beat].text}</p>
        <button type="button" className={c('btn full')} onClick={() => (beat < 2 ? setBeat(beat + 1) : onDone())}>
          {beat < 2 ? 'Suivant' : 'Passer aux exercices'}
        </button>
      </div>
    </div>
  );
}

/**
 * Lecteur plein écran d'une leçon (à retenir, démonstration, 4 exercices, résumé) ou d'une épreuve
 * (10 exercices mélangés, sans indice, un seul essai ; en cas d'échec, rattrapage de 3 exercices).
 */
export function LessonPlayer({ mode, judge, onClose, onLessonDone, onExamDone, onMissed }: LessonPlayerProps) {
  const lesson = mode.type === 'lesson' ? lessonById(mode.lessonId) : null;
  const chapter = mode.type === 'exam' ? CHAPTERS.find((ch) => ch.n === mode.chapter)! : lesson!.chapter;
  const lessonIds = useMemo(() => chapter.lessons.map((l) => l.id), [chapter]);
  const [attempt, setAttempt] = useState(1);
  const seed = useMemo(() => attempt * 7919 + (mode.type === 'exam' ? mode.chapter : Number(mode.lessonId.replace('.', ''))), [attempt, mode]);
  const [phase, setPhase] = useState<Phase>(mode.type === 'lesson' ? 'retain' : 'exercises');
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<ExerciseResult[]>([]);
  const [catchupIds, setCatchupIds] = useState<string[]>([]);
  const [catchupIndex, setCatchupIndex] = useState(0);
  const [reported, setReported] = useState(false);

  const exercises = useMemo(
    () => (mode.type === 'lesson' ? draw(mode.lessonId, LESSON_EXERCISES, seed) : examSet(lessonIds, EXAM_EXERCISES, seed)),
    [mode, lessonIds, seed],
  );
  const catchup = useMemo(
    () => (catchupIds.length ? catchupIds.flatMap((id, i) => draw(id, 1, seed + i * 31 + attempt)).slice(0, CATCHUP_EXERCISES) : []),
    [catchupIds, seed, attempt],
  );
  const demo = mode.type === 'lesson' ? pool(mode.lessonId)[0] : null;
  const total = phase === 'catchup' ? catchup.length : exercises.length;

  const title = mode.type === 'lesson' ? lesson!.lesson.title : chapter.exam.title;
  const kicker = mode.type === 'lesson' ? `Chapitre ${chapter.roman} · Leçon ${lesson!.lesson.id}` : `Chapitre ${chapter.roman} · Épreuve`;

  const missed = (r: ExerciseResult) => {
    if (!r.solved || r.stars < 3) onMissed(r.exercise);
  };

  const finishExercise = (r: ExerciseResult) => {
    missed(r);
    if (phase === 'catchup') {
      if (catchupIndex + 1 < catchup.length) setCatchupIndex(catchupIndex + 1);
      else retry();
      return;
    }
    const next = [...results, r];
    setResults(next);
    if (index + 1 < exercises.length) setIndex(index + 1);
    else setPhase('summary');
  };

  const retry = () => {
    setAttempt((n) => n + 1);
    setResults([]);
    setIndex(0);
    setCatchupIndex(0);
    setReported(false);
    setPhase(mode.type === 'lesson' ? 'demo' : 'exercises');
  };

  // Bilan d'une épreuve.
  const score = results.filter((r) => r.solved).length;
  const pass = chapter.exam.pass;
  const examPassed = mode.type === 'exam' && score >= Math.min(pass, exercises.length);
  const passed = mode.type === 'lesson' ? lessonPassed(results) : examPassed;
  const weakLessons = [...new Set(results.filter((r) => !r.solved).map((r) => r.exercise.lessonId))];

  const confirm = () => {
    if (reported) return;
    setReported(true);
    if (mode.type === 'lesson' && passed) onLessonDone(mode.lessonId, lessonStars(results));
    if (mode.type === 'exam') onExamDone(mode.chapter, score, examPassed);
  };

  const noPool = mode.type === 'lesson' ? !hasExercises(mode.lessonId) : exercises.length === 0;

  const top = (
    <div className={c('ftop')}>
      <button type="button" className={c('icb')} aria-label="Fermer" onClick={onClose}>
        <Icon name="close" />
      </button>
      <div className={c('ftitle')}>
        <small>{kicker}</small>
        <b>{title}</b>
      </div>
      <div className={c('steps')} aria-label="Progression">
        {Array.from({ length: total }).map((_, i) => (
          <i key={i} className={i < (phase === 'catchup' ? catchupIndex : index) + (phase === 'summary' ? 1 : 0) ? c('on') : ''} />
        ))}
      </div>
      <span className={c('pill')} style={{ height: 36 }}>
        <Star size={20} />
        {results.reduce((n, r) => n + (r.solved ? r.stars : 0), 0)}
      </span>
    </div>
  );

  let body;
  if (noPool) {
    body = (
      <div className={c('wv')}>
        <section className={c('card glass stack')} style={{ maxWidth: 620, margin: '30px auto' }}>
          <span className={c('kick')}>Bientôt</span>
          <h2 className={c('t cz')}>{title}</h2>
          {lesson && <p className={c('s')}>{lesson.lesson.retain}</p>}
          <p className={c('s')}>
            Les exercices de cette étape ne sont pas encore prêts : aucune position n’est publiée tant que le moteur ne l’a pas validée.
          </p>
          <button type="button" className={c('btn ghost')} onClick={onClose}>
            Retour
          </button>
        </section>
      </div>
    );
  } else if (phase === 'retain' && lesson) {
    body = (
      <div className={c('wv')}>
        <section className={c('card glass stack')} style={{ maxWidth: 620, margin: '30px auto', gap: 14 }}>
          <span className={c('kick')}>À retenir</span>
          <h2 className={c('t cz')}>{lesson.lesson.title}</h2>
          <p className={c('s')} style={{ fontSize: 18, color: 'var(--v3-ink)' }}>
            {lesson.lesson.retain}
          </p>
          <p className={c('s')}>Objectif : {lesson.lesson.objective}</p>
          <button type="button" className={c('btn big full')} onClick={() => setPhase('demo')}>
            Voir la démonstration <Icon name="arrow" />
          </button>
        </section>
      </div>
    );
  } else if (phase === 'demo' && lesson && demo) {
    body = <Demo exercise={demo} retain={lesson.lesson.retain} onDone={() => setPhase('exercises')} />;
  } else if (phase === 'exercises' && exercises[index]) {
    body = <ExercisePlayer key={exercises[index].id + attempt + index} exercise={exercises[index]} allowHint={mode.type === 'lesson'} singleTry={mode.type === 'exam'} judge={judge} onFinish={finishExercise} />;
  } else if (phase === 'catchup' && catchup[catchupIndex]) {
    body = <ExercisePlayer key={catchup[catchupIndex].id + attempt} exercise={catchup[catchupIndex]} allowHint judge={judge} onFinish={finishExercise} />;
  } else {
    // Résumé
    body = (
      <div className={c('wv')}>
        <section className={c('card glass stack')} style={{ maxWidth: 620, margin: '30px auto', gap: 14, textAlign: 'center', alignItems: 'center' }}>
          {mode.type === 'lesson' && passed && (
            <>
              <Hib size={70} />
              <h2 className={c('t cz')}>Leçon réussie</h2>
              <Stars n={lessonStars(results)} />
              <p className={c('s')}>À retenir : {lesson!.lesson.retain}</p>
            </>
          )}
          {mode.type === 'lesson' && !passed && (
            <>
              <h2 className={c('t cz')}>Presque.</h2>
              <p className={c('s')}>Il faut réussir 3 exercices sur 4, avec au plus un indice. Refais la leçon : la démonstration revient, avec de nouveaux exercices.</p>
            </>
          )}
          {mode.type === 'exam' && examPassed && (
            <>
              <Hib size={70} />
              <h2 className={c('t cz')}>Épreuve réussie</h2>
              <p className={c('s')}>
                {score} sur {exercises.length}. Le chapitre suivant est ouvert.
              </p>
              {chapter.exam.partB && <p className={c('s')}>Partie B à jouer ensuite : {chapter.exam.partB} (elle arrive bientôt dans l’appli).</p>}
            </>
          )}
          {mode.type === 'exam' && !examPassed && (
            <>
              <h2 className={c('t cz')}>Pas encore.</h2>
              <p className={c('s')}>
                {score} sur {exercises.length} : il en faut {pass}. Les leçons à revoir :{' '}
                {weakLessons.map((id) => lessonById(id)?.lesson.title).filter(Boolean).join(', ') || 'toutes celles du chapitre'}.
              </p>
            </>
          )}
          <div className={c('ca')} style={{ width: '100%' }}>
            {passed ? (
              <button
                type="button"
                className={c('btn')}
                onClick={() => {
                  confirm();
                  onClose();
                }}
              >
                Continuer
              </button>
            ) : mode.type === 'exam' ? (
              <>
                <button
                  type="button"
                  className={c('btn ghost')}
                  onClick={() => {
                    confirm();
                    setCatchupIds(weakLessons.length ? weakLessons : lessonIds);
                    setCatchupIndex(0);
                    setPhase('catchup');
                  }}
                >
                  Rattrapage ({CATCHUP_EXERCISES} exercices)
                </button>
                <button type="button" className={c('btn')} onClick={retry}>
                  Retenter l’épreuve
                </button>
              </>
            ) : (
              <button type="button" className={c('btn')} onClick={retry}>
                Refaire la leçon
              </button>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="v3-lesson">
      {top}
      {body}
    </div>
  );
}
