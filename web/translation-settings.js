// SPDX-License-Identifier: GPL-3.0-or-later
export const translationKind=provider=>['google','microsoft'].includes(provider)?'free':['sakura','llamacpp','ollama','lmstudio','localapi'].includes(provider)?'local':'api';
export const managedLocal=provider=>['sakura','llamacpp'].includes(provider);
/* 2026-12-12 连接设置 → API 地址 under a model server on this computer: what an empty field means there and what goes in it, not the
   cloud wording (「留空使用官方地址」, a relay's address). Empty is the runtime's default address (core/engines.cjs), which the requests
   extend with /chat/completions, so a typed address ends in /v1 */
export const LOCAL_ADDRESS={
 builtin:{hint:{zh:'留空用 MeguLit 自带的 llama.cpp',en:'Empty uses the llama.cpp built into MeguLit',ja:'空欄で MeguLit 内蔵の llama.cpp'},
  help:{zh:'留空用 MeguLit 自带的；填地址则改用另一台电脑上的 llama.cpp 或 Sakura 服务',en:'Leave empty to use the one built into MeguLit; enter an address to use a llama.cpp or Sakura server on another computer instead',ja:'空欄なら MeguLit 内蔵のものを使います。アドレスを入れると、別のパソコンの llama.cpp や Sakura サーバーを使います'}},
 ollama:{hint:{zh:'http://127.0.0.1:11434/v1',en:'http://127.0.0.1:11434/v1',ja:'http://127.0.0.1:11434/v1'},
  help:{zh:'Ollama 在本机默认端口运行时留空；装在别的电脑或改过端口时填它的地址（以 /v1 结尾）',en:'Leave empty while Ollama runs on this computer on its default port; if it is on another computer or uses another port, enter its address (ending in /v1)',ja:'Ollama がこのパソコンの既定ポートで動いていれば空欄のまま。別のパソコンにある場合やポートを変えた場合はそのアドレスを入力（/v1 で終わる形）'}},
 lmstudio:{hint:{zh:'http://127.0.0.1:1234/v1',en:'http://127.0.0.1:1234/v1',ja:'http://127.0.0.1:1234/v1'},
  help:{zh:'LM Studio 在本机默认端口开着服务时留空；装在别的电脑或改过端口时填它的地址（以 /v1 结尾）',en:'Leave empty while LM Studio serves on this computer on its default port; if it is on another computer or uses another port, enter its address (ending in /v1)',ja:'LM Studio がこのパソコンの既定ポートでサーバーを動かしていれば空欄のまま。別のパソコンにある場合やポートを変えた場合はそのアドレスを入力（/v1 で終わる形）'}},
 custom:{hint:{zh:'http://127.0.0.1:5000/v1',en:'http://127.0.0.1:5000/v1',ja:'http://127.0.0.1:5000/v1'},
  help:{zh:'填你的 OpenAI 兼容服务的地址（以 /v1 结尾）；留空用 http://127.0.0.1:5000/v1',en:'The address of your OpenAI-compatible server (ending in /v1); empty uses http://127.0.0.1:5000/v1',ja:'OpenAI 互換サーバーのアドレス（/v1 で終わる形）。空欄なら http://127.0.0.1:5000/v1'}}};
/* 2026-11-29 long context: what one translated line costs with the chosen context, shown under the context sliders.
   2026-12-08 (owner: 「限制 token 每家根本不一样消耗多少 你咋知道翻译句子耗费多少 token 呢」): a line is counted in characters, which
   are exact for every engine: the instructions, the line and the JSON around them, the previous lines up to the character budget
   (core/context-budget.cjs pick), the game profile. The tokens those characters make are each provider's own: they come from the
   usage of the lines this engine and model translated lately (core/usage-meter.cjs, the meter the settings page is given). Before
   any was measured, a range over the hosted models, marked as an estimate. Machine translation is billed by the characters of the
   line. meter: {typical, range, engines} of core/usage-meter.cjs forSettings; key: the engine and model (usage-meter keyOf). */
export const PRESETS={long:{contextLines:40,contextChars:3000,memoryTokens:600},saver:{contextLines:8,contextChars:3000,memoryTokens:0}};
const EMPTY={typical:{line:50,entry:81,fixed:200,current:25},range:[0.6,1.5],engines:{}};
/* local: a model on this computer (core/providers.cjs localEngine): no bill, and its previous lines stay within localTokens
   (core/context-budget.cjs LOCAL_TOKENS, a 4k window; as many characters as tokens). context: whether the engine is sent previous
   lines at all (sendsContext); profile: whether it is sent the game profile (sendsMemory); billing: 'tokens' or 'chars' (billing) */
/* what a line sends, in three parts: the previous lines (their source and translation, what the character budget counts and the
   strip above shows), the instructions and format (the system prompt, the line itself, the JSON around the entries), the game
   profile (core/game-memory.cjs forRequest, measured through core/usage-meter.cjs; before any was measured, what forRequest sends of
   the sample profile at this budget, profileChars: the same number the 游戏档案 preview shows) */
function sendChars(values,meter){
 const {contextLines,contextChars,memoryTokens=600,contextEnabled=true,local=false,context=true,profile=true,localTokens=1500}=values;
 const t=meter.typical,m=meter.engines?.[values.key]||null;
 const lines=contextEnabled&&context?Number(contextLines)||40:0,budget=Number(contextChars)||3000;
 const withProfile=profile&&context&&Number(memoryTokens)>0;
 /* on a local model the profile's share is set aside from the window first (core/providers.cjs) */
 const reserve=withProfile&&local?Math.min(Number(memoryTokens),localTokens/2):0;
 const room=local?Math.max(500,Math.min(budget,localTokens-reserve)):budget;
 const line=m?.line??t.line,entry=m?.entry??t.entry,sent=lines?Math.min(lines,Math.floor(room/line)):0;
 const parts={context:sent*line,format:(m?.fixed??t.fixed)+sent*(entry-line),profile:withProfile?m?.profile??(Number(values.profileChars)||0):0};
 return {chars:parts.context+parts.format+parts.profile,parts,lines,sent,line,memory:parts.profile,measured:m};
}
export function estimate(values,meter=EMPTY){
 const m=meter.engines?.[values.key]||null,price=Number(values.contextPrice)>0?Number(values.contextPrice):0,local=values.local===true;
 /* machine translation: the characters of the line. DeepL is given the previous lines as context, which it does not bill */
 if(values.billing==='chars'){const own=sendChars({...values,memoryTokens:0},meter),chars=m?.chars??meter.typical.current;
  return {billing:'chars',chars,perThousand:chars*1000,measured:m?m.n:0,context:!!own.lines,local,lines:own.lines,sent:own.sent,memory:0,line:own.line,parts:own.parts};}
 const own=sendChars(values,meter),saver=sendChars({...values,...PRESETS.saver},meter);
 const ratio=m?.ratio??null,[lo,hi]=meter.range;
 const input=ratio?own.chars*ratio:null,low=own.chars*lo,high=own.chars*hi;
 const per=n=>n*1000,cost=n=>price&&!local?per(n)/1e6*price:null;
 return {billing:'tokens',chars:own.chars,parts:own.parts,ratio:own.chars/saver.chars,tokensPerChar:ratio,measured:ratio?m.measured:0,input,low,high,
  perThousand:input===null?null:per(input),perThousandLow:per(low),perThousandHigh:per(high),price:input===null?null:cost(input),priceLow:cost(low),priceHigh:cost(high),
  local,context:!!own.lines||own.memory>0,localTokens:values.localTokens||1500,memory:own.memory,lines:own.lines,sent:own.sent,line:own.line};
}
const tag=locale=>locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US';
const fmt=(n,locale)=>Math.round(n).toLocaleString(tag(locale));
/* nothing here is given to the last unit: two significant figures, the same rounding for a part and for the strip that shows it */
const rough=n=>{if(!(n>0))return 0;const p=10**Math.max(0,Math.floor(Math.log10(n))-1);return Math.round(n/p)*p;};
export const roughChars=rough;
const money=(v,locale)=>v.toLocaleString(tag(locale),{maximumSignificantDigits:2});
const tenK=(n,locale)=>(rough(n)/1e4).toLocaleString(tag(locale),{maximumFractionDigits:n<1e5?1:0});
const span=(a,b,locale,sep)=>a===b?a:`${a}${sep}${b}`;
/* two lines: the numbers, then what they mean. estimateText joins them with a line break; the page shows them as two lines */
export function estimateLines(values,locale,meter=EMPTY){
 const e=estimate(values,meter),dash=locale==='ja'?'〜':'–';
 if(e.billing==='chars'){
  const c=fmt(rough(e.chars),locale);
  const numbers=({zh:`每句约 ${c} 字 · 每千句约 ${tenK(e.perThousand,locale)} 万字`,en:`About ${c} characters per line · ${fmt(rough(e.perThousand),locale)} characters per 1,000 lines`,ja:`1 文あたり約 ${c} 文字 · 1,000 文で約 ${tenK(e.perThousand,locale)} 万文字`})[locale];
  const lead=e.context?({zh:'前文只作为参考发给这个引擎，不计入用量。',en:'The previous lines go to this engine as reference only and are not billed. ',ja:'文脈は参考として送るだけで、利用量には数えません。'})[locale]
   :({zh:'这个引擎不参考前文，句数和字数上限对它不起作用。',en:'This engine is not sent previous lines, so the line count and character budget do not apply. ',ja:'このエンジンには文脈を送らないため、文数と文字数上限は影響しません。'})[locale];
  const how=e.measured?({zh:`机器翻译按字数计量，不按 token（按你最近 ${e.measured} 句实测）`,en:`Machine translation counts characters, not tokens (measured on your last ${e.measured} lines)`,ja:`機械翻訳はトークンではなく文字数で数えます（最近の ${e.measured} 文の実測）`})[locale]
   :({zh:`机器翻译按字数计量，不按 token（估算：按一句 ${e.chars} 个原文字）`,en:`Machine translation counts characters, not tokens (an estimate for a line of ${e.chars} original characters)`,ja:`機械翻訳はトークンではなく文字数で数えます（見積もり：原文 1 文 ${e.chars} 文字として）`})[locale];
  return [numbers,lead+how];
 }
 if(!e.context)return [({zh:'当前引擎不参考前文（或已关闭上下文翻译），句数和字数上限对它不起作用',en:'This engine is not sent previous lines (or context translation is off); the line count and character budget do not apply',ja:'このエンジンには文脈を送りません（または文脈翻訳がオフ）。文数と文字数上限は影響しません'})[locale]||''];
 const measured=e.input!==null,[lo,hi]=meter.range,ratio=e.ratio.toFixed(1);
 const x=rough(e.parts.context),y=rough(e.parts.format),z=rough(e.parts.profile),total=fmt(x+y+z,locale);
 const label=({zh:['前文','指令与格式','游戏档案'],en:['previous lines','instructions and format','game profile'],ja:['文脈','指示と書式','ゲームプロファイル']})[locale];
 const unit=({zh:' 字',en:'',ja:' 文字'})[locale],parts=[[label[0],x],[label[1],y],...(z?[[label[2],z]]:[])].map(([k,v])=>`${k} ${fmt(v,locale)}${unit}`).join(' + ');
 const split=({zh:`其中${parts}。`,en:`Of which ${parts}. `,ja:`内訳：${parts}。`})[locale];
 const tokens=measured?fmt(rough(e.input),locale):span(fmt(rough(e.low),locale),fmt(rough(e.high),locale),locale,dash);
 const perK=e.price!==null?money(e.price,locale):e.priceLow!==null?span(money(e.priceLow,locale),money(e.priceHigh,locale),locale,dash):null;
 const tokensK=measured?(locale==='en'?`${money(e.perThousand/1e6,locale)}M`:`${tenK(e.perThousand,locale)} 万`):(locale==='en'?`${money(e.perThousandLow/1e6,locale)}M${dash}${money(e.perThousandHigh/1e6,locale)}M`:`${tenK(e.perThousandLow,locale)}${dash}${tenK(e.perThousandHigh,locale)} 万`);
 const numbers=({zh:`每句约 ${total} 字 · 约 ${tokens} token`+(e.local?'':perK?` · 每千句约 ${perK}`:` · 每千句约 ${tokensK} token`),
  en:`About ${total} characters per line · about ${tokens} tokens`+(e.local?'':perK?` · about ${perK} per 1,000 lines`:` · ${tokensK} tokens per 1,000 lines`),
  ja:`1 文あたり約 ${total} 文字 · 約 ${tokens} トークン`+(e.local?'':perK?` · 1,000 文で約 ${perK}`:` · 1,000 文で約 ${tokensK}トークン`)})[locale];
 const basis=measured?({zh:`按你最近 ${e.measured} 句实测：这个服务每字约 ${e.tokensPerChar.toFixed(2)} token。`,en:`Measured on your last ${e.measured} lines: ${e.tokensPerChar.toFixed(2)} tokens per character with this service. `,ja:`最近の ${e.measured} 文の実測：このサービスは 1 文字約 ${e.tokensPerChar.toFixed(2)} トークン。`})[locale]
  :({zh:`估算：各家服务商切分 token 的方法不同，每字约合 ${lo}–${hi} token；用这个引擎翻译几句后改按实测显示。`,en:`Estimate: every provider splits text into tokens its own way, ${lo} to ${hi} tokens per character; once this engine has translated a few lines, this shows what they really cost. `,ja:`見積もり：トークンの区切り方はサービスごとに違い、1 文字あたり約 ${lo}〜${hi} トークン。このエンジンで数文訳すと実測に切り替わります。`})[locale];
 if(e.local)return [numbers,split+basis+({zh:`本地模型，不计费；前文和游戏档案按本地服务实际的窗口带（读不到窗口时按 4k，最多约 ${fmt(e.localTokens,locale)} 字），句数多时会少带几句。前文越长，每句越慢。`,
  en:`Local model, no charge; the previous lines and the game profile fill the window the local server reports (when it reports none, a 4k window: at most about ${fmt(e.localTokens,locale)} characters), and fewer lines are sent when needed. Longer context makes each line slower.`,
  ja:`ローカルモデルのため料金はかかりません。文脈とゲームプロファイルはローカルサーバーが報告する実際の窓に合わせて送ります（報告がなければ 4k とみなし最大約 ${fmt(e.localTokens,locale)} 文字）。文数が多いと少なめに送ります。文脈が長いほど 1 文ごとに遅くなります。`})[locale]];
 const note=({zh:`是「省钱」（8 句、不带档案）的 ${ratio} 倍`+(perK?'，费用按你填的价格':'，填上价格即可显示花费')+'。服务商支持前缀缓存时，大部分前文按缓存价计费。',
  en:`${ratio}× the saver preset (8 lines, no profile)`+(perK?', the cost at your price':'; enter your price to see the cost')+'. With a provider that caches prompts, most previous lines are billed at the cached price.',
  ja:`節約（8 文・プロファイルなし）の ${ratio} 倍`+(perK?'。費用は入力した料金で計算':'。料金を入れると費用も表示します')+'。プロンプトキャッシュのあるサービスでは、文脈の大半がキャッシュ料金になります。'})[locale];
 return [numbers,split+basis+note];
}
export function estimateText(values,locale,meter=EMPTY){return estimateLines(values,locale,meter).join('\n');}
export function downloadProgress(job){return job?.total>0?Math.min(job.state==='done'?100:99,Math.max(0,job.received/job.total*100)):null;}
export function configureTranslation({content,form,data,locale,api,esc,toast}){
 const provider=form.elements.namedItem('provider'),base=form.elements.namedItem('baseUrl'),model=form.elements.namedItem('model'),drafts=new Map();let kind=translationKind(provider.value);
 /* 2026-12-07 the engine is picked from the cards of web/translation-engines.js; the local model downloads sit right under the
    connection card. Inside the form, so its radios belong to no form (form=) and its events stay out of autosave. */
 /* 2026-12-12 the second step of a local engine, the model (web/local-model-picker.js): above the connection card. Inside the form,
    so its radios belong to no form (form=) and its events stay out of autosave. */
 const panel=document.createElement('section');panel.className='local-models';panel.hidden=true;
 const row=name=>form.elements.namedItem(name)?.closest('.settings-row');const addressNote=document.createElement('small');addressNote.className='settings-help';
  const baseHelp=row('baseUrl').querySelector('.setting-description .settings-help'),cloudHelp=baseHelp?.textContent||'';let cloudHint=null,external=false;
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
  base.readOnly=!meta.editable;const isDefault=base.value===(meta.defaultBaseUrl||meta.baseUrl)||!!meta.runtime&&!base.value;addressNote.textContent=isDefault?({zh:'默认地址，已自动填写，通常无需修改',en:'Default URL, filled automatically; usually no changes needed',
   ja:'既定の URL を自動入力しています。通常は変更不要です'})[locale]:({zh:'当前使用自定义地址',en:'Using a custom URL',ja:'カスタム URL を使用中'})[locale];const mt=['google','microsoft','bing','deepl',
   'baiduapi','youdaoapi','tencentapi','aliyunapi','caiyunapi','xiaoniu','googleapi','yandexapi'].includes(provider.value);
  const runtime=meta.runtime||null,elsewhere=runtime==='builtin'&&(external||!isDefault&&!!base.value),where=runtime&&LOCAL_ADDRESS[runtime];
  /* the cloud placeholder comes from web/settings-fold.js once the field is drawn; it is put back for a hosted engine */
  if(where){if(cloudHint===null)cloudHint=base.placeholder;base.placeholder=where.hint[locale]||where.hint.zh;if(baseHelp)baseHelp.textContent=where.help[locale]||where.help.zh;}
  else{if(cloudHint!==null)base.placeholder=cloudHint;if(baseHelp)baseHelp.textContent=cloudHelp;}
  /* a model on this computer is chosen in the picker above; the prompt
     format only for a runtime of the user's own (MeguLit's own server follows the model it runs). A built-in engine pointed at another
     address is a server of the user's own: its model and, for llama.cpp, its format are typed as before */
  row('baseUrl').dataset.unavailable=String(kind==='free');row('model').dataset.unavailable=String(mt||!!runtime&&!elsewhere);
  if(row('localPrompt'))row('localPrompt').dataset.unavailable=String(!runtime||runtime==='builtin'&&!(elsewhere&&provider.value==='llamacpp'));row('region').dataset.unavailable=String(provider.value!=='bing');
   row('deeplTier').dataset.unavailable=String(provider.value!=='deepl');
  for(const name of ['baseUrl','model','region','deeplTier','localPrompt'])if(row(name))row(name).hidden=row(name).dataset.unavailable==='true';
  content.querySelector('.key-panel').hidden=meta.keyless===true;
  { const any=['baseUrl','model','region','deeplTier','localPrompt'].some(n=>row(n)&&!row(n).hidden)||meta.keyless!==true;conn.dataset.empty=String(!any);conn.querySelector('.tr-conn-empty').hidden=any;
   }localModels();
 }
 /* v1.1.6 (user: the three tabs repeated the same rows): engine-specific rows live in one connection card under the engine
    picker and only show what the chosen engine needs; the remaining rows are the shared options below it. */
 const conn=document.createElement('section');conn.className='tr-conn';
 conn.innerHTML=`<div class="tr-conn-head">${({zh:'连接设置',en:'Connection',ja:'接続設定'})[locale]}</div><p class="tr-conn-empty settings-help">${({zh:'这个引擎不需要额外设置，直接可用',en:'This engine needs no setup',ja:'このエンジンは追加設定なしで使えます'})[locale]}</p>`;
 row('provider').after(conn);for(const name of ['baseUrl','model','region','deeplTier','localPrompt'])if(row(name))conn.append(row(name));const keyPanel=content.querySelector('.key-panel');
  if(keyPanel){conn.append(keyPanel);keyPanel.querySelectorAll('button:not([type])').forEach(b=>b.type='button');}
 conn.before(panel);
 provider.addEventListener('change',()=>{kind=translationKind(provider.value);apply(true);});base.addEventListener('input',()=>drafts.set(provider.value,
  {baseUrl:base.value,model:model.value}));base.addEventListener('change',()=>apply(false));model.addEventListener('input',()=>drafts.set(provider.value,{baseUrl:base.value,model:model.value}));apply(false);
 async function saveCurrent(){const values={};for(const field of data.fields.filter(f=>f.scope==='translation')){const input=form.elements.namedItem(field.key);if(!input)continue;
  values[field.key]=field.type==='boolean'?input.checked:field.type==='number'?Number(input.value):input.value;}const result=await api('settings_save',{scope:'translation',
  values});dispatchEvent(new CustomEvent('megulit:translation-settings-saved'));return result;}
 /* loaded when the page is built, not with the module: the tests that read this file's helpers load it from a data: URL. The runtime
    cards (web/translation-engines.js) say what this computer has of each runtime. */
 let picker=null,gone=false;
 import('./local-model-picker.js').then(({mountLocalPicker,runtimeState,RUNTIME_STATE})=>{if(gone||!panel.isConnected)return;
  picker=mountLocalPicker({form,panel,locale,esc,api,toast,providers:data.providers||{},save:saveCurrent,onChange:(runtime,found)=>{
   const tag=content.querySelector('.tr-card[data-runtime="'+runtime+'"] .tr-card-tag'),state=runtimeState(runtime,found);if(tag&&state)tag.textContent=RUNTIME_STATE[state][locale]||RUNTIME_STATE[state].zh;},
   /* macOS: MeguLit runs no llama-server of its own, so the built-in engines take the user's server and model like an address elsewhere */
   onStatus:status=>{const now=!!status?.runtime?.external;if(now===external)return;external=now;const tag=content.querySelector('.tr-card[data-runtime=builtin] .tr-card-tag');if(tag)tag.textContent=now?'':RUNTIME_STATE.bundled[locale]||RUNTIME_STATE.bundled.zh;apply(false);}});}).catch(()=>{});
 const samples=memorySamples(lang=>api('game_memory_preview',{lang}));
 mountContextEstimate({form,row:row('contextLines'),locale,esc,providers:data.providers||{},localTokens:data.contextLocalTokens||1500,meter:data.contextMeter,samples});
 mountMemoryPreview({form,row:row('memoryTokens'),locale,esc,samples,providers:data.providers||{}});
 return()=>{gone=true;picker?.destroy();};
}
/* 2026-11-29 long context: the cost of one line under the context row, updated as the fields change, and two presets. Placed after
   the row, not inside it: a settings row is a <label>, and a button inside would become the control every click on the row acts on. */
export function mountContextEstimate({form,row,locale,esc,providers={},localTokens=1500,meter=EMPTY,samples=null}){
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
  /* the measured samples of this engine and model: the key is core/usage-meter.cjs keyOf (machine translation: the engine alone) */
  const billing=meta.billing==='chars'?'chars':'tokens',model=(value('model')?.value||meta.model||'').trim();
  const values={contextLines:Number(value('contextLines')?.value),contextChars:Number(value('contextChars')?.value),memoryTokens:value('memoryTokens')?Number(value('memoryTokens').value):600,contextPrice:Number(value('contextPrice')?.value)||0,
   contextEnabled:value('contextEnabled')?.checked!==false,context:meta.context!==false,profile:meta.memory!==false,local:meta.local===true||onThisComputer(value('baseUrl')?.value),localTokens,billing,key:provider+'|'+(billing==='chars'?'':model)};
  const sample=samples?.get(value('learnerLanguage')?.value,show);if(sample)values.profileChars=memoryStep(sample,values.memoryTokens)?.chars||0;
  note.replaceChildren(...estimateLines(values,locale,meter||EMPTY).map((text,i)=>Object.assign(document.createElement('span'),{className:i?'ce-note':'ce-numbers',textContent:text})));drawView(view,estimate(values,meter||EMPTY),{locale,esc,max:Number(value('contextLines')?.max)||80,enabled:values.contextEnabled,engine:values.context});};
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
 /* the same number, rounded the same way, as 前文 in the estimate below */
 const cut=e.lines-e.sent,chars=n(roughChars(e.parts.context));
 if(locale==='en')return `Translating the red line also sends the ${n(e.sent)} lines before it (about ${chars} characters)`+(cut>0?`; ${n(cut)} more are past the character budget`:'');
 if(locale==='ja')return `赤い文を訳すとき、直前の ${n(e.sent)} 文（約 ${chars} 文字）も送ります`+(cut>0?`。残り ${n(cut)} 文は文字数上限を超えるため送りません`:'');
 return `翻译红色这句时，会一起发送前面 ${n(e.sent)} 句（约 ${chars} 字）`+(cut>0?`；另外 ${n(cut)} 句超出字数上限，不发送`:'');
}
function drawView(view,e,{locale,esc,max,enabled,engine}){
 const sent=enabled&&engine?e.sent:0,asked=enabled&&engine?e.lines:0,ticks=Math.max(max,asked);
 const tick=i=>{const back=ticks-i;return `<i data-state="${back<=sent?'sent':back<=asked?'cut':'off'}"></i>`;};
 const label=({zh:['发送','不发送','当前'],en:['Sent','Not sent','Now'],ja:['送る','送らない','今の文']})[locale]||['Sent','Not sent','Now'];
 view.innerHTML=`<div class="cv-strip" aria-hidden="true">${Array.from({length:ticks},(_,i)=>tick(i)).join('')}<i data-state="now"></i></div><ol class="cv-lines">${DIALOGUE.map((line,i)=>{const back=DIALOGUE.length-i,on=back<=sent;return `<li data-state="${on?'sent':'off'}"><span class="cv-tag">${esc(on?label[0]:label[1])}</span><span lang="ja">${esc(line)}</span></li>`;}).join('')}<li data-state="now"><span class="cv-tag">${esc(label[2])}</span><span lang="ja">${esc(CURRENT_LINE)}</span></li></ol><p class="cv-caption">${esc(contextCaption(e,{locale,enabled,engine}))}</p>`;
}
/* 2026-12-08 (owner: 「设计很好但是不知道设置多少是什么效果」): what the game profile budget sends, drawn on a sample profile under the
   游戏档案 slider like the previous lines above. The cuts come from the service (game_memory_preview: core/game-memory.cjs preview,
   the same function a request goes through), asked for once the page is up; this page only picks the step for the slider and draws it. */
/* the sample, asked for once per learner language and shared by the preview and the estimate; get returns it when it is here, and
   calls then when it arrives (English requests carry no Chinese renderings, so English learners get their own). Asked once: an
   answer without a sample (an older service, an error) is kept as none, and nothing is redrawn for it. Asking again from the
   redraw it triggers looped without end and held the page (macOS settings screenshots on #1987, a fake api that answers {}). */
export function memorySamples(load){
 const got=new Map(),waiting=new Set();
 const settle=(key,value)=>{got.set(key,value);const calls=value?[...waiting]:[];waiting.clear();for(const f of calls)f();};
 /* got: the sample, null while it is asked for, false when there is none */
 return {get(lang,then){const key=lang==='en'?'en':'zh',have=got.get(key);if(have)return have;if(have===false)return null;if(then)waiting.add(then);
  if(!got.has(key)){got.set(key,null);Promise.resolve().then(()=>load(key)).then(v=>settle(key,v?.steps?.length?v:false),()=>settle(key,false));}
  return null;}};
}
export function memoryStep(preview,budget){let found=null;for(const step of preview?.steps||[])if(step.from<=budget)found=step;return found;}
const TRIMMED=['calls','tics','style'];
/* every entry of the sample: sent whole, sent without some notes (part), cut by the budget, or absent (not in the line or the
   previous lines, so never sent) */
export function memoryEntries(preview,step){
 const full=preview?.steps?.at(-1)?.notes||{},now=step?.notes||{},out=[];
 for(const kind of ['characters','terms']){const id=kind==='characters'?'name':'ja',all=full[kind]||[],shown=new Set(all.map(e=>e[id]));
  for(const entry of all){const sent=(now[kind]||[]).find(e=>e[id]===entry[id]);
   const dropped=sent?TRIMMED.filter(k=>k in entry&&!(k in sent)):[];out.push({kind,entry,state:!sent?'cut':dropped.length?'part':'sent',dropped});}
  for(const entry of preview?.memory?.[kind]||[])if(!shown.has(entry[id]))out.push({kind,entry,state:'absent',dropped:[]});}
 return out;
}
const MEMORY_WORDS={zh:{tag:{sent:'发送',part:'精简',cut:'截掉',absent:'未出现',off:'不发送'},f:'女',m:'男',firstPerson:'自称',calls:'称呼',tics:'口癖',style:'说话方式'},
 en:{tag:{sent:'Sent',part:'Trimmed',cut:'Cut',absent:'Absent',off:'Not sent'},f:'female',m:'male',firstPerson:'self',calls:'calls',tics:'tics',style:'style'},
 ja:{tag:{sent:'送る',part:'一部',cut:'削る',absent:'出てこない',off:'送らない'},f:'女性',m:'男性',firstPerson:'一人称',calls:'呼び方',tics:'口癖',style:'話し方'}};
export function memoryCaption(preview,budget,{locale,engine=true}){
 const n=v=>Math.round(v).toLocaleString(locale==='zh'?'zh-CN':locale==='ja'?'ja-JP':'en-US');
 if(!engine)return ({zh:'这个引擎不带游戏档案',en:'This engine is not sent the game profile',ja:'このエンジンにはゲームプロファイルを送りません'})[locale]||'';
 if(!(budget>0))return ({zh:'不带档案：翻译请求里没有人物和术语',en:'No profile: requests carry no characters or terms',ja:'プロファイルなし：リクエストに人物も用語も含めません'})[locale]||'';
 const step=memoryStep(preview,budget);
 if(!step?.notes)return ({zh:'上限太小，一个角色都放不下：实际不带档案',en:'Too small for even one character: no profile is sent',ja:'上限が小さく人物ひとりも入りません：プロファイルは送りません'})[locale]||'';
 const rows=memoryEntries(preview,step),count=s=>rows.filter(r=>r.state===s).length,people=(step.notes.characters||[]).length,terms=(step.notes.terms||[]).length,part=count('part'),cut=count('cut');
 /* in characters, rounded as the estimate's 游戏档案 part (the same forRequest count) */
 const size=n(rough(step.chars));
 if(locale==='en')return `Each line carries about ${size} more characters: ${n(people)} people`+(terms?` and ${n(terms)} terms`:'')+(part?`; ${n(part)} without their speaking notes`:'')+(cut?`; ${n(cut)} cut by the budget`:'');
 if(locale==='ja')return `1 文ごとに約 ${size} 文字多く送ります：人物 ${n(people)} 人`+(terms?`・用語 ${n(terms)} 個`:'')+(part?`。${n(part)} 人は話し方などを省略`:'')+(cut?`。${n(cut)} 件は上限を超えるため削ります`:'');
 return `每句多带约 ${size} 字：${n(people)} 个角色`+(terms?`、${n(terms)} 个术语`:'')+(part?`；${n(part)} 个角色省掉了称呼或说话方式`:'')+(cut?`；${n(cut)} 条超出上限，被截掉`:'');
}
function memoryFields(row,words,esc){
 const e=row.entry,part=(key,text)=>`<span${row.dropped.includes(key)?' class="mv-dropped"':''}>${esc(text)}</span>`,out=[];
 if(e.zh)out.push(`<span>→ ${esc(e.zh)}</span>`);
 if(row.kind==='terms')return out.join('');
 if(e.gender)out.push(`<span>${esc(words[e.gender]||e.gender)}</span>`);
 if(e.firstPerson?.length)out.push(part('firstPerson',`${words.firstPerson} ${e.firstPerson[0]}`));
 if(e.calls&&Object.keys(e.calls).length)out.push(part('calls',`${words.calls} ${Object.values(e.calls).join('・')}`));
 if(e.tics?.length)out.push(part('tics',`${words.tics} ${e.tics.join('・')}`));
 if(e.style)out.push(part('style',`${words.style} ${e.style}`));
 return out.join('');
}
function drawMemory(view,preview,budget,{locale,esc,engine}){
 const words=MEMORY_WORDS[locale]||MEMORY_WORDS.en,step=engine&&budget>0?memoryStep(preview,budget):null,rows=memoryEntries(preview,step).map(r=>!engine||!(budget>0)?{...r,state:r.state==='absent'?'absent':'off',dropped:[]}:r);
 const sample=({zh:'示例：翻译这句（前文 3 句）',en:'Sample: translating this line (3 previous lines)',ja:'例：この文を訳すとき（前の文 3 つ）'})[locale]||'';
 view.innerHTML=`<p class="mv-sample">${esc(sample)} <span lang="ja">${esc(preview?.line||'')}</span></p><div class="mv-strip" aria-hidden="true">${rows.map(r=>`<i data-state="${['absent','off'].includes(r.state)?'off':r.state}"></i>`).join('')}</div><ol class="mv-lines">${rows.map(r=>`<li data-state="${r.state}" data-kind="${r.kind}"><span class="mv-tag">${esc(words.tag[r.state])}</span><span lang="ja" class="mv-name">${esc(r.kind==='characters'?r.entry.name:r.entry.ja)}</span><span class="mv-fields">${memoryFields(r,words,esc)}</span></li>`).join('')}</ol><p class="mv-caption">${esc(memoryCaption(preview,budget,{locale,engine}))}</p>`;
}
export function mountMemoryPreview({form,row,locale,esc,samples,providers={}}){
 if(!row||!samples)return null;
 const box=document.createElement('div');box.className='context-estimate-box';const view=document.createElement('div');view.className='memory-view';view.hidden=true;box.append(view);row.after(box);
 const value=name=>form.elements.namedItem(name);
 const show=()=>{const preview=samples.get(value('learnerLanguage')?.value,show);if(!preview)return;
  const meta=providers[value('provider')?.value||'']||{};view.hidden=false;drawMemory(view,preview,Number(value('memoryTokens')?.value)||0,{locale,esc,engine:meta.memory!==false});};
 form.addEventListener('input',show);form.addEventListener('change',show);show();
 return {box,show};
}
