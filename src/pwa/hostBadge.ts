/**
 * L'hébergeur gratuit (Netlify) ajoute un badge « Powered by Netlify » fixé en bas à droite
 * (iframe #nl-badge-frame). Le retirer pour tout le monde est une option payante : on ne le
 * masque pas, mais quand il est VISIBLE, on remonte la barre d'onglets du téléphone au-dessus
 * de lui pour que Profil et Progrès restent accessibles. Si le visiteur l'a masqué lui-même
 * (choix enregistré dans son navigateur), la barre reste en bas.
 */
const BADGE_ID = 'nl-badge-frame';
/** Hauteur visible du badge (sa zone découpée fait 51 px) + une petite marge. */
export const HOST_BADGE_SPACE = 54;
/** En dessous de cette hauteur visible, le badge est considéré comme masqué. */
const MIN_VISIBLE_HEIGHT = 20;

/** Le badge est-il réellement affiché à l'écran ? */
export function badgeVisible(el: Element | null, win: Window): boolean {
  if (!el) return false;
  if (el instanceof HTMLElement && el.hidden) return false;
  const style = win.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
  const r = el.getBoundingClientRect();
  // Partie visible dans la fenêtre (le badge peut être glissé hors de l'écran pour le cacher).
  const visibleHeight = Math.min(r.bottom, win.innerHeight) - Math.max(r.top, 0);
  const visibleWidth = Math.min(r.right, win.innerWidth) - Math.max(r.left, 0);
  return visibleHeight >= MIN_VISIBLE_HEIGHT && visibleWidth > 0;
}

export function watchHostBadge(doc: Document = document): () => void {
  const win = doc.defaultView ?? window;
  let watched: Element | null = null;
  const attrObserver = new MutationObserver(() => update());
  const sizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => update()) : null;

  function update() {
    const el = doc.getElementById(BADGE_ID);
    if (el !== watched) {
      // Nouveau badge (ou badge retiré) : on suit ses changements de style et de taille.
      attrObserver.disconnect();
      sizeObserver?.disconnect();
      watched = el;
      if (el) {
        attrObserver.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden', 'width', 'height'] });
        sizeObserver?.observe(el);
      }
    }
    doc.documentElement.classList.toggle('has-host-badge', badgeVisible(el, win));
  }

  update();
  const bodyObserver = new MutationObserver(update);
  bodyObserver.observe(doc.body, { childList: true });
  win.addEventListener('resize', update);
  // Le badge peut aussi changer d'état après une animation : petite vérification de secours.
  const timer = win.setInterval(update, 3000);
  return () => {
    bodyObserver.disconnect();
    attrObserver.disconnect();
    sizeObserver?.disconnect();
    win.removeEventListener('resize', update);
    win.clearInterval(timer);
  };
}
