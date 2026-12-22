/* SPDX-License-Identifier: GPL-3.0-or-later
   MeguLit kana module · view: results (ported from the approved prototype) */
import {tr} from '../i18n.js';
export function view(el,ctx){
const go=ctx.go,params=ctx.params;
el.className='v-results';
const tc=tr('common'),trs=tr('results');
el.innerHTML=`<div class="wrap" id="app"></div>`;

const S=ctx.store;
const all=S.get(S.KEY.r,[]);let run=all.find(r=>String(r.id)===String(params.run))||all[all.length-1]||null;
let demo=false;
if(!run){el.innerHTML=`<div class="wrap"><a class="back" href="games.html">${tc.backPractice}</a><p class="empty" style="margin-top:24px">${trs.empty}</p><a class="btn" href="games.html" style="margin-top:12px">${trs.toPractice}</a></div>`;return;}
const st=S.stats(run),prevBest=S.bestOf(run.G,run.D,run.id),changes=S.applyRun(run,demo);
const KD=ctx.data,A=KD.achievement(run.log),P=KD.fmtPct; /* before newRecord reads A */
const isRetry=run.only&&run.only.length;
const newRecord=!isRetry&&(!prevBest||A.pct>prevBest.score);const diff=prevBest?Math.abs(A.pct-prevBest.score).toFixed(1):"";
/* 2026-11-13 user: AP 是惠惠盖章，不是字体 — a red hanko slammed onto the score: explosion burst + magic ring, inked by SVG noise */
const apSeal=()=>`<div class="ap-stamp" role="img" aria-label="${trs.apAria}"><i class="ap-ink"></i><svg class="ap-seal" viewBox="0 0 160 160" aria-hidden="true">
<defs><filter id="apk-ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="7" result="w"/><feDisplacementMap in="SourceGraphic" in2="w" scale="3.2" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="3" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -7 5.1" result="s"/><feComposite in="d" in2="s" operator="in"/></filter>
<path id="apk-arc" d="M80 80 m-55 0 a55 55 0 1 1 110 0 a55 55 0 1 1 -110 0"/>
<mask id="apk-cut"><rect width="160" height="160" fill="#fff"/><text x="80" y="92" text-anchor="middle" font-size="44" font-weight="900" font-family="Georgia,'Noto Serif JP','Yu Mincho',serif" letter-spacing="1" fill="#000">AP</text><text x="80" y="113" text-anchor="middle" font-size="12" font-weight="900" font-family="'Noto Serif JP','Yu Mincho',serif" letter-spacing="3" fill="#000">全完璧</text></mask></defs>
<g filter="url(#apk-ink)" fill="currentColor" stroke="currentColor">
<circle cx="80" cy="80" r="73" fill="none" stroke-width="5.5"/><circle cx="80" cy="80" r="64" fill="none" stroke-width="1.4"/><circle cx="80" cy="80" r="47" fill="none" stroke-width="1.2" stroke-dasharray="2 3"/>
<text font-size="9.5" font-weight="800" letter-spacing="2.2" stroke="none" font-family="'IBM Plex Mono',Consolas,'Yu Mincho',monospace"><textPath href="#apk-arc">EXPLOSION · 爆裂魔法 · 紅魔族 · EXPLOSION ·</textPath></text>
<polygon stroke="none" mask="url(#apk-cut)" points="${Array.from({length:24},(_,i)=>{const a=i/24*Math.PI*2-Math.PI/2,r=i%2?32:47+(i%4?0:4);return `${(80+Math.cos(a)*r).toFixed(1)},${(80+Math.sin(a)*r).toFixed(1)}`;}).join(' ')}"/>
<path d="M80 2v8M80 150v8M2 80h8M150 80h8" stroke-width="2"/></g></svg></div>`;
const fmt=n=>(Math.round(n*10)/10).toString();

/* 错误类型 → 解释与建议 */
const TYPE=Object.fromEntries(Object.entries(tc.why).map(([k,[name,tip]])=>[k,{name,tip}]));
const wrongs=run.log.filter(l=>!l.ok);
const byType={};wrongs.forEach(l=>{byType[l.why]=(byType[l.why]||0)+1});
const byKana={};wrongs.forEach(l=>{(byKana[l.show]||(byKana[l.show]={n:0,why:{}})).n++;byKana[l.show].why[l.why]=(byKana[l.show].why[l.why]||0)+1});
const wrongKana=Object.entries(byKana).sort((a,b)=>b[1].n-a[1].n);
/* 历史薄弱（近 7 天，不含本局）*/
const hist={};S.get(S.KEY.r,[]).filter(r=>r.id!==run.id&&Date.now()-r.id<7*S.DAY).forEach(r=>r.log.filter(l=>!l.ok).forEach(l=>hist[l.show]=(hist[l.show]||0)+1));
const weak=[...new Set([...wrongKana.map(x=>x[0]),...Object.entries(hist).sort((a,b)=>b[1]-a[1]).map(x=>x[0])])].slice(0,6);
const retryURL=`play.html?g=${run.G}&d=${run.D==="chal"?"std":run.D}&s=${run.script}&only=${encodeURIComponent(wrongKana.map(x=>x[0]).join(","))}`;
const weakURL=`play.html?g=conv&d=intro&only=${encodeURIComponent(weak.join(","))}`;

const L=run.log,maxT=Math.max(...L.map(l=>l.t),1);
el.querySelector("#app").innerHTML=`
 <a class="back" href="games.html">${tc.backPractice}</a>
 <section class="hero${A.ap?" ap-hit":""}">
  <div class="ribbon"></div>
  <div class="h-main">
   <div class="h-meta"><b>${tc.games[run.G]}</b> · ${tc.diffs[run.D]}${isRetry?trs.retryTag:""} · ${tc.ended[run.ended]||run.ended}</div>
   <div class="h-score"><span class="n num">${P(A.pct)}</span></div>${A.ap?apSeal():""}
   <div class="record ${newRecord?"new":""}">${isRetry?trs.noRecordRetry:newRecord?(prevBest?trs.newRecord(P(prevBest.score),diff):trs.firstScore):trs.bestGap(P(prevBest.score),diff)}</div>
   <div class="h-stats">
    <div><b class="num">${st.ok}/${st.total}</b>${trs.statOk}</div>
    <div><b class="num">${Math.floor(run.secs/60)}:${String(Math.round(run.secs%60)).padStart(2,"0")}</b>${trs.statTime}</div>
    <div><b class="num">${fmt(st.avg)}s</b>${trs.statAvg}</div>
    <div><b class="num">${run.best}</b>${trs.statBest}</div>
   </div>
  </div>
  <div class="h-side">
   <div class="label">${trs.ledger}<span>${tc.max}</span></div>
   <div class="ledger">
    ${KD.JUDGES.map(j=>`<div><span class="judge j-${j.split(" ").join("-").toLowerCase()}">${j}</span><b class="num">${A.counts[j]}</b></div>`).join("")}
    <div><span>${trs.base}<small>${trs.baseNote}</small></span><b class="num">${P(A.basePct)}</b></div>
    <div><span>${trs.bonus}<small>${A.breaks?trs.bonusN(A.breaks):trs.bonusNone}</small></span><b class="num">+${P(A.bonusPct)}</b></div>
    <div class="sum"><span>${tc.achieve}</span><b class="num">${P(A.pct)}</b></div>
   </div>
  </div>
 </section>

 <section class="track">
  <div class="sec-title"><h2>${trs.track}</h2><span>${trs.trackNote}</span></div>
  <div class="cells">${L.map((l,i)=>`<div class="qc ${l.ok?"ok":"bad"} q-${A.rows[i].judge.split(" ").join("-").toLowerCase()}" data-i="${i}"><i style="height:${Math.max(6,l.t/maxT*54)}px"></i><span>${l.show}</span></div>`).join("")}</div>
  <div class="track-cap" id="cap">${trs.trackCap}</div>
 </section>

 <div class="cols">
  <div>
   <div class="sec-title"><h2>${trs.types}</h2><span>${trs.nErr(wrongs.length)}</span></div>
   <div class="types">${Object.keys(byType).length?Object.entries(byType).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<div class="type"><b>${TYPE[k]?.name||k}</b><div class="bar"><i style="width:${n/wrongs.length*100}%"></i></div><span class="c num">${n}</span><p>${TYPE[k]?.tip||""}</p></div>`).join(""):`<p class="empty">${trs.noneWrong}</p>`}</div>

   <div class="sec-title" style="margin-top:30px"><h2>${trs.wrongKana}</h2><span>${trs.nKana(wrongKana.length)}</span></div>
   <div class="wk">${wrongKana.length?wrongKana.map(([k,v])=>`<div class="wrow"><div class="k">${k}</div><div class="d">${tc.wrongN(v.n)} · ${Object.keys(v.why).map(w=>TYPE[w]?.name||w).join(tc.listSep)}${S.CONFUSE.has(k)?`<span class="tag">${trs.tagConfuse}</span>`:""}${hist[k]?`<span class="tag">${trs.tagHist(hist[k])}</span>`:""}<small>${explain(k)}</small></div><a href="gojuon.html?k=${encodeURIComponent(k)}">${trs.inChart}</a></div>`).join(""):`<p class="empty">${trs.allRight}</p>`}</div>
  </div>

  <aside>
   <div class="side">
    <h3>${trs.next}</h3>
    <div class="act">
     ${wrongKana.length?`<a class="primary" href="${retryURL}"><span class="ks">${wrongKana.map(x=>x[0]).join(" ")}</span><span>${trs.retry}<small>${trs.retrySub(wrongKana.length)}</small></span><em>${tc.start}</em></a>`:""}
     ${weak.length?`<a href="${weakURL}"><span class="ks">${weak.join(" ")}</span><span>${trs.weak}<small>${trs.weakSub}</small></span><em>${tc.start}</em></a>`:""}
     <a href="records.html"><span class="ks" style="font-family:var(--sans);font-size:13px">${trs.logSeal}</span><span>${trs.log}<small>${trs.logSub}</small></span><em>${trs.view}</em></a>
    </div>
   </div>
   <div class="side">
    <h3>${trs.change}</h3>
    <div class="chg">${changes.sort((a,b)=>b.bad-a.bad).slice(0,10).map(c=>`<div><span class="k">${c.k}</span><span class="lv"><i class="l${c.from}"></i><span class="arr">→</span><i class="l${c.to}"></i> ${tc.lv[c.to]}</span><span class="${c.bad?"down":"up"}">${c.bad?trs.tomorrow:trs.inDays(c.days)}</span></div>`).join("")}${changes.length>10?`<div style="grid-template-columns:1fr">${tc.more(changes.length-10)}</div>`:""}</div>
   </div>
  </aside>
 </div>

 <div class="foot"><a class="ghost" href="games.html">${trs.backPractice}</a><a class="btn" href="play.html?g=${run.G}&d=${run.D}&s=${run.script}">${trs.again}</a></div>
 `;

function explain(k){
  return trs.explain[k]||"";
}
const cap=el.querySelector("#cap");
el.querySelectorAll(".qc").forEach(el=>el.onmouseenter=()=>{const l=L[+el.dataset.i];cap.innerHTML=`${trs.capQ(+el.dataset.i+1)} · <span class="ja">${l.show}</span> · ${l.t}s · ${A.rows[+el.dataset.i].brk?"BREAK · ":""}${A.rows[+el.dataset.i].judge}${l.ok?"":` · `}${l.ok?``:`<span style="color:var(--ink-accent)">${TYPE[l.why]?.name||l.why}</span>`}${l.hint?trs.usedHint:""}`});

}
