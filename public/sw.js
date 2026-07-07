// Professional Service Worker with Network-First with Cache Fallback strategy
// This prevents white-screen errors on new deployments of single page applications (SPAs) with hashed assets.

const CACHE_NAME = 'thd-gallery-cache-v3';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/logo-toyota-ha-dong.png',
  '/icon-192.png',
  '/icon-512.png',
  '/share.html'
];

// Install Event - cache core shell resources
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Pre-caching application shell');
      return cache.addAll(ASSETS_TO_CACHE).catch((error) => {
        console.warn('[Service Worker] Pre-caching core shell failed:', error);
      });
    })
  );
});

// Activate Event - purge any stale/old caches immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((allCacheNames) => {
      return Promise.all(
        allCacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[Service Worker] Purging stale cache name:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch Event - Core Network-First-with-Cache-Fallback Strategy
self.addEventListener('fetch', (event) => {
  // Only handle standard GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Skip firestore database, google APIs, and any external resources
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-First with Cache Fallback
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        // If we get a valid online response, dynamically update our cache
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch((error) => {
        console.log('[Service Worker] Network request failed, loading fallback for:', url.pathname, error);
        
        // Attempt search in caches
        return caches.match(event.request).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          
          // SPA routing fallback: if offline, navigation requests should serve the offline shell `/index.html`
          if (event.request.mode === 'navigate') {
            return caches.match('/index.html');
          }
          
          return Promise.reject('Resource offline and cache missing');
        });
      })
  );
});
