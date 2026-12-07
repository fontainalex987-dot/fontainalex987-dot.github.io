import { isMandatoryCapture, type GameAnalysis, type MoveAnalysis, type MoveFacts } from './analyze';
import { moveFeedback, type MistakeCase } from './feedback';
import { piecesText } from './explain';
import { lessonForMistake, type LessonDef } from '../learn/curriculum';
import { GOOD_LOSS, liveVerdict } from './thresholds';

/**
 * Bilan de fin de partie (écran « Bilan de la partie ») : frise, moment décisif, coups bien joués.
 * Tout est déduit de l'analyse du moteur, sans Claude.
 */

export type DotTone = 'good' | 'check' | 'error' | 'forced';

export interface TimelineDot {
  ply: number;
  moveNumber: number;
  tone: DotTone;
}

/** Couleur d'un coup, avec les mêmes seuils que le coach en direct. */
export function dotTone(m: MoveAnalysis): DotTone {
  if (m.verdict === 'forced') return 'forced';
  if (m.verdict === 'best' || m.verdict === 'good') return 'good';
  return liveVerdict(m.loss);
}

/** Frise : un point par coup analysé, dans l'ordre de la partie. */
export function timeline(analysis: GameAnalysis): TimelineDot[] {
  return [...analysis.moves].sort((a, b) => a.ply - b.ply).map((m) => ({ ply: m.ply, moveNumber: m.moveNumber, tone: dotTone(m) }));
}

const losesGame = (m: MoveAnalysis) => m.reasons.some((r) => r.code === 'loses-game');

/**
 * Moment décisif : le coup qui a fait basculer la partie. Le premier coup qui perd la partie de
 * force s'il y en a un, sinon l'erreur la plus coûteuse (la plus ancienne en cas d'égalité).
 * Null s'il n'y a aucune erreur (coup « instinctif »).
 */
export function decisiveMoment(analysis: GameAnalysis): MoveAnalysis | null {
  const errors = analysis.moves.filter((m) => m.verdict === 'instinctive').sort((a, b) => a.ply - b.ply);
  if (errors.length === 0) return null;
  const lost = errors.find(losesGame);
  if (lost) return lost;
  return errors.reduce((best, m) => (m.loss > best.loss ? m : best));
}

/** Cas reconnu par le coach pour ce coup (undefined pour un bon coup). */
export function mistakeOf(m: MoveAnalysis): MistakeCase | undefined {
  return moveFeedback(m).case;
}

/** Étiquette courte sous la frise : « tu perds un pion », « gain manqué »… */
export function momentShort(m: MoveAnalysis): string {
  const fb = moveFeedback(m);
  switch (fb.case) {
    case 'loses-game':
      return 'coup perdant';
    case 'hanging':
    case 'bad-exchange':
    case 'loses-later':
      return fb.piecesLost > 0 ? `tu perds ${piecesText(fb.piecesLost)}` : 'la position bascule';
    case 'bad-capture':
      return 'mauvaise prise';
    case 'missed-gain':
      return 'gain manqué';
    case 'unsupported':
      return 'pion sans appui';
    default:
      return 'la position bascule';
  }
}

/** Question à se poser avant de jouer, adaptée à l'erreur commise. */
export function questionFor(m: MoveAnalysis): string {
  switch (mistakeOf(m)) {
    case 'bad-capture':
      return 'quand j’ai plusieurs prises, où ma pièce atterrit-elle, et peut-elle être reprise ?';
    case 'bad-exchange':
      return 'au bout de l’échange, qui a pris le plus de pions ?';
    case 'missed-gain':
      return 'avant de jouer, y a-t-il un coup qui force l’adversaire à me donner des pions ?';
    case 'unsupported':
      return 'mon pion garde-t-il un pion derrière lui pour le protéger ?';
    case 'loses-later':
      return 'et après sa réponse, que peut-il prendre au coup suivant ?';
    default:
      return 'si je joue ça, que peut prendre l’adversaire juste après ?';
  }
}

/** Phrase principale du moment : « Tu as joué 31-26. Le meilleur coup était 32-28. » */
export function momentTitle(m: MoveAnalysis): string {
  if (m.verdict === 'forced') return `Tu as joué ${m.played}, le seul coup possible.`;
  if (m.played === m.best) return `Tu as joué ${m.played}, le meilleur coup.`;
  return `Tu as joué ${m.played}. Le meilleur coup était ${m.best}.`;
}

/**
 * Explication du coach sans ce qui renvoie au plateau du direct (« case rouge ») ni le meilleur
 * coup, déjà donné à côté.
 */
export function reasonWithoutBoard(m: MoveFacts): string {
  return moveFeedback(m)
    .reason.replace(/ Il fallait jouer [^.]+\.$/, '')
    .replace(' (case rouge)', '');
}

/** Pourquoi : la phrase du coach (même texte qu'en direct, sans renvoi aux marques du direct). */
export function momentWhy(m: MoveAnalysis): string {
  const fb = moveFeedback(m);
  if (fb.kind === 'good' || fb.kind === 'forced') return fb.reason;
  return `${fb.title} ${reasonWithoutBoard(m)}`;
}

/** Pièces sauvées ou gagnées par un coup bien joué. */
function weight(m: MoveAnalysis): number {
  return m.reasons.reduce((w, r) => (r.code === 'avoided-capture' || r.code === 'wins-material' ? Math.max(w, r.pieces) : w), 0);
}

/**
 * « Ce que tu as bien joué » : seulement les coups vraiment justes (moins de GOOD_LOSS du meilleur)
 * qui ont compté (prise adverse évitée ou pions gagnés). Les plus marquants d'abord.
 */
export function wellPlayedMoves(analysis: GameAnalysis, limit = 3): MoveAnalysis[] {
  return analysis.moves
    .filter((m) => (m.verdict === 'best' || m.verdict === 'good') && m.loss < GOOD_LOSS && weight(m) > 0)
    .sort((a, b) => weight(b) - weight(a) || a.ply - b.ply)
    .slice(0, limit);
}

const AVOIDED_LABELS = ['piège évité', 'bonne vigilance', 'prise évitée', 'réponse adverse vérifiée'];

/** Étiquette d'un coup bien joué, variée d'un coup à l'autre. */
export function goodMoveLabel(m: MoveAnalysis, index = 0): string {
  const wins = m.reasons.find((r) => r.code === 'wins-material');
  if (wins && wins.code === 'wins-material') return isMandatoryCapture(m) ? 'bonne prise' : `gain de ${piecesText(wins.pieces)}`;
  const avoided = m.reasons.find((r) => r.code === 'avoided-capture');
  if (avoided && avoided.code === 'avoided-capture') {
    if (m.legalCount > 2 && avoided.traps >= m.legalCount - 1) return 'le seul coup sûr';
    if (avoided.traps >= 3) return `${avoided.traps} pièges évités`;
    return AVOIDED_LABELS[(m.ply + index) % AVOIDED_LABELS.length];
  }
  return m.verdict === 'best' ? 'meilleur coup' : 'coup juste';
}

/** « +1 », « +2 » : pièces sauvées ou gagnées. */
export function goodMoveValue(m: MoveAnalysis): string {
  const n = weight(m);
  return n > 0 ? `+${n}` : '';
}

/** Autres coups à revoir (hors moment décisif), du plus coûteux au moins coûteux. */
export function otherMistakes(analysis: GameAnalysis, decisive: MoveAnalysis | null, limit = 4): MoveAnalysis[] {
  return analysis.moves
    .filter((m) => m.verdict === 'instinctive' && m.ply !== decisive?.ply)
    .sort((a, b) => b.loss - a.loss || a.ply - b.ply)
    .slice(0, limit);
}

/** Moments critiques du rejeu : les erreurs du joueur, dans l'ordre de la partie. */
export function criticalMoments(analysis: GameAnalysis): MoveAnalysis[] {
  return analysis.moves.filter((m) => m.verdict === 'instinctive').sort((a, b) => a.ply - b.ply);
}

const MISTAKE_PHRASES: Partial<Record<MistakeCase, string>> = {
  hanging: 'laissé des pions se faire prendre',
  unsupported: 'avancé des pions sans appui',
  'bad-capture': 'choisi la mauvaise prise',
  'bad-exchange': 'fait un échange défavorable',
  'missed-gain': 'raté un gain',
  'loses-game': 'joué des coups qui perdent la partie',
  'loses-later': 'joué des coups qui coûtent cher quelques coups plus tard',
};

export interface Advice {
  /** Phrase du conseil final. */
  text: string;
  /** Leçon du parcours qui répond à l'erreur la plus fréquente (null si la partie est propre). */
  lesson: LessonDef | null;
}

/**
 * Conseil final du bilan : l'erreur la plus fréquente de la partie, et la leçon précise du parcours qui y répond.
 * Le coach ne flatte pas : sans erreur, il renvoie vers le niveau au-dessus.
 */
export function adviceFor(analysis: GameAnalysis): Advice {
  const errors = analysis.moves.filter((m) => m.verdict === 'instinctive');
  if (errors.length === 0) {
    return { text: 'Aucune erreur grave dans cette partie. Garde ton réflexe, et essaie le niveau au-dessus.', lesson: null };
  }
  const counts = new Map<MistakeCase | undefined, number>();
  for (const m of errors) {
    const c = mistakeOf(m);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const [code, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const lesson = lessonForMistake(code);
  const what = (code && MISTAKE_PHRASES[code]) ?? 'joué trop vite';
  return {
    text: `Tu as ${what} (${n} fois). La leçon « ${lesson.title} » est faite pour ça.`,
    lesson,
  };
}
