/* أنوثه — service worker
   نسخة الكاش: زوّد الرقم ده مع أي تعديل على الملفات الأساسية */
const CACHE = 'anotha-v44';

/* أيقونة الآيفون: الصورة نفسها متخزنة كنص base64 في apple-icon.b64
   (لأن رفع الملفات الثنائية على الريبو مش متاح)، والـ service worker
   بيرد على طلب الصورة بالبايتات الحقيقية. */
const ICON_PATH = './apple-touch-icon-180.png';
const ICON_B64 = './apple-icon.b64';
let iconBlobPromise = null;

function decodeB64ToBlob(txt){
  const b64 = String(txt).replace(/\s+/g, '');
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], {type: 'image/png'});
}

function iconBlob(){
  if(!iconBlobPromise){
    iconBlobPromise = fetch(ICON_B64, {cache: 'no-store'})
      .then(r => { if(!r.ok) throw new Error('icon-b64 ' + r.status); return r.text() })
      .then(decodeB64ToBlob)
      .catch(err => { iconBlobPromise = null; throw err });
  }
  return iconBlobPromise;
}

async function iconResponse(){
  const cache = await caches.open(CACHE);
  const hit = await cache.match(ICON_PATH);
  if(hit) return hit;
  const blob = await iconBlob();
  const res = new Response(blob, {status: 200, headers: {'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400'}});
  await cache.put(ICON_PATH, res.clone());
  return res;
}
const SHELL = ['./admin.html', './qrg.js', './roles.js', './app.webmanifest', './icon-app.svg', './jsqr.js'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null))))
      .then(() => iconResponse().catch(() => null))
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

  // أيقونة الآيفون: بنرد عليها من النص المشفّر
  if (url.origin === location.origin && url.pathname.endsWith('/apple-touch-icon-180.png')) {
    e.respondWith(iconResponse().catch(() => fetch(req).catch(() => new Response('', {status: 404}))));
    return;
  }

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
