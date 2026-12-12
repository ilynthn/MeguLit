// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 the reading layer's level-up note (web/reader/modules/xp-note.js, services/reader.cjs xpCheck). Game first:
   the note takes no click (a pass region and pointer-events:none), takes no focus, sits in a corner, fades after about
   3 s, shows one at a time, and 设置 → reader|xp_level_note turns it off. */
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

/* just enough DOM for the module: elements with attributes, children and text */
function fakeWindow(lang='zh'){
 const timers=[];let frames=[];
 const el=tag=>({tagName:tag.toUpperCase(),attrs:{},children:[],textContent:'',className:'',id:'',parent:null,
  setAttribute(k,v){this.attrs[k]=String(v);},removeAttribute(k){delete this.attrs[k];},hasAttribute(k){return k in this.attrs;},
  appendChild(c){c.parent=this;this.children.push(c);return c;},remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null;}}});
 const head=el('head'),body=el('body');
 const all=()=>{const out=[];const walk=n=>{for(const c of n.children){out.push(c);walk(c);}};walk(head);walk(body);return out;};
 const document={head,body,documentElement:body,createElement:el,getElementById:id=>all().find(n=>n.id===id)||null};
 const win={document,__megulitChinese:{},__megulitI18n:{get:()=>lang},refreshed:0,
  __megulitHitRegionsRefresh(){this.refreshed++;},
  setTimeout(fn,ms){timers.push({fn,ms});return timers.length;},clearTimeout(){},requestAnimationFrame(fn){frames.push(fn);}};
 const flushFrames=()=>{const f=frames;frames=[];f.forEach(fn=>fn());};
 const runTimers=()=>{while(timers.length){const t=timers.shift();t.fn();}},step=()=>timers.shift().fn();
 const notes=()=>body.children.filter(n=>n.className==='megulit-xp-note');
 return {win,head,timers,flushFrames,runTimers,step,notes};
}

test('the note: a corner, no pointer, no focus, about 3 s, one at a time, in the reader\'s language',()=>{
 const mod=require('../web/reader/modules/xp-note.js');
 const f=fakeWindow('ja');mod.install(f.win);
 assert.equal(typeof f.win.__megulitChinese.xpMoment,'function');
 f.win.__megulitChinese.xpMoment({level:9});
 const [note]=f.notes();assert.ok(note);
 assert.equal(note.attrs['aria-hidden'],'true');assert.equal('tabindex' in note.attrs,false,'never focusable');
 assert.deepEqual(note.children.map(c=>c.textContent),['レベルアップ','Lv.9']);
 assert.ok(f.win.refreshed>0,'the paint region is refreshed when it shows');
 f.flushFrames();assert.ok('data-on' in note.attrs,'fades in once');
 assert.equal(f.timers[0].ms,mod.SHOW_MS);assert.ok(mod.SHOW_MS>=2500&&mod.SHOW_MS<=3500);
 /* a second level-up while one shows waits for it: no stacking, no redraw of the shown one */
 f.win.__megulitChinese.xpMoment({level:20,classUp:true});assert.equal(f.notes().length,1);
 f.step();assert.ok(!('data-on' in note.attrs),'fading out');f.step();f.flushFrames();
 const [next]=f.notes();assert.ok(next&&next!==note);assert.equal(next.children[0].textContent,'転職できます');
 f.runTimers();assert.equal(f.notes().length,0,'gone after the fade');
 for(const lang of ['zh','en','ja']){const t=mod.text({level:5,classUp:true},lang);assert.ok(t.title&&t.sub&&t.line==='Lv.5',lang);}
 /* the style: top right, no pointer events, a short fade, still for reduced motion */
 const css=f.head.children.find(n=>n.id==='megulit-xp-note-style').textContent;
 assert.match(css,/\.megulit-xp-note\{position:fixed;top:14px;right:16px;[^}]*pointer-events:none/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});

test('the note is painted but never takes a click from the game, and loads with the reading layer',()=>{
 const inter=read('web/reader/modules/interaction.js');
 assert.match(inter,/#megulit-page-ahead>i,\.megulit-xp-note'\)\)\{[^]*?pass:true\}\);\}/,'a pass region: painted, the click goes to the game');
 assert.doesNotMatch(inter.match(/const WHEEL_BOXES='[^']*'/)[0],/xp-note/);
 assert.ok(JSON.parse(read('web/reader/modules.json')).includes('xp-note'));
 assert.match(read('web/reader/module-list.js'),/"xp-note"/);
});

function readerFor(t,prefs){
 const {openStore}=require('../services/store.cjs'),root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-xp-note-'));
 const folder=path.join(root,'cfg');fs.mkdirSync(folder,{recursive:true});
 if(prefs)fs.writeFileSync(path.join(folder,'native-preferences.json'),JSON.stringify(prefs));
 const db=openStore(root);db.prepare("INSERT INTO games(id,title) VALUES('g1','千恋＊万花')").run();db.close();
 /* the level check starts the first experience settle in a worker (services/xp.cjs): it has the file open until done */
 t.after(async()=>{const keep=setInterval(()=>{},50);try{await require('../services/xp.cjs').backfillRunning();}finally{clearInterval(keep);}fs.rmSync(root,{recursive:true,force:true});});
 const {Reader}=require('../services/reader.cjs'),events=[];
 const r=Object.assign(Object.create(Reader.prototype),{root,folder,closed:false,runtime:{libraryOnly:()=>false},emit:(type,e)=>events.push({type,e})});
 const read=(seconds,characters,at)=>{const db=openStore(root);try{db.prepare('INSERT INTO reading_sessions(game_id,started_at,ended_at,active_seconds,characters,sentences,xp_seconds) VALUES(?,?,?,?,?,1,?)').run('g1',at,at+seconds,seconds,characters,seconds);}finally{db.close();}};
 return {r,events,read};
}
const tick=()=>new Promise(res=>setImmediate(()=>setImmediate(res)));

test('the service shows the note only when the level rises, at most once a minute, and not when turned off',async t=>{
 const now=Date.now(),at=Math.floor(now/1000)-3600;
 {const {r,events,read}=readerFor(t);
  r.xpCheck(now);await tick();assert.equal(events.length,0,'the first check only takes the baseline');
  read(600,6000,at);r.xpCheck(now+1000);await tick();assert.equal(events.length,0,'throttled: once a minute');
  r.xpCheck(now+61000);await tick();
  const calls=events.filter(x=>x.type==='reader-event'&&x.e.method==='xpMoment');
  assert.equal(calls.length,1);assert.ok(calls[0].e.args[0].level>1);assert.equal(calls[0].e.type,'call');
  r.xpCheck(now+122000);await tick();assert.equal(events.length,1,'no rise, no note');}
 {const {r,events,read}=readerFor(t,{xp_level_note:false});
  r.xpCheck(now);await tick();read(600,6000,at);r.xpCheck(now+61000);await tick();
  assert.equal(events.length,0,'设置 turned it off');}
 assert.equal(require('../services/native-defaults.cjs').xp_level_note,true);
});
