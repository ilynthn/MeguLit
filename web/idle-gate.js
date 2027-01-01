/* Decorative work sleeps without changing the active scene or its visual settings. */
export function createUiGate({document:doc,window:win}={}){
 let state='active',hostHidden=false;const listeners=new Set(),events=[];
 const emit=()=>{const next=doc.hidden?'hidden':hostHidden||doc.hasFocus?.()===false?'idle':'active';if(next===state)return;state=next;if(doc.documentElement?.dataset)doc.documentElement.dataset.ui=next;for(const fn of listeners)fn(next);};
 const listen=(target,name)=>{target?.addEventListener(name,emit);events.push(()=>target?.removeEventListener(name,emit));};
 listen(win,'focus');listen(win,'blur');listen(doc,'visibilitychange');
 if(doc.documentElement?.dataset)doc.documentElement.dataset.ui=state;emit();
 /* the host window shown or hidden (desktop/src/window_policy.rs home-visibility): WebView2 keeps a hidden window's page
    visible and focused, so without this a home window in the tray drew its decorations for nobody. It counts as idle, not hidden:
    the show arrives a moment after the window is up, and idle keeps the glass (app.css drops backdrop-filter only when hidden) */
 return {get state(){return state;},setHostVisible(visible){hostHidden=visible===false;emit();},subscribe(fn){listeners.add(fn);fn(state);return()=>listeners.delete(fn);},stop(){for(const off of events)off();listeners.clear();}};
}
export function createUiFrames(gate,{request=globalThis.requestAnimationFrame?.bind(globalThis),cancel=globalThis.cancelAnimationFrame?.bind(globalThis)}={}){
 let serial=0;const waiting=new Map();const active=()=>!gate||gate.state==='active';
 const queue=(id,job)=>{if(active()&&request)job.native=request(time=>{waiting.delete(id);job.fn(time);});};
 const off=gate?.subscribe(state=>{for(const [id,job] of waiting){if(state==='active'){if(!job.native)queue(id,job);}else{if(job.native)cancel?.(job.native);job.native=0;}}});
 return {request(fn){const id=++serial,job={fn,native:0};waiting.set(id,job);queue(id,job);return id;},cancel(id){const job=waiting.get(id);if(job?.native)cancel?.(job.native);waiting.delete(id);},stop(){off?.();for(const id of waiting.keys())this.cancel(id);},get pending(){return waiting.size;}};
}
const gate=typeof document!=='undefined'&&typeof window!=='undefined'?createUiGate({document,window}):null;
/* the home window: hears its window being shown and hidden; asks once whether it is visible now (it starts hidden behind the
   startup island, or in the tray). An event that arrives first wins over that answer.
   Not on a Mac: nothing there sends home-visibility, so the answer from before the first show would stand for good, and every
   dialog and menu that fades in would stay transparent over the page, taking its clicks. WKWebView needs no help: it reports a
   hidden window through document.hidden. */
export function followHostVisibility(gate,tauri,mac=/^Mac/.test(globalThis.navigator?.platform||'')){
 if(mac||!gate||tauri?.metadata?.currentWindow?.label!=='main')return false;
 let heard=false;
 const handler=tauri.transformCallback(response=>{heard=true;gate.setHostVisible(response?.payload!==false);});
 tauri.invoke('plugin:event|listen',{event:'home-visibility',target:{kind:'Any'},handler}).catch(()=>{});
 tauri.invoke('plugin:window|is_visible',{label:'main'}).then(visible=>{if(!heard)gate.setHostVisible(visible!==false);}).catch(()=>{});
 return true;
}
if(typeof window!=='undefined')followHostVisibility(gate,window.__TAURI_INTERNALS__);
const frames=createUiFrames(gate);
export const requestUiFrame=fn=>frames.request(fn);
export const cancelUiFrame=id=>frames.cancel(id);
export const onUiState=fn=>gate?gate.subscribe(fn):(fn('active'),()=>{});
export const uiActive=()=>!gate||gate.state==='active';
