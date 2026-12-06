import { WHITE_MAN, type Move, type Position } from '../engine';
/**
 * Guide des règles pour débutants : de courtes leçons, chacune avec une position
 * où le joueur essaie lui-même sur le damier. Les positions sont vérifiées par les tests
 * (tests/rules-guide.test.ts) : le coup demandé doit être possible.
 */
export type LessonTask = 'look' | 'move' | 'capture' | 'promote';

export interface Lesson {
  n: number;
  title: string;
  /** Explication en quelques phrases simples. */
  text: string[];
  /** Position de départ (FEN), toujours avec les Blancs au trait. */
  fen: string;
  task: LessonTask;
  /** Consigne affichée au-dessus du damier. */
  goal: string;
  /** Message après réussite. */
  success: string;
  /** Cases à mettre en valeur au départ. */
  highlight?: number[];
}

const INITIAL = 'W:W31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50:B1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20';

export const LESSONS: Lesson[] = [
  {
    n: 1,
    title: 'Le damier',
    text: [
      'On joue sur un damier de 10 × 10 cases, seulement sur les cases foncées.',
      'Chaque joueur a 20 pions. Les Blancs (pions dorés) commencent toujours.',
      'Le but : prendre tous les pions de l’adversaire, ou le bloquer pour qu’il ne puisse plus bouger.',
    ],
    fen: INITIAL,
    task: 'look',
    goal: 'la position de départ. Tes pions dorés sont en bas, ceux de l’adversaire en haut.',
    success: '',
  },
  {
    n: 2,
    title: 'Avancer',
    text: [
      'Un pion avance d’une case, en diagonale, toujours vers l’avant.',
      'Touche d’abord ton pion, puis la case où tu veux aller (elle s’allume).',
    ],
    fen: 'W:W33:B3',
    task: 'move',
    goal: 'Avance ton pion d’une case.',
    success: 'Bien joué ! Un pion ne recule jamais quand il se déplace.',
    highlight: [33],
  },
  {
    n: 3,
    title: 'Prendre',
    text: [
      'Si un pion adverse est juste à côté de toi en diagonale, et que la case derrière lui est libre, tu sautes par-dessus : il est pris.',
      'Prendre est OBLIGATOIRE : si tu peux prendre, tu dois prendre. L’appli entoure en vert les pions qui doivent prendre.',
      'Un pion peut prendre en avant ET en arrière.',
    ],
    fen: 'W:W32:B5,27',
    task: 'capture',
    goal: 'Prends le pion noir en sautant par-dessus.',
    success: 'Bravo ! Le pion noir est retiré du damier.',
    highlight: [32, 27],
  },
  {
    n: 4,
    title: 'Prendre le plus possible',
    text: [
      'Après une prise, si tu peux encore sauter un autre pion, tu continues : c’est une rafle.',
      'Quand tu as le choix, tu dois prendre le plus grand nombre de pièces possible. L’appli ne te laisse jouer que cette prise-là.',
    ],
    fen: 'W:W32:B17,27,28',
    task: 'capture',
    goal: 'Ici tu peux prendre 1 pion d’un côté, ou 2 de l’autre : trouve la rafle de 2 pions.',
    success: 'Exactement : prendre 2 pions était obligatoire, plutôt qu’un seul.',
    highlight: [32],
  },
  {
    n: 5,
    title: 'Devenir une dame',
    text: [
      'Quand ton pion arrive sur la dernière ligne, tout en haut, il devient une dame.',
      'La dame se déplace en diagonale d’autant de cases qu’elle veut, en avant comme en arrière.',
    ],
    fen: 'W:W7:B45',
    task: 'promote',
    goal: 'Amène ton pion sur la dernière ligne pour en faire une dame.',
    success: 'Ton pion est devenu une dame : elle est beaucoup plus forte qu’un pion.',
    highlight: [7],
  },
  {
    n: 6,
    title: 'La dame prend de loin',
    text: [
      'La dame peut prendre un pion même s’il est loin, sur la même diagonale, à condition que la case juste derrière soit libre.',
      'Après la prise, elle peut s’arrêter sur n’importe quelle case libre derrière le pion pris.',
    ],
    fen: 'W:WK46:B28,1',
    task: 'capture',
    goal: 'Prends le pion noir avec ta dame.',
    success: 'Parfait ! Une dame peut traverser tout le damier en un seul coup.',
    highlight: [46, 28],
  },
  {
    n: 7,
    title: 'Gagner la partie',
    text: [
      'Tu gagnes quand l’adversaire n’a plus de pièces, ou quand il ne peut plus jouer aucun coup.',
      'Le réflexe qui fait gagner : avant chaque coup, regarde ce que l’adversaire pourra prendre juste après.',
    ],
    fen: 'W:W37:B32',
    task: 'capture',
    goal: 'Il ne reste qu’un pion noir : prends-le pour gagner.',
    success: 'Victoire ! Tu connais maintenant toutes les règles de base.',
    highlight: [37, 32],
  },
];

/** Le coup joué réussit-il la consigne de la leçon ? */
export function lessonSolved(lesson: Lesson, pos: Position, move: Move): boolean {
  switch (lesson.task) {
    case 'look':
      return true;
    case 'move':
      return move.captures.length === 0;
    case 'capture':
      return move.captures.length > 0;
    case 'promote':
      return pos.board[move.from] === WHITE_MAN && move.to <= 5;
  }
}
