/* 귀로 듣는 기출 — 인터넷이 없을 때도 열리게 (새 내용이 있으면 항상 새 것 먼저) */
'use strict';
const BOX = 'gichul-1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'assets/app.js', 'assets/style.css', 'assets/logo.png', 'assets/icon-180.png', 'assets/icon-192.png', 'exams.json', 'site.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(BOX).then((c) => c.addAll(SHELL).then(() => c.add('freq.json').catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('gichul-') && k !== BOX).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const keep = async (req, res) => { if (res && res.ok) { const c = await caches.open(BOX); await c.put(req, res.clone()); } return res; };
const saved = (req) => caches.match(req, { ignoreSearch: true, ignoreVary: true });

async function savedFirst(req) { return (await saved(req)) || keep(req, await fetch(req)); }
async function freshFirst(req) {
  const old = await saved(req);
  if (!old) return keep(req, await fetch(req));
  const net = fetch(req).then((r) => keep(req, r));
  net.catch(() => {});
  const slow = new Promise((r) => setTimeout(() => r(null), 3000));       // 신호가 약하면 3초만 기다린다
  const got = await Promise.race([net, slow]).catch(() => null);
  return got && got.ok ? got : old;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'cdn.jsdelivr.net') { e.respondWith(savedFirst(req)); return; }
  if (url.origin !== location.origin) return;
  if (/\.(png|jpe?g|webp|woff2?)$/i.test(url.pathname)) { e.respondWith(savedFirst(req)); return; }
  e.respondWith(freshFirst(req));
});
