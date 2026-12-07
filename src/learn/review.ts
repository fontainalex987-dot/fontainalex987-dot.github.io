import { dayKey } from '../progress/stats';
import type { StorageLike } from '../storage/games';

/**
 * Révision espacée : une position ratée revient le lendemain, puis 3 jours et 7 jours plus tard.
 * Elle sort de la liste quand elle est trouvée du premier coup après le dernier rappel (docs/RECHERCHE-PEDAGOGIQUE.md §2).
 */
export const INTERVALS_DAYS = [1, 3, 7] as const;

export interface ReviewItem {
  /** Identifiant stable : « <partie>:<demi-coup> » ou « <leçon>:<numéro d'exercice> ». */
  id: string;
  fen: string;
  /** Meilleur coup, en notation (« 32-28 »). */
  best: string;
  /** Coup raté, s'il vient d'une partie. */
  played?: string;
  source: 'game' | 'lesson';
  /** Partie ou leçon d'origine. */
  ref: string;
  /** Rappels réussis du premier coup (0 à 3). */
  box: number;
  /** Prochain jour où revoir cette position (AAAA-MM-JJ). */
  due: string;
  addedAt: string;
}

export const REVIEW_KEY = 'dames.review.v1';

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12));
}

export class ReviewStore {
  constructor(private readonly storage: StorageLike) {}

  all(): ReviewItem[] {
    try {
      const raw = this.storage.getItem(REVIEW_KEY);
      const list = raw ? (JSON.parse(raw) as ReviewItem[]) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  private save(list: ReviewItem[]): void {
    try {
      this.storage.setItem(REVIEW_KEY, JSON.stringify(list));
    } catch {
      // stockage plein : la révision reprendra avec ce qui est gardé
    }
  }

  /** Ajoute une position à revoir demain. Si elle y est déjà, elle repart de zéro (demain). */
  add(item: Omit<ReviewItem, 'box' | 'due' | 'addedAt'>, today: string = dayKey(new Date())): ReviewItem {
    const list = this.all().filter((x) => x.id !== item.id);
    const created: ReviewItem = { ...item, box: 0, due: addDays(today, INTERVALS_DAYS[0]), addedAt: new Date().toISOString() };
    this.save([...list, created]);
    return created;
  }

  /** Positions à revoir aujourd'hui (ou en retard), les plus anciennes d'abord. */
  due(today: string = dayKey(new Date())): ReviewItem[] {
    return this.all()
      .filter((x) => x.due <= today)
      .sort((a, b) => a.due.localeCompare(b.due) || a.addedAt.localeCompare(b.addedAt));
  }

  /**
   * Enregistre une réponse. Trouvé du premier coup : on passe au rappel suivant (ou on sort de la liste
   * après le dernier). Sinon : retour au lendemain.
   */
  answer(id: string, firstTry: boolean, today: string = dayKey(new Date())): ReviewItem | null {
    const list = this.all();
    const item = list.find((x) => x.id === id);
    if (!item) return null;
    const rest = list.filter((x) => x.id !== id);
    if (!firstTry) {
      const back: ReviewItem = { ...item, box: 0, due: addDays(today, INTERVALS_DAYS[0]) };
      this.save([...rest, back]);
      return back;
    }
    const box = item.box + 1;
    if (box >= INTERVALS_DAYS.length) {
      this.save(rest); // maîtrisée : elle sort
      return null;
    }
    const next: ReviewItem = { ...item, box, due: addDays(today, INTERVALS_DAYS[box]) };
    this.save([...rest, next]);
    return next;
  }
}
