// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-19 (owner: 一打开 MeguLit 风扇就开始疯狂转) a home window hidden in the tray (or behind a game) kept a page that WebView2
   still reports visible and focused, so its decorations (the glow, the library drift) went on drawing for nobody. The window tells
   the page when it is shown or hidden (desktop/src/window_policy.rs, home-visibility); the page's gate (web/idle-gate.js) then puts
   the decorations to sleep, and wakes them when the window is shown again. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');

function page(){const doc=Object.assign(new EventTarget(),{hidden:false,hasFocus:()=>true,documentElement:{dataset:{}}});return {doc,win:new EventTarget()};}
function host(label,{visible=true}={}){
 const calls=[],callbacks=new Map();let serial=0,answer;
 const tauri={metadata:{currentWindow:{label}},transformCallback:fn=>{callbacks.set(++serial,fn);return serial;},
  invoke:(cmd,args)=>{calls.push({cmd,args});if(cmd==='plugin:window|is_visible')return new Promise(resolve=>{answer=()=>resolve(visible);});return Promise.resolve(0);}};
 const send=payload=>{const listen=calls.find(c=>c.cmd==='plugin:event|listen');callbacks.get(listen.args.handler)({event:'home-visibility',payload});};
 return {tauri,calls,send,answer:()=>{answer?.();return new Promise(r=>setImmediate(r));}};
}

test('home window hidden to the tray: the decorations sleep although the page still reads visible and focused; shown again, they wake',async()=>{
 const {createUiGate,createUiFrames,followHostVisibility}=await import('../web/idle-gate.js');
 const {doc,win}=page(),gate=createUiGate({document:doc,window:win});
 const native=new Map();let serial=0,painted=0;
 const frames=createUiFrames(gate,{request:fn=>{native.set(++serial,fn);return serial;},cancel:id=>native.delete(id)});
 const paint=()=>{painted++;frames.request(paint);};frames.request(paint);
 const h=host('main');
 assert.equal(followHostVisibility(gate,h.tauri),true);
 assert.deepEqual(h.calls.find(c=>c.cmd==='plugin:event|listen').args.event,'home-visibility');
 await h.answer();
 assert.equal(gate.state,'active');assert.equal(native.size,1,'a visible window keeps its decorations');
 h.send(false);
 assert.equal(gate.state,'idle','hidden window: decorations sleep');assert.equal(doc.documentElement.dataset.ui,'idle');
 assert.equal(native.size,0,'no frame is asked for while the window is hidden');
 h.send(true);
 assert.equal(gate.state,'active');assert.equal(native.size,1,'shown again: the decorations resume');
 [...native.values()][0](16);assert.equal(painted,1);
 frames.stop();gate.stop();
});

test('home window that starts hidden (tray, startup island) sleeps from the start; a show heard before the answer wins',async()=>{
 const {createUiGate,followHostVisibility}=await import('../web/idle-gate.js');
 {const {doc,win}=page(),gate=createUiGate({document:doc,window:win}),h=host('main',{visible:false});
  followHostVisibility(gate,h.tauri);await h.answer();assert.equal(gate.state,'idle');gate.stop();}
 {const {doc,win}=page(),gate=createUiGate({document:doc,window:win}),h=host('main',{visible:false});
  followHostVisibility(gate,h.tauri);h.send(true);await h.answer();assert.equal(gate.state,'active','the later show stands');gate.stop();}
});

test('on a Mac the window starts hidden and nothing ever says it was shown: dialogs must still be drawn',async()=>{
 const {createUiGate,createUiFrames,followHostVisibility}=await import('../web/idle-gate.js');
 const {doc,win}=page(),gate=createUiGate({document:doc,window:win}),h=host('main',{visible:false});
 const frames=createUiFrames(gate,{request:fn=>{fn(16);return 1;},cancel(){}});
 followHostVisibility(gate,h.tauri,true);await h.answer();
 let drawn=false;frames.request(()=>{drawn=true;});
 assert.equal(drawn,true,'the close dialog fades in on this frame');
 assert.notEqual(doc.documentElement.dataset.ui,'idle','web/app.css pauses every fade-in while idle');
 doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(gate.state,'hidden','WKWebView reports a hidden window itself');
 doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(gate.state,'active');
 frames.stop();gate.stop();
});

test('other windows (the reader) do not follow the home window',async()=>{
 const {createUiGate,followHostVisibility}=await import('../web/idle-gate.js');
 const {doc,win}=page(),gate=createUiGate({document:doc,window:win}),h=host('reader');
 assert.equal(followHostVisibility(gate,h.tauri),false);assert.equal(h.calls.length,0);assert.equal(gate.state,'active');gate.stop();
 assert.equal(followHostVisibility(gate,undefined),false,'a plain browser page (tests, previews) has no host');
});

test('the host reports every show and hide of the home window, from the window procedure',()=>{
 const policy=fs.readFileSync(path.join(root,'desktop/src/window_policy.rs'),'utf8'),main=fs.readFileSync(path.join(root,'desktop/src/main.rs'),'utf8');
 assert.match(policy,/HOME_VISIBILITY_EVENT:&str="home-visibility"/);
 assert.match(policy,/WM_WINDOWPOSCHANGED/);assert.match(policy,/SWP_SHOWWINDOW/);assert.match(policy,/SWP_HIDEWINDOW/);
 assert.match(main,/window_policy::follow_home_visibility\(&home\)/);
});
