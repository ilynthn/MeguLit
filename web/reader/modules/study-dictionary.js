// SPDX-License-Identifier: GPL-3.0-or-later
/* The offer to download the English, Korean or Chinese dictionary: one block with the sentence, the button and the
   progress. The word card (selection.js: games, books, comics, video) and the dictionary page (web/app.js) mount it,
   Settings (web/study-dictionaries.js) uses its words. State: core/study-packs.cjs. Nothing downloads before the click. */
(function installStudyDictionary(){
 'use strict';
 if(window.__megulitStudyDictionary)return;
 const T={
  zh:{missing:(l,mb)=>`${l}词典还没下载（约 ${mb} MB）`,hint:'下好就能查词、做卡，之后不用联网',go:'下载词典',retry:'再试一次',cancel:'取消',
   queued:l=>`${l}词典排在后面，前面的下完就轮到它`,download:(l,p,a,b)=>`正在下载${l}词典 ${p}%（${a} / ${b} MB）`,unpack:l=>`${l}词典下好了，正在装`,
   network:'没下下来。看看网络，再点一次会接着下',damaged:'下到的文件是坏的，已经扔掉了。重新下一次就好',signature:'这份词典没通过检查，所以没有装。更新 MeguLit 后再试',
   disk:mb=>`硬盘空间不够，腾出大约 ${mb} MB 再试`,write:'写不进 MeguLit 的文件夹，看看是不是被杀毒软件拦了'},
  en:{missing:(l,mb)=>`The ${l} dictionary isn't downloaded yet (about ${mb} MB)`,hint:'Once it is here you can look up words and make cards offline',go:'Download dictionary',retry:'Try again',cancel:'Cancel',
   queued:l=>`The ${l} dictionary starts as soon as the current download is done`,download:(l,p,a,b)=>`Downloading the ${l} dictionary ${p}% (${a} / ${b} MB)`,unpack:l=>`The ${l} dictionary is here, installing it`,
   network:"That didn't come through. Check your connection and try again; it picks up where it stopped",damaged:'The file arrived broken, so it was thrown away. Download it once more',signature:"This dictionary didn't pass the check, so it wasn't installed. Try again after updating MeguLit",
   disk:mb=>`Not enough disk space. Free up about ${mb} MB and try again`,write:"MeguLit can't write to its own folder. See whether your antivirus is blocking it"},
  ja:{missing:(l,mb)=>`${l}の辞書はまだダウンロードしていません（約 ${mb} MB）`,hint:'入れておけば、オフラインで単語を調べてカードを作れます',go:'辞書をダウンロード',retry:'もう一度試す',cancel:'やめる',
   queued:l=>`いまのダウンロードが終わったら、${l}の辞書を始めます`,download:(l,p,a,b)=>`${l}の辞書をダウンロード中 ${p}%（${a} / ${b} MB）`,unpack:l=>`${l}の辞書が届きました。入れています`,
   network:'ダウンロードできませんでした。ネットワークを確認してもう一度押すと、続きから始めます',damaged:'届いたファイルが壊れていたので捨てました。もう一度ダウンロードしてください',signature:'この辞書は確認を通らなかったので、入れていません。MeguLit を更新してから試してください',
   disk:mb=>`空き容量が足りません。約 ${mb} MB 空けてから試してください`,write:'MeguLit のフォルダーに書き込めません。ウイルス対策ソフトに止められていないか確認してください'}
 };
 const words=locale=>T[locale]||T.zh;
 const mb=bytes=>String(Math.max(1,Math.round(bytes/1048576)));
 function name(language,locale){try{return new Intl.DisplayNames(locale,{type:'language'}).of(language);}catch{return language;}}
 /* the sentence for one state, shared with Settings */
 function describe(d,locale){
  const w=words(locale),l=name(d.language,locale);
  if(d.state==='downloading')return d.stage==='queued'?w.queued(l):d.stage==='unpack'?w.unpack(l):w.download(l,d.percent,mb(d.received),mb(d.total));
  if(d.reason)return typeof w[d.reason]==='function'?w[d.reason](mb(d.size+d.unpacked)):w[d.reason]||w.network;
  return w.missing(l,mb(d.size));
 }
 function style(){
  if(document.getElementById('megulit-study-dict-style'))return;
  const s=document.createElement('style');s.id='megulit-study-dict-style';
  s.textContent=`.megulit-study-dict{display:grid;justify-items:start;gap:4px;margin-top:12px;font-size:13px;line-height:20px;color:var(--mgc-ink,inherit)}
.megulit-study-dict button{margin-top:8px}
.megulit-selection-card .megulit-study-dict p{font-family:var(--mgc-ui)!important}
#lookup-results .megulit-study-dict{margin-bottom:24px}
.megulit-study-dict[hidden]{display:none}
.megulit-study-dict p{margin:0}
.megulit-study-dict .megulit-study-dict-hint{font-size:12px;line-height:20px;color:var(--mgc-ink-3,var(--muted,inherit))}
.megulit-study-dict[data-state=failed] .megulit-study-dict-text{color:var(--mgc-red-ink,var(--danger,#ff8a90))}
.megulit-study-dict-bar{justify-self:stretch;height:2px;margin:4px 0;border-radius:1px;overflow:hidden;background:color-mix(in srgb,currentColor 16%,transparent)}
.megulit-study-dict-bar i{display:block;height:100%;width:0;background:var(--mgc-gold,var(--lm-gold,#d6a434));transition:width .4s linear}
.megulit-selection-card .megulit-study-dict button{box-sizing:border-box!important;display:inline-flex!important;align-items:center!important;height:28px!important;min-height:28px!important;margin:8px 0 0!important;padding:0 12px!important;border:1px solid var(--mgc-glass-line)!important;border-radius:999px!important;background:var(--mgc-glass)!important;box-shadow:var(--mgc-glass-shadow)!important;color:var(--mgc-ink)!important;font:500 12px/1 var(--mgc-ui)!important;cursor:pointer!important}
.megulit-selection-card .megulit-study-dict button[hidden]{display:none!important}
.megulit-selection-card .megulit-study-dict button.go{border-color:var(--mgc-glass-line-hot)!important;background:var(--mgc-glass-hot)!important}
.megulit-selection-card .megulit-study-dict button:hover:not(:disabled){border-color:var(--mgc-glass-line-hot)!important}
.megulit-selection-card .megulit-study-dict button:disabled{opacity:.55!important;cursor:default!important}
@media (prefers-reduced-motion:reduce){.megulit-study-dict-bar i{transition:none}}`;
  document.head.append(s);
 }
 /* request(op,language) answers {dictionaries:[…]}. onState(state) runs before each paint, onReady(whether it was missing here) once it can be used. */
 function mount(host,{request,language,locale='zh',onReady,onState,buttonClass=''}){
  style();const w=words(locale),box=document.createElement('div'),text=document.createElement('p'),hint=document.createElement('p'),bar=document.createElement('div'),fill=document.createElement('i'),button=document.createElement('button');
  box.className='megulit-study-dict';box.hidden=true;text.className='megulit-study-dict-text';text.setAttribute('role','status');hint.className='megulit-study-dict-hint';hint.textContent=w.hint;
  bar.className='megulit-study-dict-bar';bar.append(fill);button.type='button';box.append(text,hint,bar,button);host.append(box);
  let timer=0,stopped=false,offered=false,current=null,misses=0;
  const stop=()=>{stopped=true;clearTimeout(timer);};
  function paint(value){
   const d=value?.dictionaries?.find(row=>row.language===language);if(!d||stopped)return;
   current=d;box.dataset.state=d.state;box.hidden=d.state==='unavailable'||d.state==='installed';onState?.(d);
   if(d.state==='installed'){stop();box.remove();onReady?.(offered);return;}
   offered=true;
   const busy=d.state==='downloading',said=describe(d,locale);if(text.textContent!==said)text.textContent=said;
   hint.hidden=d.state!=='missing';bar.hidden=!busy;fill.style.width=(d.stage==='unpack'?100:d.percent)+'%';
   button.className=(buttonClass+(busy?'':' go')).trim();button.textContent=busy?w.cancel:d.state==='failed'?w.retry:w.go;button.hidden=busy&&d.stage==='unpack'||d.reason==='signature';
  }
  async function step(op){
   clearTimeout(timer);
   try{const value=await request(op,language);misses=0;if(!stopped&&box.isConnected)paint(value);}
   catch{if(!stopped&&box.isConnected&&op!=='status'){box.dataset.state='failed';text.textContent=w.network;}misses++;}
   if(!stopped&&box.isConnected&&current?.state==='downloading'&&misses<20)timer=setTimeout(()=>step('status'),500);
  }
  button.onclick=async()=>{button.disabled=true;await step(current?.state==='downloading'?'cancel':'download');button.disabled=false;};
  step('status');
  return {stop,element:box};
 }
 window.__megulitStudyDictionary={mount,describe,name,mb,words};
})();
