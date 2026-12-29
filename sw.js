/* Keeps the app's files on the phone so it opens at the sites without signal. The data itself is
   kept by Firebase on the phone. A new version of the app replaces these files on the next launch. */
const CACHE = 'fct-1.2.0-7d096d67f0';
const FILES = [
  "./",
  "index.html",
  "phone.css",
  "manifest.webmanifest",
  "phone.js",
  "logic.js",
  "cloud-core.js",
  "firebase-config.js",
  "actions.js",
  "app.js",
  "cloud.js",
  "flock.js",
  "food.js",
  "history.js",
  "joy-song.js",
  "settings.js",
  "state.js",
  "ui.js",
  "weekly.js",
  "styles.css",
  "cloud-engine.js",
  "icon.svg",
  "day-better.gif",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png"
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('fct-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase talks to Google directly
  const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : req;
  e.respondWith(
    caches.open(CACHE).then((c) =>
      c.match(key, { ignoreSearch: true }).then((hit) => hit || fetch(req))
    )
  );
});
