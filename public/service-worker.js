const CACHE_NAME = 'kuran360-v3';
// Offline reciter downloads (src/services/offlineAudio.ts): the app manages this cache itself
const AUDIO_CACHE_NAME = 'kuran360-audio-v1';

// Install event
self.addEventListener('install', () => {
  // Force the waiting service worker to become the active service worker
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          // Only our own old versions: other caches (e.g. Transformers.js's model cache) aren't ours to clear
          if (cacheName.startsWith('kuran360-') && cacheName !== CACHE_NAME && cacheName !== AUDIO_CACHE_NAME) {
            console.log('Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  // Claim clients immediately
  return self.clients.claim();
});

const keep = (request, response) => {
  if (!response.ok) return;
  const copy = response.clone();
  caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
};

// Fetch event.
// Navigations and the app shell (index.html) must always go to the network
// first, so a new deploy is picked up immediately instead of being served
// stale from the cache forever. Hashed static assets (/_expo/static/...)
// are content-addressed, so they're safe to cache-first.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Range requests (audio streaming) get 206 responses, which the Cache API can't store
  if (request.method !== 'GET' || request.headers.has('range')) {
    return;
  }

  const url = new URL(request.url);
  // Only the site's own files are kept. Other hosts answer with the signed-in user's data (Firestore) or carry where
  // they are in the address (map lookups), and the speech models and reciters' audio have caches of their own.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }
  const isNavigation = request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
  const isHashedAsset = url.pathname.startsWith('/_expo/static/');

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          keep(request, response);
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) {
          return cached;
        }
        return fetch(request).then((response) => {
          keep(request, response);
          return response;
        });
      })
    );
    return;
  }

  // Everything else: network first, cache as fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        keep(request, response);
        return response;
      })
      .catch(() => caches.match(request))
  );
});

// Handle messages from clients
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
