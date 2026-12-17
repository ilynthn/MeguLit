// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* QQ 2026-12-11 (1.4.38): Alt+T 的「自定义翻译提示词（本作品）」又改不了了. Reproduced on ピオフィオーレの晩鐘 -Ricordo-（晚钟物语）in full screen:
   a click put the caret in the prompt box, but the game kept the keyboard (even a game that leaves the resolution unchanged
   can minimise itself when it loses activation, so only a windowed game lends the keyboard for IME composition), so
   every typed key and Ctrl+V went on to the game and the box never changed. The bridge's keyboard hook now types the keys into the page
   while one of its fields has the caret (native/BridgeHotkeys.cs TypeIntoReader -> Input.dispatchKeyEvent, desktop/src/reader_pointer.rs).
   validation/helpers/TypingRelay.cs is compiled with native/BridgeHotkeys.cs (MEGULIT_HOTKEYS_SOURCE: another version, e.g. main's) and
   gives the keys as the page receives them: from real key presses with a window of its own in front as the game (only where no one is at
   the keyboard: the CI runner or MEGULIT_ALLOW_KEY_INJECTION=1), or the same sequence without pressing anything. They are dispatched
   into the real reader page with the Alt+T prompt box clicked, the form is saved through the service, and the box is opened again. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startWeb,startEdge}=require('./library-views-perf.cjs');
const root=path.join(__dirname,'..');
const csc=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','Framework64','v4.0.30319','csc.exe'):'';
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const allowed=process.env.GITHUB_ACTIONS==='true'||process.env.MEGULIT_ALLOW_KEY_INJECTION==='1';
const noTools=process.platform!=='win32'?'Windows only':!fs.existsSync(csc)?'no .NET Framework compiler':!hasEdge?'Edge unavailable':false;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* a, b, Shift+c, Ctrl+A, End, Backspace, Shift+d (the clipboard is left alone: a copy in headless Edge ends the browser) */
const TYPED='abD';

test('Alt+T borrows IME focus only in windowed mode and keeps every fullscreen game in front with key relay',{skip:noTools},t=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-ime-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'ReaderImeFocus.exe'),bridge=path.join(work,'GalWindowBridge.cs');
 // GetForegroundWindow is always NULL on a non-input desktop. Use the private GUI
 // thread's real active window instead, leaving the bridge's command handling intact.
 const sources=require('../native/native-builds.json').find(e=>e.name==='galwindowbridge').sources
  .filter(f=>f.endsWith('.cs')).map(f=>path.join(root,f));
 const i=sources.indexOf(path.join(root,'native','GalWindowBridge.cs'));
 fs.writeFileSync(bridge,fs.readFileSync(sources[i],'utf8').replace('public class GalWindowBridge','public partial class GalWindowBridge')
  .replace(/\[DllImport\("user32.dll"\)\] static extern \w+ (Get|Set)ForegroundWindow\([^;]*;/g,'')
  .replace('static bool DisplaySize(','static bool RealDisplaySize(')
  .replace(/\[DllImport\("shell32.dll"\)\] static extern int SHQueryUserNotificationState\([^;]*;/,''));
 sources[i]=bridge;
 const winmd=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.Drawing.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','System.Runtime.dll',
  'System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll',
  ...fs.readdirSync(winmd).filter(f=>f.endsWith('.winmd')).map(f=>path.join(winmd,f))];
 const build=spawnSync(csc,['/nologo','/platform:x64','/codepage:65001','/main:ReaderImeFocus','/out:'+exe,
  ...refs.map(f=>'/r:'+f),...sources,path.join(__dirname,'helpers','ReaderImeFocus.cs')],{encoding:'utf8',windowsHide:true});
 assert.equal(build.status,0,build.stdout||String(build.error));
 for(const mode of ['nochange','cds','d3d','unknown','full','window']){
  const r=spawnSync(process.execPath,[path.join(root,'tools','run-isolated.cjs'),exe,mode],{cwd:work,windowsHide:true,
   env:{...process.env,MEGULIT_WORK:work,MEGULIT_ROOT:work},encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,mode+' '+r.stderr+' '+r.stdout);
  assert.equal(r.stdout.includes('"typingExclusive"'),mode!=='window',mode+' fullscreen IME notice');
 }
});

function relay(t,mode,...extra){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-typing-relay-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const exe=path.join(work,'TypingRelay.exe'),source=process.env.MEGULIT_HOTKEYS_SOURCE||path.join(root,'native','BridgeHotkeys.cs');
 const build=spawnSync(csc,['/nologo','/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/out:'+exe,path.join(__dirname,'helpers','TypingRelay.cs'),source],{encoding:'utf8',windowsHide:true});
 assert.equal(build.status,0,'compiled: '+String(build.stdout||build.error||'').slice(-600));
 const r=spawnSync(exe,[mode,...extra],{encoding:'utf8',timeout:60000,windowsHide:true});
 if(r.stderr)console.error(String(r.stderr).slice(-800));
 const out=String(r.stdout||'').trim();
 return {status:r.status,out,result:JSON.parse(out.split(/\r?\n/).pop()||'{}')};
}

const STUB=`(()=>{window.__sent=[];localStorage.clear();
 const callbacks=[];
 window.__TAURI_INTERNALS__={transformCallback:cb=>callbacks.push(cb)-1,invoke:async(cmd,args)=>{
  if(cmd==='plugin:event|listen'&&args.event==='reader-event')window.__readerEvent=payload=>callbacks[args.handler]({payload});
  if(cmd!=='service')return null;const r=args&&args.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){window.__sent.push(r.message||{});return {replies:[]};}return {};}};})();`;

/* the Alt+T translation page of the real reader with the service's Reader behind it: the prompt box is clicked, the keys are dispatched,
   the form is saved, the box is opened again */
async function typeIntoPromptBox(t,keys,compose=false){
 const {Reader}=require('../services/reader.cjs'),{GameStyleSync}=require('../core/game-style-sync.cjs');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-typing-prompt-'));
 const reader=new Reader({root:folder,folder,emit(){},learning:()=>({status:()=>({})})});
 const bridge=[];let profile;
 const style=new GameStyleSync({config:folder},event=>{profile=event;});
 reader.gal={preferences:{},styleSync:style,save(){},send:m=>bridge.push(m)};
 reader.translator().setKey('https://api.deepseek.com','fixture-key');
 const web=await startWeb();let edge;
 t.after(async()=>{await edge?.stop();web.close();fs.rmSync(folder,{recursive:true,force:true,maxRetries:10,retryDelay:200});});
 edge=await startEdge(path.join(folder,'edge'));
 await edge.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await edge.send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
 const url='http://127.0.0.1:'+web.address().port+'/reader/index.html',box="document.querySelector('.megulit-cn-dialog[open] [name=galTranslationPrompt]')";
 /* what the page sends: its caret (galTyping) always, the rest of the form only when it is saved */
 const flush=async(all=false)=>{for(const m of await edge.evaluate('window.__sent.splice(0)'))if(all||m.type==='galTyping')await reader.message(m);};
 const visible=selector=>edge.evaluate(`new Promise(resolve=>{const check=()=>{const f=document.querySelector(${JSON.stringify(selector)});if(f?.checkVisibility({visibilityProperty:true}))resolve();else requestAnimationFrame(check);};check();})`);
 async function open(){
  bridge.length=0;
  reader.setWorkPrompt('work-a');
  reader.gal.state={bound:true,interfaceMode:'translation',gameProcessId:1,gameStyleKey:'a'.repeat(64)};
  style.configure(reader.gal.preferences,reader.gal.state);style.replay();
  const {replies}=await reader.message({type:'loadGalPreferences'});
  await openAppPage(edge,'reader',url);
  await edge.evaluate(`const b=window.__megulitChinese;for(const {method,args} of ${JSON.stringify(replies)})b[method]?.(...args);
   b.gameStyleStatus(${JSON.stringify(profile)});b.restoreSettings({provider:'deepseek',model:'deepseek-flash'});`);
  await visible('body');
  await edge.evaluate('window.__megulitChinese.openSettings()');
  await edge.evaluate("document.querySelector('.megulit-cn-dialog[open] [data-menu-key=translate]').click()");
  await visible('.megulit-cn-dialog[open]:not([data-surface-pending], .megulit-menu-enter) [name=galTranslationPrompt]');
  await edge.evaluate(box+'.scrollIntoView({block:"center"})');await sleep(300);
  await flush();
  assert.ok(!bridge.some(m=>m.type==='typing'&&m.active),'opening the panel alone never requests the keyboard');
  bridge.length=0;
 }
 await open();
 /* a click in the box, as the click on the reading layer reaches the page */
 const at=await edge.evaluate(`(()=>{const r=${box}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 for(const type of ['mouseMoved','mousePressed','mouseReleased'])await edge.send('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:type==='mouseMoved'?'none':'left',buttons:type==='mousePressed'?1:0,clickCount:type==='mouseMoved'?0:1});
 await sleep(200);await flush();
 const caret=await edge.evaluate('document.activeElement?.name');
 const told=bridge.filter(m=>m.type==='typing').map(m=>m.active);
 const notice="document.querySelector('[data-exclusive-ime]')";
 const exclusive="window.__readerEvent({type:'typingExclusive'})";
 assert.equal(await edge.evaluate('!!'+notice),false,'no IME warning on normal focus');
 if(!compose){
  const shot=async name=>{
   if(!process.env.MEGULIT_SHOTS)return;
   const clip=await edge.evaluate(`(()=>{const r=${box}.getBoundingClientRect();return {x:r.left-10,y:r.top-28,width:r.width+20,height:r.height+124,scale:1}})()`);
   const {data}=await edge.send('Page.captureScreenshot',{format:'png',clip});
   fs.writeFileSync(path.join(process.env.MEGULIT_SHOTS,'ime-'+name+'.png'),Buffer.from(data,'base64'));
  };
  await shot('before');
  for(const [lang,words] of [['en',/^IME input.*fullscreen.*Paste.*windowed mode/],['ja',/^フルスクリーン.*貼り付け.*ウィンドウモードに/],['zh',/^全屏下无法使用输入法，可粘贴，或切换到窗口模式$/]]){
   await edge.evaluate(`document.documentElement.lang='${lang}';${exclusive}`);
   const message=await edge.evaluate(`${notice}?.innerText||''`);
   assert.match(message,words);
   assert.doesNotMatch(message,/exclusive|borderless|排他|ボーダーレス|独占|无边框/i);
   assert.ok(await edge.evaluate(`${box}.nextElementSibling===${notice}&&${notice}.checkVisibility()&&document.activeElement===${box}`));
  }
  await shot('after');
 }
 for(const key of keys)await edge.send('Input.dispatchKeyEvent',key);
 if(compose){
  await edge.evaluate(`window.composition=[];for(const type of ['compositionstart','compositionend'])
   ${box}.addEventListener(type,e=>window.composition.push([type,e.data]))`);
  const preedit=text=>edge.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
  await preedit('ren');
  // VK_PROCESSKEY can still carry the physical Escape code when the IME handles a candidate.
  await edge.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Process',code:'Escape',windowsVirtualKeyCode:229});
  await edge.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Process',code:'Escape',windowsVirtualKeyCode:229});
  assert.equal(await edge.evaluate(`document.activeElement===${box}`),true,'IME Escape must not close Alt+T or blur the prompt');
  assert.equal(await edge.evaluate(`${box}.dispatchEvent(new KeyboardEvent('keydown',{
   code:'KeyH',altKey:true,isComposing:true,bubbles:true,cancelable:true}))`),true,'an IME key must not toggle the cover');
  await preedit('renming');
  assert.equal(await edge.evaluate(box+'.value'),'renming','拼音正在组字');
  assert.deepEqual(await edge.evaluate('window.composition'),[['compositionstart','']]);
  assert.equal(await edge.evaluate('window.__megulitChinese.galPreferences().translationPrompt'),'','unconfirmed pinyin is not a prompt preview');
  await edge.send('Input.insertText',{text:'人名'});
  assert.deepEqual(await edge.evaluate('window.composition'),[['compositionstart',''],['compositionend','人名']]);
  assert.equal(await edge.evaluate('window.__megulitChinese.galPreferences().translationPrompt'),'人名');
 }
 await sleep(300);
 const value=await edge.evaluate(box+'.value');
 await flush();await edge.evaluate("document.querySelector('.megulit-cn-dialog[open] footer button[type=submit]').click()");
 await sleep(200);await flush(true);
 await open();
 const reopened=await edge.evaluate(box+'.value');
 if(compose){
  // Re-converting selected text can temporarily match the saved value. A background
  // draft for the same game must still leave the active composition alone.
  await edge.evaluate(box+'.select()');
  await edge.send('Input.imeSetComposition',{text:'人名',selectionStart:2,selectionEnd:2});
  await edge.evaluate("window.__readerEvent({type:'workTranslationPrompt',key:'work-a',prompt:'自动草稿'})");
  assert.equal(await edge.evaluate(box+'.value'),'人名','a late draft must not replace the active candidate');
  await edge.send('Input.insertText',{text:'中文'});
  assert.equal(await edge.evaluate(box+'.value'),'中文');
  await edge.evaluate(box+'.blur()');await sleep(100);await flush();bridge.length=0;
  // Other editable fields use the same handoff. Read-only fields and transient
  // focus during dialog setup must leave a full-screen game alone.
  await edge.evaluate(`window.other=document.createElement('input');${box}.after(other);
    other.readOnly=true;other.focus();other.blur();other.readOnly=false;other.focus();other.blur()`);
  await sleep(100);await flush();
  assert.equal(bridge.some(m=>m.type==='typing'&&m.active),false);
  await edge.evaluate('other.focus()');await sleep(100);await flush();
  await edge.send('Input.imeSetComposition',{text:'ming',selectionStart:4,selectionEnd:4});
  await edge.send('Input.insertText',{text:'名'});
  assert.equal(await edge.evaluate('other.value'),'名');
  await edge.evaluate('other.blur();other.remove()');await sleep(100);await flush();
  assert.deepEqual(bridge.filter(m=>m.type==='typing').map(m=>m.active),[true,false]);
  bridge.length=0;
 }
 /* a press on the game ends the typing: the box lets go of the caret and the bridge hears it */
 await edge.evaluate(box+'.focus()');await sleep(100);await flush();bridge.length=0;
 if(!compose)await edge.evaluate(exclusive);
 await edge.evaluate("window.__readerEvent({type:'typingEnded'})");await sleep(100);await flush();
 await edge.evaluate(exclusive);
 assert.equal(await edge.evaluate('!!'+notice),false,'a late notification cannot recreate the warning after blur');
 const released={caret:await edge.evaluate('document.activeElement?.name||""'),told:bridge.filter(m=>m.type==='typing').map(m=>m.active)};
 /* review #2146: the caret in the box, then another tab of the panel hides the box without a blur: the page ends the typing itself */
 const click=async()=>{const p=await edge.evaluate(`(()=>{const r=${box}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  for(const type of ['mousePressed','mouseReleased'])await edge.send('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});await sleep(200);await flush();};
 await click();bridge.length=0;
 if(!compose)await edge.evaluate(exclusive);
 await edge.evaluate("document.querySelector('.megulit-cn-dialog[open] [data-menu-key=calibrate]').click()");await sleep(500);await flush();
 assert.equal(await edge.evaluate('!!'+notice),false,'hiding the field removes the warning');
 const hidden={hidden:await edge.evaluate('!'+box+'.checkVisibility()'),told:bridge.filter(m=>m.type==='typing').map(m=>m.active)};
 await edge.evaluate("document.querySelector('.megulit-cn-dialog[open] [data-menu-key=translate]').click()");
 await visible('.megulit-cn-dialog[open] [name=galTranslationPrompt]');await edge.evaluate(box+'.scrollIntoView({block:"center"})');await sleep(300);
 /* review #2146: the caret in the box, then Alt+T closes the panel (the bridge takes Alt+T and the page toggles the menu): what the
    bridge hears from the page and the service on the way */
 const again=await edge.evaluate(`(()=>{const r=${box}.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
 for(const type of ['mousePressed','mouseReleased'])await edge.send('Input.dispatchMouseEvent',{type,x:again.x,y:again.y,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1});
 await sleep(200);await flush();bridge.length=0;
 if(compose){
  await edge.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  assert.equal(await edge.evaluate(box),null,'ordinary Escape closes Alt+T after composition');
 }else await edge.evaluate('window.__megulitChinese.toggleGalMenu()');
 await edge.evaluate("new Promise(resolve=>{const check=()=>document.querySelector('.megulit-cn-dialog[open]')?requestAnimationFrame(check):resolve();check();})");
 await sleep(800);await flush(true);
 const closed={caret:await edge.evaluate('document.activeElement?.name||""'),commands:bridge.filter(m=>m.type==='typing'||m.type==='menu')};
 return {caret,told,value,reopened,request:reader.requestOptions().translationPrompt,released,hidden,closed};
}

function check(result,expected=TYPED){
 assert.equal(result.caret,'galTranslationPrompt','the click puts the caret in the prompt box');
 assert.deepEqual(result.told,[true],'the bridge hears that a field has the caret');
 assert.equal(result.value,expected,'what was typed and edited is in the box');
 assert.equal(result.reopened,expected,'saved, and the box shows it when Alt+T is opened again');
 assert.equal(result.request,expected,'translation requests carry it');
 assert.equal(result.released.caret,'','a press on the game takes the caret out of the box');
 assert.deepEqual(result.released.told,[],'the bridge ended the typing itself: nothing is sent back');
 assert.equal(result.hidden.hidden,true,'another tab of the panel hides the prompt box');
 assert.deepEqual(result.hidden.told,[false],'the hidden box ends the typing: the bridge hears it');
 assert.equal(result.closed.caret,'','Alt+T closing the panel takes the caret out of the box');
 assert(result.closed.commands.some(m=>m.type==='typing'&&m.active===false),'the page tells the bridge the typing ended: '+JSON.stringify(result.closed.commands));
 assert(result.closed.commands.some(m=>m.type==='menu'&&m.open===false),'the bridge hears the menu closed: '+JSON.stringify(result.closed.commands));
}

test('Alt+T Chinese composition commits once and the work prompt survives reopening',{skip:noTools},async t=>{
 check(await typeIntoPromptBox(t,[],true),'人名');
});

test('the keys the bridge types for the page fill the Alt+T prompt box, are saved and come back',{skip:noTools},async t=>{
 const r=relay(t,'events');
 assert.equal(r.status,0,'the hook puts out keys for the page: '+r.out);
 check(await typeIntoPromptBox(t,r.result.typed));
});

test('real key presses over a full-screen game in front never reach the game and are typed into the prompt box',{skip:noTools||(!allowed&&'injects real key presses: only on the CI runner or with MEGULIT_ALLOW_KEY_INJECTION=1')},async t=>{
 const r=relay(t,'inject');
 if(r.status===3){t.skip('inconclusive: '+r.out);return;}
 t.diagnostic(r.out);
 assert.equal(r.result.gameKeys,0,'no key reached the game: '+r.out);
 assert(r.result.typed.length>0,'the keys came out for the page: '+r.out);
 check(await typeIntoPromptBox(t,r.result.typed));
});

/* review #2146: after Alt+T closed the panel with the caret in the prompt box, the game gets its keys again (Enter, Space and arrows push the
   story on). What the bridge heard on the way (from the test above's page) is replayed into the hook: all of it, and the menu's closing alone
   (the bridge's own side, should the page's word never come). */
test('closing the Alt+T panel with the caret in the prompt box gives the keys back to the game',{skip:noTools||(!allowed&&'injects real key presses: only on the CI runner or with MEGULIT_ALLOW_KEY_INJECTION=1')},async t=>{
 const events=relay(t,'events');
 assert.equal(events.status,0,'the hook puts out keys for the page: '+events.out);
 const {closed}=await typeIntoPromptBox(t,events.result.typed);
 for(const commands of [closed.commands,closed.commands.filter(m=>m.type==='menu')]){
  const r=relay(t,'close',JSON.stringify(commands));
  if(r.status===3){t.skip('inconclusive: '+r.out);return;}
  t.diagnostic(r.out);
  assert(r.result.typedBefore>0,'while the panel is open the keys go to the page: '+r.out);
  assert(r.result.gameKeysAfter>0,'after it closed the game gets the keys: '+r.out);
  assert.equal(r.result.typedAfter,0,'and none goes to the page any more: '+r.out);
  assert.equal(r.status,0,r.out);
 }
});
