/* SPDX-License-Identifier: GPL-3.0-or-later
   MeguLit kana module · view: games (ported from the approved prototype) */
import {tr} from '../i18n.js';
export function view(el,ctx){
const go=ctx.go,params=ctx.params;
el.className='v-games';
const tc=tr('common'),tgm=tr('games');
el.innerHTML=`<div class="wrap">
  <a class="back" href="index.html">${tc.back}</a>
  <h1>${tgm.title}<small>Renshū</small></h1>
  <p class="lede">${tgm.lede}</p>

  <div class="body">
    <div>
      <div class="games-head"><h2>${tgm.gamesHead}</h2><span>${tgm.gamesCount}</span></div>
      <div id="games"></div>
      <div class="review" id="review"></div>
    </div>
    <section class="sheet" id="sheet"><div class="ribbon"></div><div id="cfg"></div></section>
  </div>
  
</div>
<div class="toast" id="toast"></div>`;

/* ===== 题库 ===== */
const SEION="あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん".split("");
const DAKU="がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ".split("");
const YOON="きゃきゅきょしゃしゅしょちゃちゅちょにゃにゅにょひゃひゅひょみゃみゅみょりゃりゅりょぎゃぎゅぎょじゃじゅじょびゃびゅびょぴゃぴゅぴょ".match(/../g);
const CONFUSE=["あ","お","め","ぬ","ね","れ","わ","る","ろ","さ","ち","き","は","ほ","シ","ツ","ソ","ン","ク","ケ","タ"];
const MAST=ctx.store.get(ctx.store.KEY.m,{});const LEARNED=SEION.filter(k=>(MAST[k]||0)>=1).length>=4?SEION.filter(k=>(MAST[k]||0)>=1):SEION.slice(0,5);
const toKata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));

/* ===== 配置表：难度真的改变题目和机制 ===== */
const DIFFS=[["intro",1],["std",2],["adv",3],["chal",4]].map(([id,pips])=>({id,name:tc.diffs[id],tag:tgm.tags[id],pips}));
/* question pool and count per difficulty (intro, std, adv, chal); 0 = until 3 misses or time out. The words come from i18n.js */
const POOLS={pos:["learned","seion","seion+daku+kata","all-no-yoon"],seq:["learned","seion","seion+kata","seion+kata"],conv:["learned","seion","seion+daku+yoon+confuse","all"]},
 COUNTS={pos:[10,20,25,0],seq:[10,15,20,0],conv:[10,20,25,0]};
const GAMES=[
 {id:"pos",no:"壱",sample:`<span class="q">き</span>→<span class="a">${tc.row("か")}</span><span class="a">${tc.dan("い")}</span>`,noYoon:tgm.noYoon},
 {id:"seq",no:"弐",sample:`<span class="a">？</span><span class="q">き</span><span class="a">？</span>→ か · く`,order:true},
 {id:"conv",no:"参",sample:`<span class="q">し</span>→<span class="a">シ</span>　<span class="q">ソ</span>→<span class="a">そ</span>`}
].map(g=>({...g,name:tc.games[g.id],desc:tgm.desc[g.id],cfg:Object.fromEntries(DIFFS.map((d,i)=>[d.id,{...tgm.cfg[g.id][d.id],pool:POOLS[g.id][i],
 ...(COUNTS[g.id][i]?{count:COUNTS[g.id][i]}:{count:tgm.countOpen,countSub:tgm.countOpenSub})}]))}));
const SCORE=tgm.score;
const KD=ctx.data,RUNS=ctx.store.get(ctx.store.KEY.r,[]),BEST={},BESTV={};for(const r of RUNS){if(r.only&&r.only.length||!r.log.length)continue;const key=r.G+"-"+r.D,A=KD.achievement(r.log);if(BESTV[key]===undefined||BESTV[key]<A.pct){BESTV[key]=A.pct;BEST[key]={score:KD.fmtPct(A.pct),acc:Math.round(r.log.filter(l=>l.ok).length/r.log.length*100)+'%'};}}
const NOW=Date.now(),WK={};RUNS.filter(r=>NOW-r.id<7*ctx.store.DAY).forEach(r=>r.log.filter(l=>!l.ok).forEach(l=>{WK[l.show]=(WK[l.show]||0)+1;}));
const WEAK=Object.entries(WK).sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]);

function poolOf(p){
  const has=x=>p.includes(x)||p==="all";
  if(p==="learned")return {list:LEARNED,label:tgm.poolLearned(LEARNED.length,LEARNED.length<=5&&!SEION.some(k=>(MAST[k]||0)>=1))};
  if(p==="all-no-yoon")return {list:[...SEION,...DAKU],label:tgm.poolSeion+" + "+tgm.poolDaku+tgm.poolMixed,kata:true};
  let l=[...SEION],parts=[tgm.poolSeion];
  if(has("daku")){l.push(...DAKU);parts.push(tgm.poolDaku)}
  if(has("yoon")){l.push(...YOON);parts.push(tgm.poolYoon)}
  return {list:l,label:parts.join(" + ")+(has("kata")||p==="all"?tgm.poolMixed:""),kata:has("kata")||p==="all",hot:has("confuse")||p==="all"};
}

let g=0,d=0,script="h",speak=null,onlyWeak=false;
const $=s=>el.querySelector(s);
function renderGames(){
  $("#games").innerHTML=GAMES.map((x,i)=>{const played=DIFFS.map(y=>x.id+"-"+y.id).filter(k=>BEST[k]),topKey=played.reduce((a,k)=>!a||BESTV[k]>BESTV[a]?k:a,null);
    return `<button class="game${i===g?" on":""}" data-g="${i}"><div class="no">${x.no}</div><div><h3>${x.name}<kbd>${i+1}</kbd></h3><p>${x.desc}</p><div class="sample">${x.sample}</div><div class="best">${played.length?tgm.played(played.length,BEST[topKey].score):tgm.notPlayed}</div></div></button>`}).join("");
  el.querySelectorAll(".game").forEach(b=>b.onclick=()=>{g=+b.dataset.g;render()});
}
let prev={};
function renderCfg(){
  const G=GAMES[g],D=DIFFS[d],c=G.cfg[D.id],P=poolOf(c.pool),best=BEST[G.id+"-"+D.id];
  const shown=P.list.slice(0,48),hot=new Set(CONFUSE);
  const val={count:typeof c.count==="number"?tgm.countN(c.count):c.count,time:c.time,hints:c.hints};
  $("#cfg").innerHTML=`
   <div class="s-title"><h2>${G.name}</h2><span>${D.name} · ${D.tag}</span></div>
   <div class="label">${tgm.difficulty}<span><kbd>←</kbd> <kbd>→</kbd> ${tgm.switchKeys}</span></div>
   <div class="diffs">${DIFFS.map((x,i)=>`<button class="diff" data-d="${i}" aria-pressed="${i===d}"><b>${x.name}</b><small>${x.tag}</small><div class="pips">${[1,2,3,4].map(n=>`<i class="${n<=x.pips?"f":""}"></i>`).join("")}</div></button>`).join("")}</div>
   <dl class="rules">
     <div class="rule"><dt>${tgm.ruleCount}</dt><dd data-k="count">${val.count}<small>${c.countSub||tgm.countFixed}</small></dd></div>
     <div class="rule"><dt>${tgm.ruleTime}</dt><dd data-k="time">${val.time}<small>${c.timeSub||"&nbsp;"}</small></dd></div>
     <div class="rule"><dt>${tc.hints}</dt><dd data-k="hints">${val.hints}<small>${c.hintSub||"&nbsp;"}</small></dd></div>
     <div class="rule how"><dt>${tgm.ruleHow}</dt><dd style="font-size:14px;font-family:var(--sans);line-height:1.45">${c.pick}</dd></div>
   </dl>
   <div class="label">${tgm.pool}<span>${tgm.poolCount(P.list.length,P.kata)}</span></div>
   <p class="pool">${P.label}${G.noYoon&&D.id!=="intro"?tc.sentence+G.noYoon:""}${P.hot?tc.sentence+tgm.hot(x=>`<b style='color:var(--ink-accent);font-weight:500'>${x}</b>`):""}</p>
   <div class="pool-kana">${shown.map(k=>{const s=script==="k"&&!P.kata?toKata(k):k;return `<span class="${P.hot&&hot.has(s)?"hot":""}">${s}</span>`}).join("")}${P.list.length>48?`<span class="more">${tc.more(P.list.length-48)}</span>`:""}</div>
   ${G.order?`<div class="order-note">${tgm.orderNote('<span class="seq">あいうえお かきくけこ … や ゆ よ … わ を ん</span>')}</div>`:""}
   <div class="label">${tc.achieve}<span>${tc.max}</span></div>
   <ul class="score">${SCORE[D.id].map(s=>`<li>${s}</li>`).join("")}</ul>
   <div class="label">${tgm.options}</div>
   <div class="opts">
     ${P.kata?`<span class="check" style="cursor:default">${tgm.fixedMix}</span>`:`<div class="seg mg-subnav-track is-minor" id="scr">${[["h",tc.hira],["k",tc.kata],["m",tgm.mixed]].map(([v,n])=>`<button data-v="${v}" aria-pressed="${script===v}">${n}</button>`).join("")}</div>`}
     <label class="check"><input type="checkbox" id="opt-speak" ${(speak===null?d<2:speak)?"checked":""}> ${tgm.speakAfter}</label>
     <label class="check"${WEAK.length?"":' style="opacity:.55"'}><input type="checkbox" id="opt-weak" ${onlyWeak&&WEAK.length?"checked":""}${WEAK.length?"":" disabled"}> ${tgm.onlyWeak}${WEAK.length?tgm.weakN(WEAK.length):tgm.noWeak}</label>
   </div>
   <div class="start-row"><span class="best">${best?`<b class="num">${best.score}</b>${tgm.best(best.acc)}`:tgm.noBest}</span>
     <button class="btn lg" id="go">${tgm.startBtn} <kbd style="opacity:.8">Enter</kbd></button></div>`;
  el.querySelectorAll(".diff").forEach(b=>b.onclick=()=>{d=+b.dataset.d;render()});
  el.querySelectorAll("#scr button").forEach(b=>b.onclick=()=>{script=b.dataset.v;renderCfg()});
  $("#opt-speak").onchange=e=>{speak=e.target.checked};
  $("#opt-weak").onchange=e=>{onlyWeak=e.target.checked};
  $("#go").onclick=start;
  /* 数值变化时闪一下，让人看到难度确实改了东西 */
  el.querySelectorAll("[data-k]").forEach(el=>{const k=el.dataset.k;if(prev[k]!==undefined&&prev[k]!==val[k])el.classList.add("changed");prev[k]=val[k]});
}
function render(){renderGames();renderCfg()}
function start(){const speakOn=speak===null?d<2:speak;go(`play.html?g=${GAMES[g].id}&d=${DIFFS[d].id}&s=${script}&say=${speakOn?1:0}${onlyWeak&&WEAK.length?`&only=${encodeURIComponent(WEAK.join(","))}`:""}`)}
ctx.onKey(e=>{
  if(e.target.closest("input"))return;
  if(/^[1-3]$/.test(e.key)){g=+e.key-1;render()}
  if(e.key==="ArrowRight"&&d<3){d++;render()}
  if(e.key==="ArrowLeft"&&d>0){d--;render()}
  if(e.key==="Enter"&&!e.target.closest("button")){start()}
});
render();


/* 复习入口：近 7 天常错的假名 + 最近一局的错题（都来自本地练习记录） */
(()=>{const lastBad=[...RUNS].reverse().find(r=>r.log.some(l=>!l.ok));const wrong=lastBad?[...new Set(lastBad.log.filter(l=>!l.ok).map(l=>l.show))]:[];
 const box=el.querySelector("#review");if(!box)return;
 if(!WEAK.length&&!wrong.length){box.innerHTML='<h4>'+tgm.review+'</h4><p class="rv-empty">'+tgm.reviewEmpty+'</p>';return;}
 box.innerHTML='<h4>'+tgm.review+'</h4>'+(WEAK.length?`<a class="rv" href="play.html?g=conv&d=intro&only=${encodeURIComponent(WEAK.join(","))}"><span class="ks">${WEAK.join(" ")}</span><span>${tgm.weakDrill(WEAK.length)}</span><em>${tc.start}</em></a>`:"")+(wrong.length?`<a class="rv" href="play.html?g=${lastBad.G}&d=${lastBad.D==="chal"?"std":lastBad.D}&s=${lastBad.script||"h"}&only=${encodeURIComponent(wrong.join(","))}"><span class="ks">${wrong.join(" ")}</span><span>${tgm.retryLast(wrong.length)}</span><em>${tc.start}</em></a>`:"");
})();
}
