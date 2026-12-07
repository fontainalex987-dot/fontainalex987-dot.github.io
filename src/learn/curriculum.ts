/**
 * Programme « Apprendre » : 7 chapitres, 47 leçons, une épreuve par chapitre.
 * Source : docs/PROGRAMME-APPRENDRE.md et docs/LECONS-ET-EPREUVES.md (textes écrits pour l'app).
 * Les chapitres IV (coups classiques) s'inspirent du cours de T. Goedemoed : positions vérifiées au moteur,
 * textes réécrits, source citée (voir docs/RECHERCHE-PEDAGOGIQUE.md).
 */

/** Types d'exercices (docs/LECONS-ET-EPREUVES.md §1). */
export type ExerciseKind = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export interface LessonDef {
  /** « 2.3 » = chapitre II, leçon 3. */
  id: string;
  title: string;
  /** Objectif : ce que le joueur sait faire à la fin. */
  objective: string;
  /** « À retenir » du coach (1 à 2 phrases). */
  retain: string;
  /** Types d'exercices de la leçon. */
  kinds: ExerciseKind[];
}

export interface ExamDef {
  title: string;
  /** Nombre de bonnes réponses exigées sur 10 (partie A). */
  pass: number;
  /** Partie B : une partie ou une finale contre l'ordinateur, avec un objectif mesuré. */
  partB?: string;
}

export interface ChapterDef {
  n: number;
  roman: string;
  title: string;
  /** Une phrase pour la carte et la liste des chapitres. */
  blurb: string;
  lessons: LessonDef[];
  exam: ExamDef;
}

const L = (id: string, title: string, objective: string, retain: string, kinds: ExerciseKind[]): LessonDef => ({
  id,
  title,
  objective,
  retain,
  kinds,
});

export const CHAPTERS: ChapterDef[] = [
  {
    n: 1,
    roman: 'I',
    title: 'Les règles',
    blurb: 'Le damier, la prise obligatoire, la rafle, la dame.',
    exam: { title: 'Épreuve : les règles', pass: 9 },
    lessons: [
      L('1.1', 'Le damier et les pions', 'Placer le damier et retrouver une case par son numéro.', '50 cases foncées, numérotées de 1 à 50. 20 pions chacun. Les Blancs commencent.', ['B']),
      L('1.2', 'Avancer en diagonale', 'Montrer les cases où un pion peut aller.', 'Un pion avance d’une case, en diagonale, vers l’avant.', ['B']),
      L('1.3', 'Prendre un pion', 'Prendre, y compris vers l’arrière.', 'On saute par-dessus un pion adverse collé à soi si la case derrière est libre. Un pion prend en avant et en arrière.', ['B']),
      L('1.4', 'La prise est obligatoire', 'Préférer la prise au coup « tentant ».', 'Si tu peux prendre, tu dois prendre.', ['B']),
      L('1.5', 'La rafle', 'Jouer une rafle jusqu’au bout.', 'Après une prise, si tu peux encore prendre, tu continues. Les pions pris ne sont retirés qu’à la fin, et on ne saute jamais deux fois le même.', ['B', 'E']),
      L('1.6', 'La prise majoritaire', 'Choisir la prise qui prend le plus.', 'S’il y a plusieurs prises, tu dois prendre le plus de pièces possible. Une dame compte comme une pièce.', ['B']),
      L('1.7', 'La dame', 'Promouvoir et jouer une dame volante.', 'Un pion devient dame s’il termine son coup sur la dernière rangée. La dame va aussi loin qu’elle veut en diagonale et prend à distance.', ['B', 'D']),
      L('1.8', 'Gagner, perdre, faire nulle', 'Reconnaître la fin d’une partie.', 'On gagne quand l’adversaire n’a plus de pièce ou ne peut plus jouer. Nulle : même position trois fois, 25 coups de dames sans prise, ou finale de dames sans résultat.', ['D']),
    ],
  },
  {
    n: 2,
    roman: 'II',
    title: 'Ne plus perdre de pions',
    blurb: 'Voir ce que l’adversaire peut prendre, avant de jouer.',
    exam: { title: 'Épreuve : ne plus perdre de pions', pass: 8, partB: 'Une partie contre Facile d’au moins 30 coups, avec au plus une erreur signalée par le coach.' },
    lessons: [
      L('2.1', 'Le pion sans appui', 'Voir les pions qui peuvent être pris.', 'Un pion avancé avec une case vide derrière lui peut être pris.', ['C']),
      L('2.2', 'Regarder la réponse adverse', 'Vérifier avant de jouer.', 'Avant chaque coup : « Que peut-il prendre juste après ? »', ['D', 'A']),
      L('2.3', 'Les échanges égaux', 'Provoquer un échange 1 contre 1 pour se libérer.', 'Donner un pion pour en reprendre un tout de suite ne coûte rien et peut te libérer.', ['A']),
      L('2.4', 'Le piège de la prise forcée', 'Éviter la prise qui fait perdre.', 'Quand l’adversaire t’offre un pion, demande-toi où ta prise t’emmène. Entre deux prises, prends celle qui ne t’expose pas.', ['A']),
      L('2.5', 'Compter avant de prendre', 'Calculer le bilan d’une suite forcée.', 'Compte les pions de chaque côté jusqu’à la fin de la suite, pas seulement le premier coup.', ['E']),
      L('2.6', 'Revoir sa dernière partie', 'Corriger ses propres erreurs.', 'Tes erreurs sont tes meilleurs exercices.', ['A']),
    ],
  },
  {
    n: 3,
    roman: 'III',
    title: 'Tactique : les bases',
    blurb: 'Donner un pion pour en prendre plus.',
    exam: { title: 'Épreuve : tactique, les bases', pass: 7 },
    lessons: [
      L('3.1', 'Le sacrifice qui rapporte', 'Trouver le pion à donner qui ouvre une rafle.', 'L’adversaire est obligé de prendre : un pion donné peut le forcer à ouvrir ta rafle.', ['A']),
      L('3.2', 'Le coup de 3 pour 1', 'Trouver une combinaison qui gagne au moins 2 pions.', 'Plus la rafle est longue, plus le sacrifice est rentable.', ['A']),
      L('3.3', 'Combiner avec la prise majoritaire', 'Utiliser l’obligation de prendre le maximum.', 'Si tu sais quelle prise il doit faire, tu sais où ira son pion.', ['A']),
      L('3.4', 'La percée vers la dame', 'Sacrifier pour qu’un pion passe à dame.', 'Ouvrir un passage vaut parfois deux pions.', ['A']),
      L('3.5', 'Les coups avec la dame', 'Utiliser la dame volante dans une combinaison.', 'La dame prend de loin : une seule ouverture peut suffire.', ['A']),
      L('3.6', 'Le coup turc', 'Utiliser la règle des pions retirés en fin de rafle.', 'Les pions pris restent sur le damier jusqu’à la fin de la rafle et ne peuvent pas être sautés deux fois : ils peuvent bloquer la rafle adverse.', ['A']),
    ],
  },
  {
    n: 4,
    roman: 'IV',
    title: 'Les coups classiques',
    blurb: 'Huit combinaisons à reconnaître d’un coup d’œil.',
    exam: { title: 'Épreuve : les coups classiques', pass: 7 },
    lessons: [
      L('4.1', 'Le coup Philippe', 'Reconnaître la combinaison qui attire un pion sur une case précise, puis rafle.', 'On élimine certains pions, on attire un pion adverse sur une case précise, puis on rafle.', ['A']),
      L('4.2', 'Le coup de mazette', 'Reconnaître un coup fondamental.', 'Un petit sacrifice bien placé ouvre la position : à connaître.', ['A']),
      L('4.3', 'Le coup Royal', 'Reconnaître le premier sacrifice qui détourne un pion et ouvre une grande rafle.', 'Un premier sacrifice élimine un pion et en détourne un autre, puis force une prise qui ouvre ta rafle.', ['A']),
      L('4.4', 'Le coup de talon', 'Reconnaître la prise vers l’arrière qui amène un pion sur une case précise.', 'Une prise vers l’arrière peut mettre un pion adverse exactement où tu le veux.', ['A']),
      L('4.5', 'Le coup du ricochet', 'Faire « rebondir » un pion adverse sur ses propres pions.', 'Tes propres pions peuvent servir à faire rebondir le pion adverse.', ['A']),
      L('4.6', 'Le coup de la bombe', 'Ouvrir la position par un sacrifice.', 'Un sacrifice de pion ouvre la position : la rafle suit.', ['A']),
      L('4.7', 'Le coup du moulinet', 'Amener un pion adverse à décrire un arc avant la rafle.', 'Le pion adverse tourne autour de tes pions avant ta rafle.', ['A']),
      L('4.8', 'Le coup Napoléon', 'Jouer une rafle qui enchaîne avant, arrière, puis avant.', 'Une rafle peut enchaîner prise en avant, prise en arrière, puis de nouveau en avant.', ['A']),
    ],
  },
  {
    n: 5,
    roman: 'V',
    title: 'Stratégie',
    blurb: 'Jouer calmement : centre, bords, groupement, temps.',
    exam: { title: 'Épreuve : stratégie', pass: 7, partB: 'Une partie contre Moyen : victoire ou nulle, avec au moins 60 % de coups solides.' },
    lessons: [
      L('5.1', 'Les structures de base', 'Reconnaître la queue, la fourche, la pyramide centrale, le trèfle.', 'Ces formations reviennent dans toutes les parties : chacune a ses forces et ses faiblesses.', ['G']),
      L('5.2', 'Occuper le centre', 'Préférer les coups qui contrôlent le centre.', 'Les pions du centre ont plus de choix et gênent l’adversaire.', ['G']),
      L('5.3', 'Les pions de bord', 'Ne pas jouer au bord sans raison.', 'Un pion au bord n’a qu’une direction : il est plus sûr mais moins actif.', ['G']),
      L('5.4', 'Garder sa base', 'Ne pas vider sa dernière rangée trop tôt.', 'Les pions de ta dernière rangée empêchent l’adversaire d’aller à dame.', ['G']),
      L('5.5', 'Rester groupé', 'Jouer des pions qui se soutiennent.', 'Un pion seul est une cible, un groupe se défend.', ['G']),
      L('5.6', 'Se développer', 'Faire jouer tous ses pions.', 'Ne joue pas toujours avec les mêmes pions : fais avancer l’arrière.', ['G']),
      L('5.7', 'Le temps et le temps libre', 'Garder des coups en réserve et utiliser un temps libre.', 'Celui qui n’a plus de coup sûr à jouer est obligé de s’affaiblir.', ['G']),
      L('5.8', 'L’avant-poste', 'Installer un pion avancé bien soutenu.', 'Un pion avancé et protégé gêne toute l’armée adverse.', ['G']),
    ],
  },
  {
    n: 6,
    roman: 'VI',
    title: 'Défense',
    blurb: 'Tenir sous pression et voir venir la rafle adverse.',
    exam: { title: 'Épreuve : défense', pass: 7, partB: 'Depuis une position où tu as un pion de moins, tenir la nulle contre Moyen.' },
    lessons: [
      L('6.1', 'Tenir sous pression', 'Trouver le seul coup qui ne perd pas.', 'Quand on t’attaque, cherche d’abord à boucher le passage, pas à fuir.', ['A']),
      L('6.2', 'Voir venir la rafle adverse', 'Repérer les cases vides derrière ses pions.', 'Repère les cases vides derrière tes pions : c’est par là que passe sa rafle.', ['A']),
      L('6.3', 'L’échange qui libère', 'Casser une attaque par un échange.', 'Un échange au bon moment casse une attaque.', ['A']),
      L('6.4', 'Le blocage', 'Bloquer pour obliger l’adversaire à jouer un mauvais coup.', 'Bloquer ses pions peut l’obliger à jouer un mauvais coup.', ['A']),
      L('6.5', 'Jouer avec un pion de retard', 'Viser la nulle plutôt que de tout risquer.', 'Échange, ferme le jeu, et vise la nulle plutôt que de tout risquer.', ['A', 'F']),
    ],
  },
  {
    n: 7,
    roman: 'VII',
    title: 'Finales',
    blurb: 'La dame contre les pions, la grande diagonale, les nulles.',
    exam: { title: 'Épreuve : finales', pass: 3, partB: 'Trois finales à jouer : une gagnée, une tenue nulle, une course à la dame.' },
    lessons: [
      L('7.1', 'Pousser un pion à dame', 'Faire dame avant l’adversaire.', 'Compte les coups de chaque côté avant de foncer.', ['F']),
      L('7.2', 'La dame contre des pions', 'Gagner avec une dame contre 2 ou 3 pions.', 'La dame arrête les pions de loin : place-la devant eux.', ['F']),
      L('7.3', 'La grande diagonale', 'Occuper la diagonale 46-5.', 'La grande diagonale est la plus importante pour une dame seule.', ['F']),
      L('7.4', 'Deux dames contre une', 'Savoir que c’est en général nulle, et tenir avec la dame seule.', 'Avec une seule dame, garde la grande diagonale et ne te laisse pas piéger.', ['F']),
      L('7.5', 'Trois dames contre une', 'Gagner quand la dame seule n’a pas la grande diagonale.', 'À trois contre une, chasse d’abord la dame adverse de la grande diagonale.', ['F']),
      L('7.6', 'Les règles de nulle', 'Savoir quand la partie est nulle.', '3 dames contre 1 : 16 coups chacun ; 2 contre 1 ou 1 contre 1 : 5 coups ; répétition ; 25 coups de dames sans prise ni pion bougé.', ['D', 'F']),
    ],
  },
];

export const LESSON_COUNT = CHAPTERS.reduce((n, c) => n + c.lessons.length, 0);

const LESSON_INDEX = new Map(CHAPTERS.flatMap((c) => c.lessons.map((l) => [l.id, { lesson: l, chapter: c }] as const)));

export function lessonById(id: string): { lesson: LessonDef; chapter: ChapterDef } | undefined {
  return LESSON_INDEX.get(id);
}

/** Toutes les leçons dans l'ordre du programme. */
export function allLessons(): LessonDef[] {
  return CHAPTERS.flatMap((c) => c.lessons);
}

/** Identifiant de l'épreuve d'un chapitre. */
export const examId = (chapter: number) => `exam.${chapter}`;

/**
 * Leçon qui répond à une erreur de partie : sert au conseil final du bilan
 * (« la leçon Regarder la réponse adverse est faite pour ça »).
 */
export function lessonForMistake(code: string | undefined): LessonDef {
  const id =
    code === 'unsupported'
      ? '2.1'
      : code === 'bad-capture'
        ? '2.4'
        : code === 'bad-exchange'
          ? '2.3'
          : code === 'missed-gain'
            ? '3.1'
            : '2.2'; // hanging, loses-game, loses-later : regarder la réponse adverse
  return LESSON_INDEX.get(id)!.lesson;
}
