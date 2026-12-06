// Géométrie du damier international 10x10.
// Case sombre si (r + c) % 2 === 1 ; numéro = r * 5 + floor(c / 2) + 1.
// Case 1 en haut à gauche (côté Noirs), case 46 en bas à gauche (côté Blancs).

export const BOARD_SIZE = 10;
export const NUM_SQUARES = 50;

export interface Coord {
  r: number;
  c: number;
}

/** Numéro de case (1..50) -> coordonnées (ligne, colonne) 0..9. */
export function squareToCoord(sq: number): Coord {
  if (!Number.isInteger(sq) || sq < 1 || sq > NUM_SQUARES) {
    throw new RangeError(`Case invalide : ${sq}`);
  }
  const r = Math.floor((sq - 1) / 5);
  const i = (sq - 1) % 5;
  const c = r % 2 === 0 ? 2 * i + 1 : 2 * i;
  return { r, c };
}

/** Coordonnées -> numéro de case, ou 0 si hors damier ou case claire. */
export function coordToSquare(r: number, c: number): number {
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return 0;
  if ((r + c) % 2 !== 1) return 0;
  return r * 5 + Math.floor(c / 2) + 1;
}

export function isDarkSquare(r: number, c: number): boolean {
  return (r + c) % 2 === 1;
}

export function rowOf(sq: number): number {
  return Math.floor((sq - 1) / 5);
}

/** Directions diagonales : 0 = haut-gauche, 1 = haut-droite, 2 = bas-gauche, 3 = bas-droite. */
export const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** Directions « en avant » pour les pions : les Blancs montent, les Noirs descendent. */
export const WHITE_FORWARD = [0, 1] as const;
export const BLACK_FORWARD = [2, 3] as const;

/** NEIGHBOR[case][direction] = case voisine, ou 0. */
export const NEIGHBOR: ReadonlyArray<ReadonlyArray<number>> = buildNeighbors();

/** RAYS[case][direction] = cases successives dans cette direction jusqu'au bord. */
export const RAYS: ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>> = buildRays();

function buildNeighbors(): number[][] {
  const table: number[][] = [[0, 0, 0, 0]];
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const { r, c } = squareToCoord(sq);
    table.push(DIRECTIONS.map(([dr, dc]) => coordToSquare(r + dr, c + dc)));
  }
  return table;
}

function buildRays(): number[][][] {
  const table: number[][][] = [[[], [], [], []]];
  for (let sq = 1; sq <= NUM_SQUARES; sq++) {
    const { r, c } = squareToCoord(sq);
    table.push(
      DIRECTIONS.map(([dr, dc]) => {
        const ray: number[] = [];
        let rr = r + dr;
        let cc = c + dc;
        let next = coordToSquare(rr, cc);
        while (next) {
          ray.push(next);
          rr += dr;
          cc += dc;
          next = coordToSquare(rr, cc);
        }
        return ray;
      }),
    );
  }
  return table;
}
