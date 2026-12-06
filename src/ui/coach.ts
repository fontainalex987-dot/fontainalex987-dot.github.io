import { captureExplanation, type MoveFeedback } from '../analysis/feedback';
import { WHITE, type GameStatus, type Move, type PlayedMove, type Side } from '../engine';
import { DRAW_LABELS, sideName } from './labels';
import { candidates, type Selection } from './selection';

/**
 * Textes du panneau « Entraîneur » pendant la partie.
 * Ce sont des modèles de phrases, sans appel à Claude (cf. CLAUDE.md : coaching instantané et gratuit).
 */
export interface CoachInput {
  status: GameStatus;
  turn: Side;
  mode: 'ai' | 'pvp';
  humanSide: Side;
  thinking: boolean;
  mustCapture: boolean;
  selection: Selection | null;
  legal: readonly Move[];
  message?: string;
  lastMove: PlayedMove | null;
  hintSquare: number | null;
  /** Nombre de demi-coups joués (sert à faire tourner les conseils). */
  plies: number;
  /** Partie coachée : retour du moteur après chaque coup du joueur (contre l'ordinateur). */
  coached?: boolean;
  /** Retour sur le dernier coup du joueur (null tant qu'il n'est pas calculé). */
  feedback?: MoveFeedback | null;
  /** Le moteur est en train d'analyser le dernier coup du joueur. */
  feedbackPending?: boolean;
}

export type CoachTone = 'turn' | 'wait' | 'win' | 'loss' | 'draw';

/** Retour affiché sur le dernier coup du joueur. */
export interface CoachFeedbackView {
  tone: 'good' | 'ok' | 'review' | 'neutral';
  title: string;
  lines: string[];
}

export interface CoachView {
  tone: CoachTone;
  title: string;
  text: string;
  tip: string;
  feedback?: CoachFeedbackView;
}

/** Bloc « Ton dernier coup » à partir du retour du moteur. */
export function feedbackView(feedback: MoveFeedback | null | undefined, pending: boolean): CoachFeedbackView | undefined {
  if (pending && !feedback) return { tone: 'neutral', title: 'J’analyse ton coup…', lines: [] };
  if (!feedback) return undefined;
  const lines = [feedback.reason];
  if (feedback.best) lines.push(`Meilleur coup : ${feedback.best}.`);
  if (feedback.watch) lines.push(feedback.watch);
  return {
    tone: feedback.kind === 'forced' ? 'neutral' : feedback.kind,
    title: `${feedback.title} (${feedback.played})`,
    lines,
  };
}

export const GENERAL_TIPS = [
  'Avant chaque coup : que peut prendre l’adversaire juste après ?',
  'Un pion seul, sans appui derrière lui, est une cible facile.',
  'Garde tes pions groupés : ils se protègent les uns les autres.',
  'Avant de prendre, regarde où ta pièce va atterrir : peut-elle être reprise ?',
  'Un coup qui « a l’air bon » mérite une seconde de vérification.',
  'Les pions du bord ont moins de possibilités : ne t’y précipite pas.',
];

/** « 26 », « 26 et 27 », « 26, 27 et 28 ». */
export function joinFr(items: (string | number)[]): string {
  const s = items.map(String);
  if (s.length <= 1) return s.join('');
  return `${s.slice(0, -1).join(', ')} et ${s[s.length - 1]}`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n > 1 ? 's' : ''}`;
}

export function selectionText(legal: readonly Move[], sel: Selection): string {
  const cands = candidates(legal, sel);
  const dests = [...new Set(cands.map((m) => m.to))].sort((a, b) => a - b);
  if (cands.length === 0) return `Pièce ${sel.from} sélectionnée.`;
  if (cands[0].captures.length > 0) {
    const n = cands[0].captures.length;
    return `Pièce ${sel.from} sélectionnée : prise obligatoire de ${plural(n, 'pièce')} (arrivée en ${joinFr(dests)}).`;
  }
  return `Pièce ${sel.from} sélectionnée : ${plural(dests.length, 'coup')} possible${dests.length > 1 ? 's' : ''} (${joinFr(dests)}).`;
}

export function coachView(input: CoachInput): CoachView {
  const view = baseView(input);
  if (input.coached && input.mode === 'ai') {
    const fb = feedbackView(input.feedback, Boolean(input.feedbackPending));
    if (fb) view.feedback = fb;
  }
  return view;
}

function baseView(input: CoachInput): CoachView {
  const { status, mode, humanSide } = input;
  const tip = tipFor(input);

  if (status.kind === 'win') {
    const reason =
      status.reason === 'resignation'
        ? `les ${sideName(status.winner === WHITE ? -1 : 1)} ont abandonné.`
        : `les ${sideName(status.winner === WHITE ? -1 : 1)} ne peuvent plus jouer.`;
    if (mode === 'ai') {
      const won = status.winner === humanSide;
      return {
        tone: won ? 'win' : 'loss',
        title: won ? 'Victoire !' : 'Défaite',
        text: `${won ? 'Tu as gagné' : 'L’ordinateur a gagné'} : ${reason}`,
        tip,
      };
    }
    return { tone: 'win', title: `Victoire des ${sideName(status.winner)}`, text: `Fin de partie : ${reason}`, tip };
  }
  if (status.kind === 'draw') {
    return { tone: 'draw', title: 'Partie nulle', text: `${capitalize(DRAW_LABELS[status.reason])}.`, tip };
  }

  if (input.thinking) {
    return {
      tone: 'wait',
      title: 'L’ordinateur réfléchit…',
      text: 'Profites-en : quelles prises pourrait-il te laisser, ou te tendre comme piège ?',
      tip,
    };
  }

  const title = mode === 'ai' ? 'À toi de jouer' : `Aux ${sideName(input.turn)} de jouer`;
  let text: string;
  if (input.message) text = input.message;
  else if (input.selection) text = selectionText(input.legal, input.selection);
  else if (input.mustCapture) text = 'Prise obligatoire : les pièces entourées de vert doivent prendre.';
  else if (mode === 'ai' && input.lastMove && input.lastMove.side !== humanSide) {
    const taken = input.lastMove.move.captures.length;
    text =
      taken > 0 && input.coached && (input.feedback || input.feedbackPending)
        ? captureExplanation(input.lastMove.notation, taken, input.feedback ?? null)
        : `L’ordinateur a joué ${input.lastMove.notation}. Choisis une pièce.`;
  }
  else text = 'Choisis une pièce à jouer.';
  return { tone: 'turn', title, text, tip };
}

function tipFor(input: CoachInput): string {
  if (input.hintSquare !== null) {
    return `Indice : regarde la pièce en ${input.hintSquare}. Que se passe-t-il si elle bouge ?`;
  }
  if (input.status.kind === 'ongoing' && !input.thinking && input.selection) {
    const cands = candidates(input.legal, input.selection);
    const dests = [...new Set(cands.map((m) => m.to))];
    if (cands.length > 0 && cands[0].captures.length === 0) {
      return dests.length === 1
        ? `Avant de jouer le ${input.selection.from}-${dests[0]}, demande-toi : que peut prendre l’adversaire juste après ?`
        : `Avant de jouer depuis ${input.selection.from}, demande-toi : que peut prendre l’adversaire juste après ?`;
    }
    if (cands.length > 0) return 'Avant de prendre, regarde où ta pièce va atterrir : peut-elle être reprise ?';
  }
  return GENERAL_TIPS[Math.floor(input.plies / 2) % GENERAL_TIPS.length];
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
