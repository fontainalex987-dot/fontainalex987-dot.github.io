import { DECISIVE, type MoveFacts, type Reason } from './analyze';

/**
 * Phrases de l'analyse, générées à partir des faits trouvés par le moteur (sans Claude).
 * L'explication détaillée par Claude viendra à l'étape 7.
 */

export const KEY_QUESTION = 'Si je joue ça, que peut prendre l’adversaire juste après ?';

export function piecesText(n: number): string {
  return n === 1 ? 'une pièce' : `${n} pièces`;
}

/**
 * « -1,8 pion », ou « coup perdant » pour une perte forcée de la partie.
 * Les scores sont plafonnés à ±DECISIVE : un écart de plus de la moitié du plafond
 * (15 pions) ne peut venir que d'une partie perdue de force (ex. +10 → -2990).
 */
export function lossText(loss: number): string {
  if (loss >= DECISIVE / 2) return 'coup perdant';
  const v = (loss / 100).toFixed(1).replace('.', ',');
  return `-${v} pion`;
}

export function reasonText(r: Reason, a: MoveFacts): string {
  switch (r.code) {
    case 'loses-game':
      return 'Ce coup perd la partie de force.';
    case 'loses-material':
      return r.reply
        ? `L’adversaire répond ${r.reply} et finit par gagner ${piecesText(r.pieces)}.`
        : `Dans la suite, l’adversaire gagne ${piecesText(r.pieces)}.`;
    case 'unsupported':
      return `Le pion ${r.square} reste sans appui derrière lui.`;
    case 'best-wins-material':
      return `${a.best} gagnait ${piecesText(r.pieces)}.`;
    case 'avoided-capture':
      return r.traps === 1
        ? 'Un autre coup laissait l’adversaire prendre et gagner du matériel : tu l’as évité.'
        : `${r.traps} autres coups laissaient l’adversaire prendre et gagner du matériel : tu les as évités.`;
    case 'wins-material':
      return `Tu gagnes ${piecesText(r.pieces)}.`;
    case 'best-move':
      return 'C’est le coup préféré du moteur.';
  }
}

/** Étiquette courte d'un coup bien joué (liste « Bien joué »). */
export function goodLabel(a: MoveFacts): string {
  if (a.reasons.some((r) => r.code === 'avoided-capture')) return 'Prise adverse évitée';
  if (a.reasons.some((r) => r.code === 'wins-material')) return 'Gain de matériel';
  return a.verdict === 'best' ? 'Meilleur coup' : 'Coup juste';
}

/** Valeur affichée à côté d'un coup bien joué : pièces sauvées ou gagnées. */
export function goodValue(a: MoveFacts): string {
  const n = a.reasons.reduce(
    (w, r) => (r.code === 'avoided-capture' || r.code === 'wins-material' ? Math.max(w, r.pieces) : w),
    0,
  );
  return n > 0 ? `+${n} pièce${n > 1 ? 's' : ''}` : '';
}

/** Explication complète d'un coup (panneau « Explication »). */
export function explainMove(a: MoveFacts): string[] {
  if (a.verdict === 'forced') return [`${a.played} était le seul coup possible.`];
  const reasons = a.reasons.map((r) => reasonText(r, a));
  if (a.verdict === 'best' || a.verdict === 'good') {
    return [`Tu as joué ${a.played}.`, ...reasons, ...(a.verdict === 'good' ? [`Le moteur préférait ${a.best}, mais l’écart est minime.`] : [])];
  }
  const lines = [`Tu as joué ${a.played}.`, ...reasons];
  if (!a.reasons.some((r) => r.code === 'best-wins-material')) {
    const follow = a.bestLine.length > 1 ? ` (suite attendue : ${a.bestLine.join(', ')})` : '';
    lines.push(`Le meilleur coup était ${a.best}${follow}.`);
  }
  if (a.reply.length && !a.reasons.some((r) => r.code === 'loses-material' && r.reply)) {
    lines.push(`Suite attendue après ton coup : ${a.reply.join(', ')}.`);
  }
  return lines;
}
