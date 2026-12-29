'use strict';
const SHELL='vdvoem-shell-v4';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon.svg','./icon-maskable.svg','./icon-192.png','./icon-512.png','./icon-maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(SHELL);await Promise.allSettled(ASSETS.map(u=>c.add(new Request(u,{cache:'reload'}))));self.skipWaiting()})())});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k!==SHELL).map(k=>caches.delete(k)));await self.clients.claim()})())});
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting()});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);if(url.origin!==self.location.origin)return;
  if(req.mode==='navigate'){
    e.respondWith((async()=>{try{const res=await fetch(req);const c=await caches.open(SHELL);c.put('./index.html',res.clone());return res}
      catch(x){return (await caches.match('./index.html'))||(await caches.match('./'))||new Response('Офлайн',{status:503})}})());
    return;
  }
  e.respondWith((async()=>{
    const hit=await caches.match(req);if(hit)return hit;
    try{const res=await fetch(req);if(res&&res.status===200&&res.type==='basic'){const c=await caches.open(SHELL);c.put(req,res.clone())}return res}
    catch(x){return new Response('',{status:504})}
  })());
});/* Вдвоём — service worker: офлайн-оболочка + PNG-иконки на лету. */
'use strict';
const SHELL = 'vdvoem-shell-v3';
const ICONS = 'vdvoem-icons-v1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-maskable.svg'];
const ICON_FILES = { 'icon-192.png': [192, false], 'icon-512.png': [512, false], 'icon-maskable-512.png': [512, true] };

async function makeIcon(size, mask) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const c = new OffscreenCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#0D0718';
  if (mask) x.fillRect(0, 0, size, size);
  else { const r = size * .22; x.beginPath(); x.moveTo(r, 0); x.arcTo(size, 0, size, size, r); x.arcTo(size, size, 0, size, r); x.arcTo(0, size, 0, 0, r); x.arcTo(0, 0, size, 0, r); x.closePath(); x.fill(); }
  const g = x.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#8B5CF6'); g.addColorStop(.55, '#FF4FA3'); g.addColorStop(1, '#FFB454');
  const k = mask ? .62 : .78, s = size * k, o = (size - s) / 2;
  x.save(); x.translate(o, o); x.scale(s / 32, s / 32); x.fillStyle = g;
  x.beginPath(); x.moveTo(16, 27);
  x.bezierCurveTo(9, 22, 5, 18, 5, 13.2); x.bezierCurveTo(5, 9.8, 7.6, 7.2, 10.8, 7.2);
  x.bezierCurveTo(13, 7.2, 15, 8.4, 16, 10.2); x.bezierCurveTo(17, 8.4, 19, 7.2, 21.2, 7.2);
  x.bezierCurveTo(24.4, 7.2, 27, 9.8, 27, 13.2); x.bezierCurveTo(27, 18, 23, 22, 16, 27);
  x.closePath(); x.fill(); x.restore();
  return c.convertToBlob({ type: 'image/png' });
}
async function iconResponse(name) {
  const cache = await caches.open(ICONS);
  const hit = await cache.match(name);
  if (hit) return hit;
  const spec = ICON_FILES[name];
  if (!spec) return null;
  try {
    const blob = await makeIcon(spec[0], spec[1]);
    if (!blob) return null;
    const res = new Response(blob, { headers: { 'content-type': 'image/png', 'cache-control': 'public,max-age=31536000' } });
    await cache.put(name, res.clone());
    return res;
  } catch (e) { return null; }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await Promise.allSettled(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' }))));
    await Promise.allSettled(Object.keys(ICON_FILES).map(iconResponse));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== SHELL && k !== ICONS).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const name = url.pathname.split('/').pop();
  if (ICON_FILES[name]) {
    e.respondWith((async () => (await iconResponse(name)) || fetch(req).catch(() => new Response('', { status: 404 })))());
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        const c = await caches.open(SHELL);
        c.put('./index.html', res.clone());
        return res;
      } catch (err) {
        return (await caches.match('./index.html')) || (await caches.match('./')) || new Response('Офлайн', { status: 503, headers: { 'content-type': 'text/plain;charset=utf-8' } });
      }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === 'basic') { const c = await caches.open(SHELL); c.put(req, res.clone()); }
      return res;
    } catch (err) { return new Response('', { status: 504 }); }
  })());
});
