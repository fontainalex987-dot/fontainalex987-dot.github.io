import type { Level } from '../ai/levels';

export type ColorChoice = 'white' | 'black' | 'random';

/** Réglages d'une nouvelle partie (écran Jouer). */
export interface NewGameChoice {
  mode: 'ai' | 'pvp';
  level: Level;
  color: ColorChoice;
  /** false = partie libre (sans aide). Par défaut : partie coachée. */
  coached?: boolean;
}
