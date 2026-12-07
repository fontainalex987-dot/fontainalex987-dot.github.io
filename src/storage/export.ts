import type { SavedGame } from './games';

/**
 * Export des parties (page Profil) : un fichier JSON avec toutes les parties de cet appareil,
 * relisible plus tard ou par un autre outil.
 */
export interface GamesExport {
  /** Nom du fichier proposé au téléchargement. */
  filename: string;
  text: string;
  count: number;
}

export function exportGames(games: readonly SavedGame[], now: Date = new Date()): GamesExport {
  const list = [...games].filter((g) => g.moves.length > 0).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  return {
    filename: 'mes-parties-dames-' + day + '.json',
    text: JSON.stringify({ app: 'dames', exportedAt: now.toISOString(), games: list }, null, 2),
    count: list.length,
  };
}

/** Lance le téléchargement dans le navigateur. */
export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
