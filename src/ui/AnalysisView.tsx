import { useMemo, useState } from 'react';
import { LEVELS } from '../ai/levels';
import { toReview, type GameAnalysis, type MoveAnalysis, type MoveFacts } from '../analysis/analyze';
import { GAME_NOTE, GAME_PROMPT_LIMIT, gamePrompt, movePrompt } from '../analysis/claudePrompt';
import { explainMove, lossText } from '../analysis/explain';
import {
  adviceFor,
  decisiveMoment,
  dotTone,
  goodMoveLabel,
  goodMoveValue,
  momentShort,
  momentTitle,
  momentWhy,
  otherMistakes,
  questionFor,
  timeline,
  wellPlayedMoves,
} from '../analysis/review';
import { applyMove, parseFEN, parseMove, type Position } from '../engine';
import type { SavedGame } from '../storage/games';
import { restore } from '../storage/games';
import { Board } from './Board';
import { ClaudeBox } from './ClaudeBox';
import { GameReplay } from './GameReplay';
import { Icon } from './icons';
import { sideName } from './labels';

export interface AnalysisProgress {
  done: number;
  total: number;
}

export interface AnalysisViewProps {
  saved: SavedGame;
  analysis: GameAnalysis | null;
  progress: AnalysisProgress | null;
  error?: string;
  flipped: boolean;
  onClose: () => void;
  onNewGame: () => void;
  /** Enregistre la réponse de Claude recollée (texte vide = effacer). */
  onSaveNote: (key: string, text: string) => void;
  /** Nouvelle partie contre l'ordinateur depuis la position d'avant ce coup. */
  onReplay: (m: MoveAnalysis) => void;
  /** S'entraîner tout de suite sur cette position (Académie). */
  onExercise: (m: MoveAnalysis) => void;
  /** Juge un coup proposé pendant le rejeu (moteur). */
  onJudge: (fen: string, move: string) => Promise<MoveFacts | null>;
  /** Un moment du bilan est terminé (retrouvé ou non) : il part dans la révision espacée. */
  onTried: (m: MoveAnalysis, found: boolean, firstTry: boolean) => void;
  /** Ouvre une leçon du parcours (conseil final). */
  onOpenLesson: (lessonId: string) => void;
  /** Une fleur a éclos grâce à cette partie (mission « Jouer » du jour). */
  flower: boolean;
}

type Moment = 'before' | 'played' | 'best';

const NO_SQUARES = new Set<number>();

function resultOf(saved: SavedGame): { label: string; tone: 'win' | 'loss' | 'draw' } {
  const r = saved.result;
  if (!r) return { label: 'EN COURS', tone: 'draw' };
  if (r.kind === 'draw') return { label: 'PARTIE NULLE', tone: 'draw' };
  if (saved.mode === 'pvp') return { label: `VICTOIRE DES ${sideName(r.winner).toUpperCase()}`, tone: 'win' };
  return r.winner === saved.humanSide ? { label: 'VICTOIRE', tone: 'win' } : { label: 'DÉFAITE', tone: 'loss' };
}

function metaLine(saved: SavedGame): string {
  const moves = Math.ceil(saved.moves.length / 2);
  const parts = [`${moves} coup${moves > 1 ? 's' : ''}`];
  parts.push(saved.mode === 'ai' ? LEVELS[saved.level].label : 'Deux joueurs');
  const date = new Date(saved.createdAt);
  if (!Number.isNaN(date.getTime())) {
    parts.push(date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
  }
  return parts.join(' · ');
}

function positionAt(m: MoveAnalysis, moment: Moment): Position {
  const pos = parseFEN(m.fenBefore);
  if (moment === 'before') return pos;
  const move = parseMove(pos, moment === 'played' ? m.played : m.best);
  return move ? applyMove(pos, move) : pos;
}

export function AnalysisView(props: AnalysisViewProps) {
  const { saved, analysis, progress, error, flipped } = props;
  const good = useMemo(() => (analysis ? wellPlayedMoves(analysis) : []), [analysis]);
  const review = useMemo(() => (analysis ? toReview(analysis) : []), [analysis]);
  const decisive = useMemo(() => (analysis ? decisiveMoment(analysis) : null), [analysis]);
  // Trois moments clés au plus : le décisif, puis les deux erreurs suivantes les plus coûteuses.
  const others = useMemo(() => (analysis ? otherMistakes(analysis, decisive, 2) : []), [analysis, decisive]);
  const advice = useMemo(() => (analysis ? adviceFor(analysis) : null), [analysis]);
  const dots = useMemo(() => (analysis ? timeline(analysis) : []), [analysis]);
  const [selectedPly, setSelectedPly] = useState<number | null>(null);
  const [moment, setMoment] = useState<Moment>('before');
  /** Rejeu en cours : toute la partie, ou un seul moment (« Retrouve le bon coup »). */
  const [replay, setReplay] = useState<{ only?: MoveAnalysis } | null>(null);
  const replaying = replay !== null;

  const selected = analysis?.moves.find((m) => m.ply === selectedPly) ?? decisive ?? review[0] ?? good[0] ?? null;
  const finalPosition = useMemo(() => {
    try {
      return restore(saved).position;
    } catch {
      return parseFEN(saved.startFen);
    }
  }, [saved]);

  const isReview = selected?.verdict === 'instinctive' || selected?.verdict === 'inaccuracy';
  const position = selected ? positionAt(selected, moment) : finalPosition;
  // Coup joué : rouge s'il est à revoir, or sinon ; meilleur coup : vert.
  const playedMark = isReview ? 'mark-played bad' : 'mark-played';
  const marks = new Map<number, string>();
  if (selected && moment === 'before') {
    for (const sq of selected.bestPath) marks.set(sq, 'mark-best');
    for (const sq of selected.playedPath) marks.set(sq, selected.played === selected.best ? 'mark-best' : playedMark);
  } else if (selected) {
    const path = moment === 'played' ? selected.playedPath : selected.bestPath;
    for (const sq of path) marks.set(sq, moment === 'played' && selected.played !== selected.best ? playedMark : 'mark-best');
  }

  const select = (m: { ply: number }) => {
    setSelectedPly(m.ply);
    setMoment('before');
    // Sur téléphone, le plateau est au-dessus des listes : on remonte pour voir la position.
    if (window.matchMedia('(max-width: 1199px)').matches) window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const result = resultOf(saved);
  const s = analysis?.summary;
  const notes = saved.claudeNotes ?? {};
  const moveNote = selected ? notes[String(selected.ply)] : undefined;
  const isDecisive = selected !== null && decisive !== null && selected.ply === decisive.ply;
  const selectedTone = selected ? dotTone(selected) : 'good';
  // Étiquette du moment décisif sous la frise, placée sous son point.
  const decisiveIndex = decisive ? dots.findIndex((d) => d.ply === decisive.ply) : -1;
  const decisiveLeft = dots.length > 1 && decisiveIndex >= 0 ? Math.min(80, Math.max(20, (100 * decisiveIndex) / (dots.length - 1))) : 50;

  return (
    <div className="analysis">
      <header className="an-header">
        <button type="button" className="chip-btn" onClick={props.onClose}>
          <Icon name="back" size={18} color="#E8C676" />
          Retour au plateau
        </button>
        <h1>Bilan de la partie</h1>
        <span className="an-sub">Où ça a basculé, et ce qu’il faut retenir</span>
      </header>

      <section className="an-card an-result">
        <div className="an-result-main">
          <span className={`an-result-label tone-${result.tone}`}>{result.label}</span>
          <span className="an-meta">
            {metaLine(saved)}
            {saved.hintsUsed > 0 ? ` · ${saved.hintsUsed} indice${saved.hintsUsed > 1 ? 's' : ''}` : ''}
          </span>
        </div>
        <div className="an-stats">
          <div className="an-stat">
            <strong className={s && s.instinctive > 0 ? 'tone-loss' : ''}>{s ? s.instinctive : '–'}</strong>
            <span>coup{s && s.instinctive > 1 ? 's' : ''} à revoir</span>
          </div>
          <div className="an-stat">
            <strong className="tone-win">{s && s.analyzed ? `${s.accuracy} %` : '–'}</strong>
            <span>coups solides</span>
          </div>
          <div className="an-stat" title={props.flower ? 'Mission « Jouer » du jour accomplie.' : 'La fleur « Jouer » du jour est déjà éclose, ou la partie ne compte pas (partie à deux, trop courte).'}>
            <strong className={props.flower ? 'tone-win' : ''}>{props.flower ? '+1' : '–'}</strong>
            <span>fleur gagnée</span>
          </div>
        </div>
      </section>

      {analysis && dots.length > 0 && (
        <section className="an-card an-timeline">
          <div className="an-timeline-head">
            <h2>Comment la partie s’est jouée</h2>
            <span className="an-meta">1 point = 1 de tes coups</span>
            {review.length > 0 && !replaying && (
              <button type="button" className="gold-btn an-replay-btn" onClick={() => setReplay({})}>
                Rejeu : trouve les bons coups
              </button>
            )}
          </div>
          <div className="an-dots" role="list">
            {dots.map((d) => (
              <button
                key={d.ply}
                type="button"
                role="listitem"
                className={`an-dot d-${d.tone} ${selected?.ply === d.ply ? 'current' : ''} ${decisive?.ply === d.ply ? 'decisive' : ''}`}
                title={`Coup ${d.moveNumber}`}
                aria-label={`Coup ${d.moveNumber} : ${TONE_FR[d.tone]}`}
                onClick={() => {
                  setReplay(null);
                  select(d);
                }}
              />
            ))}
          </div>
          <div className="an-dots-labels">
            <span>Coup {dots[0].moveNumber}</span>
            {decisive && (
              <span className="an-dots-decisive" style={{ left: `${decisiveLeft}%` }}>
                Coup {decisive.moveNumber} · {momentShort(decisive)}
              </span>
            )}
            <span>Coup {dots[dots.length - 1].moveNumber}</span>
          </div>
        </section>
      )}

      {replaying && analysis ? (
        <GameReplay
          saved={saved}
          analysis={analysis}
          flipped={flipped}
          onJudge={props.onJudge}
          onExit={() => setReplay(null)}
          onlyMoment={replay?.only}
          onTried={props.onTried}
        />
      ) : (
        <div className="an-grid">
          <div className="an-board">
            <Board
              position={position}
              selectedPath={[]}
              targets={NO_SQUARES}
              pendingCaptures={NO_SQUARES}
              mustCaptureFrom={NO_SQUARES}
              hintSquare={null}
              lastMove={null}
              flipped={flipped}
              showNumbers
              disabled
              onSquareClick={() => {}}
              marks={marks}
            />
            {selected && (
              <div className="an-moments" role="group" aria-label="Position affichée">
                <button type="button" aria-pressed={moment === 'before'} onClick={() => setMoment('before')}>
                  Avant le coup
                </button>
                <button type="button" aria-pressed={moment === 'played'} onClick={() => setMoment('played')}>
                  Après {selected.played}
                </button>
                {selected.best !== selected.played && (
                  <button type="button" aria-pressed={moment === 'best'} onClick={() => setMoment('best')}>
                    Après {selected.best}
                  </button>
                )}
              </div>
            )}
            {selected && selected.best !== selected.played && (
              <p className="an-legend">
                <span className={`dot played ${isReview ? 'bad' : ''}`} /> coup joué <span className="dot best" /> meilleur coup
              </p>
            )}
          </div>

          <div className="an-col">
            {!analysis && (
              <section className="an-card an-pending">
                {error ? (
                  <p className="tone-loss">Analyse impossible : {error}</p>
                ) : (
                  <>
                    <p>L’ordinateur rejoue ta partie et compare chacun de tes coups au meilleur coup qu’il trouve…</p>
                    <div className="an-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress?.total ?? 1} aria-valuenow={progress?.done ?? 0}>
                      <span style={{ width: `${progress && progress.total ? (100 * progress.done) / progress.total : 0}%` }} />
                    </div>
                    <p className="an-meta">{progress ? `${progress.done} / ${progress.total} coups` : 'Préparation…'}</p>
                  </>
                )}
              </section>
            )}

            {analysis && selected && (
              <section className={`an-card an-moment t-${selectedTone}`}>
                <span className="an-moment-label">
                  <span className="an-moment-dot" aria-hidden="true" />
                  {isDecisive ? 'Moment décisif' : TONE_FR[selectedTone]} · coup {selected.moveNumber}
                  {saved.mode === 'pvp' ? ` (${sideName(selected.side)})` : ''}
                </span>
                <h2 className="an-moment-title">{momentTitle(selected)}</h2>
                {moveNote ? (
                  explainMove(selected).map((line, i) => <p key={i}>{line}</p>)
                ) : (
                  <p>{momentWhy(selected)}</p>
                )}
                {isReview && (
                  <p className="an-moment-question">
                    <b>À retenir :</b> {questionFor(selected)}
                  </p>
                )}
                {isReview && (
                  <button type="button" className="start-btn an-find" onClick={() => setReplay({ only: selected })}>
                    Retrouve le bon coup
                  </button>
                )}
                <div className="an-actions">
                  <button type="button" className="gold-btn" onClick={() => props.onReplay(selected)} title="Nouvelle partie contre l’ordinateur depuis la position d’avant ce coup">
                    Rejouer cette position
                  </button>
                  <button
                    type="button"
                    className="gold-btn"
                    onClick={() => props.onExercise(selected)}
                    disabled={!isReview}
                    title={isReview ? 'Trouver le bon coup dans cette position (il est aussi dans l’Académie)' : 'Seuls les coups à revoir deviennent des exercices'}
                  >
                    En faire un exercice
                  </button>
                </div>
                {isReview && (
                  <ClaudeBox
                    key={selected.ply}
                    askLabel="Expliquer ce coup avec Claude"
                    prompt={() => movePrompt(saved, selected)}
                    note={moveNote}
                    onSave={(text) => props.onSaveNote(String(selected.ply), text)}
                  />
                )}
                <span className="an-note">
                  {moveNote ? 'Réponse de Claude recollée par toi ; les suites de coups viennent de l’ordinateur.' : 'Analyse faite par l’ordinateur.'}
                </span>
              </section>
            )}

            {analysis && !selected && (
              <section className="an-card">
                <p className="an-empty">
                  {analysis.moves.length === 0 ? 'Aucun coup à analyser dans cette partie.' : 'Rien à signaler : tous tes coups étaient justes ou forcés.'}
                </p>
                <button type="button" className="start-btn" onClick={props.onNewGame}>
                  Nouvelle partie
                </button>
              </section>
            )}

            {analysis && advice && (
              <section className="an-card an-advice">
                <h2>Conseil</h2>
                <p>{advice.text}</p>
                <div className="an-actions">
                  {advice.lesson && (
                    <button type="button" className="gold-btn" onClick={() => props.onOpenLesson(advice.lesson!.id)}>
                      Ouvrir la leçon
                    </button>
                  )}
                  <button type="button" className="gold-btn" onClick={props.onNewGame}>
                    Rejouer
                  </button>
                </div>
              </section>
            )}

            {analysis && review.length > 0 && (
              <section className="an-card an-claude">
                <h2>Bilan avec Claude</h2>
                {!notes[GAME_NOTE] && (
                  <p className="an-meta">
                    Une fois par partie : l’appli prépare un texte avec {review.length > 1 ? `tes ${Math.min(review.length, GAME_PROMPT_LIMIT)} coups` : 'ton coup'} à revoir, tu le colles dans ta conversation Claude. Gratuit, sans clé ni abonnement en plus.
                  </p>
                )}
                <ClaudeBox
                  askLabel="Copier le bilan pour Claude"
                  prompt={() => gamePrompt(saved, analysis, result.label.toLowerCase())}
                  note={notes[GAME_NOTE]}
                  onSave={(text) => props.onSaveNote(GAME_NOTE, text)}
                />
              </section>
            )}
          </div>

          {analysis && (
            <section className="an-card an-side">
              <h2>Ce que tu as bien joué</h2>
              {good.length === 0 ? (
                <p className="an-empty">Pas de coup marquant cette fois.</p>
              ) : (
                <div className="an-rows">
                  {good.map((m, i) => (
                    <button type="button" key={m.ply} className={`an-row good ${selected?.ply === m.ply ? 'current' : ''}`} onClick={() => select(m)}>
                      <span className="an-num">{m.moveNumber}</span>
                      <span className="an-row-text">
                        {m.played} · {goodMoveLabel(m, i)}
                      </span>
                      {goodMoveValue(m) && <span className="an-chip good" title="Pièces sauvées ou gagnées">{goodMoveValue(m)}</span>}
                    </button>
                  ))}
                </div>
              )}
              <h2>{decisive ? 'À revoir aussi' : 'À revoir'}</h2>
              {others.length === 0 ? (
                <p className="an-empty">{decisive ? 'Rien d’autre : concentre-toi sur le moment décisif.' : 'Aucun coup joué trop vite. Bravo !'}</p>
              ) : (
                <div className="an-rows">
                  {others.map((m) => (
                    <button type="button" key={m.ply} className={`an-row bad ${selected?.ply === m.ply ? 'current' : ''}`} onClick={() => select(m)}>
                      <span className="an-num">{m.moveNumber}</span>
                      <span className="an-row-text">
                        {m.played} · meilleur : {m.best}
                      </span>
                      <span className="an-chip bad">{lossText(m.loss).replace(' pion', '')}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

const TONE_FR = { good: 'bon', check: 'à vérifier', error: 'erreur', forced: 'coup forcé' } as const;
