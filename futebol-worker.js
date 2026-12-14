'use strict';
const cacheName = 'futebol-de-terca-app-neon-20261214-visual1';
const appFiles = ['./', './futebol-theme.css?v=20261214-visual1', './futebol-neon.js?v=20261214-visual1', './manifest.webmanifest', './apple-touch-icon.png'];
self.addEventListener('install', event => { event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(appFiles)).then(() => self.skipWaiting())); });
self.addEventListener('activate', event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('futebol-de-terca-app-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', event => { const url = new URL(event.request.url); if (url.pathname.endsWith('/senha.html') || url.pathname.endsWith('/senha.js')) return; if (event.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return; if (event.request.mode === 'navigate') { event.respondWith(fetch(event.request).catch(() => caches.match('./'))); } else { event.respondWith(caches.match(event.request).then(response => response || fetch(event.request))); } });
