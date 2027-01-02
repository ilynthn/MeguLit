// SPDX-License-Identifier: GPL-3.0-or-later
/* 「学习词典」 on Settings › 辞典与解释: which of the English, Korean and Chinese dictionaries are here, download, delete.
   The words of each state come from the word card's module, so both places say the same thing; the page loads that module
   first (web/settings.js), because a failed import inside this file could not be tried again. */
const ui={
 zh:{title:'学习词典',meta:'日语之外的词典，要用哪门下哪门',installed:'已下载',missing:'没下载',failed:'没下成',update:'有新版',download:'下载',refresh:'更新',cancel:'取消',retry:'再试一次',remove:'删除',sure:'确认删除',wrong:'没弄成，再试一次',busy:'正在下载',note:{en:'带中文释义和美式音标',ko:'带活用和读音，释义有中英日',zh:'带拼音，释义是英文'}},
 en:{title:'Study dictionaries',meta:'For languages other than Japanese. Download the ones you use',installed:'Downloaded',missing:'Not downloaded',failed:"Didn't finish",update:'Update ready',download:'Download',refresh:'Update',cancel:'Cancel',retry:'Try again',remove:'Delete',sure:'Really delete',wrong:"That didn't work. Try again",busy:'Downloading',note:{en:'With Chinese meanings and US pronunciation',ko:'With conjugations and readings; meanings in Chinese, English and Japanese',zh:'With pinyin; meanings in English'}},
 ja:{title:'学習用の辞書',meta:'日本語以外の辞書です。使う言語だけ入れてください',installed:'ダウンロード済み',missing:'未ダウンロード',failed:'途中で止まりました',update:'新しい版があります',download:'ダウンロード',refresh:'更新',cancel:'やめる',retry:'もう一度試す',remove:'削除',sure:'本当に削除',wrong:'うまくいきませんでした。もう一度試してください',busy:'ダウンロード中',note:{en:'中国語の語釈とアメリカ英語の発音記号つき',ko:'活用と発音つき。語釈は中国語・英語・日本語',zh:'ピンインつき。語釈は英語'}}
};
const kinds={downloading:'busy',installed:'ok',failed:'err',missing:'none'};
export function studyDictRowsHtml(list,locale,esc){
 const w=ui[locale]||ui.zh,shared=window.__megulitStudyDictionary;
 return list.filter(d=>d.state!=='unavailable').map(d=>{
  const busy=d.state==='downloading',size=d.state==='installed'?d.unpacked||d.size:d.size;
  const said=busy?(d.stage==='download'?`${w.busy} ${d.percent}%`:shared.describe(d,locale)):d.state==='installed'?(d.update?w.update:w.installed):w[d.state];
  const button=(act,label,go='')=>`<button type="button" class="rpk-act${go}" data-sdict="${act}">${esc(label)}</button>`;
  const acts=busy?button('cancel',w.cancel):d.state==='installed'?(d.update?button('download',w.refresh,' go'):'')+button('remove',w.remove):button('download',d.state==='failed'?w.retry:w.download,' go');
  return `<li class="rpk-row sdict-row" data-k="${kinds[d.state]}" data-language="${esc(d.language)}" style="--p:${busy?d.percent:0}"><span class="rpk-name">${esc(shared.name(d.language,locale))}</span>`+
   `<span class="rpk-desc">${esc(d.reason?shared.describe({...d,state:'failed'},locale):w.note[d.language])}</span><span class="rpk-size"><b>${shared.mb(size)}</b>MB</span><span class="rpk-state">${esc(said)}</span><span class="rpk-actcell">${acts}</span></li>`;
 }).join('');
}
export function mountStudyDictionaries({content,api,locale,esc,toast}){
 const w=ui[locale]||ui.zh,anchor=content.querySelector('.settings-page')||content.lastElementChild;if(!anchor)return;
 const panel=document.createElement('section');panel.className='panel rpk study-dicts';panel.hidden=true;anchor.after(panel);
 let list=[],timer=0,html='',armed='';
 function draw(){
  const rows=studyDictRowsHtml(list,locale,esc);panel.hidden=!rows;if(rows===html||armed)return;html=rows;
  panel.innerHTML=`<header class="rpk-head"><div class="rpk-headtext"><h3 class="rpk-title">${esc(w.title)}</h3><p class="rpk-meta">${esc(w.meta)}</p></div></header><ul class="rpk-list">${rows}</ul>`;
 }
 async function step(op,language){
  clearTimeout(timer);
  try{const value=await api('study_dict_'+op,language?{studyLanguage:language}:{});if(Array.isArray(value?.dictionaries))list=value.dictionaries;}catch{if(op!=='status')toast(w.wrong);}
  if(!panel.isConnected)return;draw();timer=setTimeout(()=>step('status'),list.some(d=>d.state==='downloading')?600:4000);
 }
 panel.addEventListener('click',event=>{
  const button=event.target.closest('[data-sdict]'),language=button?.closest('[data-language]')?.dataset.language;if(!language||button.disabled)return;
  const op=button.dataset.sdict;
  if(op==='remove'&&armed!==language){armed=language;button.textContent=w.sure;setTimeout(()=>{if(armed===language){armed='';html='';if(panel.isConnected)draw();}},4000);return;}
  armed='';html='';button.disabled=true;step(op,language);
 });
 step('status');
}
