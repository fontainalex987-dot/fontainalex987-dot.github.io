import { useMemo, useState } from 'react';
import guirlandeSrc from '../assets/guirlande.png';
import { LEVELS } from '../ai/levels';
import type { SavedGame } from '../storage/games';
import { dayKey, dayStreaks } from '../progress/stats';
import { outcomeOf } from '../progress/xp';
import { Icon } from './icons';
import { sideName } from './labels';

const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function resultLabel(g: SavedGame): { text: string; tone: 'win' | 'loss' | 'draw' } {
  if (g.status === 'abandoned') return { text: 'Laissée de côté', tone: 'draw' };
  if (g.status === 'ongoing') return { text: 'En cours', tone: 'draw' };
  if (!g.result) return { text: '–', tone: 'draw' };
  if (g.mode === 'pvp') {
    return g.result.kind === 'draw' ? { text: 'Nul', tone: 'draw' } : { text: `${sideName(g.result.winner)} gagnent`, tone: 'win' };
  }
  const o = outcomeOf(g);
  return o === 'win' ? { text: 'Victoire', tone: 'win' } : o === 'draw' ? { text: 'Nul', tone: 'draw' } : { text: 'Défaite', tone: 'loss' };
}

function detail(g: SavedGame): string {
  const n = Math.ceil(g.moves.length / 2);
  const parts = [`${n} coup${n > 1 ? 's' : ''}`];
  if (g.analysis) {
    const k = g.analysis.summary.instinctive;
    parts.push(`${k} coup${k > 1 ? 's' : ''} trop rapide${k > 1 ? 's' : ''}`);
  } else if (g.status === 'finished') {
    parts.push('pas encore analysée');
  }
  if (g.replayOf) parts.push('position rejouée');
  return parts.join(' · ');
}

export interface HistoryViewProps {
  games: SavedGame[];
  /** Jours où un exercice a été réussi (dayKey). */
  exerciseDays: string[];
  onAnalyze: (id: string) => void;
}

export function HistoryView({ games, exerciseDays, onAnalyze }: HistoryViewProps) {
  const list = useMemo(
    () => games.filter((g) => g.moves.length > 0 && g.status !== 'ongoing').sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [games],
  );
  const activeDays = useMemo(() => new Set([...games.filter((g) => g.moves.length > 0).map((g) => dayKey(g.createdAt)), ...exerciseDays]), [games, exerciseDays]);
  const streaks = dayStreaks(activeDays);
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });

  // Calendrier : semaines du lundi au dimanche.
  const first = new Date(month.y, month.m, 1);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(month.y, month.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array<null>(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const today = dayKey(now);
  const shift = (d: number) => setMonth(({ y, m }) => ({ y: m + d < 0 ? y - 1 : m + d > 11 ? y + 1 : y, m: (m + d + 12) % 12 }));

  return (
    <div className="page history-page">
      <header className="an-header">
        <h1>HISTORIQUE</h1>
        <span className="an-sub">Toutes tes parties</span>
        <img className="an-garland" src={guirlandeSrc} alt="" />
      </header>
      <div className="hi-grid">
        <section className="an-card hi-list">
          <h2>Dernières parties</h2>
          {list.length === 0 && <p className="an-empty">Aucune partie terminée pour l’instant.</p>}
          <div className="an-rows">
            {list.map((g) => {
              const r = resultLabel(g);
              const date = new Date(g.createdAt);
              return (
                <div key={g.id} className="hi-row">
                  <span className="hi-date">{date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                  <span className="hi-level">{g.mode === 'ai' ? LEVELS[g.level].label : 'Deux joueurs'}</span>
                  <span className="hi-main">
                    <b className={`tone-${r.tone}`}>{r.text}</b>
                    <span className="an-row-sub">{detail(g)}</span>
                  </span>
                  <button type="button" className="gold-btn hi-btn" onClick={() => onAnalyze(g.id)}>
                    Analyser
                  </button>
                </div>
              );
            })}
          </div>
        </section>
        <div className="hi-side">
          <section className="an-card hi-cal">
            <div className="hi-cal-head">
              <button type="button" className="chip-btn small" onClick={() => shift(-1)} aria-label="Mois précédent">
                <Icon name="back" size={16} color="#E8C676" />
              </button>
              <h2>
                {MONTHS[month.m]} {month.y}
              </h2>
              <button type="button" className="chip-btn small flip" onClick={() => shift(1)} aria-label="Mois suivant">
                <Icon name="back" size={16} color="#E8C676" />
              </button>
            </div>
            <div className="hi-days">
              {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
                <span key={i} className="hi-dow">
                  {d}
                </span>
              ))}
              {cells.map((d, i) => {
                if (d === null) return <span key={i} />;
                const key = dayKey(new Date(month.y, month.m, d, 12));
                return (
                  <span key={i} className={`hi-day ${activeDays.has(key) ? 'on' : ''} ${key === today ? 'today' : ''}`}>
                    {d}
                  </span>
                );
              })}
            </div>
            <span className="an-meta">Les jours dorés sont ceux où tu as joué ou réussi un exercice.</span>
          </section>
          <section className="an-card hi-streaks">
            <h2>Séries</h2>
            <div className="an-stats">
              <div className="an-stat">
                <strong>{streaks.current}</strong>
                <span>jour{streaks.current > 1 ? 's' : ''} de suite</span>
              </div>
              <div className="an-stat">
                <strong>{streaks.record}</strong>
                <span>record</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
