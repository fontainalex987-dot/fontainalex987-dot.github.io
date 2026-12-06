import type { Level } from '../ai/levels';
import type { MoveAnalysis } from '../analysis/analyze';
import { countsForAccuracy } from '../analysis/analyze';
import { exerciseId, type Exercise, type ExerciseResult } from '../exercises/exercises';
import type { SavedGame } from '../storage/games';
import { outcomeOf, countsForStats, type Outcome } from './xp';

/**
 * Le coach : il mesure le joueur partie après partie (profil de compétences) et en tire un
 * programme pour la séance suivante (un point à travailler, des exercices tirés de ses erreurs,
 * une méthode, un objectif chiffré pour la prochaine partie).
 * Tout est calculé à partir des analyses du moteur : gratuit, sans Claude. Claude peut ensuite
 * réécrire le programme avec ses mots (voir src/coach/claudeCoach.ts), mais les mesures et
 * les objectifs restent ceux-ci.
 */

/** Points travaillés : chacun correspond à un défaut que le moteur sait détecter. */
export type ThemeId = 'reply' | 'combination' | 'support' | 'gain';
/** Point de la séance : un défaut, la précision (peu d'erreurs graves) ou le démarrage (aucune partie analysée). */
export type FocusId = ThemeId | 'precision' | 'start';

export const THEMES: ThemeId[] = ['reply', 'combination', 'support', 'gain'];

export const THEME_TITLES: Record<FocusId, string> = {
  reply: 'Vérifier la réponse de l’adversaire',
  combination: 'Voir les pièges de l’adversaire',
  support: 'Garder ses pions groupés',
  gain: 'Repérer les pions à gagner',
  precision: 'Chercher le meilleur coup',
  start: 'Bien démarrer',
};

/** Ce que mesure chaque point, pour l'affichage (« 5 prises immédiates laissées »). */
const THEME_UNIT: Record<ThemeId, [string, string]> = {
  reply: ['prise immédiate laissée à l’ordinateur', 'prises immédiates laissées à l’ordinateur'],
  combination: ['piège adverse non vu', 'pièges adverses non vus'],
  support: ['pion laissé sans appui', 'pions laissés sans appui'],
  gain: ['pion à gagner non vu', 'pions à gagner non vus'],
};

export function themeCount(theme: ThemeId, n: number): string {
  return `${n} ${THEME_UNIT[theme][n === 1 ? 0 : 1]}`;
}

export const THEME_METHOD: Record<FocusId, string[]> = {
  reply: [
    'Avant de lâcher ton pion, regarde la case où il arrive : l’ordinateur peut-il sauter par-dessus ?',
    'Pose-toi toujours la question : « Qu’est-ce qu’il peut prendre après mon coup ? »',
    'Si tu as un doute, garde un pion juste derrière celui que tu avances.',
  ],
  combination: [
    'Quand l’ordinateur te laisse prendre un pion, méfie-toi : c’est souvent pour t’en reprendre plusieurs.',
    'Repère tes pions alignés avec une case vide entre eux : une rafle peut passer par là.',
    'Avant une prise, regarde où ton pion atterrit et ce que l’ordinateur peut prendre ensuite.',
  ],
  support: [
    'Avance tes pions à deux : un devant, un juste derrière pour le protéger.',
    'Évite de laisser un pion seul loin devant les autres.',
    'Garde tes pions vers le centre plutôt que sur les bords.',
  ],
  gain: [
    'Avant chaque coup, cherche d’abord si tu peux gagner un pion.',
    'Regarde les pions de l’ordinateur qui sont seuls : ce sont des cibles.',
    'Quand une prise est possible, compte combien de pions chaque prise rapporte.',
  ],
  precision: [
    'Tu fais peu d’erreurs graves : cherche maintenant le meilleur coup, pas seulement un coup correct.',
    'Prends ton temps sur les coups importants, surtout quand des prises sont possibles.',
    'Regarde deux ou trois coups avant de choisir, puis compare-les.',
  ],
  start: [
    'Avant chaque coup, regarde si l’ordinateur pourra prendre ton pion juste après.',
    'Avance tes pions à deux, pour qu’ils se protègent.',
    'Après la partie, ouvre le bilan : ton programme se construit à partir de tes coups.',
  ],
};

/** Défauts présents dans un coup analysé (un coup peut en avoir plusieurs). */
export function themesOf(m: MoveAnalysis): ThemeId[] {
  const out: ThemeId[] = [];
  const has = (code: string) => m.reasons.some((r) => r.code === code);
  if (m.reasons.some((r) => r.code === 'loses-material' && r.reply !== undefined)) out.push('reply');
  if (has('loses-game') || m.reasons.some((r) => r.code === 'loses-material' && r.reply === undefined)) out.push('combination');
  if (has('unsupported')) out.push('support');
  if (has('best-wins-material')) out.push('gain');
  return out;
}

const emptyCounts = (): Record<ThemeId, number> => ({ reply: 0, combination: 0, support: 0, gain: 0 });

/** Mesure d'une partie analysée. */
export interface GameMeasure {
  gameId: string;
  date: string;
  level: Level;
  outcome: Outcome;
  /** Coups du joueur hors coups forcés. */
  moves: number;
  /** Pourcentage de coups justes (comme dans le bilan). */
  accuracy: number;
  /** Erreurs par point travaillé. */
  counts: Record<ThemeId, number>;
  /** Coups « trop rapides » (perte d'au moins un pion environ). */
  instinctive: number;
}

export function measureGame(g: SavedGame): GameMeasure | null {
  if (!countsForStats(g) || !g.analysis) return null;
  const moves = g.analysis.moves.filter((m) => m.verdict !== 'forced');
  if (!moves.length) return null;
  const counts = emptyCounts();
  for (const m of moves) for (const t of themesOf(m)) counts[t]++;
  const counted = moves.filter(countsForAccuracy);
  const good = counted.filter((m) => m.verdict === 'best' || m.verdict === 'good').length;
  return {
    gameId: g.id,
    date: g.createdAt,
    level: g.level,
    outcome: outcomeOf(g) ?? 'loss',
    moves: moves.length,
    accuracy: counted.length ? Math.round((100 * good) / counted.length) : 0,
    counts,
    instinctive: moves.filter((m) => m.verdict === 'instinctive').length,
  };
}

/** Mesures des parties analysées, de la plus récente à la plus ancienne. */
export function measures(games: readonly SavedGame[]): GameMeasure[] {
  return games
    .map(measureGame)
    .filter((m): m is GameMeasure => m !== null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Nombre de parties prises en compte pour le profil (les plus récentes). */
export const PROFILE_GAMES = 8;
/** Nombre de parties « récentes » comparées aux précédentes pour la tendance. */
export const TREND_GAMES = 3;

export type Trend = 'better' | 'worse' | 'same';

export interface ThemeStat {
  theme: ThemeId;
  /** Erreurs sur les parties du profil. */
  errors: number;
  /** Erreurs pour 10 coups. */
  per10: number;
  /** Moyenne d'erreurs par partie. */
  perGame: number;
  /** Comparaison des dernières parties aux précédentes (null : pas assez de parties). */
  trend: Trend | null;
}

export interface SkillProfile {
  /** Parties prises en compte. */
  games: number;
  moves: number;
  /** Précision moyenne (%). */
  accuracy: number;
  /** Précision des dernières parties, de la plus ancienne à la plus récente. */
  accuracyHistory: number[];
  themes: ThemeStat[];
}

const ratePer10 = (errors: number, moves: number) => (moves ? (10 * errors) / moves : 0);

function trendOf(theme: ThemeId, list: GameMeasure[]): Trend | null {
  if (list.length < TREND_GAMES + 2) return null;
  const recent = list.slice(0, TREND_GAMES);
  const before = list.slice(TREND_GAMES);
  const rate = (l: GameMeasure[]) =>
    ratePer10(
      l.reduce((s, m) => s + m.counts[theme], 0),
      l.reduce((s, m) => s + m.moves, 0),
    );
  const a = rate(recent);
  const b = rate(before);
  // Écart d'au moins 0,3 erreur pour 10 coups, et d'au moins 25 %, pour parler de tendance.
  if (Math.abs(a - b) < 0.3 || Math.abs(a - b) < 0.25 * Math.max(a, b)) return 'same';
  return a < b ? 'better' : 'worse';
}

export function skillProfile(list: readonly GameMeasure[]): SkillProfile {
  const recent = list.slice(0, PROFILE_GAMES);
  const moves = recent.reduce((s, m) => s + m.moves, 0);
  const themes = THEMES.map((theme): ThemeStat => {
    const errors = recent.reduce((s, m) => s + m.counts[theme], 0);
    return {
      theme,
      errors,
      per10: Math.round(10 * ratePer10(errors, moves)) / 10,
      perGame: recent.length ? errors / recent.length : 0,
      trend: trendOf(theme, recent),
    };
  });
  return {
    games: recent.length,
    moves,
    accuracy: recent.length ? Math.round(recent.reduce((s, m) => s + m.accuracy, 0) / recent.length) : 0,
    accuracyHistory: recent.map((m) => m.accuracy).reverse(),
    themes,
  };
}

/** Le point le plus faible : le défaut le plus fréquent (à égalité, dans l'ordre de THEMES). */
export function weakestTheme(p: SkillProfile): ThemeId | null {
  let best: ThemeStat | null = null;
  for (const t of p.themes) if (t.errors > 0 && (!best || t.per10 > best.per10)) best = t;
  return best?.theme ?? null;
}

export function defaultFocus(p: SkillProfile): FocusId {
  if (!p.games) return 'start';
  return weakestTheme(p) ?? 'precision';
}

export type Objective =
  | { kind: 'max-errors'; theme: ThemeId; max: number }
  | { kind: 'min-accuracy'; min: number }
  | { kind: 'finish-game' };

export function objectiveFor(focus: FocusId, p: SkillProfile): Objective {
  if (focus === 'start') return { kind: 'finish-game' };
  if (focus === 'precision') return { kind: 'min-accuracy', min: Math.min(90, Math.round(p.accuracy / 5) * 5 + 5) };
  const perGame = p.themes.find((t) => t.theme === focus)?.perGame ?? 0;
  // Un peu mieux que d'habitude : une erreur de moins que la moyenne (jamais moins de 0).
  return { kind: 'max-errors', theme: focus, max: Math.max(0, Math.ceil(perGame) - 1) };
}

const OBJECTIVE_ZERO: Record<ThemeId, string> = {
  reply: 'Ne laisse aucune prise immédiate à l’ordinateur.',
  combination: 'Ne tombe dans aucun piège de l’ordinateur.',
  support: 'Ne laisse aucun pion sans appui.',
  gain: 'Ne laisse passer aucun pion à gagner.',
};

export function objectiveText(o: Objective): string {
  if (o.kind === 'finish-game') return 'Joue une partie jusqu’au bout, puis regarde ton bilan.';
  if (o.kind === 'min-accuracy') return `Atteins au moins ${o.min} % de coups justes.`;
  if (o.max === 0) return OBJECTIVE_ZERO[o.theme];
  return `Pas plus de ${themeCount(o.theme, o.max)} dans la partie.`;
}

export interface ObjectiveCheck {
  met: boolean;
  /** Valeur mesurée dans la partie (erreurs ou pourcentage). */
  value: number;
}

export function checkObjective(o: Objective, m: GameMeasure): ObjectiveCheck {
  if (o.kind === 'finish-game') return { met: true, value: 1 };
  if (o.kind === 'min-accuracy') return { met: m.accuracy >= o.min, value: m.accuracy };
  const n = m.counts[o.theme];
  return { met: n <= o.max, value: n };
}

export interface ProgramInput {
  games: readonly SavedGame[];
  exercises: readonly Exercise[];
  results: ReadonlyMap<string, ExerciseResult>;
  /** Niveau d'adversaire conseillé (coachPlan.levelAdvice). */
  level: Level;
  /** Point choisi par Claude (sinon le point le plus faible). */
  focus?: FocusId;
}

export interface Program {
  /** Partie la plus récente prise en compte (le programme change après chaque partie analysée). */
  afterGameId: string | null;
  profile: SkillProfile;
  focus: FocusId;
  title: string;
  /** Pourquoi ce point, avec les chiffres mesurés. */
  why: string;
  method: string[];
  /** Exercices tirés des erreurs du joueur sur ce point (non réussis d'abord). */
  exercises: Exercise[];
  /** Les exercices viennent d'un autre point (aucun sur celui-ci). */
  exercisesOtherTheme: boolean;
  game: { level: Level; coached: boolean };
  objective: Objective;
}

export const PROGRAM_EXERCISES = 3;

function whyText(focus: FocusId, p: SkillProfile): string {
  if (focus === 'start') return 'Joue ta première partie : le coach mesurera tes points forts et tes points faibles pour te préparer un programme.';
  const games = p.games === 1 ? 'ta dernière partie' : `tes ${p.games} dernières parties`;
  if (focus === 'precision')
    return `Dans ${games}, tu n’as fait aucune erreur grave de ce type : bravo ! Tu as joué ${p.accuracy} % de coups justes. On travaille maintenant la précision.`;
  const t = p.themes.find((x) => x.theme === focus)!;
  const trend =
    t.trend === 'better' ? ' Tu progresses déjà sur ce point : continue !' : t.trend === 'worse' ? ' C’est plus fréquent ces derniers temps.' : '';
  return `Dans ${games}, le coach a compté ${themeCount(focus, t.errors)}. C’est ton erreur la plus fréquente.${trend}`;
}

/** Exercices tirés des coups du joueur qui ont ce défaut. */
function themeExercises(games: readonly SavedGame[], exercises: readonly Exercise[], theme: ThemeId): Exercise[] {
  const ids = new Set<string>();
  for (const g of games) {
    if (!g.analysis) continue;
    for (const m of g.analysis.moves) if (themesOf(m).includes(theme)) ids.add(exerciseId(g.id, m.ply));
  }
  return exercises.filter((e) => ids.has(e.id));
}

function pickExercises(list: readonly Exercise[], results: ReadonlyMap<string, ExerciseResult>): Exercise[] {
  const solved = (e: Exercise) => (results.get(e.id)?.solved ? 1 : 0);
  return [...list]
    .sort((a, b) => solved(a) - solved(b) || b.loss - a.loss || b.createdAt.localeCompare(a.createdAt))
    .slice(0, PROGRAM_EXERCISES);
}

export function buildProgram(input: ProgramInput, list: readonly GameMeasure[] = measures(input.games)): Program {
  const profile = skillProfile(list);
  const focus = input.focus && input.focus !== 'start' && profile.games > 0 ? input.focus : defaultFocus(profile);
  let exercises: Exercise[] = [];
  let other = false;
  if (THEMES.includes(focus as ThemeId)) exercises = pickExercises(themeExercises(input.games, input.exercises, focus as ThemeId), input.results);
  if (!exercises.some((e) => !input.results.get(e.id)?.solved)) {
    const open = input.exercises.filter((e) => !input.results.get(e.id)?.solved);
    if (open.length) {
      exercises = pickExercises(open, input.results);
      other = focus !== 'precision' && focus !== 'start';
    }
  }
  return {
    afterGameId: list[0]?.gameId ?? null,
    profile,
    focus,
    title: THEME_TITLES[focus],
    why: whyText(focus, profile),
    method: THEME_METHOD[focus],
    exercises,
    exercisesOtherTheme: other,
    game: { level: input.level, coached: true },
    objective: objectiveFor(focus, profile),
  };
}

export interface LastObjective {
  gameId: string;
  objective: Objective;
  text: string;
  check: ObjectiveCheck;
}

/**
 * L'objectif fixé AVANT la dernière partie, et s'il a été atteint pendant cette partie.
 * L'objectif est recalculé à partir des parties précédentes (rien à enregistrer).
 * `focusBefore` : point choisi par Claude pour cette séance-là, s'il y en avait un.
 */
export function lastObjective(list: readonly GameMeasure[], focusBefore?: FocusId): LastObjective | null {
  if (list.length < 2) return null;
  const [latest, ...before] = list;
  const p = skillProfile(before);
  const focus = focusBefore ?? defaultFocus(p);
  const objective = objectiveFor(focus, p);
  if (objective.kind === 'finish-game') return null;
  return { gameId: latest.gameId, objective, text: objectiveText(objective), check: checkObjective(objective, latest) };
}

export function objectiveResultText(o: LastObjective): string {
  if (o.objective.kind === 'min-accuracy') {
    return o.check.met
      ? `Objectif atteint : ${o.check.value} % de coups justes (objectif ${o.objective.min} %).`
      : `Objectif manqué : ${o.check.value} % de coups justes (objectif ${o.objective.min} %). On réessaie !`;
  }
  if (o.objective.kind === 'max-errors') {
    const got = o.check.value === 0 ? 'aucune erreur de ce type' : themeCount(o.objective.theme, o.check.value);
    return o.check.met ? `Objectif atteint : ${got}. Bravo !` : `Objectif manqué : ${got}. On réessaie !`;
  }
  return '';
}

/** Points pour lesquels il reste au moins un exercice non réussi. */
export function themesWithExercises(
  games: readonly SavedGame[],
  exercises: readonly Exercise[],
  results: ReadonlyMap<string, ExerciseResult>,
): Set<ThemeId> {
  return new Set(THEMES.filter((t) => themeExercises(games, exercises, t).some((e) => !results.get(e.id)?.solved)));
}
