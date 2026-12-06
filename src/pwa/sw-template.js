// Service worker de l'appli Dames. Généré à la construction (voir vite.config.ts) :
// La version et la liste des fichiers à mettre en cache sont insérées à la construction.
const VERSION = '__VERSION__';
const CACHE = `dames-${VERSION}`;
const PRECACHE = __PRECACHE__;

self.addEventListener('install', (event) => {
  // Tout est mis en cache dès l'installation : l'appli marche ensuite sans connexion.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dames-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // les futurs appels à Supabase passent directement

  if (request.mode === 'navigate') {
    // Page : le réseau d'abord (pour recevoir les mises à jour), le cache si hors connexion.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('/', copy));
          return response;
        })
        .catch(() => caches.match('/', { ignoreVary: true })),
    );
    return;
  }

  // Fichiers (noms avec empreinte, donc immuables) : le cache d'abord.
  event.respondWith(
    // ignoreVary : les scripts « crossorigin » envoient un en-tête Origin absent lors de la mise en cache.
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
