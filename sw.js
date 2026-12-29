/* Вдвоём — общий бэкенд: план (vdvoem-db.json) + бюджет (vdvoem-fin.json) в вашем Google Drive. */
var CODE = 'nash-2027';                 // ← ваш код, тот же что и раньше
var DB_PLAN = 'vdvoem-db.json';
var DB_FIN  = 'vdvoem-fin.json';

function setup(){ read_(DB_PLAN); read_(DB_FIN); }

function doGet(e){
  var p = (e && e.parameter) || {};
  if (p.action === 'pull')    return out_(pull_(p.code, DB_PLAN));
  if (p.action === 'pullFin') return out_(pull_(p.code, DB_FIN));
  return HtmlService.createTemplateFromFile('app').evaluate()
    .setTitle('Вдвоём — наш год').addMetaTag('viewport','width=device-width,initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function doPost(e){
  var b = {}; try { b = JSON.parse(e.postData.contents); } catch(x){}
  if (b.action === 'push')    return out_(push_(b.code, b.doc, b.name, DB_PLAN));
  if (b.action === 'pushFin') return out_(push_(b.code, b.doc, b.name, DB_FIN));
  return out_({ok:false, error:'unknown'});
}
function apiPull(code){ return pull_(code, DB_PLAN); }
function apiPush(code, doc, name){ return push_(code, doc, name, DB_PLAN); }
function apiPullFin(code){ return pull_(code, DB_FIN); }
function apiPushFin(code, doc, name){ return push_(code, doc, name, DB_FIN); }

function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ok_(c){ return typeof c === 'string' && c === CODE; }
function pull_(code, file){ if(!ok_(code)) return {ok:false,error:'code'}; return {ok:true, doc:read_(file)}; }
function push_(code, doc, name, file){
  if(!ok_(code)) return {ok:false,error:'code'};
  if(!doc) return {ok:false,error:'doc'};
  var lock = LockService.getScriptLock(); lock.waitLock(25000);
  try{
    var m = merge_(read_(file), doc);
    m.seen = m.seen || {}; if(name) m.seen[String(name).slice(0,24)] = Date.now();
    m.rev = (m.rev||0) + 1; m.updatedAt = Date.now();
    write_(file, m); return {ok:true, doc:m};
  } finally { lock.releaseLock(); }
}
function read_(file){
  var it = DriveApp.getFilesByName(file);
  if(it.hasNext()){ try{ return JSON.parse(it.next().getBlob().getDataAsString()); }catch(x){} }
  var d = file === DB_FIN ? seedFin_() : seed_();
  write_(file, d); return d;
}
function write_(file, d){
  var it = DriveApp.getFilesByName(file), s = JSON.stringify(d);
  if(it.hasNext()) it.next().setContent(s); else DriveApp.createFile(file, s, MimeType.PLAIN_TEXT);
}
function uid_(){ return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2,7); }
function bv_(){ return {id:'all',name:'Весь год',builtin:true,u:0,f:{q:'',status:'all',cat:'all',month:'all',sort:'manual'}}; }

/* Универсальное слияние: LWW по записям + надгробия. Работает и для плана, и для бюджета. */
function merge_(a, b){
  a = a || {}; b = b || {};
  var m = {rev:Math.max(a.rev||0,b.rev||0), updatedAt:Math.max(a.updatedAt||0,b.updatedAt||0),
    tomb:{}, activity:[], seen:{}, prefs:{}};
  [a,b].forEach(function(s){ var t=s.tomb||{}; for(var k in t) m.tomb[k]=Math.max(m.tomb[k]||0,t[k]); });
  [a,b].forEach(function(s){ var t=s.seen||{}; for(var k in t) m.seen[k]=Math.max(m.seen[k]||0,t[k]); });
  [a,b].forEach(function(s){ var p=s.prefs||{}; for(var k in p){ m.prefs[k]=m.prefs[k]||{}; for(var f in p[k]) m.prefs[k][f]=p[k][f]; } });

  /* --- бюджет --- */
  ['accounts','tx','invoices','envelopes','fixed','goals'].forEach(function(key){
    if(!(a[key]||b[key])) return;
    var map={};
    [a,b].forEach(function(s){ (s[key]||[]).forEach(function(x){ var o=map[x.id]; if(!o||(x.u||0)>(o.u||0)) map[x.id]=x; }); });
    m[key]=Object.keys(map).map(function(k){return map[k]}).filter(function(x){ return !(m.tomb[x.id]>(x.u||0)); });
  });
  if(a.envelopes||b.envelopes) m.envelopes.sort(function(x,y){ return (x.order||0)-(y.order||0); });
  if(a.profiles||b.profiles){ m.profiles={}; [a,b].forEach(function(s){ var p=s.profiles||{}; for(var k in p){ m.profiles[k]=m.profiles[k]||{}; for(var f in p[k]) m.profiles[k][f]=p[k][f]; } }); }
  if(a.split||b.split) m.split = (b.split && b.split.mode) ? b.split : (a.split || {mode:'income',custom:50});

  /* --- люди (общие для обоих документов) --- */
  var ps={}; [a,b].forEach(function(s){ (s.people||[]).forEach(function(n){ ps[n]=1; }); });
  if(Object.keys(ps).length) m.people=Object.keys(ps);

  /* --- представления (плана и бюджета) --- */
  if(a.views||b.views){
    var vmap={};
    [a,b].forEach(function(s){ (s.views||[]).forEach(function(v){ var o=vmap[v.id]; if(!o||(v.u||0)>(o.u||0)) vmap[v.id]=v; }); });
    m.views=Object.keys(vmap).map(function(k){return vmap[k]}).filter(function(v){ return !(m.tomb[v.id]>(v.u||0)); });
    if(!m.views.some(function(v){return v.builtin})) m.views.unshift(bv_());
  }

  /* --- план: годы --- */
  if(a.years||b.years){
    m.years={};
    var ys={}; [a,b].forEach(function(s){ for(var y in (s.years||{})) ys[y]=1; });
    Object.keys(ys).forEach(function(y){
      var A=(a.years||{})[y], B=(b.years||{})[y], em={};
      [A,B].forEach(function(Y){ if(Y) (Y.events||[]).forEach(function(e){ var o=em[e.id]; if(!o||(e.u||0)>(o.u||0)) em[e.id]=e; }); });
      var evs=Object.keys(em).map(function(k){return em[k]}).filter(function(e){ return !(m.tomb[e.id]>(e.u||0)); });
      var ord=(A&&B)?(((A.orderU||0)>=(B.orderU||0))?A.order:B.order):((A&&A.order)||(B&&B.order)||[]);
      var pos={}; (ord||[]).forEach(function(id,i){ pos[id]=i; });
      var known=evs.filter(function(e){ return pos[e.id]!=null; }).sort(function(x,z){ return pos[x.id]-pos[z.id]; });
      var fresh=evs.filter(function(e){ return pos[e.id]==null; }).sort(function(x,z){ return (z.createdAt||0)-(x.createdAt||0); });
      evs=fresh.concat(known);
      var vm={};
      [A,B].forEach(function(Y){ if(Y) (Y.views||[]).forEach(function(v){ var o=vm[v.id]; if(!o||(v.u||0)>(o.u||0)) vm[v.id]=v; }); });
      var views=Object.keys(vm).map(function(k){return vm[k]}).filter(function(v){ return !(m.tomb[v.id]>(v.u||0)); });
      if(!views.some(function(v){return v.builtin})) views.unshift(bv_());
      m.years[y]={events:evs,views:views,order:evs.map(function(e){return e.id}),orderU:Math.max((A&&A.orderU)||0,(B&&B.orderU)||0)};
    });
  }
  /* --- план: ритуалы и вишлисты --- */
  ['rituals','wishes'].forEach(function(key){
    if(!(a[key]||b[key])) return;
    var map={};
    [a,b].forEach(function(s){ (s[key]||[]).forEach(function(x){ var o=map[x.id]; if(!o||(x.u||0)>(o.u||0)) map[x.id]=x; }); });
    m[key]=Object.keys(map).map(function(k){return map[k]}).filter(function(x){ return !(m.tomb[x.id]>(x.u||0)); });
  });

  var seenK={}, acts=[];
  [a,b].forEach(function(s){ (s.activity||[]).forEach(function(x){ var k=x.ts+'|'+x.by+'|'+x.text; if(!seenK[k]){seenK[k]=1;acts.push(x);} }); });
  m.activity=acts.sort(function(x,z){ return z.ts-x.ts; }).slice(0,40);
  var cut=Date.now()-180*864e5; for(var k in m.tomb) if(m.tomb[k]<cut) delete m.tomb[k];
  return m;
}

/* Пустой бюджет: приложение наполнит его демо-данными при первом входе. */
function seedFin_(){
  return {rev:1, updatedAt:Date.now(), tomb:{}, activity:[], seen:{}, prefs:{}, people:[], profiles:{},
    split:{mode:'income',custom:50}, accounts:[], tx:[], invoices:[], envelopes:[], fixed:[], goals:[], views:[]};
}

/* Демо плана — как раньше. */
function seed_(){
  var t=Date.now(), k=0;
  function E(o){ var b={id:uid_(),title:'',emoji:'✨',cat:'exp',status:'idea',date:'',place:'',budget:'',dur:'',note:'',memory:'',recurring:false,ritualId:null,createdAt:t-(k++)*864e5,u:t,by:'шаблон'}; for(var x in o)b[x]=o[x]; return b; }
  var y2027=[
    E({title:'День рождения любимой',emoji:'🎂',cat:'anchor',status:'planned',date:'2027-04-19',recurring:true}),
    E({title:'Годовщина отношений',emoji:'💍',cat:'anchor',status:'planned',date:'2027-06-12',recurring:true}),
    E({title:'Новогодние каникулы',emoji:'🎄',cat:'trip',status:'planned',date:'2027-01-02',budget:'big',dur:'weekend'}),
    E({title:'Каток под гирляндами',emoji:'⛸️',cat:'date',status:'planned',date:'2027-01-17',budget:'mid'}),
    E({title:'Гончарная мастерская',emoji:'🏺',cat:'date',status:'planned',date:'2027-02-21',budget:'mid'}),
    E({title:'Выходные в Суздале',emoji:'🏰',cat:'trip',status:'planned',date:'2027-05-08',budget:'big',dur:'weekend'}),
    E({title:'Рассвет на крыше',emoji:'🌅',cat:'date',status:'planned',date:'2027-06-21',budget:'free'}),
    E({title:'Кино под открытым небом',emoji:'🎬',cat:'exp',status:'planned',date:'2027-08-15',budget:'mid'}),
    E({title:'Термы за городом',emoji:'♨️',cat:'cozy',status:'planned',date:'2027-10-24',budget:'big'}),
    E({title:'Полёт на воздушном шаре',emoji:'🎈',cat:'trip',budget:'big',dur:'day'}),
    E({title:'Бачата: первый урок',emoji:'💃',cat:'first',budget:'mid'}),
    E({title:'Фондю-вечер дома',emoji:'🫕',cat:'cozy',budget:'mid'})
  ];
  return {rev:1, updatedAt:t, tomb:{}, activity:[], seen:{}, wishes:[], people:[], prefs:{},
    years:{2027:{events:y2027,views:[bv_()],order:y2027.map(function(e){return e.id}),orderU:0}},
    rituals:[
      {id:uid_(),emoji:'🎡',name:'Свидание-впечатление',cadence:'monthly',wd:6,cat:'date',active:true,u:t,by:'шаблон',desc:'Раз в месяц — новое место.'},
      {id:uid_(),emoji:'🕯️',name:'Пятница без телефонов',cadence:'weekly',wd:5,cat:'cozy',active:true,u:t,by:'шаблон',desc:'Ужин и разговоры.'},
      {id:uid_(),emoji:'💸',name:'Ревью бюджета',cadence:'weekly',wd:0,cat:'cozy',active:true,u:t,by:'шаблон',desc:'Воскресенье, 5 минут: что пришло, что впереди, сколько отложить.'}
    ]};
}'use strict';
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
