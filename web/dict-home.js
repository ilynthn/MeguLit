/* 2026-11-13 judges round 2: the dictionary at rest. Below the search, two panels list the words looked up most (with
   their local meaning) and the newest saved words (with the line and game they came from), then a strip of daily
   look-ups for the last two weeks. Every row looks the word up on click. The block folds away once results arrive.
   2026-11-14 (user recording 04:27): the meanings for the often-looked-up list were fetched with an operationId, and
   the bridge records every dictionary call that carries one as a look-up, so merely opening 词典 added 1 to each of the
   ten words (水没 52→54→55, chart total 470→480→490). Those fetches now carry no operationId (DICT_HOME_PEEK), and
   the panel frame with its final layout is drawn at once, so the search box no longer jumps when the data arrives. */
import {exAttr} from './example-ruby.js';
export const DICT_HOME_PEEK=(query,locale)=>({query,source:'local',...(locale==='en'?{language:'en'}:{})});
export function mountDictHome(target,results,{api,esc,number,locale,look}){
  const home=document.createElement('div');home.className='dict-home';results.after(home);
  const DH={zh:{often:'常查的词',oftenSub:'查了好几次的词，释义先放在这里',recent:'最近收进生词本',recentSub:'都来自你读过的台词',none:'还没有记录。在游戏里点生词查一下，就会出现在这里',times:'次',tap:'点一下查释义',more:'全部生词',days:'近两周查词',dayUnit:'次',total:'共',avg:'日均',peak:'最多一天'},
   ja:{often:'よく調べる語',oftenSub:'何度も引いた語の意味をここに',recent:'最近の単語帳',recentSub:'読んだセリフから集めた語',none:'まだ記録がありません。ゲーム中に語を調べるとここに並びます',times:'回',tap:'クリックで意味を表示',more:'単語帳へ',days:'この二週間の検索',dayUnit:'回',total:'計',avg:'一日平均',peak:'最多の日'},
   en:{often:'Looked up often',oftenSub:'Words you keep checking, with their meaning',recent:'Recently saved',recentSub:'From lines you have read',none:'Nothing yet. Look up a word in a game and it shows up here',times:'×',tap:'Click to look it up',more:'All words',days:'Look-ups, last two weeks',dayUnit:'',total:'Total',avg:'a day on average',peak:'busiest day'}}[locale]||{};
  home.onclick=e=>{const go=e.target.closest('[data-dh-words]');if(go){document.querySelector('.main .tabs [data-tab="words"]')?.click();return;}const c=e.target.closest('[data-look]');if(c)look(c.dataset.look);};
  const defsOf=v=>{try{const a=JSON.parse(v.definitions||'[]');return Array.isArray(a)?a.slice(0,3).join('；'):String(v.definitions||'');}catch{return String(v.definitions||'');}};
  const frame=(often,recent,days)=>`<section class="dh-col dh-often"><header><h3>${DH.often}</h3><p>${DH.oftenSub}</p></header>${often}</section>`+
   `<section class="dh-col dh-recent"><header><h3>${DH.recent}</h3><p>${DH.recentSub}</p>${recent.more}</header>${recent.body}</section>`+
   `<section class="dh-col dh-days"><header><h3>${DH.days}</h3><p>${days.total}</p></header><ol>${days.bars}</ol></section>`;
  /* the frame first, with its final layout, then the rows once loaded */
  home.innerHTML=frame('<ol aria-busy="true"></ol>',{more:'',body:'<ol aria-busy="true"></ol>'},{total:'',bars:''});home.dataset.loading='';
  target.classList.add('dh-ready');
  return Promise.all([api('unknown_words').catch(()=>[]),api('vocabulary').catch(()=>[]),api('learning_activity').catch(()=>[])]).then(async([often,vocab,days])=>{
   often=(often||[]).slice(0,10);vocab=[...(vocab||[])].sort((a,b)=>(b.created_at||0)-(a.created_at||0)).slice(0,6);
   if(!home.isConnected)return;
   draw(null);delete home.dataset.loading;
   /* meanings come from the local dictionary (slow on a cold start), so the rows show first and fill in after */
   const defs=await Promise.all(often.map(w=>api('dictionary',DICT_HOME_PEEK(w.surface,locale)).then(r=>r?.[0]||null).catch(()=>null)));
   /* filled in place, never rebuilt: replacing the rows between mousedown and mouseup would swallow a click */
   if(home.isConnected)home.querySelectorAll('.dh-often li>button').forEach((b,i)=>{const d=defs[i],s0=b.querySelector('span');if(!d?.definition){if(s0)s0.textContent=DH.tap;return;}
    const r=b.querySelector('i'),s=b.querySelector('span');if(r)r.textContent=d.reading&&d.reading!==often[i].surface?d.reading:'';if(s){s.textContent=d.definition;s.classList.remove('dh-tap');}});
   function draw(defs){
   const topLook=Math.max(1,...often.map(w=>Number(w.lookups)||0));
   /* 2026-12-16 each row is filled behind as far as its share of the most-looked-up word (Migaku's frequency bars, quiet) */
   const oftenRows=often.map((w,i)=>`<li style="--fr:${((Number(w.lookups)||0)/topLook).toFixed(3)}"><button type="button" data-look="${esc(w.surface)}"><b lang="ja">${esc(w.surface)}</b><i lang="ja"></i><span class="dh-tap">${defs?esc(DH.tap):''}</span><small>${number(w.lookups)} ${DH.times}</small></button></li>`).join('');
   const vocabRows=vocab.map(v=>{const word=v.spelling||v.reading;return `<li><button type="button" data-look="${esc(word)}"><div class="dh-w"><b lang="ja">${esc(word)}</b>${v.spelling&&v.reading&&v.reading!==v.spelling?`<i lang="ja">${esc(v.reading)}</i>`:''}${v.jlpt?`<em>${esc(v.jlpt)}</em>`:''}</div><span>${esc(defsOf(v))}</span><small>${esc(v.example_title||'')}</small>${v.example_text?`<q lang="ja"${exAttr(v.example_text,null,esc)}>${esc(v.example_text)}</q>`:''}</button></li>`;}).join('');
   const map=new Map((days||[]).map(d=>[d.day,d.lookups||0])),list=[];
   for(let i=13;i>=0;i--){const d=new Date(Date.now()-i*864e5),key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;list.push({key,n:map.get(key)||0,label:`${d.getMonth()+1}/${d.getDate()}`});}
   const max=Math.max(1,...list.map(d=>d.n)),sum=list.reduce((a,d)=>a+d.n,0),peak=list.reduce((a,d)=>d.n>a.n?d:a,list[0]);
   const bars=list.map((d,i)=>`<li title="${d.label} · ${number(d.n)} ${DH.dayUnit}"${i===list.length-1?' data-today':''}><span style="--h:${Math.round(Math.sqrt(d.n/max)*100)}%"${d.n?'':' data-zero'}><b>${d.n?number(d.n):''}</b></span><small>${d.label}</small></li>`).join('');
   const empty=`<p class="dh-none">${DH.none}</p>`;
   home.innerHTML=frame(oftenRows?`<ol>${oftenRows}</ol>`:empty,{more:vocabRows?`<button type="button" class="text-button" data-dh-words>${DH.more} →</button>`:'',body:vocabRows?`<ol>${vocabRows}</ol>`:empty},{total:`${DH.total} ${number(sum)} ${DH.dayUnit}${sum?` · ${DH.avg} ${number(Math.round(sum/14*10)/10)} · ${DH.peak} ${peak.label}`:''}`,bars});
   }
  });
}
