'use strict';
const SHELL='vdvoem-shell-v6';
const ASSETS=['./','./index.html','./money.html','./manifest.webmanifest','./icon.svg','./icon-maskable.svg','./icon-192.png','./icon-512.png','./icon-maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil((async()=>{const c=await caches.open(SHELL);await Promise.allSettled(ASSETS.map(u=>c.add(new Request(u,{cache:'reload'}))));self.skipWaiting()})())});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{const ks=await caches.keys();await Promise.all(ks.filter(k=>k!==SHELL).map(k=>caches.delete(k)));await self.clients.claim()})())});
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting()});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);if(url.origin!==self.location.origin)return;
  const file=url.pathname.split('/').pop();
  if(file==='check.html'||file==='make-icons.html')return;
  const isMoney=file==='money.html';
  const isApp=url.pathname.endsWith('/')||file==='index.html'||file===''||isMoney;
  if(req.mode==='navigate'){
    e.respondWith((async()=>{
      try{const res=await fetch(req);if(isApp){const c=await caches.open(SHELL);c.put(isMoney?'./money.html':'./index.html',res.clone())}return res}
      catch(x){if(isApp){const hit=await caches.match(isMoney?'./money.html':'./index.html');if(hit)return hit}
        return new Response('Офлайн',{status:503,headers:{'content-type':'text/plain;charset=utf-8'}})}
    })());return;
  }
  e.respondWith((async()=>{
    const c=await caches.open(SHELL),hit=await c.match(req);
    const net=fetch(req).then(res=>{if(res&&res.status===200&&res.type==='basic')c.put(req,res.clone());return res}).catch(()=>null);
    if(hit)return hit;
    return (await net)||new Response('',{status:504});
  })());
});
