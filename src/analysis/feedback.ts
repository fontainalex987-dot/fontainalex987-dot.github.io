import { applyMove, generateMoves, parseFEN } from '../engine';
import { OK_LOSS, isUnsupported, type MoveFacts, type Reason } from './analyze';
import { piecesText } from './explain';

/**
 * Retour du coach après chaque coup du joueur en partie coachée (CLAUDE.md) :
 * généré par le moteur, instantané, gratuit, sans Claude.
 */
export interface MoveFeedback {
  /** good : bon coup ; ok : correct, il y avait un peu mieux ; review : coup à revoir ; forced : seul coup possible. */
  kind: 'good' | 'ok' | 'review' | 'forced';
  played: string;
  /** « Bon coup », « Coup à revoir »… */
  title: string;
  /** La raison, en une phrase. */
  reason: string;
  /** Meilleur coup, seulement si le coup est à revoir. */
  best?: string;
  /** Avertissement secondaire pour un bon coup (pion laissé sans appui). */
  watch?: string;
  /** L'adversaire peut prendre juste après (sa réponse) : sert à expliquer sa prise. */
  allowsCapture?: string;
  /** Pièces que l'adversaire gagne dans la suite (0 si aucune). */
  piecesLost: number;
}

function has<C extends Reason['code']>(f: MoveFacts, code: C): Extract<Reason, { code: C }> | undefined {
  return f.reasons.find((r) => r.code === code) as Extract<Reason, { code: C }> | undefined;
}

/** Le pion joué n'a plus de pièce amie derrière lui (recalculé depuis la position). */
function unsupportedSquare(f: MoveFacts): number | null {
  if (f.playedPath.length < 2) return null;
  try {
    const pos = parseFEN(f.fenBefore);
    const move = generateMoves(pos).find(
      (m) => m.path.length === f.playedPath.length && m.path.every((sq, i) => sq === f.playedPath[i]),
    );
    if (!move) return null;
    return isUnsupported(applyMove(pos, move), move, f.side) ? move.to : null;
  } catch {
    return null;
  }
}

export function moveFeedback(f: MoveFacts): MoveFeedback {
  const base = { played: f.played, piecesLost: Math.max(0, -f.materialPlayed) };

  if (f.verdict === 'forced') {
    return { ...base, kind: 'forced', title: 'Coup forcé', reason: `${f.played} était le seul coup possible.` };
  }

  if (f.verdict === 'best' || f.verdict === 'good' || f.loss < OK_LOSS) {
    const ok = f.verdict !== 'best' && f.verdict !== 'good';
    const avoided = has(f, 'avoided-capture');
    const wins = has(f, 'wins-material');
    let reason: string;
    if (wins) reason = `Tu gagnes ${piecesText(wins.pieces)}.`;
    else if (avoided)
      reason =
        avoided.traps === 1
          ? 'Un autre coup laissait l’ordinateur te prendre des pions : tu l’as évité.'
          : `${avoided.traps} autres coups laissaient l’ordinateur te prendre des pions : tu les as évités.`;
    else if (f.verdict === 'best') reason = 'C’est le meilleur coup selon l’ordinateur.';
    else if (ok) reason = 'Pas d’erreur, mais il y avait un peu mieux.';
    else reason = `Coup juste : l’ordinateur préférait ${f.best}, mais l’écart est minime.`;
    if (ok) reason += ` Le meilleur coup était ${f.best}.`;
    const sq = unsupportedSquare(f);
    return {
      ...base,
      kind: ok ? 'ok' : 'good',
      title: ok ? 'Coup correct' : 'Bon coup',
      reason,
      ...(sq !== null ? { watch: `Attention : ton pion en ${sq} n’a plus de pion derrière lui pour le protéger.` } : {}),
    };
  }

  // Coup à revoir : perte d'au moins OK_LOSS (imprécision nette ou coup joué trop vite).
  const lost = has(f, 'loses-material');
  const unsupported = has(f, 'unsupported');
  const bestWins = has(f, 'best-wins-material');
  let reason: string;
  if (has(f, 'loses-game')) reason = 'Ce coup perd la partie : l’ordinateur a une suite gagnante.';
  else if (lost?.reply) reason = `L’ordinateur peut prendre tout de suite en jouant ${lost.reply} et gagner ${piecesText(lost.pieces)}.`;
  else if (lost) reason = `Dans les coups suivants, l’ordinateur gagne ${piecesText(lost.pieces)}.`;
  else if (unsupported) reason = `Ton pion en ${unsupported.square} reste sans appui : il devient une cible.`;
  else if (bestWins) reason = `Tu pouvais gagner ${piecesText(bestWins.pieces)} avec ${f.best}.`;
  else reason = 'Ta position devient moins bonne qu’avec le meilleur coup.';
  return {
    ...base,
    kind: 'review',
    title: 'Coup à revoir',
    reason,
    best: f.best,
    ...(lost?.reply ? { allowsCapture: lost.reply } : {}),
  };
}

/**
 * L'ordinateur vient de prendre des pièces : pourquoi le coup du joueur l'a permis.
 * `feedback` = retour sur le coup du joueur juste avant (null s'il n'est pas encore calculé).
 */
export function captureExplanation(computerMove: string, captured: number, feedback: MoveFeedback | null): string {
  const head = `L’ordinateur a pris ${piecesText(captured)} (${computerMove}).`;
  if (!feedback) return `${head} Je regarde pourquoi ton coup l’a permis…`;
  if (feedback.kind === 'review' && feedback.piecesLost > 0) {
    return `${head} Ton coup ${feedback.played} l’a permis : ${lowerFirst(feedback.reason)} Il fallait jouer ${feedback.best}.`;
  }
  if (feedback.kind === 'review') {
    return `${head} Ton coup ${feedback.played} n’était pas le meilleur : il fallait jouer ${feedback.best}.`;
  }
  if (feedback.kind === 'forced') return `${head} Tu n’avais pas le choix au coup précédent : cette prise était inévitable.`;
  return `${head} Ton coup ${feedback.played} n’était pas une erreur : c’est un échange, ou cette prise était inévitable.`;
}

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
