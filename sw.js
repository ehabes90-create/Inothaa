/* أنوثه — service worker
   نسخة الكاش: زوّد الرقم ده مع أي تعديل على الملفات الأساسية */
const CACHE = 'anotha-v11';
const SHELL = ['./admin.html', './qrg.js', './roles.js', './app.webmanifest', './icon-app.svg', './jsqr.js', './apple-touch-icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // صفحات: شبكة أولاً (علشان التحديثات توصل) وكاش لو النت قطع
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put('./admin.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./admin.html').then(r => r || caches.match(req)))
    );
    return;
  }

  // نفس الموقع: شبكة أولاً دايماً (علشان أي تحديث يوصل) وكاش لو النت قطع
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) caches.open(CACHE).then(c => c.put(req, res.clone())).catch(() => {});
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // خارج الموقع (خط Cairo + سكربتات Firebase): استخدم الكاش وحدّثه في الخلفية
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          caches.open(CACHE).then(c => c.put(req, res.clone())).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
