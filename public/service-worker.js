const CACHE_NAME = 'kuran360-v2';
// Offline reciter downloads (src/services/offlineAudio.ts): the app manages this cache itself
const AUDIO_CACHE_NAME = 'kuran360-audio-v1';
const MODEL_HOSTS = ['huggingface.co', 'hf.co', 'cdn.jsdelivr.net'];
// Reciter audio (gigabytes when downloaded for offline use) goes to the app's own audio cache, never this one
const AUDIO_HOSTS = ['everyayah.com'];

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
  // The verse finder's speech models (100+ MB each) are kept in their own 'transformers-cache';
  // copying them into this cache too would double the storage and slow the download.
  if ([...MODEL_HOSTS, ...AUDIO_HOSTS].some((host) => url.hostname === host || url.hostname.endsWith('.' + host))) {
    return;
  }
  const isNavigation = request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
  const isHashedAsset = url.pathname.startsWith('/_expo/static/');

  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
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
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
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
        const responseToCache = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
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
