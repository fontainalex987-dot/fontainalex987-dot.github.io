/**
 * L'hébergeur gratuit (Netlify) ajoute un badge « Powered by Netlify » fixé en bas à droite
 * (iframe #nl-badge-frame). Le retirer est une option payante : on ne le masque pas, mais
 * quand il est présent, on remonte la barre d'onglets du téléphone au-dessus de lui
 * pour que Profil et Progrès restent accessibles.
 */
const BADGE_ID = 'nl-badge-frame';
/** Hauteur visible du badge (sa zone découpée fait 51 px) + une petite marge. */
export const HOST_BADGE_SPACE = 54;

export function watchHostBadge(doc: Document = document): () => void {
  const update = () => {
    const present = doc.getElementById(BADGE_ID) !== null;
    doc.documentElement.classList.toggle('has-host-badge', present);
  };
  update();
  const observer = new MutationObserver(update);
  observer.observe(doc.body, { childList: true });
  return () => observer.disconnect();
}
