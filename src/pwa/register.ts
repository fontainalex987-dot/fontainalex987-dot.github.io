/**
 * Enregistre le service worker (mode hors connexion), uniquement dans la version construite :
 * en développement il garderait d'anciennes versions en cache.
 * Les navigateurs ne l'acceptent que sur https:// ou http://localhost.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker refusé', err));
  });
}
