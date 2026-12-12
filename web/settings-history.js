// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 (owner: 「撤回上次修改和撤回撤回…恢复已保存的设置 但是要点两次确认」) undo / redo on a settings page: every change is one step
   back to how the page was when Settings opened and forward again; a drag (slider, colour wheel) from pointer down to up, or changes
   within 500 ms of each other, is one step. Steps change the form the way the user would (input + change events), so autosave writes the
   real settings and the preview follows. Each page and each 按游戏设置 scope keeps its own history, in memory only (no storage key).
   「放弃本次修改」 needs a second click within 3 s and is itself a step that can be undone. Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z, never while a
   text box has the focus (its own undo stays). */
const COPY={
 zh:{undo:'撤销',redo:'重做',none:'没有可撤销的修改',noneRedo:'没有可重做的修改',restore:'放弃本次修改',restoreHint:'恢复到打开设置时的状态',confirm:'再点一次确认恢复',
  step:(label,from,to)=>`${label} ${from} → ${to}`,many:n=>`${n} 项设置`,restored:'恢复到打开设置时的状态',on:'开',off:'关',empty:'默认'},
 en:{undo:'Undo',redo:'Redo',none:'Nothing to undo',noneRedo:'Nothing to redo',restore:'Discard changes',restoreHint:'Back to how settings were when you opened them',
  confirm:'Click again to restore',step:(label,from,to)=>`${label} ${from} → ${to}`,many:n=>`${n} settings`,restored:'back to how settings were when opened',on:'on',off:'off',empty:'default'},
 ja:{undo:'元に戻す',redo:'やり直す',none:'元に戻す変更はありません',noneRedo:'やり直す変更はありません',restore:'今回の変更を破棄',restoreHint:'設定を開いたときの状態に戻します',
  confirm:'もう一度押すと戻します',step:(label,from,to)=>`${label} ${from} → ${to}`,many:n=>`${n} 件の設定`,restored:'設定を開いたときの状態',on:'オン',off:'オフ',empty:'既定'}};
const MERGE_MS=500;
/* page|scope → {base, steps, index}: lives as long as the app does, so leaving a page and coming back keeps its steps */
const histories=new Map();
export function resetSettingsHistory(){histories.clear();}
const named=form=>[...form.elements].filter(e=>e.name&&!e.disabled&&e.type!=='button'&&e.type!=='submit'&&e.type!=='file');
function valueOf(element){if(element.type==='checkbox')return element.checked;if(element.type==='radio')return element.checked?element.value:undefined;
 if(element.type==='color'&&element.dataset.empty==='true')return '';return element.value;}
export function snapshot(form){const out={};for(const element of named(form)){const value=valueOf(element);if(value!==undefined)out[element.name]=value;
 else if(!(element.name in out))out[element.name]=undefined;}for(const key of Object.keys(out))if(out[key]===undefined)delete out[key];return out;}
const diff=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(key=>a[key]!==b[key]);
/* sets the form to a snapshot and lets every listener (autosave, preview, custom controls) see it as an edit */
export function applySnapshot(form,state){const touched=[];
 for(const element of named(form)){if(!(element.name in state))continue;const want=state[element.name];
  if(element.type==='checkbox'){if(element.checked===want)continue;element.checked=!!want;}
  else if(element.type==='radio'){const on=element.value===want;if(element.checked===on)continue;element.checked=on;if(!on)continue;}
  else if(element.type==='color'){const empty=want==='';if(!empty&&element.value===want&&element.dataset.empty!=='true')continue;if(empty&&element.dataset.empty==='true')continue;element.dataset.empty=empty?'true':'false';if(!empty)element.value=want;}
  else{if(element.value===String(want))continue;element.value=want;}
  element.removeAttribute('data-auto-number');touched.push(element);}
 for(const element of touched){element.dispatchEvent(new Event('input',{bubbles:true}));element.dispatchEvent(new Event('change',{bubbles:true}));}
 return touched.length;}
const ICON={undo:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5 4 8.5 7.5 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 8.5h7a4.5 4.5 0 0 1 0 9H9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
 redo:'<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 5 16 8.5 12.5 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.5 8.5h-7a4.5 4.5 0 0 0 0 9H11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'};
const typing=target=>{const t=target?.closest?.('input,textarea,[contenteditable=""],[contenteditable=true]');if(!t)return false;
 return t.tagName==='TEXTAREA'||t.isContentEditable||['text','search','number','url','email','password','tel'].includes(t.type);};
let active=null;
document.addEventListener('keydown',event=>{if(!active||!event.ctrlKey||event.altKey||event.metaKey||typing(event.target))return;if(!active.form.isConnected){active=null;return;}
 const key=event.key.toLowerCase();if(key==='z'&&!event.shiftKey){event.preventDefault();active.undo();}else if(key==='y'||(key==='z'&&event.shiftKey)){event.preventDefault();active.redo();}});
/* form: the page's form; key: page + scope; label(name): a setting's name; host: where the buttons go */
export function mountSettingsHistory({form,key,host,locale='zh',esc=s=>String(s),label=name=>name,display}){
 const c=COPY[locale]||COPY.zh;let history=histories.get(key);
 if(!history){history={base:snapshot(form),steps:[],index:0};histories.set(key,history);}
 let committed=snapshot(form),gesture=false,timer=0,applying=false,last=0;
 /* the page drew values that differ from the history's end (another window changed them): the history starts over from here */
 const end=history.index?history.steps[history.index-1].after:history.base;if(diff(end,committed).length){history.base=committed;history.steps=[];history.index=0;}
 const show=(name,value)=>{const element=form.elements.namedItem(name);const shown=display?.(name,value,element);if(shown!=null)return String(shown);
  if(typeof value==='boolean')return value?c.on:c.off;if(value===''||value==null)return c.empty;const option=element?.tagName==='SELECT'?[...element.options].find(o=>o.value===value):null;return option?option.textContent.trim():String(value);};
 const describe=step=>{if(step.restore)return c.restored;const keys=diff(step.before,step.after);if(keys.length!==1)return c.many(keys.length);const k=keys[0];return c.step(label(k),show(k,step.before[k]),show(k,step.after[k]));};
 const commit=()=>{clearTimeout(timer);timer=0;if(applying||gesture)return;const now=snapshot(form),changed=diff(committed,now);if(!changed.length)return;
  const previous=history.steps[history.index-1],t=Date.now();
  /* the same settings changed again within 500 ms: the last step grows (a step dragged back to where it began is dropped) */
  const prevKeys=previous?diff(previous.before,previous.after):[];
  if(previous&&!previous.restore&&history.index===history.steps.length&&t-last<MERGE_MS&&changed.every(k=>prevKeys.includes(k))){previous.after=now;if(!diff(previous.before,now).length){history.steps.pop();history.index--;}}
  else{history.steps.length=history.index;history.steps.push({before:committed,after:now});history.index++;}
  committed=now;last=t;paint();};
 const schedule=()=>{if(applying)return;clearTimeout(timer);timer=setTimeout(commit,0);};
 const down=event=>{if(event.button!==0)return;gesture=true;};
 const up=()=>{if(!gesture)return;gesture=false;commit();};
 form.addEventListener('input',schedule);form.addEventListener('change',schedule);form.addEventListener('pointerdown',down);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
 const go=state=>{applying=true;try{applySnapshot(form,state);}finally{applying=false;}committed=snapshot(form);last=0;paint();};
 const api={form,
  undo(){commit();if(!history.index)return false;const step=history.steps[--history.index];go(step.before);return true;},
  redo(){commit();if(history.index>=history.steps.length)return false;const step=history.steps[history.index++];go(step.after);return true;},
  restore(){commit();const now=snapshot(form);if(!diff(now,history.base).length)return false;history.steps.length=history.index;history.steps.push({before:now,after:history.base,restore:true});history.index++;go(history.base);return true;},
  state:()=>({index:history.index,length:history.steps.length,dirty:diff(snapshot(form),history.base).length>0}),
  stop(){clearTimeout(timer);form.removeEventListener('input',schedule);form.removeEventListener('change',schedule);form.removeEventListener('pointerdown',down);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);bar?.remove();if(active===api)active=null;}};
 let bar=null,undo,redo,restore,armed=0;
 if(host){bar=document.createElement('div');bar.className='settings-history mg-seg-free';bar.innerHTML=`<button type="button" class="mg-btn-icon sh-undo">${ICON.undo}</button><button type="button" class="mg-btn-icon sh-redo">${ICON.redo}</button><button type="button" class="mg-btn-text sh-restore" title="${esc(c.restoreHint)}">${esc(c.restore)}</button>`;
  host.append(bar);[undo,redo,restore]=bar.querySelectorAll('button');
  undo.onclick=()=>api.undo();redo.onclick=()=>api.redo();
  const disarm=()=>{clearTimeout(armed);armed=0;delete restore.dataset.armed;restore.textContent=c.restore;};
  restore.onclick=()=>{if(armed){disarm();api.restore();return;}restore.dataset.armed='';restore.textContent=c.confirm;armed=setTimeout(disarm,3000);};}
 function paint(){if(!bar)return;const can=history.index>0,again=history.index<history.steps.length;
  undo.disabled=!can;redo.disabled=!again;
  const u=can?`${c.undo}：${describe(history.steps[history.index-1])}`:c.none,r=again?`${c.redo}：${describe(history.steps[history.index])}`:c.noneRedo;
  undo.title=u+' (Ctrl+Z)';undo.setAttribute('aria-label',u);redo.title=r+' (Ctrl+Y)';redo.setAttribute('aria-label',r);
  restore.disabled=!diff(snapshot(form),history.base).length&&!restore.dataset.armed;}
 paint();active=api;return api;
}
