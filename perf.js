/* Вдвоём · Performance layer. Подключается одной строкой, ничего не ломает. */
(function(){
'use strict';
const KEY='vd.perf.mode';
const html=document.documentElement;
const $=s=>document.querySelector(s);
const has=id=>!!document.getElementById(id);
const isMoney=has('zhkh')||has('potBox');
const lowEnd=(navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4)||(navigator.connection&&navigator.connection.saveData)||matchMedia('(prefers-reduced-motion: reduce)').matches;
let mode=localStorage.getItem(KEY)||'auto';
let lite=mode==='lite'||(mode==='auto'&&lowEnd);
let userChosen=mode!=='auto';
let fps=0;

/* ---------- стили ---------- */
const st=document.createElement('style');
st.textContent=`
html.vd-lite *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;animation:none!important}
html.vd-lite .blob,html.vd-lite .grain,html.vd-lite .stars,html.vd-lite .sopki,html.vd-lite .ledger{display:none!important}
html.vd-lite .sky{display:none!important}
html.vd-lite body{background-image:radial-gradient(90% 60% at 12% -5%,var(--b1),transparent 62%),radial-gradient(80% 55% at 92% 12%,var(--b2),transparent 60%);background-repeat:no-repeat}
html.vd-lite #top,html.vd-lite #topbar{background:var(--nb2)!important}
html.vd-lite .toolbar,html.vd-lite .ctrl{background:var(--sf)!important}
html.vd-lite .reveal{transition-duration:.22s!important;transform:none!important}
html.vd-lite .row:hover,html.vd-lite .card:hover,html.vd-lite .bcard:hover,html.vd-lite .mcard:hover,html.vd-lite .stat:hover,html.vd-lite .pol:hover{transform:none!important;box-shadow:none!important}
html.vd-lite #bank,html.vd-lite #rituals,html.vd-lite #memories,html.vd-lite #wish,html.vd-lite #env,html.vd-lite #zhkh,html.vd-lite #joint,html.vd-lite #ins,html.vd-lite #ops,html.vd-lite #plan{content-visibility:auto;contain-intrinsic-size:auto 900px}
html.vd-paused *{animation-play-state:paused!important}
#vdPerf{position:fixed;right:16px;bottom:16px;z-index:46;display:flex;align-items:center;gap:8px;padding:9px 14px;border-radius:99px;border:1px solid var(--ln2,rgba(128,128,128,.35));background:var(--sf2,#222);color:var(--ink,#fff);font:700 12.5px/1 var(--fb,system-ui,sans-serif);cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.35);transition:transform .18s,opacity .18s;opacity:.92}
#vdPerf:hover{transform:translateY(-2px);opacity:1}
#vdPerf .ic{font-size:14px}
#vdPerf .auto{font-size:9.5px;opacity:.6;letter-spacing:.08em}
#vdPerf[aria-pressed="true"]{border-color:rgba(23,201,138,.6);background:linear-gradient(115deg,rgba(23,201,138,.22),rgba(245,185,59,.18)),var(--sf2,#222)}
@media(max-width:680px){#vdPerf{right:12px;bottom:12px;padding:9px 12px}#vdPerf .lb{display:none}}
`;
document.head.appendChild(st);

/* ---------- кнопка ---------- */
const btn=document.createElement('button');
btn.id='vdPerf';btn.type='button';
btn.innerHTML='<span class="ic">⚡</span><span class="lb">Быстрый режим</span><span class="auto"></span>';
document.body.appendChild(btn);
function paint(){
  html.classList.toggle('vd-lite',lite);
  btn.setAttribute('aria-pressed',String(lite));
  btn.querySelector('.ic').textContent=lite?'⚡':'✨';
  btn.querySelector('.lb').textContent=lite?'Быстрый режим':'Полная красота';
  btn.querySelector('.auto').textContent=mode==='auto'?'АВТО':'';
  btn.title=lite?'Облегчённая отрисовка: без blur, зерна и параллакса. Нажмите, чтобы вернуть полную красоту.':'Полная отрисовка. Нажмите, если устройство тормозит.';
}
function say(msg){ if(typeof window.toast==='function')window.toast(msg,'info'); }
function setLite(v,byUser){
  lite=v; if(byUser){userChosen=true;mode=v?'lite':'full';localStorage.setItem(KEY,mode);}
  paint(); sizeCanvas();
}
btn.addEventListener('click',()=>{setLite(!lite,true);say(lite?'Быстрый режим включён ⚡':'Полная красота включена ✨');});
paint();

/* ---------- пауза в фоне ---------- */
document.addEventListener('visibilitychange',()=>{html.classList.toggle('vd-paused',document.hidden);});

/* ---------- канвас: меньше пикселей ---------- */
function sizeCanvas(){
  const c=document.getElementById('fx');if(!c)return;
  const cap=lite?1:1.75;
  const d=Math.min(window.devicePixelRatio||1,cap);
  c.width=Math.round(innerWidth*d);c.height=Math.round(innerHeight*d);
  const x=c.getContext('2d');if(x)x.setTransform(d,0,0,d,0,0);
}
if(typeof window.fxSize==='function'){window.fxSize=sizeCanvas;}
sizeCanvas();addEventListener('resize',sizeCanvas);

/* ---------- конфетти: меньше частиц ---------- */
if(typeof window.confetti==='function'){
  const orig=window.confetti;
  window.confetti=function(x,y,n){
    if(document.hidden)return;
    return orig(x,y,lite?Math.min(n||60,16):Math.min(n||80,56));
  };
}

/* ---------- renderAll: не чаще одного раза за кадр ---------- */
if(typeof window.renderAll==='function'){
  const orig=window.renderAll;let raf=0;
  window.renderAll=function(){
    if(raf)return;
    raf=requestAnimationFrame(()=>{raf=0;if(document.hidden)return;orig();});
  };
}

/* ---------- тяжёлые блоки: только когда видны и не чаще раза в секунду ---------- */
function near(sel){
  const el=$(sel);if(!el)return true;
  const r=el.getBoundingClientRect();
  return r.top<innerHeight*1.4&&r.bottom>-innerHeight*.4;
}
function gate(name,minMs,sel){
  const orig=window[name];if(typeof orig!=='function')return;
  let last=0,timer=0;
  window[name]=function(force){
    const now=performance.now();
    if(force|| (near(sel)&&now-last>=minMs)){last=now;orig();return;}
    if(near(sel)&&!timer){timer=setTimeout(()=>{timer=0;last=performance.now();orig();},minMs);}
  };
  return ()=>window[name](true);
}
const wake=[];
wake.push(gate('renderCharts',1200,'#ins'));
wake.push(gate('renderZhkhChart',1200,'#zhkh'));
wake.push(gate('renderWheel',1500,'#bank'));
if('IntersectionObserver'in window){
  const io=new IntersectionObserver(es=>es.forEach(e=>{
    if(!e.isIntersecting)return;
    requestAnimationFrame(()=>{wake.forEach(f=>f&&f());if(typeof window.renderWheelResult==='function'&&near('#bank'))window.renderWheelResult();});
  }),{rootMargin:'200px 0px'});
  ['#ins','#zhkh','#bank'].forEach(s=>{const el=$(s);if(el)io.observe(el);});
}

/* ---------- опрос сети: не чаще 12 секунд в фоне ---------- */
if(typeof window.pullNow==='function'){
  const orig=window.pullNow;let last=0;
  window.pullNow=function(quiet){
    const now=Date.now();
    if(quiet&&now-last<12000)return;
    last=now;return orig.apply(this,arguments);
  };
}

/* ---------- watchdog: если реально тормозит — включаем сами ---------- */
if(mode==='auto'&&!lite){
  let frames=0,sum=0,prev=performance.now(),done=false;
  const tick=t=>{
    if(done)return;
    const dt=t-prev;prev=t;
    if(dt>0&&dt<200){sum+=dt;frames++;}
    if(frames>=90){
      done=true;fps=Math.round(1000/(sum/frames));
      if(sum/frames>30){setLite(false,false);say('Устройство грустит от blur — включили быстрый режим ⚡');}
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

window.VDPerf={setLite:(v)=>setLite(v,true),toggle:()=>setLite(!lite,true),isLite:()=>lite,fps:()=>fps};
})();
