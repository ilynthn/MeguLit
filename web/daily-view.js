// SPDX-License-Identifier: GPL-3.0-or-later
/* 日报的文章阅读（点读、拖选、译文、双语）和每日热词的画法。页面在社区「今日」（community-front.js）。
   Links open only through daily_open (the bridge accepts only links it just handed to this page). */
if(!globalThis.MeguLitFurigana&&/^(?:file|https?):/i.test(import.meta.url)){
 const m=await import('./reader/modules/furigana.js').catch(()=>null),api=m?.default||m;
 if(api?.splitReading&&!globalThis.MeguLitFurigana)globalThis.MeguLitFurigana=api;
}
import {bindTextLookup,lookupHost} from './lookup-host.js';
const W={
 zh:{kinds:{person:'人名',org:'组织',work:'作品',place:'地名',product:'商品',event:'事件'},mtNote:'当前为微软机器翻译，效果一般。想要更好的译文，可以在设置 › 翻译里接入自己的 AI API',mtGo:'去设置',mtClose:'不再提示',glossFrom:{dict:'词典',ai:'AI 注释',mt:'机器翻译'},wReading:'读音',wGloss:'释义',wSource:'出处',trWhy:{LOCAL_MODEL_MISSING:'本地模型还没下载',API_KEY_MISSING:'没有填 API Key',TRANSLATION_HTTP_429:'翻译服务请求太频繁',NETWORK:'连不上翻译服务',TIMEOUT:'翻译服务超时',other:'翻译服务没有返回结果'},rdJa:'原文',rdTr:'译文',rdBi:'双语',rdOrig:'原文网页',rdClose:'关闭',rdLoading:'正在取原文…',rdFail:'原文暂时打不开，可以去原网页看',rdTrFail:'翻译暂时不可用',rdHint:'点一个词查词，拖选一段出翻译和逐词分段',rdVia:{fast:'本机加速直连',direct:'本机直连',relay:'MeguLit 中转'},lookup:'查词',read:'阅读原文',source:'来源',noWords:'今天的热词还没整理好'},
 ja:{kinds:{person:'人名',org:'団体',work:'作品',place:'地名',product:'商品',event:'出来事'},mtNote:'現在は Microsoft の機械翻訳です。精度はそこそこです。より良い訳が必要なら、設定 › 翻訳で自分の AI API を接続できます',mtGo:'設定を開く',mtClose:'閉じる',glossFrom:{dict:'辞書',ai:'AI 注釈',mt:'機械翻訳'},wReading:'読み',wGloss:'意味',wSource:'出典',trWhy:{LOCAL_MODEL_MISSING:'ローカルモデルが未ダウンロード',API_KEY_MISSING:'API キー未設定',TRANSLATION_HTTP_429:'翻訳サービスへの要求が多すぎます',NETWORK:'翻訳サービスに接続できません',TIMEOUT:'翻訳サービスがタイムアウトしました',other:'翻訳サービスから結果が返りませんでした'},rdJa:'原文',rdTr:'翻訳',rdBi:'対訳',rdOrig:'元のページ',rdClose:'閉じる',rdLoading:'本文を取得中…',rdFail:'本文を取得できませんでした。元のページで読めます',rdTrFail:'翻訳は今使えません',rdHint:'単語をクリックで辞書、ドラッグで選択範囲の翻訳と単語分解',rdVia:{fast:'高速直結',direct:'直結',relay:'MeguLit 中継'},lookup:'辞書で調べる',read:'元記事を読む',source:'出典',noWords:'今日のワードはまだ準備中です'},
 en:{kinds:{person:'Person',org:'Organisation',work:'Work',place:'Place',product:'Product',event:'Event'},mtNote:'This is Microsoft machine translation, so quality is limited. For better translations, connect your own AI API in Settings › Translation',mtGo:'Open settings',mtClose:'Dismiss',glossFrom:{dict:'dictionary',ai:'AI note',mt:'machine translation'},wReading:'Reading',wGloss:'Meaning',wSource:'Source',trWhy:{LOCAL_MODEL_MISSING:'the local model is not downloaded',API_KEY_MISSING:'no API key',TRANSLATION_HTTP_429:'too many requests to the translation service',NETWORK:'cannot reach the translation service',TIMEOUT:'the translation service timed out',other:'the translation service returned nothing'},rdJa:'Original',rdTr:'Translation',rdBi:'Bilingual',rdOrig:'Original page',rdClose:'Close',rdLoading:'Fetching the article…',rdFail:'Could not load the article. You can read it on the original page',rdTrFail:'Translation is unavailable right now',rdHint:'Click a word to look it up, drag to translate a phrase and split it into words',rdVia:{fast:'accelerated direct',direct:'direct',relay:'MeguLit relay'},lookup:'Look up',read:'Read the article',source:'Source',noWords:'Today’s words are not ready yet'}
};
export const dailyWords=locale=>W[locale]||W.zh;
export function ago(iso,locale){
 const t=Date.parse(iso||'');if(!Number.isFinite(t))return '';const min=Math.max(0,Math.round((Date.now()-t)/60000));
 if(min<60)return {zh:`${min} 分钟前`,ja:`${min} 分前`,en:`${min} min ago`}[locale];const h=Math.round(min/60);
 if(h<48)return {zh:`${h} 小时前`,ja:`${h} 時間前`,en:`${h} h ago`}[locale];const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()}`;
}
/* 没有配图的新闻（联网服务没取到，或者图片载入失败）用的默认图：像杂志封面一样把标题开头的两个字放大裁切，
   上面一行小字是来源；底色按标题固定在四种里取一种。之前是红方块、黄圈、三角的几何占位图（v1.4.29 实测）。 */
export function plateGlyphs(title){
 const text=String(title||'').replace(/[\s　「」『』【】（）()〈〉《》［］\[\]“”"'’‘・･、。，．,.!！?？:：;；~〜～…‥\-–—―/／|｜*＊#＃&＆+＋=＝<>＜＞]/gu,'');
 const han=text.match(/\p{sc=Han}{2,}/u);if(han)return [...han[0]].slice(0,2).join('');
 const kana=text.match(/[\p{sc=Hiragana}\p{sc=Katakana}ー]{2,}/u);if(kana)return [...kana[0]].slice(0,2).join('');
 return [...text].slice(0,2).join('').toUpperCase();
}
function plate(n,esc){let h=0;for(const c of String(n.title||''))h=(h*31+c.charCodeAt(0))>>>0;return `<span class="dl-plate" data-v="${h%4}" aria-hidden="true"><b>${esc(plateGlyphs(n.title))}</b><i>${esc(n.source||'')}</i></span>`;}
export function figure(n,esc){return n.image?`<span class="dl-fig${n.sensitive?' is-sensitive':''}"><img ${n.image.startsWith('/api/')?`data-dl-thumb="${esc(n.image)}"`:`src="${esc(n.image)}"`} alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('dl-fig-fail');this.closest('.cf-item')?.classList.add('is-plain')">${plate(n,esc)}</span>`:`<span class="dl-fig dl-fig-fail">${plate(n,esc)}</span>`;}
/* render splitReading() segments from web/reader/modules/furigana.js so okurigana and pure kana stay outside <ruby> */
export function rubyHTML(surface,reading,esc){
 const s=String(surface||''),r=String(reading||''),split=globalThis.MeguLitFurigana?.splitReading;
 if(!s||!r||r==='*')return esc(s);
 /* 底字和注音各有多宽（以底字的字宽计）：半角字符约半个字宽，注音字号是底字的一半 */
 const wide=text=>[...text].reduce((sum,ch)=>sum+(ch<=''?.55:1),0),over=(base,kana)=>[...kana].length*.5-wide(base);
 /* 带数字的词，读音放不下就不注音：「2026年」的读音有十一个假名，压在三个字宽的底字上会把一行撑开、和旁边的注音
    连成一长串（v1.4.29 实测：「本日（2026年12月3日）」被撑成「2026　年　12 月3日」）。「3日（みっか）」「1人（ひとり）」
    这类放得下的照常注音；放不下的（年份、「12月」「10分」）读法点一下在点读框里看。 */
 if(/[0-9０-９]/.test(s)&&over(s,r)>.25)return esc(s);
 const segs=split?split(s,r):(/\p{sc=Han}/u.test(s)&&r!==s?[{start:0,end:[...s].length,reading:r}]:[]);
 if(!segs.length)return esc(s);
 const chars=[...s];let html='',pos=0;
 for(const g of segs){
  if(g.start>pos)html+=esc(chars.slice(pos,g.start).join(''));
  html+=`<ruby>${esc(chars.slice(g.start,g.end).join(''))}<rt>${esc(g.reading)}</rt></ruby>`;
  pos=g.end;
 }
 return html+esc(chars.slice(pos).join(''));
}
/* 排好以后量一遍：注音比底字宽的（「発表」上的「はっぴょう」），把假名之间收紧到正好和底字一样宽，每个假名最多收注音字号的 15%；
   还放不下的由 daily.css 的 ruby-align:center 分到词的两侧。这样底字不被撑开成「発 表」，词的前后也没有多出来的空隙。
   先量后改，不在循环里来回触发排版。 */
let rubyRuler;
export function fitRuby(root){
 const list=[...root.querySelectorAll('ruby')].map(ruby=>{const rt=ruby.querySelector('rt'),base=ruby.firstChild?.nodeType===3?ruby.firstChild.data:'';return rt&&base?{ruby,rt,base}:null;}).filter(Boolean);
 if(!list.length)return;
 const ctx=(rubyRuler||=document.createElement('canvas').getContext('2d'));
 for(const item of list){item.rt.style.letterSpacing=item.rt.style.marginRight='';}
 for(const item of list){const cs=getComputedStyle(item.ruby);ctx.font=`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  item.extra=item.rt.getBoundingClientRect().width-ctx.measureText(item.base).width-(parseFloat(cs.letterSpacing)||0)*[...item.base].length;
  item.kana=[...item.rt.textContent].length;item.size=parseFloat(getComputedStyle(item.rt).fontSize)||0;}
 for(const {rt,extra,kana,size} of list){if(extra<=.5||kana<2)continue;const tight=Math.min(size*.15,extra/kana).toFixed(2);rt.style.letterSpacing=rt.style.marginRight=`-${tight}px`;}
}
export function wordsHTML(words,{esc,w,locale='zh'}){
 if(!words.length)return `<p class="dl-none">${w.noWords}</p>`;
 return `<ol class="dl-words">${words.map((x,i)=>`<li class="dl-word dl-in" style="--i:${i}"><div class="dl-word-row"><button type="button" class="dl-word-main" data-dl-lookup="${esc(x.term)}" title="${w.lookup}"><span class="dl-rank">${i+1}</span><span class="dl-term"><span>${rubyHTML(x.term,x.reading,esc)}</span>${x.gloss||w.kinds?.[x.kind]?`<small class="dl-gloss">${w.kinds?.[x.kind]?`<b class="dl-kind" data-kind="${esc(x.kind)}">${esc(w.kinds[x.kind])}</b>`:''}${esc(x.gloss||'')}</small>`:''}</span>${x.traffic?`<span class="dl-traffic">${esc(x.traffic)}</span>`:''}<span class="dl-go" aria-hidden="true">${w.lookup}</span></button><button type="button" class="dl-chev" data-dl-word aria-expanded="false" aria-label="${esc(x.term)}"></button></div><div class="dl-word-more"><div><dl class="dl-facts">${x.reading?`<dt>${w.wReading}</dt><dd>${esc(x.reading)}</dd>`:''}${x.gloss||w.kinds?.[x.kind]?`<dt>${w.wGloss}</dt><dd>${w.kinds?.[x.kind]?esc(w.kinds[x.kind])+(x.gloss?(locale==='en'?', ':'，'):''):''}${esc(x.gloss||'')}<em>${esc(w.glossFrom?.[x.glossFrom]||'')}</em></dd>`:''}${x.headline?`<dt>${w.wSource}</dt><dd>${esc(x.headline)}</dd>`:''}</dl><span class="dl-word-actions">${x.url?`<a href="#" data-dl-open="${esc(x.url)}">${esc(x.source||w.read)}</a>`:''}</span></div></div></li>`).join('')}</ol>`;
}
/* ---- E415 reader: 日文 / 译文 / 双语, click a word or drag a phrase to look it up, add to Anki megulit_news ---------- */
const MODES=['ja','tr','bi'];
/* 'TRANSLATION_FAILED:LOCAL_MODEL_MISSING …' → a readable reason */
export function trReason(e,w){const m=String(e?.message||e||'');const code=Object.keys(w.trWhy).find(k=>k!=='other'&&m.includes(k))||(/fetch failed|ENOTFOUND|ECONN|NETWORK/i.test(m)?'NETWORK':/TIMEOUT|aborted/i.test(m)?'TIMEOUT':/HTTP_429/.test(m)?'TRANSLATION_HTTP_429':'other');return w.trWhy[code];}
/* tokens carry a reading only when the dictionary settled it; ruby is drawn over kanji runs only */
export function paragraphHTML(p,esc,showReading=true){return p.tokens?.length?p.tokens.map(t=>/^[\s\p{P}\p{S}]+$/u.test(t.s)?esc(t.s):`<span class="rd-t" data-b="${esc(t.b)}" data-r="${esc(t.r||'')}">${showReading?rubyHTML(t.s,t.r,esc):esc(t.s)}</span>`).join(''):esc(p.text);}
export function readerShell(item,w,esc){return `<div class="rd" role="dialog" aria-modal="true" aria-label="${esc(item.title)}"><div class="rd-scrim" data-rd-close></div><section class="rd-sheet"><header class="rd-bar"><span class="rd-src">${esc(item.source)}</span><div class="rd-modes" role="tablist">${MODES.map(m=>`<button type="button" role="tab" data-rd-mode="${m}" aria-selected="${m==='ja'}">${w[{ja:'rdJa',tr:'rdTr',bi:'rdBi'}[m]]}</button>`).join('')}<span class="rd-mode-ink" aria-hidden="true"></span></div><span class="rd-bar-end"><button type="button" class="rd-link" data-rd-orig>${w.rdOrig}</button><button type="button" class="dl-icon rd-x" data-rd-close aria-label="${w.rdClose}" title="${w.rdClose}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.4"/></svg></button></span></header><article class="rd-body"><h1>${esc(item.title)}</h1><p class="rd-meta">${esc(item.source)}${item.date?' · '+esc(new Date(item.date).toLocaleString()):''}<span class="rd-via"></span></p><p class="rd-hint">${w.rdHint}</p><div class="rd-text" data-mode="ja"><p class="rd-wait">${w.rdLoading}</p></div></article></section></div>`;}
/* dismissed for this run of the app only */
let mtHidden=false;
/* 点读与拖选：和游戏阅读层同一张点读框（web/lookup-host.js），这里只说明哪一段是日文、出处是哪篇文章 */
export function openReader(item,{api,locale,esc,toast,lookup,openSettings}){
 const w=W[locale]||W.zh,host=document.createElement('div');host.innerHTML=readerShell(item,w,esc);const root=host.firstElementChild;document.body.appendChild(root);
 /* 文章本来就是界面的语言：没有译文可看 */if(item.lang&&item.lang===locale)root.querySelector('.rd-modes').hidden=true;
 requestAnimationFrame(()=>root.classList.add('rd-on'));
 const sheet=root.querySelector('.rd-sheet'),text=root.querySelector('.rd-text'),heading=root.querySelector('.rd-body h1'),lookups=new AbortController();let data=null,tr=null,mode='ja',machine=false;
 const key=e=>{if(e.key==='Escape')close();};
 const close=()=>{root.classList.remove('rd-on');document.removeEventListener('keydown',key);lookups.abort();lookupHost.capsule(false);setTimeout(()=>root.remove(),280);};
 document.addEventListener('keydown',key);
 root.querySelectorAll('[data-rd-close]').forEach(b=>b.onclick=close);
 root.querySelector('[data-rd-orig]').onclick=()=>api('daily_open',{url:item.link}).catch(()=>toast?.('…'));
 const ink=()=>{const on=root.querySelector('[data-rd-mode][aria-selected=true]'),bar=root.querySelector('.rd-mode-ink');if(on&&bar){bar.style.width=on.offsetWidth+'px';bar.style.transform=`translateX(${on.offsetLeft}px)`;}};requestAnimationFrame(ink);
 const setMode=m=>{mode=m;root.querySelectorAll('[data-rd-mode]').forEach(x=>x.setAttribute('aria-selected',String(x.dataset.rdMode===m)));ink();};
 const paint=()=>{if(!data)return;text.dataset.mode=mode;text.innerHTML=(machine&&mode!=='ja'&&!mtHidden?`<aside class="rd-mt" role="note"><span>${w.mtNote}</span><button type="button" class="rd-link" data-rd-mt-go>${w.mtGo}</button><button type="button" class="rd-mt-x" data-rd-mt-x aria-label="${w.mtClose}" title="${w.mtClose}">×</button></aside>`:'')+data.paragraphs.map((p,i)=>`<div class="rd-p" data-i="${i}">${mode!=='tr'?`<p class="rd-ja" lang="${item.lang==='en'?'en':'ja'}">${paragraphHTML(p,esc)}</p>`:''}${mode!=='ja'?`<p class="rd-tr">${tr?esc(tr[i]||''):'<span class="rd-shimmer"></span>'}</p>`:''}</div>`).join('');fitRuby(text);};
 let trBusy=false;const needTr=async()=>{
  if(trBusy||mode==='ja'||!data||tr&&data.paragraphs.every((p,i)=>!p.text.trim()||tr[i]))return;
  trBusy=true;
  try{const res=await api('daily_translate',{texts:data.paragraphs.map(p=>p.text),target:locale==='en'?'en':'zh',...(item.lang==='en'?{source:'en'}:{})}),out=Array.isArray(res)?res:res?.texts;
   if(!Array.isArray(out)||!out.some(Boolean))throw Error(res?.error||'TRANSLATION_FAILED:other');
   tr=out;machine=/microsoft/.test(String(res?.engine||''));
   if(res?.error)toast?.(w.rdTrFail+(locale==='en'?': ':'：')+trReason(res.error,w));
  }catch(e){toast?.(w.rdTrFail+(locale==='en'?': ':'：')+trReason(e,w));setMode('ja');}
  trBusy=false;if(root.isConnected)paint();
 };
 text.addEventListener('click',e=>{if(e.target.closest('[data-rd-mt-x]')){mtHidden=true;e.target.closest('.rd-mt').remove();}else if(e.target.closest('[data-rd-mt-go]')){close();openSettings?.('translation');}});
 root.querySelectorAll('[data-rd-mode]').forEach(b=>b.onclick=()=>{if(b.dataset.rdMode===mode)return;setMode(b.dataset.rdMode);needTr();text.classList.add('rd-swap');setTimeout(()=>{paint();text.classList.remove('rd-swap');},140);});
 bindTextLookup({root:sheet,blockOf:node=>node?.closest?.('.rd-ja')||(heading.contains(node)?heading:null),contextOf:()=>({link:item.link,title:item.title,source:{kind:'news'}}),signal:lookups.signal});lookupHost.capsule(true);
 const failed=()=>{text.innerHTML=`<p class="rd-wait">${w.rdFail}</p><button type="button" class="dl-btn" data-rd-orig2>${w.rdOrig}</button>`;text.querySelector('[data-rd-orig2]').onclick=()=>api('daily_open',{url:item.link}).catch(()=>{});};
 api('daily_article',{link:item.link}).then(r=>{if(!root.isConnected)return;if(r?.state!=='ok'||!r.paragraphs?.length)return failed();data=r;
  if(r.heading?.text===item.title&&r.heading.tokens?.length)heading.innerHTML=paragraphHTML(r.heading,esc,false);
  root.querySelector('.rd-via').textContent=' · '+(w.rdVia[r.via]||'');paint();needTr();}).catch(()=>{if(root.isConnected)failed();});
 return {close};
}
