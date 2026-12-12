// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-07 (owner, on the 翻译 page: 「翻译这边是真丑的可以。。。根本不知道该调什么 太他妈乱了」). The engine is picked from cards
   grouped as 免费 / API / 本地模型 instead of a type switch plus a dropdown that disagreed with it. The <select name="provider"> stays
   in the form with every option: a card only sets its value and sends the change event, so autosave, the drafts of each engine's
   address and model, and every other page script work as before. The connection test asks the saved engine for one short line
   (runtime translate_preview) and says whether it answered. */
import {translationKind} from './translation-settings.js';
import {RUNTIMES,NAMES as RUNTIME_NAMES,NOTES as RUNTIME_NOTES,RUNTIME_STATE,runtimeOf,providerForRuntime} from './local-model-picker.js';

const T=(zh,en,ja)=>({zh,en,ja});
const MT=T('机器翻译 API，快，按字符计费','Machine translation API: fast, billed per character','機械翻訳 API・高速・文字数課金');
/* one line per engine: what it is good at, what it costs */
export const TRAITS={
 google:T('免配置，偶尔限流','No setup; sometimes rate limited','設定不要・時々制限あり'),
 microsoft:T('免配置，Google 限流时换它','No setup; use it when Google is limited','設定不要・Google が制限されたときに'),
 deepseek:T('译文自然，价格低','Natural translations, low price','自然な訳・低価格'),
 gpt:T('OpenAI 或任何兼容接口','OpenAI or any compatible API','OpenAI または互換 API'),
 gemini:T('谷歌大模型，质量高','Google’s model, high quality','Google のモデル・高品質'),
 claude:T('语气细腻，价格较高','Nuanced tone, higher price','繊細な訳・やや高価'),
 qwen:T('阿里云百炼，国内直连','Alibaba Cloud Model Studio','Alibaba Cloud Model Studio'),
 kimi:T('月之暗面，国内直连','Moonshot AI','Moonshot AI'),
 glm:T('智谱开放平台，国内直连','Zhipu open platform','Zhipu オープンプラットフォーム'),
 siliconflow:T('多种开源模型，一个密钥','Many open models, one key','多数のオープンモデルを 1 つのキーで'),
 doubao:T('火山方舟，国内直连','Volcengine Ark','Volcengine Ark'),
 grok:T('xAI 官方接口','xAI’s own API','xAI 公式 API'),
 mistral:T('Mistral AI 官方接口','Mistral AI’s own API','Mistral AI 公式 API'),
 openrouter:T('一个密钥用多家模型','Many providers, one key','1 つのキーで多数のモデル'),
 deepl:T('机翻里最自然，按字符计费','The most natural machine translation, billed per character','機械翻訳で最も自然・文字数課金'),
 bing:T('Azure 机器翻译，需填区域','Azure machine translation; needs a region','Azure 機械翻訳・リージョンが必要')
};
/* the API cards shown before 更多 API; the others fold under it unless one of them is the engine in use */
export const FEATURED=['deepseek','gpt','gemini','claude'];
const W={
 zh:{free:'免费在线机翻',freeNote:'免配置，质量一般',api:'API · 自带密钥',apiNote:'译文更自然，按用量付费',local:'本地模型',localNote:'离线免费 · 先选运行环境，再选模型',
  current:'当前',key:'需密钥',keyless:'免密钥',offline:'离线',more:n=>`更多 API（${n}）`,less:'收起',llm:'大模型',mt:'机器翻译',now:name=>`当前：${name}`},
 en:{free:'Free online',freeNote:'No setup, plain quality',api:'API · your own key',apiNote:'More natural, pay as you go',local:'Local models',localNote:'Offline, free · where it runs, then a model',
  current:'In use',key:'Key needed',keyless:'No key',offline:'Offline',more:n=>`More APIs (${n})`,less:'Fewer',llm:'Language models',mt:'Machine translation',now:name=>`In use: ${name}`},
 ja:{free:'無料オンライン翻訳',freeNote:'設定不要・品質は標準',api:'API・自分のキー',apiNote:'より自然な訳・従量課金',local:'ローカルモデル',localNote:'オフライン・無料 · 実行環境→モデルの順に選ぶ',
  current:'使用中',key:'キーが必要',keyless:'キー不要',offline:'オフライン',more:n=>`ほかの API（${n}）`,less:'閉じる',llm:'大規模言語モデル',mt:'機械翻訳',now:name=>`使用中：${name}`}
};
export const engineName=label=>String(label||'').replace(/\s*[（(][^（()）]*[)）]\s*$/,'').trim()||String(label||'');
/* every engine of the <select> in exactly one group, in the select's order; an API engine is a language model when it is sent
   the game profile (core/providers.cjs sendsMemory: the chat models), else a machine translation API (DeepL, Azure, Baidu …) */
export function engineGroups(options,providers={}){
 const groups={free:[],api:[],local:[]};
 for(const {value,label} of options)groups[translationKind(value)].push({value,name:engineName(label),llm:translationKind(value)==='api'&&providers[value]?.memory===true});
 return groups;
}
export function mountEngineCards({form,locale,providers={},esc}){
 const w=W[locale]||W.zh,provider=form.elements.namedItem('provider'),row=provider.closest('.settings-row');
 const options=[...provider.options].map(o=>({value:o.value,label:o.textContent})),groups=engineGroups(options,providers);
 const tag=value=>translationKind(value)==='local'?`${w.offline} · ${w.keyless}`:providers[value]?.keyless||translationKind(value)==='free'?w.keyless:w.key;
 const card=e=>`<button type="button" class="tr-card" data-engine="${esc(e.value)}" aria-pressed="false" title="${esc(e.name)}"><span class="tr-card-top"><b class="tr-card-name">${esc(e.name)}</b><span class="tr-card-chip">${esc(w.current)}</span><span class="tr-card-tag">${esc(tag(e.value))}</span></span><span class="tr-card-note">${esc((TRAITS[e.value]||(translationKind(e.value)==='api'&&!e.llm?MT:null))?.[locale]||'')}</span></button>`;
 /* 2026-12-12 the local engines as the runtimes they are (web/local-model-picker.js): the model is chosen in the step below */
 const runtimeCard=r=>`<button type="button" class="tr-card" data-runtime="${r}" aria-pressed="false" title="${esc(RUNTIME_NAMES[r][locale]||RUNTIME_NAMES[r].zh)}"><span class="tr-card-top"><b class="tr-card-name">${esc(RUNTIME_NAMES[r][locale]||RUNTIME_NAMES[r].zh)}</b><span class="tr-card-chip">${esc(w.current)}</span><span class="tr-card-tag">${r==='builtin'?esc(RUNTIME_STATE.bundled[locale]||RUNTIME_STATE.bundled.zh):''}</span></span><span class="tr-card-note">${esc(RUNTIME_NOTES[r][locale]||RUNTIME_NOTES[r].zh)}</span></button>`;
 const featured=groups.api.filter(e=>FEATURED.includes(e.value)),rest=groups.api.filter(e=>!FEATURED.includes(e.value));
 const box=document.createElement('div');box.className='tr-engines';
 box.innerHTML=`<section class="tr-kind" data-engine-group="free"><h4 class="tr-kind-title">${esc(w.free)}<small>${esc(w.freeNote)}</small></h4><div class="tr-cards">${groups.free.map(card).join('')}</div></section>`
  +`<section class="tr-kind" data-engine-group="api"><h4 class="tr-kind-title">${esc(w.api)}<small>${esc(w.apiNote)}</small></h4><div class="tr-cards">${featured.map(card).join('')}</div>${rest.length?`<button type="button" class="tr-more" aria-expanded="false">${esc(w.more(rest.length))}</button>`:''}</section>`
  +`<section class="tr-kind" data-engine-group="local"><h4 class="tr-kind-title">${esc(w.local)}<small>${esc(w.localNote)}</small></h4><div class="tr-cards">${RUNTIMES.map(runtimeCard).join('')}</div></section>`
  +(rest.length?`<section class="tr-more-list" hidden>${[[w.llm,rest.filter(e=>e.llm)],[w.mt,rest.filter(e=>!e.llm)]].filter(([,list])=>list.length).map(([title,list])=>`<h5 class="tr-more-title">${esc(title)}</h5><div class="tr-cards">${list.map(card).join('')}</div>`).join('')}</section>`:'');
 row.classList.add('tr-engine-row');row.after(box);
 /* the row keeps its label and long help (on hover) for the settings search; the select behind it is not shown */
 const help=row.querySelector('.setting-description>.settings-help');if(help){row.title=help.textContent.trim();help.hidden=true;}
 const now=document.createElement('span');now.className='tr-now';(provider.closest('.select-control')||provider).after(now);(provider.closest('.select-control')||provider).hidden=true;
 const more=box.querySelector('.tr-more'),list=box.querySelector('.tr-more-list');
 const open=value=>{if(!list)return;list.hidden=!value;more.setAttribute('aria-expanded',String(value));more.textContent=value?w.less:w.more(rest.length);};
 more?.addEventListener('click',()=>open(list.hidden));
 const show=()=>{const value=provider.value,runtime=runtimeOf(value,providers);let named='';
  for(const b of box.querySelectorAll('.tr-card')){const on=b.dataset.runtime?b.dataset.runtime===runtime:b.dataset.engine===value;b.setAttribute('aria-pressed',String(on));if(on)named=(b.dataset.runtime?w.local+' · ':'')+b.querySelector('.tr-card-name').textContent;}
  now.textContent=w.now(named||engineName(provider.selectedOptions[0]?.textContent));
  if(rest.some(e=>e.value===value))open(true);};
 box.addEventListener('click',event=>{const b=event.target.closest('.tr-card');if(!b)return;const next=b.dataset.runtime?providerForRuntime(b.dataset.runtime,provider.value,providers):b.dataset.engine;
  if(!next||next===provider.value)return;provider.value=next;provider.dispatchEvent(new Event('change',{bubbles:true}));});
 provider.addEventListener('change',show);show();
 return {box,show};
}

/* 试译: what a failure means for the player. services/runtime.cjs translate_preview names it with a code; TIMEOUT is the page's own wait */
export function connectionState(error){
 const code=String(error?.message||error||'').replace(/^Error:\s*/,'');
 return code==='TIMEOUT'||code==='TRANSLATE_TIMEOUT'?'timeout':code==='TRANSLATE_KEY'?'key':code==='TRANSLATE_QUOTA'?'quota':code==='TRANSLATE_MODEL'?'model':code==='TRANSLATE_UNREACHABLE'?'unreachable':'failed';
}
const C={
 zh:{title:'试译',hint:'用上面选的引擎翻这一句，顺便确认能连上',test:'试译',testing:'正在翻译…',idle:'改完设置后点「试译」，看译文和耗时',ok:s=>`已连通 · ${s} 秒`,key:'密钥无效或还没保存',quota:'账户额度或余额不足',model:'地址或模型名不对，检查上面的连接设置',unreachable:'连不上服务：检查网络或 API 地址',timeout:s=>`超时：${s} 秒没有回应`,failed:'翻译失败，请稍后再试',
  noKey:'还没有保存密钥',paste:'粘贴 API 密钥',hasKey:'已保存的密钥不会显示，留空即保留',saved:'密钥已加密保存',typed:'输入的密钥还没保存，试译时会先保存'},
 en:{title:'Try it',hint:'Translates this line with the engine above, which also checks the connection',test:'Translate',testing:'Translating…',idle:'Click Translate after changing settings to see the result and the time',ok:s=>`Connected · ${s} s`,key:'Key invalid or not saved yet',quota:'Out of quota or balance',model:'Wrong address or model name; check the connection settings above',unreachable:'Cannot reach the service: check the network or the API address',timeout:s=>`Timed out: no answer in ${s} s`,failed:'Translation failed; try again later',
  noKey:'No key saved yet',paste:'Paste the API key',hasKey:'A saved key is never shown; leave empty to keep it',saved:'Key saved encrypted',typed:'The key you typed is not saved yet; Translate saves it first'},
 ja:{title:'試し訳',hint:'上で選んだエンジンでこの文を訳し、接続も確認します',test:'試し訳',testing:'翻訳中…',idle:'設定を変えたら「試し訳」を押すと、訳文と所要時間が出ます',ok:s=>`接続 OK · ${s} 秒`,key:'キーが無効か、まだ保存されていません',quota:'残高または利用枠が不足しています',model:'アドレスかモデル名が違います。上の接続設定を確認してください',unreachable:'サービスに接続できません：ネットワークか API アドレスを確認してください',timeout:s=>`タイムアウト：${s} 秒応答なし`,failed:'翻訳に失敗しました。時間をおいて再試行してください',
  noKey:'キーはまだ保存されていません',paste:'API キーを貼り付け',hasKey:'保存済みのキーは表示しません。空欄なら保持します',saved:'キーを暗号化して保存しました',typed:'入力したキーはまだ保存されていません。試し訳の前に保存します'}
};
export const SAMPLE='そんなこと、言われなくても分かってるよ。';
/* 试译 at the foot of the connection card: one line through the saved engine (runtime translate_preview), its translation and how
   long it took, or what went wrong. save writes the form and a typed key first; kind: free / api / local (a local server may load
   its model first, so it is given longer). The sample line belongs to no form. */
export function mountConnectionTest({conn,locale,api,esc,save,kind,hasSavedKeys=false}){
 const w=C[locale]||C.zh,foot=document.createElement('div');foot.className='tr-test';
 foot.innerHTML=`<div class="tr-test-head"><b>${esc(w.title)}</b><small>${esc(w.hint)}</small></div><div class="tr-test-row"><input class="tr-test-line" form="megulit-try-line" lang="ja" maxlength="200" value="${esc(SAMPLE)}" aria-label="${esc(w.title)}"><button type="button" class="secondary tr-test-button">${esc(w.test)}</button></div><p class="tr-test-out" hidden></p><span class="tr-test-state" role="status" aria-live="polite" data-state="idle"></span>`;
 conn.append(foot);for(const type of ['input','change'])foot.addEventListener(type,event=>event.stopPropagation());
 const button=foot.querySelector('button'),line=foot.querySelector('.tr-test-line'),out=foot.querySelector('.tr-test-out'),state=foot.querySelector('.tr-test-state');
 const set=(name,text,result='')=>{state.dataset.state=name;state.textContent=text;out.textContent=result;out.hidden=!result;};set('idle',w.idle);
 const keyInput=conn.querySelector('#translation-key'),keyState=document.createElement('small');keyState.className='tr-key-state';
 let saved=hasSavedKeys;const keyText=()=>{keyState.dataset.state=keyInput?.value?'typed':saved?'saved':'none';keyState.textContent=keyInput?.value?w.typed:saved?w.hasKey:w.noKey;};
 if(keyInput){if(!keyInput.placeholder)keyInput.placeholder=w.paste;keyInput.closest('.input-group')?.after(keyState);keyInput.addEventListener('input',keyText);keyText();}
 let ask=0;
 const run=async()=>{const mine=++ask,seconds=kind()==='local'?120:20,start=performance.now(),text=line.value.trim()||SAMPLE;button.disabled=true;set('testing',w.testing);
  try{await save();
   const answer=await Promise.race([api('translate_preview',{text}),new Promise((_,reject)=>setTimeout(()=>reject(Error('TIMEOUT')),seconds*1000))]);
   if(mine!==ask)return;const result=String(answer?.text||'').trim();if(!result)throw Error('EMPTY');
   set('ok',w.ok(((performance.now()-start)/1000).toFixed(1)),result);
  }catch(error){if(mine!==ask)return;const name=connectionState(error);set(name,name==='timeout'?w.timeout(seconds):w[name]);}
  finally{if(mine===ask)button.disabled=false;}};
 button.onclick=run;line.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();run();}});
 return {reset:()=>{ask++;button.disabled=false;set('idle',w.idle);},keySaved:()=>{saved=true;if(keyInput)keyInput.value='';keyText();keyState.dataset.state='fresh';keyState.textContent=w.saved;}};
}

/* what the page is for, above the engine cards (owner: 「什么东西到底是管什么的根本不知道」) */
const INTRO=T('这里选的引擎负责整句翻译：游戏里字幕下方的译文、书架里的对照阅读都用它；作品页社区评价可在下面「高级」单独设置。',
 'The engine chosen here translates whole lines: the translation under the game’s text and the side-by-side reading on the bookshelf. Community reviews on game pages can be set separately under Advanced.',
 'ここで選んだエンジンが文全体を翻訳します。ゲームの字幕の下の訳と本棚の対訳表示に使います。作品ページのコミュニティレビューは下の「詳細」で個別に設定できます。');
export function mountIntro({form,locale,esc}){const row=form.elements.namedItem('provider')?.closest('.settings-row');if(!row)return null;
 const p=document.createElement('p');p.className='tr-intro';p.innerHTML=esc(INTRO[locale]||INTRO.zh);row.before(p);return p;}
/* 学习者语言 says at once what the translation will read like */
const LEARNER={zh:'早上好',en:'Good morning'};
export function mountLearnerPreview({form,locale}){
 const select=form.elements.namedItem('learnerLanguage'),row=select?.closest('.settings-row');if(!row)return null;
 let sub=row.querySelector('.sc-sub');if(!sub){sub=document.createElement('small');sub.className='sc-sub';row.querySelector('.setting-description')?.append(sub);}
 const show=()=>{sub.textContent=({zh:'例：',en:'e.g. ',ja:'例：'})[locale]+'おはよう → '+(LEARNER[select.value]||select.value);};
 select.addEventListener('change',show);show();return sub;
}
