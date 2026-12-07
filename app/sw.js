'use strict';
// Beim Veröffentlichen geänderter Programmdateien auch diese Version erhöhen.
const version = '1.0.0';
const scope = self.registration.scope;
const prefix = 'jobkompass-programm:' + scope + ':';
const cacheName = prefix + version;
const assets = {
  'index.html': 'text/html',
  'app.js': 'javascript', 'daten.js': 'javascript', 'offline.js': 'javascript',
  'style.css': 'text/css', 'mobile.css': 'text/css', 'zusatz.css': 'text/css',
  'manifest.webmanifest': 'json',
  'icons/icon-192.png': 'image/png', 'icons/icon-512.png': 'image/png', 'icons/apple-touch-icon.png': 'image/png'
};
const approved = new Map(Object.entries(assets).map(([name, mime]) => [new URL(name, scope).href, mime]));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const responses = await Promise.all([...approved].map(async ([url, mime]) => {
      const response = await fetch(url, {cache:'reload', credentials:'omit', redirect:'error'});
      const type = response.headers.get('Content-Type') || '';
      if (!response.ok || response.url !== url || !type.includes(mime)) throw new Error('Unvollständige App-Datei');
      return [url,response];
    }));
    const cache = await caches.open(cacheName);
    for (const [url,response] of responses) await cache.put(url,response);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url === scope ? new URL('index.html',scope).href : event.request.url;
  if (!approved.has(url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(url) || fetch(event.request);
  })());
});
