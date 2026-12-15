// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const O=require('../core/owner-tests.cjs'),P=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),D=require('../core/danganronpa-pc-source.cjs'),{HookNative}=require('../core/hook-native.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const message=text=>({type:'hookSource',text,sourceName:D.NAME,sourceCode:'HWN0@50C00:DR1_us.exe',hookActive:true});
async function fixture(t,{grant=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-native-owner-')),root=path.join(dir,'app'),game=path.join(dir,'game');for(const d of ['data/config','cache','logs','native','runtime/hook'])fs.mkdirSync(path.join(root,d),{recursive:true});fs.mkdirSync(game);
 const exe=path.join(game,'DR1_us.exe'),resource=path.join(game,'neutral.wad');fs.writeFileSync(exe,'non-executable controlled identity');fs.writeFileSync(resource,'synthetic resource fingerprint, not a WAD parser fixture');
 const entry={id:'neutral-dr1-unit',engine:'spikechunsoft',exe,sha256:hash(fs.readFileSync(exe)),files:[{path:'neutral.wad',bytes:fs.statSync(resource).size,sha256:hash(fs.readFileSync(resource))}],draw:{spikechunsoftInput:true},capabilities:['diagnostic-input']};
 const write=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v));write('data/config/library.json',{runtimeSampleShare:false,autoProfileShare:false,sharedAdaptation:false});write('data/config/online.json',{relayUrl:''});write('data/config/owner-tests.json',{schema:'megulit.owner-tests',version:1,root,entries:[entry]});
 const saved={};for(const [k,v]of Object.entries({MEGULIT_ROOT:root,MEGULIT_SIDE_BY_SIDE:'1',MEGULIT_OWNER_TESTS:'1',MEGULIT_RELAY_BASE:'off'})){saved[k]=process.env[k];process.env[k]=v;}
 const token=await O.resolve(root,{exe,engine:entry.engine});assert.ok(token);const events=[],controls=[],children=[];
 const spawn=()=>{const child=new EventEmitter();child.stdout=new PassThrough();child.exitCode=null;child.signalCode=null;child.stdin=Object.assign(new EventEmitter(),{writable:true,write(){},end(){setTimeout(()=>{child.exitCode=0;child.emit('exit',0,null);child.emit('close',0,null);},20);}});child.kill=()=>{throw Error('fixture must stop cooperatively')};children.push(child);return child;};
 const h=new HookNative({native:path.join(root,'native'),hook:path.join(root,'runtime/hook'),logs:path.join(root,'logs')},m=>events.push(m),spawn);clearInterval(h.timer);h.trace=()=>{};h.profile=P.profileFor({exe,engine:entry.engine});h.profileInput={exe,engine:entry.engine};h.target={pid:process.pid,hwnd:'1',name:'DR1_us',started:'638000000000000000'};h.wanted=true;h.preferences={hookProfile:'custom'};h.windowState={bound:true,coverEnabled:true};
 h.ensureEngineDraw=()=>{if(!h.engineDraw)h.engineDraw={cfg:ED.settings(h.profile),entries:[],transport:{flush:(cfg)=>controls.push(cfg)},setProfile(p){this.cfg=ED.settings(p);},stop(){}};h.engineDraw.setProfile(h.profile);return h.engineDraw;};
 if(grant)h.setOwnerTestGrant(token);
 fs.writeFileSync(path.join(root,'native/HookBridge.exe'),'not executed');for(const f of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(root,'runtime/hook',f),'not loaded');
 // Dependency acquisition is outside this transport test and must never start a download
 const fetch=HookNative.fetchRuntimeDump;HookNative.fetchRuntimeDump=()=>{};try{h.start(h.target);}finally{HookNative.fetchRuntimeDump=fetch;}
 t.after(async()=>{await h.stop();O.revoke(token);for(const [k,v]of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}assert.match(path.basename(dir),/^megulit-native-owner-/);fs.rmSync(dir,{recursive:true,force:true});});
 const send=m=>children.at(-1).stdout.write(JSON.stringify(m)+'\n');return{h,root,exe,resource,entry,token,events,controls,children,send};
}
test('actual private owner plus actual HookNative stream routes ADV source with explicit control and no role/embed',async t=>{const f=await fixture(t);assert.equal(f.h.profile.draw.spikechunsoftInput,true);assert.equal(f.h.profile.draw.roles,false);assert.equal(f.h.profile.draw.embed,undefined);assert.ok(f.controls.some(c=>c.spikechunsoftInput===true));f.send(message('これは最初の合成本文です。'));assert.equal(f.h.state.hookSource,'これは最初の合成本文です。');assert.equal(f.h.state.hookSourceOrigin,D.ORIGIN);});
test('default off and JSON token clone cannot activate real source handler',async t=>{const f=await fixture(t,{grant:false});assert.equal(f.h.profile.draw.spikechunsoftInput,false);assert.equal(f.h.setOwnerTestGrant(JSON.parse(JSON.stringify(f.token))),false);f.send(message('無許可の合成本文です。'));assert.equal(f.h.state.receivedText,false);});
test('raw profile input flag cannot write an enabled native control without opaque authority',async t=>{const f=await fixture(t,{grant:false}),Transport=ED.KrkrTransport,writes=[];f.h.profile=P.apply(f.h.profile,{draw:{spikechunsoftInput:true}},'synthetic-untrusted');ED.KrkrTransport=class{write(c){writes.push(c);}stop(){writes.push({stopped:true});}};try{const draw=HookNative.prototype.ensureEngineDraw.call(f.h,f.h.target.pid);assert.notEqual(draw.cfg.spikechunsoftInput,true);assert.ok(writes.every(c=>c.spikechunsoftInput!==true));f.h.ownerTestGrant={...f.token};draw.setProfile(f.h.engineDrawProfile());assert.notEqual(draw.cfg.spikechunsoftInput,true);}finally{f.h.ownerTestGrant=null;ED.KrkrTransport=Transport;}});
test('native callback cannot reuse history, wrong names or forged public origin',async t=>{const f=await fixture(t);for(const m of [{...message('過去の合成本文です。'),origin:'history'},{...message('違う合成本文です。'),sourceName:'DanganronpaPcOther'},{...message('偽の合成本文です。'),sourceName:'ordinary',origin:D.ORIGIN}])f.send(m);assert.equal(f.h.state.receivedText,false);});
test('real final boundaries reject lost authority and old serial',async t=>{const f=await fixture(t);let held;const source=f.h.source;f.h.source=m=>held=m;f.send(message('保留された合成本文です。'));f.h.source=source;assert.ok(held);f.h.emitSource(held.text,D.ORIGIN);assert.equal(f.h.state.receivedText,false);f.h.serial++;f.h.deliverSource(held.text,D.ORIGIN,'',0,held);source.call(f.h,held,'DR1_us');assert.equal(f.h.state.receivedText,false);});
test('a delayed PC line cannot win while the newer PC line is still waiting in the same session',async t=>{
 const {h,send}=await fixture(t),pending=[],source=h.source;
 h.source=m=>pending.push(m);
 send(message('一つ前の台詞です。'));
 send(message('いまの台詞です。'));
 send({...message('過去の台詞です。'),origin:'history'});
 h.source=source;
 const [old,current]=pending;
 assert.equal(pending.length,2);
 h.source(old,'DR1_us');
 assert.equal(h.state.receivedText,false);
 h.deliverSource(old.text,old.origin,'',0,old);
 assert.equal(h.state.receivedText,false);
 h.source(current,'DR1_us');
 assert.equal(h.state.hookSource,current.text);
 const sequence=h.state.hookSequence;
 h.emitSource(old.text,old.origin,'',0,old);
 assert.equal(h.state.hookSource,current.text);
 assert.equal(h.state.hookSequence,sequence);
});
test('a held PC line cannot replace a later ordinary line or refill a cleared page',async t=>{
 const {h,send}=await fixture(t);
 h.semanticPending=true;
 send(message('遅れて届いた台詞です。'));
 const held=h.semanticHeld;
 h.semanticPending=false;h.semanticHeld=null;
 assert.ok(held);
 const next='別の流れから来た新しい台詞です。';
 h.source({type:'hookSource',sourceName:'WideCharToMultiByte',text:next,hookActive:true},'DR1_us');
 assert.equal(h.state.hookSource,next);
 const sequence=h.state.hookSequence;
 h.emitSource(...held);
 assert.equal(h.state.hookSource,next);
 assert.equal(h.state.hookSequence,sequence);
 send(message('画面から消える台詞です。'));
 assert.equal(h.state.hookSource,'画面から消える台詞です。');
 h.semanticPending=true;
 send(message('画面が消える前に受けた台詞です。'));
 const beforeClear=h.semanticHeld;
 h.semanticPending=false;h.semanticHeld=null;
 assert.ok(beforeClear);
 assert.equal(D.clear(h),true);
 h.emitSource(...beforeClear);
 assert.equal(h.state.hookSource,'');
 send(message('次の台詞です。'));
 assert.equal(h.state.hookSource,'次の台詞です。');
});
test('queued source is refused after wanted false, stop pending and stop error',async t=>{const f=await fixture(t);let held;const source=f.h.source;f.h.source=m=>held=m;f.send(message('遅延した合成本文です。'));f.h.source=source;for(const key of ['wanted','stopPending','stopError']){const old=f.h[key];f.h[key]=key==='wanted'?false:Error('controlled');source.call(f.h,held,'DR1_us');f.h.deliverSource(held.text,D.ORIGIN,'',0,held);f.h.emitSource(held.text,D.ORIGIN,'',0,held);assert.equal(f.h.state.receivedText,false,key);f.h[key]=old;}});
test('explicit revoke clears only Dangan current source and blocks late callbacks',async t=>{const f=await fixture(t);f.send(message('撤回される合成本文です。'));const seq=f.h.state.hookSequence;O.revoke(f.token);assert.equal(f.h.state.hookSource,'');assert.equal(f.h.state.hookSequence,seq+1);f.send(message('撤回後の合成本文です。'));assert.equal(f.h.state.hookSource,'');});
test('direct grant removal clears this source without deleting an unrelated source',async t=>{const f=await fixture(t);f.send(message('直接解除する合成本文です。'));f.h.setOwnerTestGrant(null);assert.equal(f.h.state.hookSource,'');f.h.notify({hookSource:'unrelated current source',hookSourceOrigin:'live'});assert.equal(D.clear(f.h),false);assert.equal(f.h.state.hookSource,'unrelated current source');});
test('same PID with changed birth revokes the real opaque authority',async t=>{const f=await fixture(t);f.h.target={...f.h.target,started:'638000000000000001'};f.send(message('別世代の合成本文です。'));assert.equal(f.h.state.receivedText,false);assert.equal(O.allowed(f.token,{exe:f.exe,engine:'spikechunsoft',capability:'diagnostic-input'}),false);});
test('actual stop(false) synchronously refuses late source and still waits owned exit',async t=>{const f=await fixture(t);f.send(message('停止前の合成本文です。'));const child=f.children[0];let settled=false;const stopping=f.h.stop(false).then(()=>settled=true);f.send(message('停止後の合成本文です。'));assert.equal(settled,false);assert.equal(child.exitCode,null);assert.notEqual(f.h.state.hookSource,'停止後の合成本文です。');await stopping;assert.equal(child.exitCode,0);assert.equal(settled,true);});
test('clear notification failure cannot prevent revoke control or owned stop',async t=>{const f=await fixture(t);f.send(message('通知障害前の合成本文です。'));const emit=f.h.emit;let failed=false;f.h.emit=m=>{if(!failed&&m.hookSourceOrigin==='danganronpa-revoked'){failed=true;throw Error('controlled one-shot subscriber failure');}emit(m);};const stop=f.h.stop(false);assert.equal(failed,true);assert.equal(O.allowed(f.token,{exe:f.exe,engine:'spikechunsoft',capability:'diagnostic-input'}),false);await stop;assert.equal(f.children[0].exitCode,0);assert.equal(f.h.state.receivedText,false);});
test('actual bridge error changes source generation and cannot replay an old callback',async t=>{const f=await fixture(t);let held;const source=f.h.source;f.h.source=m=>held=m;f.send(message('エラー前の合成本文です。'));f.h.source=source;f.children[0].emit('error',Error('controlled transport failure'));source.call(f.h,held,'DR1_us');f.h.emitSource(held.text,D.ORIGIN,'',0,held);assert.equal(f.h.state.receivedText,false);});
test('NVL source cannot fall into a queue that loses its private authority',async t=>{const f=await fixture(t);f.h.pageNvl=()=>true;f.send(message('未対応ページの合成本文です。'));assert.equal(f.h.state.receivedText,false);assert.equal(f.h.pageState,undefined);});
test('private launcher strips inherited native grants and enables IGA only from local catalog',()=>{const L=require('../tools/owner-tests-launch.cjs'),N=require('../tools/owner-native-env.cjs');const env=L.environment(os.tmpdir(),{MEGULIT_IGA_TEXT:'1',MEGULIT_MUSICA_BASIC:'forged',MEGULIT_MUSICA_EXE:'forged'});assert.equal(env.MEGULIT_IGA_TEXT,undefined);assert.equal(env.MEGULIT_MUSICA_BASIC,undefined);assert.deepEqual(N.environment([]),{});assert.deepEqual(N.environment([{engine:'iga'}]),{MEGULIT_IGA_TEXT:'1'});assert.deepEqual(N.environment([{engine:'musica',exeSHA256:'0'.repeat(64),files:[]}]),{});});
test('actual private launcher derives IGA env from validated manifest and never from inherited flags',async t=>{const f=await fixture(t,{grant:false}),L=require('../tools/owner-tests-launch.cjs');const manifest=path.join(f.root,'data/config/owner-tests.json');fs.writeFileSync(manifest,JSON.stringify({schema:'megulit.owner-tests',version:1,root:f.root,entries:[{...f.entry,engine:'iga',draw:{}}]}));fs.writeFileSync(path.join(f.root,'MeguLit.exe'),'synthetic app, not executed');let options;await L.launch(f.root,{spawnProcess(_file,_args,o){options=o;const child=Object.assign(new EventEmitter(),{pid:17,unref(){}});queueMicrotask(()=>child.emit('spawn'));return child;}});assert.equal(options.env.MEGULIT_IGA_TEXT,'1');assert.equal(options.env.MEGULIT_OWNER_TESTS,'1');assert.equal(options.env.MEGULIT_SIDE_BY_SIDE,'1');assert.equal(options.env.MEGULIT_MUSICA_BASIC,undefined);assert.equal(options.env.MEGULIT_RELAY_BASE,'off');});
