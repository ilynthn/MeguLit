(function installLearning(){
 'use strict';
 if(!document.documentElement||!window.__megulitChinese){document.addEventListener('DOMContentLoaded',installLearning,{once:true});return;}
 const bridge=window.__megulitChinese;if(!bridge||bridge.learningInstalled)return;bridge.learningInstalled=true;
 const requests=new Map();let serial=0;
 const send=m=>window.__megulitTranslateRequest(JSON.stringify(m));
 const request=m=>new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>{requests.delete(id);reject(Error('本地辞书尚未就绪，请在设置中查看组件安装状态'));},600000);requests.set(id,{resolve,reject,timer});try{send({...m,type:'learningRequest',id});}catch(e){clearTimeout(timer);requests.delete(id);reject(e);}});
 bridge.learningDeliver=(id,result,error)=>{const p=requests.get(id);if(!p)return;clearTimeout(p.timer);requests.delete(id);error?p.reject(Error(error)):p.resolve(result);};
 const rubyStatus=()=>bridge.localLearningRubyError?'最近一次注音失败：'+bridge.localLearningRubyError:'';
 bridge.learningStatus=message=>{
  if(message.learningRubyError&&bridge.localLearningRubyError!==message.learningRubyError){
   bridge.localLearningRubyError=message.learningRubyError;
   for(const n of document.querySelectorAll('[data-learning-ruby-status]'))n.textContent=rubyStatus();
  }
  if(message.learningRecovered){const notice=document.querySelector('.megulit-learning-notice');if(notice?.dataset?.learningOperation===message.learningRecovered)notice.remove();return;}if(message.learningMessage){
  bridge.localLearningMessage=message.learningMessage;for(const n of document.querySelectorAll('[data-learning-status]'))if(n.textContent!==message.learningMessage)n.textContent=message.learningMessage;
  if(message.learningNotice===false)return;
  const ready=message.learningMessage.startsWith('实际运行：'),parent=document.querySelector('.sentence-window');let notice=document.querySelector('.megulit-learning-notice');
  if(ready){notice?.remove();return;}
  if(parent&&!notice){notice=document.createElement('div');notice.className='megulit-learning-notice';notice.setAttribute('role','status');notice.style.cssText='font:12px/1.6 Meiryo,"Microsoft YaHei",sans-serif;color:var(--theme-textSecondary,#aaa);margin-top:8px;pointer-events:none;text-shadow:none;-webkit-text-stroke:0;';parent.appendChild(notice);}
  if(notice){notice.dataset.learningOperation=message.learningOperation||'';if(notice.textContent!==message.learningMessage)notice.textContent=message.learningMessage;}
 }};
 // A missing tag on an explicit line means the script language is unverified.
 bridge.studyToolLanguage=()=>{
  const line=bridge.studyLine;
  if(!line)return null;
  const tag=line.displayLanguage??line.languages[0];
  return /^ja(?:-|$)/i.test(tag)?null:tag;
 };
 const commands=new Set(['tokenize_text','lookup_at_position','lookup_exact','scan_sentence']);
 const unavailable=command=>command.startsWith('lookup_')?null:[];
 bridge.localTokenize=text=>bridge.studyToolLanguage()!==null?Promise.resolve([]):request({command:'tokenize_text',args:{text},language:bridge.options?.().learnerLanguage||'zh',engine:'sudachi'});
 bridge.localLookup=(command,args)=>bridge.studyToolLanguage()!==null?Promise.resolve(unavailable(command)):request({command,args,language:bridge.options?.().learnerLanguage||'zh',engine:'sudachi'});
 function hook(){
  const internal=window.__TAURI_INTERNALS__;if(!internal?.invoke){setTimeout(hook,30);return;}
  const original=window.__megulitInvoke||internal.invoke.bind(internal);
  window.__megulitInvoke=async(command,args={},...rest)=>{
   if(!commands.has(command))return original(command,args,...rest);
   if(bridge.studyToolLanguage()!==null)return unavailable(command);
   const options=bridge.options?.()||{},engine=options.readingEngine||'sudachi',language=options.learnerLanguage||'zh';
   if(engine==='sudachi'){const result=await request({command,args,language,engine});if(['lookup_at_position','lookup_exact'].includes(command)){bridge.lastLookupDetail=result;if(typeof CustomEvent==='function')document.dispatchEvent?.(new CustomEvent('megulit-local-lookup',{detail:result}));}return result;}
   const result=await original(command,args,...rest);
   return request({command,args,language,engine,result});
  };
 }
 hook();
 const html=`<fieldset class="megulit-learning-panel"><legend>学习者与本地辞书 / Learner &amp; dictionaries</legend>
 <label>释义用什么语言<select data-learner-language><option value="zh">中文学习者：中文释义、词性和动词类别</option><option value="en">English learner: English definitions and grammar</option></select></label>
 <label>注音和点读用哪套词典<select data-reading-engine><option value="sudachi">SudachiDict Full ＋ JMdict（全流程）</option><option value="unidic">UniDic（MeguLit 内置分词）＋ JMdict 读音校正</option></select></label>
 <small>一般用默认的 SudachiDict Full：分词、注音和点读都用它。第一次要下载词典，之后全在本机离线运行，不用联网。</small>
 <div data-learning-status role="status"></div><div data-learning-ruby-status></div><button type="button" data-install-reading>安装 / 修复 Full 本地组件</button></fieldset>`;
 function attach(container){
  if(!container||container.querySelector('.megulit-learning-panel'))return;
  const host=document.createElement('div');host.innerHTML=html;const panel=host.firstElementChild;container.prepend(panel);
  const options=bridge.options?.()||{};panel.querySelector('[data-learner-language]').value=options.learnerLanguage||'zh';panel.querySelector('[data-reading-engine]').value=options.readingEngine||'sudachi';
  panel.querySelector('[data-learning-status]').textContent=bridge.localLearningMessage||'选择 Full 后不会静默切回旧分词器；缺少组件时会显示安装状态';
  panel.querySelector('[data-learning-ruby-status]').textContent=rubyStatus();
  panel.onchange=()=>bridge.updateLearningSettings?.({learnerLanguage:panel.querySelector('[data-learner-language]').value,readingEngine:panel.querySelector('[data-reading-engine]').value});
  panel.querySelector('[data-install-reading]').onclick=()=>{try{send({type:'learningInstall'});}catch{}};
 }
 function mount(){
  const own=document.querySelector('.megulit-cn-dialog form');if(own)attach(own);
  // Settings loads asynchronously. Wait for its real content region instead of
  // mounting a provisional copy above the native page header while it loads.
  const native=document.querySelector('.settings-page .settings-content');if(native&&!native.closest('.megulit-cn-dialog'))attach(native);
 }
 const style=document.createElement('style');style.textContent='.megulit-learning-panel{border:1px solid #697181;border-radius:8px;padding:12px;margin:10px 0;color:inherit;font:14px/1.6 "Microsoft YaHei",sans-serif}.megulit-learning-panel label,.megulit-learning-panel small{display:block;margin:8px 0}.megulit-learning-panel select{display:block;max-width:100%;width:100%;padding:7px;background:#2c2f3b;color:var(--megulit-picture-text,#fff);border:1px solid #697181;border-radius:5px}.megulit-learning-panel button{padding:6px 10px;margin-top:6px;cursor:pointer}.megulit-learning-panel [data-learning-status]{font-size:12px;color:var(--megulit-picture-muted,#b8cce7)}';(document.head||document.documentElement).appendChild(style);
 new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});mount();
})();
