import { describe, expect, it } from 'vitest';
import { summarize, type GameAnalysis, type MoveAnalysis } from '../src/analysis/analyze';
import { COACH_NOTE, coachPayload, isClaudeCoach, savedCoach } from '../src/coach/claudeCoach';
import { WHITE } from '../src/engine';
import { lastObjective, measures, skillProfile } from '../src/progress/coachProgram';
import type { SavedGame } from '../src/storage/games';

let n = 0;
const move = (over: Partial<MoveAnalysis> = {}): MoveAnalysis => ({
  ply: n++ * 2,
  moveNumber: n,
  side: WHITE,
  fenBefore: 'W:W31-50:B1-20',
  played: '32-28',
  playedPath: [32, 28],
  best: '33-28',
  bestPath: [33, 28],
  scoreBest: 0,
  scorePlayed: 0,
  loss: 0,
  verdict: 'best',
  legalCount: 9,
  depth: 6,
  reply: [],
  bestLine: [],
  materialPlayed: 0,
  materialBest: 0,
  reasons: [],
  ...over,
});

function game(id: string, day: number, moves: MoveAnalysis[], notes?: Record<string, string>): SavedGame {
  const analysis: GameAnalysis = { version: 1, rules: 2, sides: [WHITE], moves, summary: summarize(moves) };
  const date = `2026-12-0${day}T10:00:00.000Z`;
  return {
    id,
    version: 1,
    createdAt: date,
    updatedAt: date,
    mode: 'ai',
    level: 'facile',
    humanSide: WHITE,
    startFen: 'W:W31-50:B1-20',
    moves: ['32-28'],
    status: 'finished',
    result: { kind: 'win', winner: WHITE, reason: 'no-moves' },
    hintsUsed: 0,
    analysis,
    ...(notes ? { claudeNotes: notes } : {}),
  };
}

const hanging = () => move({ verdict: 'instinctive', loss: 120, reasons: [{ code: 'loses-material', pieces: 1, reply: '23x32' }] });
const coach = { focus: 'reply', message: 'Bravo Axel.', why: 'Parce que.', method: ['Regarde.'] };

describe('coach Claude', () => {
  it('lit la réponse enregistrée avec la partie', () => {
    expect(savedCoach(game('a', 1, [], { [COACH_NOTE]: JSON.stringify(coach) }))).toEqual(coach);
    expect(savedCoach(game('a', 1, [], { [COACH_NOTE]: '{pas du json' }))).toBeNull();
    expect(savedCoach(game('a', 1, [], { [COACH_NOTE]: JSON.stringify({ ...coach, focus: 'start' }) }))).toBeNull();
    expect(savedCoach(game('a', 1, []))).toBeNull();
    expect(isClaudeCoach({ ...coach, method: [1] })).toBe(false);
  });

  it('n’envoie que des faits mesurés, et seulement les points possibles', () => {
    const games = [game('a', 1, [move(), move(), hanging()]), game('b', 2, [move(), hanging(), hanging(), move()])];
    const list = measures(games);
    const payload = coachPayload({
      name: 'Axel',
      experience: 'new',
      level: 'facile',
      game: games[1],
      measure: list[0],
      history: list.slice(1),
      profile: skillProfile(list),
      lastObjective: lastObjective(list),
      exercisesFor: new Set(['reply']),
    });
    expect(payload.gameId).toBe('b');
    expect(payload.joueur.prenom).toBe('Axel');
    expect(payload.partie.coups_a_revoir).toHaveLength(2);
    expect(payload.partie.coups_a_revoir[0].faits[0]).toContain('23x32');
    expect(payload.objectif_de_cette_partie).toEqual({ objectif: 'Ne laisse aucune prise immédiate à l’ordinateur.', atteint: false });
    expect(payload.choix_possibles.map((c) => c.id)).toEqual(['reply', 'precision']);
    expect(payload.choix_possibles[0].exercices_disponibles).toBe(true);
    expect(JSON.stringify(payload).length).toBeLessThan(30_000);
  });
});
