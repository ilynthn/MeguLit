/* SPDX-License-Identifier: GPL-3.0-or-later
   MeguLit kana module · view: records (ported from the approved prototype) */
import {tr} from '../i18n.js';
export function view(el,ctx){
const go=ctx.go,params=ctx.params;
el.className='v-records';
const tc=tr('common'),trc=tr('records');
el.innerHTML=`<div class="wrap" id="app"></div>`;

const S=ctx.store,m=S.get(S.KEY.m,{}),boxes=S.get(S.KEY.b,{}),runs=S.get(S.KEY.r,[]),lessons=S.get(S.KEY.l,{}),now=Date.now();
const toKata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
const GRID="あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもや_ゆ_よらりるれろわ___をん____".split("");
const SEION=GRID.filter(k=>k!=="_");
const DAKU="がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ".split("");
const YOON="きゃきゅきょしゃしゅしょちゃちゅちょにゃにゅにょひゃひゅひょみゃみゅみょりゃりゅりょぎゃぎゅぎょじゃじゅじょびゃびゅびょぴゃぴゅぴょ".match(/../g);
let script="h";
const lvOf=k=>m[k]||0;
const count=list=>{const c=[0,0,0,0];list.forEach(k=>c[lvOf(k)]++);return c};
const due=Object.entries(boxes).filter(([k,v])=>v.due<=now).map(([k])=>k);
const boxCount=[1,2,3,4].map(n=>Object.values(boxes).filter(v=>v.box===n).length);
const week=runs.filter(r=>now-r.id<7*S.DAY);
const qWeek=week.reduce((s,r)=>s+r.log.length,0),okWeek=week.reduce((s,r)=>s+r.log.filter(l=>l.ok).length,0);
const days=new Set(runs.map(r=>new Date(r.id).toDateString()).concat(Object.values(lessons).map(t=>new Date(t).toDateString())));let streak=0;for(let d=new Date();days.has(d.toDateString());d.setDate(d.getDate()-1))streak++;
const wk={};week.forEach(r=>r.log.filter(l=>!l.ok).forEach(l=>wk[l.show]=(wk[l.show]||0)+1));
const weak=Object.entries(wk).sort((a,b)=>b[1]-a[1]).slice(0,6),wmax=weak[0]?.[1]||1;
const cS=count(SEION),known=cS[2]+cS[3];
const KD=ctx.data,best=(G,D)=>{const rs=runs.filter(r=>r.G===G&&r.D===D&&!(r.only&&r.only.length)&&r.log.length);if(!rs.length)return null;let top=null;for(const r of rs){const a=KD.achievement(r.log);if(!top||a.pct>top.pct)top={pct:a.pct,acc:Math.round(r.log.filter(l=>l.ok).length/r.log.length*100)+'%'};}return {score:KD.fmtPct(top.pct),acc:top.acc,n:rs.length};};
function nextStep(){
  if(due.length)return {seal:"復",text:trc.nextDue(due.length),href:`play.html?g=conv&d=intro&only=${encodeURIComponent(due.join(","))}`,go:trc.goReview};
  const nextL=ctx.data.LESSONS.find(l=>!lessons[l.id]);
  if(nextL)return {seal:"新",text:trc.nextLesson(ctx.data.lessonTitle(nextL.title)),href:"lesson.html?id="+nextL.id,go:trc.goLearn};
  return {seal:"進",text:trc.nextAdv,href:"games.html",go:trc.goPractice};
}
const ns=nextStep();
function render(){
  const disp=k=>script==="k"?toKata(k):k;
  const cK=count(SEION.map(toKata));
  el.querySelector("#app").innerHTML=`
  <a class="back" href="index.html">${tc.back}</a>
  <h1>${trc.title}<small>Techō</small></h1>
  <p class="summary">${trc.summary(known,cS[3],due.length)}</p>
  <div class="grid"><div>
   <section class="due"><div class="ribbon"></div>
    <div><div class="eyebrow">${trc.dueEyebrow}</div><h2>${due.length?trc.dueN(due.length):trc.dueNone}</h2><p>${trc.dueNote}</p>
     <div class="due-k">${due.map(k=>`<span>${k}</span>`).join("")}</div></div>
    ${due.length?`<a class="btn" href="play.html?g=conv&d=intro&only=${encodeURIComponent(due.join(","))}">${trc.startReview}</a>`:""}
   </section>

   <section>
    <div class="sec-title"><h2>${trc.familiarity}</h2><span>${trc.darker}</span></div>
    <div class="mgrid">${GRID.map(k=>k==="_"?`<span class="gap"></span>`:`<span class="l${lvOf(disp(k))}" title="${disp(k)} · ${tc.lv[lvOf(disp(k))]}">${disp(k)}</span>`).join("")}</div>
    <div class="mrow"><div class="legend"><span><i style="background:var(--raise)"></i>${tc.lv[0]}</span><span><i style="background:var(--raise-2)"></i>${tc.lv[1]}</span><span><i style="background:color-mix(in srgb,var(--gold-accent,#edb56e) 35%,transparent)"></i>${tc.lv[2]}</span><span><i style="background:var(--accent)"></i>${tc.lv[3]}</span></div>
     <div class="seg mg-subnav-track is-minor" id="scr"><button data-v="h" aria-pressed="${script==="h"}">${tc.hira}</button><button data-v="k" aria-pressed="${script==="k"}">${tc.kata}</button></div></div>
    <div class="bars">${[[trc.bars[0],SEION,cS],[trc.bars[1],SEION.map(toKata),cK],[trc.bars[2],DAKU,count(DAKU)],[trc.bars[3],YOON,count(YOON)]].map(([n,l,c])=>`<div class="barrow"><span>${n}</span><div class="stack"><i style="width:${c[3]/l.length*100}%;background:var(--m3)"></i><i style="width:${c[2]/l.length*100}%;background:var(--m2)"></i><i style="width:${c[1]/l.length*100}%;background:var(--m1)"></i></div><b class="num">${c[2]+c[3]} / ${l.length}</b></div>`).join("")}</div>
   </section>

   <section>
    <div class="sec-title"><h2>${trc.best}</h2><span>${trc.bestNote}</span></div>
    <table><thead><tr><th>${trc.game}</th>${Object.values(tc.diffs).map(d=>`<th>${d}</th>`).join("")}</tr></thead><tbody>
     ${Object.entries(tc.games).map(([g,n])=>`<tr><td>${n}</td>${Object.keys(tc.diffs).map(d=>{const b=best(g,d);return b?`<td><b class="num">${b.score}</b><small>${b.acc} · ${trc.runsN(b.n)}</small></td>`:`<td class="none">—</td>`}).join("")}</tr>`).join("")}
    </tbody></table>
   </section>

   <section>
    <div class="sec-title"><h2>${trc.log}</h2><span>${trc.recent(Math.min(12,runs.length))}</span></div>
    <div class="log">${runs.slice().reverse().slice(0,12).map(r=>{const ok=r.log.filter(l=>l.ok).length,acc=KD.fmtPct(KD.achievement(r.log).pct),d=new Date(r.id);return `<div class="logrow"><time>${trc.date(d)} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}</time><span class="g">${tc.games[r.G]}<small>${tc.diffs[r.D]}</small>${r.only&&r.only.length?`<span class="tag">${trc.tagWrong}</span>`:""}</span><span class="a num">${acc}</span></div>`}).join("")}</div>
   </section>
  </div>

  <aside>
   <div class="side"><h3>${trc.week}</h3><div class="big">
    <div><b class="num">${streak}</b><span>${trc.streakDays}</span></div>
    <div><b class="num">${week.length}</b><span>${trc.runs}</span></div>
    <div><b class="num">${qWeek}</b><span>${trc.answers}</span></div>
    <div><b class="num">${qWeek?Math.round(okWeek/qWeek*100):0}%</b><span>${trc.accuracy}</span></div></div></div>
   <div class="side"><h3>${trc.weak}</h3><div class="weak">${weak.length?weak.map(([k,n])=>`<div><span class="k">${k}</span><div class="bar"><i style="width:${n/wmax*100}%"></i></div><span>${tc.wrongN(n)}</span></div>`).join(""):`<p style="color:var(--t3);font-size:13px;margin-top:10px">${trc.noWeak}</p>`}</div>
    ${weak.length?`<a href="play.html?g=conv&d=intro&only=${encodeURIComponent(weak.map(x=>x[0]).join(","))}" style="display:inline-block;margin-top:10px;color:var(--gold);font-size:13px">${trc.drill(weak.length)}</a>`:""}</div>
   <div class="side"><h3>${trc.boxes}</h3><div class="boxes">${boxCount.map((n,i)=>`<div><b class="num">${n}</b>${trc.days(S.INTERVAL[i])}</div>`).join("")}</div><p class="boxnote">${trc.boxNote}</p></div>
   <div class="side next"><h3>${trc.next}</h3><div style="margin-top:12px"><span class="seal">${ns.seal}</span></div><p>${ns.text}</p><a href="${ns.href}">${ns.go} →</a></div>
  </aside></div>
  `;
  el.querySelectorAll("#scr button").forEach(b=>b.onclick=()=>{script=b.dataset.v;render()});
}
render();

}
