import type { Side } from './position';

/**
 * Règles du jeu. Le moteur reçoit cet objet au lieu de constantes en dur, pour pouvoir ajouter
 * plus tard d'autres variantes (brésiliennes, russes, anglaises). Seules les règles internationales
 * sont activées aujourd'hui ; les autres réglages sont testés mais pas proposés dans l'appli.
 *
 * Limite connue : la géométrie du damier (tables de voisins et de rayons de `board.ts`) est celle du
 * 10 × 10. Un damier de 8 cases demandera de rendre ces tables dépendantes de `size`.
 */
export interface Rules {
  /** Nombre de cases par côté du damier (seul 10 est géré pour l'instant). */
  size: 8 | 10;
  /** Prise obligatoire du plus grand nombre de pièces (sinon : prise obligatoire, au choix). */
  majorityCapture: boolean;
  /** Dame « volante » : se déplace et prend à distance (sinon : une case à la fois). */
  flyingKings: boolean;
  /** Les pions prennent aussi vers l'arrière. */
  menCaptureBackward: boolean;
  /** Un pion qui atteint la dernière rangée PENDANT une rafle devient dame et continue de prendre. */
  promoteDuringCapture: boolean;
  /** Camp qui joue le premier coup. */
  firstSide: Side;
}

/** Règles internationales (FMJD) : les seules actives. */
export const INTERNATIONAL: Readonly<Rules> = Object.freeze({
  size: 10,
  majorityCapture: true,
  flyingKings: true,
  menCaptureBackward: true,
  promoteDuringCapture: false,
  firstSide: 1,
});

/** Refuse les réglages que la géométrie actuelle ne sait pas encore jouer. */
export function assertSupported(rules: Readonly<Rules>): void {
  if (rules.size !== 10) throw new Error('Seul le damier 10 × 10 est géré pour le moment.');
}
