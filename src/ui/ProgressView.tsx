import { useMemo, useState } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import type { CategoryId } from '../exercises/exercises';
import { ERROR_LABELS, frequentErrors, gameStats, type ErrorId, type FrequentError } from '../progress/stats';
import { levelInfo } from '../progress/xp';
import type { ServerProgress } from '../storage/cloud';
import type { SavedGame } from '../storage/games';
import { LevelRing, xpText } from './components';
import { gameDetail, opponentLabel, resultLabel } from './labels';

/** Exercices qui travaillent chaque type d'erreur fréquente (le premier thème est proposé en entraînement ciblé). */
export const ADVICE: Record<ErrorId, CategoryId[]> = {
  instinctive: ['traps', 'reply'],
  'missed-capture': ['traps', 'reply'],
  'missed-combination': ['reply', 'traps'],
  unsupported: ['defense', 'traps'],
  'missed-gain': ['captures', 'reply'],
};

const DAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const RECENT = 5;

function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return DAY_LABELS[new Date(y, m - 1, d).getDay()];
}

/** Ce qui coûte des pions : les causes d'erreur les plus fréquentes (le total seulement s'il n'y a pas de cause précise). */
export function costlyErrors(games: readonly SavedGame[]): { total: number; list: FrequentError[] } {
  const all = frequentErrors(games);
  return { total: all[0]?.count ?? 0, list: all.length > 1 ? all.slice(1) : all };
}

export interface ProgressViewProps {
  games: SavedGame[];
  progress: ServerProgress | null;
  signedIn: boolean;
  /** Jours d'affilée avec une partie ou un exercice. */
  streak: number;
  /** Parties terminées en attente d'analyse (calculée en arrière-plan). */
  pendingAnalyses: number;
  onAnalyze: (id: string) => void;
  /** Entraînement ciblé : lance les exercices du premier de ces thèmes qui en a. */
  onTrain: (ids: CategoryId[]) => void;
  onPlay: () => void;
  onProfile: () => void;
}

/** « Progrès » : niveau, 5 chiffres, XP de la semaine, dernières parties, ce qui coûte des pions. */
export function ProgressView(props: ProgressViewProps) {
  const { games, progress } = props;
  const stats = useMemo(() => gameStats(games), [games]);
  const costly = useMemo(() => costlyErrors(games), [games]);
  const list = useMemo(
    () => games.filter((g) => g.moves.length > 0 && g.status !== 'ongoing').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [games],
  );
  const [all, setAll] = useState(false);
  const level = progress ? levelInfo(progress.xp) : null;
  const week = progress ? progress.days.reduce((n, d) => n + d.xp, 0) : 0;
  const maxDay = Math.max(1, ...(progress?.days.map((d) => d.xp) ?? [0]));
  const maxError = Math.max(1, ...costly.list.map((e) => e.count));
  const shown = all ? list : list.slice(0, RECENT);

  const header = (
    <header className="an-header">
      <h1>PROGRÈS</h1>
      <span className="an-sub">Ce que tu as accompli, et où il reste à travailler</span>
      <img className="an-garland" src={guirlandeSrc} alt="" />
    </header>
  );

  // Un nouveau joueur : un message utile et un seul bouton, pas de cartes vides.
  if (list.length === 0) {
    return (
      <div className="page progress-page">
        {header}
        <section className="an-card empty-state">
          <h2>Joue ta première partie</h2>
          <p>Ici apparaîtront ton niveau, tes parties et les erreurs qui te coûtent des pions.</p>
          <button type="button" className="start-btn" onClick={props.onPlay}>
            Jouer
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="page progress-page">
      {header}

      <div className="pr-top">
        <section className="an-card pr-hero">
          <div className="pr-hero-main">
            {level ? (
              <>
                <LevelRing size={110} stroke={9} label={String(level.level)} fraction={level.inLevel / level.span} />
                <div className="pr-hero-text">
                  <span className="pr-name">Niveau {level.level}</span>
                  <div className="pr-xpbar">
                    <div style={{ width: `${(100 * level.inLevel) / level.span}%` }} />
                  </div>
                  <span className="pr-xp">
                    {xpText(level.toNext)} XP avant le niveau {level.level + 1} · {xpText(progress!.xp)} XP au total
                  </span>
                </div>
              </>
            ) : (
              <div className="pr-hero-text">
                <span className="pr-name">Garde ta progression</span>
                <span className="pr-xp">
                  {props.signedIn
                    ? 'Calcul de ton niveau…'
                    : 'Crée ton compte pour voir ton niveau et ton XP, et retrouver tes parties sur le PC et le téléphone.'}
                </span>
                {!props.signedIn && (
                  <button type="button" className="gold-btn" onClick={props.onProfile}>
                    Ouvrir mon profil
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="pr-tiles">
            {(
              [
                ['parties', stats.played, ''],
                ['victoires', stats.wins, 'win'],
                ['nuls', stats.draws, 'draw'],
                ['défaites', stats.losses, 'loss'],
                [`jour${props.streak > 1 ? 's' : ''} de suite`, props.streak, ''],
              ] as const
            ).map(([label, value, tone]) => (
              <div key={label} className="pr-tile">
                <span className={`pr-tile-value ${tone ? `tone-${tone}` : ''}`}>{value}</span>
                <span className="pr-tile-label">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {progress && (
          <section className="an-card pr-week">
            <h2>Cette semaine</h2>
            <div className="pr-bars">
              {progress.days.map((d) => (
                <div key={d.day} className="pr-bar">
                  <span className="pr-bar-v">{d.xp > 0 ? d.xp : ''}</span>
                  <div className="pr-bar-fill" style={{ height: `${Math.max(4, Math.round((d.xp / maxDay) * 120))}px` }} />
                  <span className="pr-bar-d">{dayLabel(d.day)}</span>
                </div>
              ))}
            </div>
            <span className="an-meta">XP gagnés par jour · {xpText(week)} XP cette semaine</span>
          </section>
        )}
      </div>

      <div className="pr-bottom">
        <section className="an-card pr-games">
          <h2>Mes dernières parties</h2>
          <div className="an-rows">
            {shown.map((g) => {
              const r = resultLabel(g);
              return (
                <div key={g.id} className="game-row">
                  <span className="game-date">{new Date(g.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                  <span className="game-level">{opponentLabel(g)}</span>
                  <span className={`pill tone-${r.tone}`}>{r.text}</span>
                  <span className="game-detail">{gameDetail(g)}</span>
                  <button type="button" className="link-btn" onClick={() => props.onAnalyze(g.id)}>
                    Bilan
                  </button>
                </div>
              );
            })}
          </div>
          {list.length > RECENT && (
            <button type="button" className="chip-btn" onClick={() => setAll(!all)}>
              {all ? 'Voir moins' : `Voir toutes mes parties (${list.length})`}
            </button>
          )}
        </section>

        <section className="an-card pr-errors">
          <h2>Ce qui te coûte des pions</h2>
          {costly.list.length === 0 ? (
            <p className="an-empty">
              {props.pendingAnalyses > 0
                ? `Analyse de ${props.pendingAnalyses} partie${props.pendingAnalyses > 1 ? 's' : ''} en cours : tes erreurs apparaîtront ici.`
                : 'Aucune erreur relevée pour l’instant dans tes parties analysées. Continue comme ça !'}
            </p>
          ) : (
            <>
              <div className="cost-list">
                {costly.list.map((e) => (
                  <div key={e.id} className="cost-row">
                    <span>{ERROR_LABELS[e.id]}</span>
                    <b>{e.count}</b>
                    <div className="cost-bar">
                      <div style={{ width: `${(100 * e.count) / maxError}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" className="gold-btn" onClick={() => props.onTrain(ADVICE[costly.list[0].id])}>
                S’entraîner sur le point n° 1
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
