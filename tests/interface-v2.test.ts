import { describe, expect, it } from 'vitest';
import type { Exercise, ExerciseResult } from '../src/exercises/exercises';
import { PATH, currentStep, nextLesson, pathProgress, stepQueue } from '../src/learn/path';
import { LESSONS } from '../src/learn/rules';
import type { DailyPlan } from '../src/progress/coachPlan';
import { todayItems } from '../src/progress/today';
import { exportGames } from '../src/storage/export';
import { MemoryStorage, type SavedGame } from '../src/storage/games';
import { DEFAULT_PREFS, PREFS_KEY, PrefsStore } from '../src/storage/prefs';
import { PROFILE_KEY, ProfileStore, localDay } from '../src/storage/profile';
import { NAV_ITEMS } from '../src/ui/icons';
import { gameDetail, resultLabel } from '../src/ui/labels';

const NO_PLAN: DailyPlan = { played: false, exercise: false, exerciseAvailable: false };

describe('navigation V2', () => {
  it('5 entrées avec du texte : Accueil, Jouer, Apprendre, Progrès, Profil', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(['Accueil', 'Jouer', 'Apprendre', 'Progrès', 'Profil']);
    expect(NAV_ITEMS.map((i) => i.id)).toEqual(['home', 'play', 'learn', 'progress', 'profile']);
  });
});

describe('réglages de l’appareil', () => {
  it('les numéros des cases sont affichés par défaut, et le choix est gardé', () => {
    const store = new PrefsStore(new MemoryStorage());
    expect(store.get()).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS.showNumbers).toBe(true);
    store.save({ ...DEFAULT_PREFS, showNumbers: false });
    expect(store.get().showNumbers).toBe(false);
  });

  it('un réglage illisible retombe sur les valeurs par défaut', () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFS_KEY, '{pas du json');
    expect(new PrefsStore(storage).get()).toEqual(DEFAULT_PREFS);
  });
});

describe('profil : une leçon par jour', () => {
  const profile = () => ({ name: 'Axel', experience: 'rules' as const, lessonsDone: [], createdAt: '2026-12-06T10:00:00.000Z' });

  it('note le jour où chaque leçon est terminée', () => {
    const store = new ProfileStore(new MemoryStorage());
    store.save(profile());
    store.lessonDone(1, '2026-12-06');
    store.lessonDone(2, '2026-12-07');
    store.lessonDone(1, '2026-12-09'); // déjà faite : la date d'origine reste
    const p = store.get()!;
    expect(p.lessonsDone).toEqual([1, 2]);
    expect(p.lessonDays).toEqual({ 1: '2026-12-06', 2: '2026-12-07' });
  });

  it('relit un ancien profil sans dates de leçons', () => {
    const storage = new MemoryStorage();
    storage.setItem(PROFILE_KEY, JSON.stringify({ name: 'Axel', experience: 'new', lessonsDone: [1, 2], createdAt: '2026-12-01T10:00:00.000Z' }));
    const p = new ProfileStore(storage).get()!;
    expect(p.lessonsDone).toEqual([1, 2]);
    expect(p.lessonDays).toEqual({});
  });

  it('jour local au format AAAA-MM-JJ', () => {
    expect(localDay(new Date(2026, 11, 7, 23, 30))).toBe('2026-12-07');
  });
});

describe('Accueil : « Aujourd’hui · 1 sur 3 »', () => {
  const today = '2026-12-07';

  it('un nouveau joueur : la première leçon et la partie, pas d’exercice', () => {
    const items = todayItems({ lessonsDone: [], lessonDays: {}, today, plan: NO_PLAN });
    expect(items.map((i) => i.id)).toEqual(['lesson', 'game']);
    expect(items[0]).toMatchObject({ done: false, lesson: { n: 1 } });
    expect(items.every((i) => !i.done)).toBe(true);
  });

  it('la leçon terminée aujourd’hui reste cochée, puis la suivante revient demain', () => {
    const done = todayItems({ lessonsDone: [1, 2, 3], lessonDays: { 3: today }, today, plan: NO_PLAN });
    expect(done[0]).toMatchObject({ id: 'lesson', done: true, lesson: { n: 3 } });
    const tomorrow = todayItems({ lessonsDone: [1, 2, 3], lessonDays: { 3: today }, today: '2026-12-08', plan: NO_PLAN });
    expect(tomorrow[0]).toMatchObject({ id: 'lesson', done: false, lesson: { n: 4 } });
  });

  it('plus de leçon quand tout le guide est fait ; l’exercice n’apparaît que s’il y en a', () => {
    const all = LESSONS.map((l) => l.n);
    expect(todayItems({ lessonsDone: all, lessonDays: {}, today, plan: NO_PLAN }).map((i) => i.id)).toEqual(['game']);
    const withEx = todayItems({ lessonsDone: all, lessonDays: {}, today, plan: { ...NO_PLAN, exerciseAvailable: true } });
    expect(withEx.map((i) => i.id)).toEqual(['exercise', 'game']);
  });

  it('compte ce qui est fait aujourd’hui', () => {
    const items = todayItems({
      lessonsDone: [1],
      lessonDays: { 1: today },
      today,
      plan: { played: true, exercise: true, exerciseAvailable: true },
    });
    expect(items.map((i) => i.done)).toEqual([true, true, true]);
  });
});

function ex(id: string, category: Exercise['category'], loss = 100): Exercise {
  return { id, gameId: 'g', ply: 0, moveNumber: 1, fen: '', side: 1, played: '', best: '', loss, category, createdAt: '2026-12-06T10:00:00.000Z' };
}
const solved = (id: string): [string, ExerciseResult] => [id, { id, attempts: 1, solved: true, solvedAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:00:00.000Z' }];

describe('Apprendre : parcours en 6 étapes', () => {
  it('les règles puis cinq thèmes', () => {
    expect(PATH.map((s) => s.id)).toEqual(['rules', 'traps', 'reply', 'captures', 'defense', 'endgame']);
    expect(PATH.map((s) => s.title)).toEqual(['Les règles', 'Repérer les pièges', 'Réponse adverse', 'Prises multiples', 'Défense', 'Finales']);
  });

  it('avancement : leçons faites et positions réussies, ouvertures rangées avec la défense', () => {
    const exercises = [ex('a', 'traps'), ex('b', 'traps'), ex('c', 'opening'), ex('d', 'defense')];
    const steps = pathProgress(exercises, new Map([solved('a'), solved('c')]), [1, 2, 3]);
    const by = Object.fromEntries(steps.map((s) => [s.id, s]));
    expect(by.rules).toMatchObject({ total: LESSONS.length, done: 3 });
    expect(by.traps).toMatchObject({ total: 2, done: 1 });
    expect(by.defense).toMatchObject({ total: 2, done: 1 });
    expect(by.endgame).toMatchObject({ total: 0, done: 0 });
  });

  it('la file d’une étape : les positions non réussies d’abord, les plus coûteuses en tête', () => {
    const exercises = [ex('a', 'defense', 50), ex('b', 'opening', 300), ex('c', 'defense', 900)];
    const defense = PATH.find((s) => s.id === 'defense')!;
    expect(stepQueue(defense, exercises, new Map([solved('c')])).map((e) => e.id)).toEqual(['b', 'a', 'c']);
  });

  it('l’étape à suivre : les règles tant qu’elles ne sont pas finies, puis la première étape commencée', () => {
    const exercises = [ex('a', 'reply')];
    expect(currentStep(pathProgress(exercises, new Map(), [1]))).toBe('rules');
    expect(currentStep(pathProgress(exercises, new Map(), LESSONS.map((l) => l.n)))).toBe('reply');
    expect(nextLesson([1, 2])?.n).toBe(3);
    expect(nextLesson(LESSONS.map((l) => l.n))).toBeNull();
  });
});

describe('Profil : export des parties', () => {
  const game = (id: string, moves: string[], createdAt: string) => ({ id, moves, createdAt }) as unknown as SavedGame;

  it('un fichier daté avec les parties jouées, de la plus ancienne à la plus récente', () => {
    const e = exportGames([game('b', ['31-26'], '2026-12-06T10:00:00.000Z'), game('a', ['32-28'], '2026-12-01T10:00:00.000Z'), game('vide', [], '2026-12-02T10:00:00.000Z')], new Date(2026, 11, 7, 12));
    expect(e.filename).toBe('mes-parties-dames-2026-12-07.json');
    expect(e.count).toBe(2);
    const parsed = JSON.parse(e.text) as { games: { id: string }[] };
    expect(parsed.games.map((g) => g.id)).toEqual(['a', 'b']);
  });
});

describe('liste des parties (Progrès)', () => {
  const base = { id: 'g', createdAt: '2026-12-06T10:00:00.000Z', updatedAt: '2026-12-06T10:30:00.000Z', mode: 'ai', level: 'moyen', humanSide: 1, moves: Array(68).fill('31-26'), status: 'finished', hintsUsed: 0, startFen: 'W:W31:B20' };

  it('résultat en un mot et détail « 34 coups · 3 à revoir »', () => {
    const lost = { ...base, result: { kind: 'win', winner: -1, reason: 'no-moves' }, analysis: { summary: { instinctive: 3 } } } as unknown as SavedGame;
    expect(resultLabel(lost)).toEqual({ text: 'Défaite', tone: 'loss' });
    expect(gameDetail(lost)).toBe('34 coups · 3 à revoir');
    const noAnalysis = { ...base, result: { kind: 'win', winner: 1, reason: 'no-moves' } } as unknown as SavedGame;
    expect(resultLabel(noAnalysis).tone).toBe('win');
    expect(gameDetail(noAnalysis)).toBe('34 coups · analyse en cours');
  });
});
