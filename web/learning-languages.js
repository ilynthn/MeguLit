// SPDX-License-Identifier: GPL-3.0-or-later
const copy={
 zh:{study:'上行 · 学习语言',assist:'下行 · 辅助语言',swap:'交换上下行',hint:'上行可点读、查词和制 Anki 卡，悬停查看下行',readOnly:'上行语言暂不支持点读，悬停查看下行',more:'其他语言',local:'本机剧本',unverified:'剧本待核实'},
 en:{study:'Top · Study',assist:'Below · Support',swap:'Swap languages',hint:'Click above to look up words or add them to Anki. Hover below to reveal the text.',readOnly:'Word lookup is unavailable for the top language. Hover below to reveal the text.',more:'Other languages',local:'Local scripts',unverified:'Scripts to check'},
 ja:{study:'上段 · 学習言語',assist:'下段 · 補助言語',swap:'上下の言語を入れ替える',hint:'上段の単語をクリックして辞書検索や Anki への追加ができます。下段はカーソルを合わせて表示',readOnly:'上段の言語は単語の検索に未対応です。下段はカーソルを合わせて表示',more:'その他の言語',local:'ローカルの台本',unverified:'台本を要確認'}
};
const names=locale=>new Intl.DisplayNames(locale,{type:'language',fallback:'none'});
export function learningSummary(state,locale) {
 const saved=state.saved;
 if(state.locked||saved?.mode!=='learn'||!saved.languages)return '';
 const display=names(locale);
 return saved.languages.map(code=>display.of(code)||code).join(' ↓ ');
}
/* Use the same order for a one-off launch and for the game page. Discovery
   describes authored texts. It doesn't determine which dictionaries exist. */
export function mountLearningLanguages({host,state,locale}) {
 const w=copy[locale], display=names(locale);
 const available=new Set(state.inventory?.scriptLanguages||[]);
 const saved=state.saved?.mode==='learn'&&state.saved.languages;
 const current=state.inventory?.current;
 const first=saved?.[0]||current||'ja';
 const helper=state.assistLanguage||'zh';
 const second=saved?.[1]||(first.split('-')[0]===helper?'ja':helper);
 const studyTools=state.studyTools||['ja'];
 const primary=new Set([...available,'ja','en','ko','zh',first,second,'zh-Hans','zh-Hant']);
 const extra=[];
 for(let i=0;i<26*26;i++){
  const tag=String.fromCharCode(97+Math.floor(i/26),97+i%26);
  if(!primary.has(tag)&&new Intl.Locale(tag).language===tag&&display.of(tag))extra.push(tag);
 }
 const collator=new Intl.Collator(locale);
 extra.sort((a,b)=>collator.compare(display.of(a),display.of(b)));
 const group=(select,label,codes)=>{
  if(!codes.length)return;
  const optgroup=document.createElement('optgroup');
  optgroup.label=label;
  for(const tag of codes)optgroup.append(new Option(display.of(tag)||tag,tag));
  select.append(optgroup);
 };
 const row=document.createElement('div');
 row.className='study-languages';
 row.innerHTML=`<label>${w.study}<select name="studyLanguage"></select></label>
  <button type="button" class="icon-button" data-swap-languages aria-label="${w.swap}" title="${w.swap}">
   <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 8h16l-4-4M20 16H4l4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
  </button>
  <label>${w.assist}<select name="assistLanguage"></select></label>
  <p class="launch-hint" role="status"></p>`;
 const [study,assist]=row.querySelectorAll('select');
 group(study,w.local,[...available]);
 group(study,w.unverified,[...primary].filter(tag=>!available.has(tag)));
 group(study,w.more,extra);
 assist.append(...Array.from(study.children,n=>n.cloneNode(true)));
 const hint=row.querySelector('p');
 let explicit=!!saved||!!current;
 let previous;
 function select(top,bottom) {
  previous=[top,bottom];
  study.value=top;
  assist.value=bottom;
  hint.textContent=studyTools.includes(top.split('-')[0])?w.hint:w.readOnly;
 }
 select(first,second);
 function change(top,bottom){
  explicit=true;
  select(top,bottom);
 }
 function swap(){change(previous[1],previous[0]);}
 row.querySelector('button').onclick=swap;
 row.onchange=()=>{
  if(study.value===assist.value)return swap();
  change(study.value,assist.value);
 };
 host.replaceChildren(row);
 host.hidden=false;
 return {
  read:()=>explicit?{languages:[study.value,assist.value]}:{},
  dispose:()=>row.remove()
 };
}
