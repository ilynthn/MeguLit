// SPDX-License-Identifier: GPL-3.0-or-later
export const translationKind=provider=>['google','microsoft'].includes(provider)?'free':['sakura','llamacpp','ollama','lmstudio'].includes(provider)?'local':'api';
export const managedLocal=provider=>['sakura','llamacpp'].includes(provider);
/* 2026-11-29 long context: what one translated line costs with the chosen context, shown under the context sliders.
   An estimate for a typical line (25 Japanese characters, a translation of about the same length), counted like
   core/context-budget.cjs counts (one token per kana or kanji): the instructions, the previous lines up to the token budget, the line. */
export const PER_LINE=58,SYSTEM=170,CURRENT=25,OUTPUT=25;
/* the game profile excerpt (core/game-memory.cjs excerpt): a line with two or three named characters and a few terms takes about
   this much; never more than the memoryTokens budget */
export const MEMORY=200;
export const PRESETS={long:{contextLines:40,contextTokens:3000,memoryTokens:600},saver:{contextLines:8,contextTokens:3000,memoryTokens:0}};
export function inputTokens(lines,budget){return SYSTEM+Math.min(Math.max(1,lines)*PER_LINE,budget)+CURRENT;}
/* local: a model on this computer (core/providers.cjs localEngine): no bill, and its previous lines stay within localTokens
   (core/context-budget.cjs LOCAL_TOKENS, a 4k window). context: whether the engine is sent previous lines at all (sendsContext). */
/* profile: whether the engine is sent the game profile (core/providers.cjs sendsMemory: the chat models, not DeepL) */
export function estimate({contextLines,contextTokens,memoryTokens=600,contextPrice=0,contextEnabled=true,local=false,context=true,profile=true,localTokens=1500}){
 const lines=contextEnabled&&context?Number(contextLines)||40:0,budget=local?Math.min(Number(contextTokens)||3000,localTokens):Number(contextTokens)||3000;
 /* the profile goes with every line that names someone, whether or not context translation is on; on a local model its share
    is set aside from the window first (core/providers.cjs) */
 const memory=profile&&context&&Number(memoryTokens)>0?Math.min(Number(memoryTokens),MEMORY,local?localTokens/2:Infinity):0;
 const reserve=profile&&local&&Number(memoryTokens)>0?Math.min(Number(memoryTokens),localTokens/2):0;
 const room=local?Math.max(500,budget-reserve):budget,input=(lines?inputTokens(lines,room):SYSTEM+CURRENT)+memory;
 const saver=inputTokens(PRESETS.saver.contextLines,PRESETS.saver.contextTokens);
 const perThousand=input*1000,price=Number(contextPrice)>0?perThousand/1e6*Number(contextPrice):null;
 /* sent: how many previous lines fit the budget; lines: how many were asked for */
 return {input,output:OUTPUT,ratio:input/saver,perThousand,price:local?null:price,local,context:!!lines||memory>0,localTokens,memory,lines,sent:lines?Math.min(lines,Math.floor(room/PER_LINE)):0};
}
const fmt=(n,locale)=>Math.round(n).toLocaleString(locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US');
export function estimateText(values,locale){
 const e=estimate(values),ratio=e.ratio.toFixed(1),money=e.price===null?'':e.price<0.01?'<0.01':e.price.toFixed(2);
 const mem=e.memory?({zh:`（含游戏档案约 ${fmt(e.memory,locale)}）`,en:` (about ${fmt(e.memory,locale)} of them for the game profile)`,ja:`（うちゲームプロファイル約 ${fmt(e.memory,locale)}）`})[locale]||'':'';
 if(!e.context)return ({zh:'当前引擎不参考前文（或已关闭上下文翻译），句数和 token 上限对它不起作用',en:'This engine is not sent previous lines (or context translation is off); the line count and token budget do not apply',ja:'このエンジンには文脈を送りません（または文脈翻訳がオフ）。文数とトークン上限は影響しません'})[locale]||'';
 if(e.local)return ({zh:`本地模型，不计费。每句约 ${fmt(e.input,locale)} 输入 token${mem}；前文和游戏档案按本地服务实际的窗口带（读不到窗口时按 4k，最多约 ${fmt(e.localTokens,locale)} token），句数多时会少带几句。前文越长，每句越慢`,
  en:`Local model, no charge. About ${fmt(e.input,locale)} input tokens per line${mem}; the previous lines and the game profile fill the window the local server reports (when it reports none, a 4k window: at most about ${fmt(e.localTokens,locale)} tokens), and fewer lines are sent when needed. Longer context makes each line slower`,
  ja:`ローカルモデルのため料金はかかりません。1 文あたり入力約 ${fmt(e.input,locale)} トークン${mem}。文脈とゲームプロファイルはローカルサーバーが報告する実際の窓に合わせて送ります（報告がなければ 4k とみなし最大約 ${fmt(e.localTokens,locale)} トークン）。文数が多いと少なめに送ります。文脈が長いほど 1 文ごとに遅くなります`})[locale]||'';
 if(locale==='en')return `About ${fmt(e.input,locale)} input tokens per line${mem}, ${ratio}× the saver preset (8 lines, no profile); ${(e.perThousand/1e6).toFixed(1)}M tokens per 1,000 lines`+(money?`, about ${money} at your price`:'; enter your price to see the cost')+'. With a provider that caches prompts, most previous lines are billed at the cached price.';
 if(locale==='ja')return `1 文あたり入力約 ${fmt(e.input,locale)} トークン${mem}、節約（8 文・プロファイルなし）の ${ratio} 倍。1,000 文で約 ${fmt(e.perThousand/1e4,locale)} 万トークン`+(money?`、入力した料金で約 ${money}`:'。料金を入れると費用も表示します')+'。プロンプトキャッシュのあるサービスでは、文脈の大半がキャッシュ料金になります。';
 return `每句约 ${fmt(e.input,locale)} 输入 token${mem}，是「省钱」（8 句、不带档案）的 ${ratio} 倍；每千句约 ${fmt(e.perThousand/1e4,locale)} 万 token`+(money?`，按你填的价格约 ${money}`:'，填上价格即可显示花费')+'。服务商支持前缀缓存时，大部分前文按缓存价计费。';
}
export function downloadProgress(job){return job?.total>0?Math.min(job.state==='done'?100:99,Math.max(0,job.received/job.total*100)):null;}
const ui={zh:{models:'本地翻译模型',runtime:'本地服务程序',hint:'先安装服务程序，再下载并使用模型，翻译时自动启动；也可以在下面手动启动',external:'此引擎使用你已部署的 Ollama / LM Studio 服务，请填写它的地址与模型名',
 download:'下载',install:'下载并安装',cancel:'取消下载',use:'使用此模型',installed:'已安装',idle:'未安装',downloading:'下载中',cancelled:'已取消',error:'下载失败，可重试',start:'启动本地服务',starting:'正在加载模型',
 running:'服务运行中',stop:'停止服务',source:'下载来源',approx:'约',vram:'参考显存',saved:'已选择模型',failed:'操作失败，请重试',retry:'重试',load:'正在读取本地模型状态'},en:{
 models:'Local translation models',runtime:'Local server',hint:'Install the server, then download and select a model. It starts when translating, or you can start it below',
 external:'This engine uses your Ollama / LM Studio server. Enter its URL and model name',download:'Download',install:'Download and install',cancel:'Cancel download',
 use:'Use this model',installed:'Installed',idle:'Not installed',downloading:'Downloading',cancelled:'Cancelled',error:'Download failed; retry available',start:'Start local server',
 starting:'Loading model',running:'Server running',stop:'Stop server',source:'Download source',approx:'Approx.',vram:'VRAM guide',saved:'Model selected',failed:'Operation failed; try again',
 retry:'Retry',load:'Loading local model status'},ja:{models:'ローカル翻訳モデル',runtime:'ローカルサーバー',hint:'サーバーを導入し、モデルを取得・選択してください。翻訳時に自動起動し、ここからも起動できます',
 external:'Ollama / LM Studio のサーバーを使用します。URL とモデル名を指定してください',download:'ダウンロード',install:'取得・インストール',cancel:'取得を中止',use:'このモデルを使う',installed:'導入済み',idle:'未導入',downloading:'ダウンロード中',
 cancelled:'中止済み',error:'取得失敗・再試行できます',start:'ローカルサーバーを起動',starting:'モデルを読み込み中',running:'サーバー稼働中',stop:'サーバーを停止',source:'ダウンロード元',approx:'約',vram:'VRAM の目安',saved:'モデルを選択しました',
 failed:'操作を再試行してください',retry:'再試行',load:'モデルの状態を確認中'}};
export function configureTranslation({content,form,data,locale,api,esc,toast}){
 const w=ui[locale],provider=form.elements.namedItem('provider'),base=form.elements.namedItem('baseUrl'),model=form.elements.namedItem('model'),drafts=new Map();let kind=translationKind(provider.value);
 /* 2026-12-07 the engine is picked from the cards of web/translation-engines.js; the local model downloads sit right under the
    connection card. Inside the form, so its radios belong to no form (form=) and its events stay out of autosave. */
 const panel=document.createElement('section');panel.className='panel local-models';panel.innerHTML=`<h2 class="panel-title">${w.models}</h2><p class="settings-help local-hint"></p><label class="download-source">${w.source}<span><label><input type="radio" form="megulit-download-source" name="download-source" value="hf" checked> Hugging Face</label> <label><input type="radio" form="megulit-download-source" name="download-source" value="mirror"> hf-mirror.com</label></span></label><div class="local-model-status">${w.load}</div>`;
  for(const type of ['input','change'])panel.addEventListener(type,event=>event.stopPropagation());let status=null,busy=false,timer;
 const row=name=>form.elements.namedItem(name)?.closest('.settings-row');const addressNote=document.createElement('small');addressNote.className='settings-help';
  row('baseUrl').querySelector('.setting-description').append(addressNote);
 /* 2026-11-21 模型名: known names of the engine as a datalist; the field stays free text and a saved name is kept */
 const modelList=document.createElement('datalist');modelList.id='megulit-model-list';model.after(modelList);model.setAttribute('list',modelList.id);
 /* the model field's own picker: web/select-control.js turns an input with a datalist into a select (its labels are a font
    picker's), once, from the names it had then. Here it lists the names of the engine or of the local server, and its first and
    last entries say what they mean for a model */
 const pickerLabels={zh:['引擎默认','手动输入'],en:['Engine default','Type a name'],ja:['エンジン既定','手入力']}[locale]||['Engine default','Type a name'];
 let shownNames=[],shownLocked=false;
 function showModels(names,locked=false){shownNames=names;shownLocked=locked;
  modelList.replaceChildren(...names.map(name=>Object.assign(document.createElement('option'),{value:name})));
  const pick=model.closest('.font-control')?.querySelector('select');if(!pick)return;
  pick.replaceChildren(new Option(pickerLabels[0],''),...names.map(name=>new Option(name,name)),new Option(pickerLabels[1],'__custom__'));
  pick.value=!model.value||names.includes(model.value)?model.value:'__custom__';model.hidden=pick.value!=='__custom__';pick.disabled=locked;
  /* no change event: the picker's own handler would empty a typed name; its trigger follows the options through a MutationObserver */
 }
 /* 2026-11-29 模型名 for a model on this computer (owner: 「这里不用改模型名吗」, services/runtime.cjs local_models): MeguLit's own
    server needs no name (it runs the model chosen below) and says which file it runs; Ollama / LM Studio list their models, the
    loaded one filled in when the field is empty; a server that does not answer is named with how to start it */
 const modelNote=document.createElement('small');modelNote.className='model-note';modelNote.setAttribute('aria-live','polite');/* not settings-help: a second help line shows only on hover, and this is a status */row('model')?.querySelector('.setting-description')?.append(modelNote);
 const mw={zh:{managed:'由 MeguLit 管理，无需填写。',loaded:f=>`当前加载：${f}`,idle:'服务未启动，翻译时会用下面选中的模型自动启动',count:n=>`本地服务有 ${n} 个模型，可以在右边选`,
   none:o=>`连不上本地服务（${o}）：${provider.value==='ollama'?'请先打开 Ollama':provider.value==='lmstudio'?'请先打开 LM Studio，并在「Developer」里启动服务器':'请先启动你的本地模型服务'}`},
  en:{managed:'Managed by MeguLit; nothing to enter. ',loaded:f=>`Loaded now: ${f}`,idle:'The server is not running; it starts with the model chosen below when translating',count:n=>`The local server has ${n} models; pick one on the right`,
   none:o=>`Cannot reach the local server (${o}): ${provider.value==='ollama'?'open Ollama first':provider.value==='lmstudio'?'open LM Studio and start its server under Developer':'start your local model server first'}`},
  ja:{managed:'MeguLit が管理するため入力不要です。',loaded:f=>`読み込み中のモデル：${f}`,idle:'サーバーは停止中です。翻訳時に下で選んだモデルで自動起動します',count:n=>`ローカルサーバーに ${n} 個のモデルがあります。右の欄から選べます`,
   none:o=>`ローカルサーバー（${o}）に接続できません：${provider.value==='ollama'?'先に Ollama を起動してください':provider.value==='lmstudio'?'先に LM Studio を開き、Developer でサーバーを起動してください':'先にローカルモデルのサーバーを起動してください'}`}}[locale]||null;
 let modelAsk=0;
 async function localModels(){const ask=++modelAsk,p=provider.value;
  const unlock=()=>{model.readOnly=false;const pick=model.closest('.font-control')?.querySelector('select');if(pick)pick.disabled=false;};
  if(translationKind(p)!=='local'||!mw){unlock();modelNote.textContent='';return;}
  model.readOnly=false;
  let r=null;try{r=await api('local_models',{provider:p,baseUrl:base.value});}catch{}if(ask!==modelAsk||p!==provider.value)return;
  if(r?.managed){model.readOnly=true;const pick=model.closest('.font-control')?.querySelector('select');if(pick)pick.disabled=true;modelNote.textContent=mw.managed+(r.running&&r.loaded?mw.loaded(r.loaded):mw.idle);return;}
  model.readOnly=false;
  /* an address on another computer is not asked: nothing to say about it */
  if(r&&r.local===false){unlock();modelNote.textContent='';return;}
  if(!r?.reachable){unlock();let o=base.value;try{o=new URL(base.value).origin;}catch{}modelNote.textContent=mw.none(o);return;}
  /* the loaded model into a field that is empty or still holds the engine's default the server does not have */
  const meta=data.providers?.[p]||{};if(r.loaded&&(!model.value.trim()||(model.value===meta.model&&!r.models.includes(model.value)))){model.value=r.loaded;model.dispatchEvent(new Event('input',{bubbles:true}));}
  showModels(r.models);
  modelNote.textContent=r.loaded?mw.loaded(r.loaded):mw.count(r.models.length);
 }
 let modelTimer;base.addEventListener('input',()=>{clearTimeout(modelTimer);modelTimer=setTimeout(localModels,600);});
 function apply(reset){const meta=data.providers?.[provider.value]||{};if(reset){const draft=drafts.get(provider.value);base.value=draft?.baseUrl??meta.baseUrl??'';
  model.value=draft?.model??meta.model??'';}showModels(Array.isArray(meta.models)?meta.models:[]);
  /* the first time, the picker is made after this runs (web/settings.js enhanceSelects): fill it once it exists */
  if(!reset)setTimeout(()=>showModels(shownNames,shownLocked),0);
  base.readOnly=!meta.editable;const isDefault=base.value===(meta.defaultBaseUrl||meta.baseUrl);addressNote.textContent=isDefault?({zh:'默认地址，已自动填写，通常无需修改',en:'Default URL, filled automatically; usually no changes needed',
   ja:'既定の URL を自動入力しています。通常は変更不要です'})[locale]:({zh:'当前使用自定义地址',en:'Using a custom URL',ja:'カスタム URL を使用中'})[locale];const mt=['google','microsoft','bing','deepl',
   'baiduapi','youdaoapi','tencentapi','aliyunapi','caiyunapi','xiaoniu','googleapi','yandexapi'].includes(provider.value);
  row('baseUrl').dataset.unavailable=String(kind==='free');row('model').dataset.unavailable=String(mt);row('region').dataset.unavailable=String(provider.value!=='bing');
   row('deeplTier').dataset.unavailable=String(provider.value!=='deepl');
  for(const name of ['baseUrl','model','region','deeplTier'])row(name).hidden=row(name).dataset.unavailable==='true';
  content.querySelector('.key-panel').hidden=meta.keyless===true;
  { const any=['baseUrl','model','region','deeplTier'].some(n=>!row(n).hidden)||meta.keyless!==true;conn.dataset.empty=String(!any);conn.querySelector('.tr-conn-empty').hidden=any;
   }panel.hidden=kind!=='local';panel.querySelector('.local-hint').textContent=managedLocal(provider.value)?w.hint:w.external;draw();localModels();
 }
 /* v1.1.6 (user: the three tabs repeated the same rows): engine-specific rows live in one connection card under the engine
    picker and only show what the chosen engine needs; the remaining rows are the shared options below it. */
 const conn=document.createElement('section');conn.className='tr-conn';
 conn.innerHTML=`<div class="tr-conn-head">${({zh:'连接设置',en:'Connection',ja:'接続設定'})[locale]}</div><p class="tr-conn-empty settings-help">${({zh:'这个引擎不需要额外设置，直接可用',en:'This engine needs no setup',ja:'このエンジンは追加設定なしで使えます'})[locale]}</p>`;
 row('provider').after(conn);for(const name of ['baseUrl','model','region','deeplTier'])conn.append(row(name));const keyPanel=content.querySelector('.key-panel');
  if(keyPanel){conn.append(keyPanel);keyPanel.querySelectorAll('button:not([type])').forEach(b=>b.type='button');}
 conn.after(panel);
 provider.addEventListener('change',()=>{kind=translationKind(provider.value);apply(true);});base.addEventListener('input',()=>drafts.set(provider.value,
  {baseUrl:base.value,model:model.value}));model.addEventListener('input',()=>drafts.set(provider.value,{baseUrl:base.value,model:model.value}));apply(false);
 const bytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':(n/1048576).toFixed(1)+' MiB';
 function card(item,runtime=false){const job=item.job,downloading=job?.state==='downloading',progress=downloadProgress(job),label=runtime?w.runtime:item.label.split('（')[0].split(' (')[0];
  return `<div class="model-download"><div class="model-info"><strong>${esc(label)}</strong><span class="settings-help">${runtime?esc(item.version):`${w.approx} ${item.size} GB · ${w.vram} ${item.vram} GB`}</span><span class="model-state">${esc(downloading?w.downloading:job?.state==='error'?w.error:item.installed?w.installed:job?.state==='cancelled'?w.cancelled:w.idle)}</span>${downloading?`<progress ${progress===null?'':`value="${progress}" max="100"`}></progress><small>${bytes(job.received)} / ${job.total?bytes(job.total):'…'}</small>`:''}${job?.state==='error'?`<small class="model-error">${esc(job.error)}</small>`:''}</div><div class="model-actions">${downloading?`<button type="button" class="secondary" data-job="${runtime?'runtime_cancel':'model_cancel'}" data-id="${item.id||''}">${w.cancel}</button>`:!item.installed?`<button type="button" class="secondary" data-job="${runtime?'runtime_download':'model_download'}" data-id="${item.id||''}">${job?.state==='error'?w.retry:runtime?w.install:w.download}</button>`:runtime?'':`<button type="button" class="secondary" data-use="${item.id}">${w.use}</button>`}</div></div>`;
 }
 /* 2026-11-29 how MeguLit's server was started (core/local-llm.cjs plan, from the free memory): where the model runs and its window,
    and that it had to fall back when the first try did not start */
 function placementLine(runtime){const p=runtime?.running&&runtime.placement;if(!p)return '';const k=Math.round(p.ctx/1024)+'k';
  const where=({zh:p.ngl>=99?'全部放在显卡上':p.ngl>0?`显卡放 ${p.ngl}${p.layers?'/'+p.layers:''} 层，其余放内存`:'只用 CPU',en:p.ngl>=99?'entirely on the graphics card':p.ngl>0?`${p.ngl}${p.layers?' of '+p.layers:''} layers on the graphics card, the rest in memory`:'CPU only',ja:p.ngl>=99?'すべてグラフィックカード':p.ngl>0?`グラフィックカードに ${p.ngl}${p.layers?'/'+p.layers:''} 層、残りはメモリ`:'CPU のみ'})[locale];
  const fell=p.fellBack?({zh:'（显存或内存不够，按较小的设置启动）',en:' (not enough memory for the first choice; started with less)',ja:'（メモリが足りないため小さい設定で起動）'})[locale]:'';
  return `<p class="settings-help local-placement">${esc(({zh:`运行方式：${where}，窗口 ${k}`,en:`Running ${where}, ${k} window`,ja:`実行方法：${where}、コンテキスト長 ${k}`})[locale]+fell)}</p>`;}
 function draw(){if(!status)return;const target=panel.querySelector('.local-model-status'),managed=!status.runtime?.external&&managedLocal(provider.value);if(status.runtime?.external)panel.querySelector('.local-hint').textContent=w.external;target.hidden=!managed;panel.querySelector('.download-source').hidden=!managed;const adviceHost=panel.querySelector('.model-advice-host');adviceHost.hidden=!managed;adviceHost.__advice?.repaint();
  target.innerHTML=managed?card(status.runtime,true)+placementLine(status.runtime)+`<div class="local-run-controls"><button type="button" class="secondary" data-job="local_start" ${!status.runtime.installed||!status.models.some(m=>m.installed)||busy?'disabled':''}>${status.runtime.starting?w.starting:status.runtime.running?w.running:w.start}</button>${status.runtime.running?`<button type="button" class="secondary" data-job="local_stop">${w.stop}</button>`:''}</div>`+status.models.map(item=>card(item)).join(''):'';
  for(const button of target.querySelectorAll('[data-job]'))button.onclick=async()=>{button.disabled=true;const action=button.dataset.job;try{if(action==='local_start'){
   busy=true;await saveCurrent();}await api(action,{id:button.dataset.id,source:panel.querySelector('[name=download-source]:checked')?.value||'hf'});await refresh();
   }catch(error){toast(w.failed);await refresh();}finally{busy=false;draw();}};
  for(const button of target.querySelectorAll('[data-use]'))button.onclick=async()=>{try{await useModel(button.dataset.use);toast(w.saved);}catch{toast(w.failed);}draw();};
 }
 /* choose a downloaded model: the engine that runs it, the model name, saved (also used by the "help me choose" box) */
 async function useModel(id){const next=id==='qwen3_8b'?'llamacpp':'sakura';provider.value=next;
  provider.dispatchEvent(new Event('change',{bubbles:true}));model.value=id;showModels(shownNames,shownLocked);model.dispatchEvent(new Event('change',{bubbles:true}));await saveCurrent();}
 async function saveCurrent(){const values={};for(const field of data.fields.filter(f=>f.scope==='translation')){const input=form.elements.namedItem(field.key);
  values[field.key]=field.type==='boolean'?input.checked:field.type==='number'?Number(input.value):input.value;}return api('settings_save',{scope:'translation',
  values});}
 async function refresh(){if(!panel.isConnected)return;try{status=await api('model_status');if(panel.isConnected)draw();}catch{if(panel.isConnected)panel.querySelector('.local-model-status').textContent=w.failed;
  }clearTimeout(timer);if(panel.isConnected)timer=setTimeout(refresh,1500);}
 const adviceHost=Object.assign(document.createElement('div'),{className:'model-advice-host',hidden:true});panel.querySelector('.download-source').before(adviceHost);
 /* loaded when the page is built, not with the module: the tests that read this file's helpers load it from a data: URL */
 let advice=null,gone=false;
 import('./model-advice.js').then(({mountModelAdvice})=>{if(gone||!panel.isConnected)return;advice=adviceHost.__advice=mountModelAdvice(adviceHost,{api,locale,esc,toast,
  hooks:{getStatus:()=>status,refreshStatus:refresh,source:()=>panel.querySelector('[name=download-source]:checked')?.value||'hf',useModel}});}).catch(()=>{});
 mountContextEstimate({form,row:row('contextLines'),locale,esc,providers:data.providers||{},localTokens:data.contextLocalTokens||1500});
 refresh();return()=>{clearTimeout(timer);gone=true;advice?.destroy();};
}
/* 2026-11-29 long context: the cost of one line under the context row, updated as the fields change, and two presets. Placed after
   the row, not inside it: a settings row is a <label>, and a button inside would become the control every click on the row acts on. */
export function mountContextEstimate({form,row,locale,esc,providers={},localTokens=1500}){
 if(!row)return null;
 const box=document.createElement('div');box.className='context-estimate-box';
 box.innerHTML=`<div class="context-presets"><button type="button" class="secondary" data-preset="long">${esc(({zh:'长上下文（40 句）',en:'Long context (40 lines)',ja:'長い文脈（40 文）'})[locale])}</button><button type="button" class="secondary" data-preset="saver">${esc(({zh:'省钱（8 句，不带档案）',en:'Saver (8 lines, no profile)',ja:'節約（8 文・プロファイルなし）'})[locale])}</button></div><p class="settings-help context-estimate" aria-live="polite"></p>`;
 row.after(box);const note=box.querySelector('.context-estimate');
 /* 2026-12-07 (owner: 「好多东西都是盲操」): which previous lines go with a line, drawn on a short sample dialogue */
 const view=document.createElement('div');view.className='context-view';box.prepend(view);
 const value=name=>form.elements.namedItem(name);
 /* a custom address on this computer is local too, as core/providers.cjs isLocalBase decides */
 const onThisComputer=url=>{try{return ['localhost','127.0.0.1','[::1]'].includes(new URL(String(url)).hostname);}catch{return false;}};
 const show=()=>{const provider=value('provider')?.value||'',meta=providers[provider]||{};
  const values={contextLines:Number(value('contextLines')?.value),contextTokens:Number(value('contextTokens')?.value),memoryTokens:value('memoryTokens')?Number(value('memoryTokens').value):600,contextPrice:Number(value('contextPrice')?.value)||0,
   contextEnabled:value('contextEnabled')?.checked!==false,context:meta.context!==false,profile:meta.memory!==false,local:meta.local===true||onThisComputer(value('baseUrl')?.value),localTokens};
  note.textContent=estimateText(values,locale);drawView(view,estimate(values),{locale,esc,max:Number(value('contextLines')?.max)||80,enabled:values.contextEnabled,engine:values.context});};
 for(const button of box.querySelectorAll('[data-preset]'))button.onclick=()=>{for(const [name,v] of Object.entries(PRESETS[button.dataset.preset])){const input=value(name);if(!input)continue;input.value=String(v);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}show();};
 form.addEventListener('input',show);form.addEventListener('change',show);show();
 return {box,show};
}
/* the sample: four lines before the one being translated; the strip above them has one tick per line the slider can reach */
export const DIALOGUE=['ねえ、先輩のこと、どう思ってるの？','どうって……別に、普通だけど。','嘘。顔に書いてあるよ。','……うるさいな。'],CURRENT_LINE='そんなこと、言われなくても分かってるよ。';
export function contextCaption(e,{locale,enabled,engine}){
 const n=v=>Math.round(v).toLocaleString(locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US');
 if(!enabled)return ({zh:'上下文翻译已关闭：只译当前这一句',en:'Context translation is off: only the current line is sent',ja:'文脈翻訳はオフ：今の文だけを送ります'})[locale]||'';
 if(!engine)return ({zh:'这个引擎不参考前文：只译当前这一句',en:'This engine is not sent previous lines: only the current line',ja:'このエンジンには文脈を送りません：今の文だけ'})[locale]||'';
 const cut=e.lines-e.sent,tokens=n(e.sent*PER_LINE);
 if(locale==='en')return `Translating the red line also sends the ${n(e.sent)} lines before it (about ${tokens} tokens)`+(cut>0?`; ${n(cut)} more are past the token budget`:'');
 if(locale==='ja')return `赤い文を訳すとき、直前の ${n(e.sent)} 文（約 ${tokens} トークン）も送ります`+(cut>0?`。残り ${n(cut)} 文はトークン上限を超えるため送りません`:'');
 return `翻译红色这句时，会一起发送前面 ${n(e.sent)} 句（约 ${tokens} token）`+(cut>0?`；另外 ${n(cut)} 句超出 token 上限，不发送`:'');
}
function drawView(view,e,{locale,esc,max,enabled,engine}){
 const sent=enabled&&engine?e.sent:0,asked=enabled&&engine?e.lines:0,ticks=Math.max(max,asked);
 const tick=i=>{const back=ticks-i;return `<i data-state="${back<=sent?'sent':back<=asked?'cut':'off'}"></i>`;};
 const label=({zh:['发送','不发送','当前'],en:['Sent','Not sent','Now'],ja:['送る','送らない','今の文']})[locale]||['Sent','Not sent','Now'];
 view.innerHTML=`<div class="cv-strip" aria-hidden="true">${Array.from({length:ticks},(_,i)=>tick(i)).join('')}<i data-state="now"></i></div><ol class="cv-lines">${DIALOGUE.map((line,i)=>{const back=DIALOGUE.length-i,on=back<=sent;return `<li data-state="${on?'sent':'off'}"><span class="cv-tag">${esc(on?label[0]:label[1])}</span><span lang="ja">${esc(line)}</span></li>`;}).join('')}<li data-state="now"><span class="cv-tag">${esc(label[2])}</span><span lang="ja">${esc(CURRENT_LINE)}</span></li></ol><p class="cv-caption">${esc(contextCaption(e,{locale,enabled,engine}))}</p>`;
}
