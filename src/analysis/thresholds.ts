/**
 * Seuils de jugement d'un coup, en centièmes de pion perdus par rapport au meilleur coup
 * (pion = 100). C'est le SEUL endroit où les régler : le coach en direct, le bilan de fin de
 * partie et les statistiques les lisent tous ici.
 */

/**
 * Coup « juste » (compté dans le % de coups justes du bilan).
 * Mesuré (tests/randomPlayer.test.ts) : un joueur fort reste quasiment toujours sous 8 centièmes
 * du meilleur coup, alors qu'un joueur qui joue au hasard n'y est qu'une fois sur trois.
 */
export const GOOD_LOSS = 5;

/** Coach en direct : en dessous, verdict « bon » (vert). Point de départ du brief : 0,3 pion. */
export const CHECK_LOSS = 30;

/** Coach en direct : à partir de là, verdict « erreur » (rouge) ; entre les deux, « à vérifier » (orange). Brief : 0,8 pion. */
export const ERROR_LOSS = 80;

/** Les trois verdicts du coach en direct. */
export type LiveVerdict = 'good' | 'check' | 'error';

export function liveVerdict(loss: number): LiveVerdict {
  if (loss < CHECK_LOSS) return 'good';
  if (loss < ERROR_LOSS) return 'check';
  return 'error';
}
