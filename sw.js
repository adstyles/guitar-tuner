// Offline support: keep the app's files on the phone, refresh them in the background.
var CACHE = 'tuner-v6';
var FILES = ['./', 'index.html', 'style.css', 'pitch.js', 'app.js', 'manifest.webmanifest',
  'icons/amp2-icon-192.png', 'icons/amp2-icon-512.png', 'icons/amp2-apple-touch-icon.png', 'icons/amp2-icon-maskable-512.png', 'fonts/oswald.woff2',
  'style/amp.css', 'style/tolex.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('tuner-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var net = fetch(e.request).then(function (res) {
        if (res && res.ok) c.put(e.request, res.clone());
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
