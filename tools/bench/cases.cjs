// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The benchmark cases of tools/bench/run.cjs. Each case: setup(ctx) -> state, run(state, round) (round 0 is the cold
   first call), teardown(state). setup sets MEGULIT_ROOT before any service module is loaded (each case has its own
   process). needs: 'runtime' (the tokenizer, --runtime) or 'edge' (headless Edge, --edge). */
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const F=require('./fixture.cjs');
const repo=path.resolve(__dirname,'..','..');
const req=rel=>require(path.join(repo,rel));

/* a temp install seeded with a big library; the store is closed again so the case opens it as the service does */
function library(label,options){
 const root=F.makeRoot(label);process.env.MEGULIT_ROOT=root;
 const store=req('services/store.cjs'),db=store.openStore(root);F.seedLibrary(db,{exeRoot:path.join(root,'games'),...options});db.close();
 return {root};
}
function dispatchCase(name,title,request,{rounds=10,seed}={}){
 return {name,title,rounds,
  setup(){const s=library(name,seed);s.dispatch=req('services/bridge.cjs').dispatch;return s;},
  async run(s){const r=await s.dispatch({...request},null);return sizeNote(r);},
  teardown(s){F.removeRoot(s.root);}};
}
const sizeNote=r=>{const n=Array.isArray(r)?r.length:Array.isArray(r?.games)?r.games.length:null;return (n!=null?n+' rows, ':'')+Math.round(JSON.stringify(r??null).length/1024)+' KB';};

/* the tokenizer of an installed MeguLit, linked read-only into a temp root */
function learningRoot(ctx,label){
 const root=F.makeRoot(label);if(!F.linkRuntime(root,ctx.runtime))throw Error('--runtime must be an installed MeguLit runtime folder');
 process.env.MEGULIT_ROOT=root;prebuiltIndex(root);return root;
}
/* a checkout that has the dictionary index (core/jmdict-index.cjs) is measured with it built, as from the second start on
   (MEGULIT_BENCH_NO_INDEX=1 measures the first start): built once per dictionary into the temp folder, linked into each
   case's cache, not timed */
function prebuiltIndex(root){
 const file=path.join(repo,'core','jmdict-index.cjs');if(!fs.existsSync(file)||process.env.MEGULIT_BENCH_NO_INDEX)return;
 const J=require(file),files=J.sourceFiles(path.join(root,'runtime','dictionaries')),name=path.basename(J.cacheFile(J.stampOf(files)));
 const shared=path.join(require('node:os').tmpdir(),'megulit-bench-jmdict-index',name);
 if(!fs.existsSync(shared))J.build(files,shared);
 fs.mkdirSync(path.join(root,'cache'),{recursive:true});fs.linkSync(shared,path.join(root,'cache',name));
}
const LINES=['「それにしても、今日はずいぶんと暑いですね。」','俺は彼女の言葉を聞いて、思わず立ち止まってしまった。','そのうち上の二人が戻ってくるだろう、と私は考えていた。','十分だけ待ってくれないか？　すぐに戻るから。','窓の外では、桜の花びらが静かに舞い落ちていた。','「ねえ、明日の放課後、一緒に図書館へ行かない？」'];

const CASES=[
 {name:'service.start',title:'服务进程冷启动到首页数据返回（2000 部游戏）',rounds:3,
  setup(){const s=library('start');s.extra={};return s;},
  async run(s){
   const t0=performance.now();
   require('../../validation/helpers/test-service-root.cjs').quietAnki(s.root);
   const child=spawn(process.execPath,['--no-warnings',path.join(repo,'services','server.cjs')],{cwd:repo,env:{...process.env,MEGULIT_ROOT:s.root,MEGULIT_RELAY_BASE:'off'},stdio:['pipe','pipe','ignore'],windowsHide:true});
   let buffer='';const waits=new Map();
   child.stdout.on('data',d=>{buffer+=d;let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);try{const m=JSON.parse(line);waits.get(m.id)?.(m);}catch{}}});
   const ask=(id,request)=>new Promise(resolve=>{waits.set(id,resolve);child.stdin.write(JSON.stringify({id,request})+'\n');});
   await ask(1,{action:'preferences'});const ready=performance.now()-t0;
   const home=await ask(2,{action:'home'});const total=performance.now()-t0;
   await ask(3,{action:'__shutdown'});child.kill();
   s.extra.firstReplyMs=Math.round(ready);return 'first reply '+Math.round(ready)+' ms, home ok='+home.ok+' at '+Math.round(total)+' ms';
  },teardown(s){F.removeRoot(s.root);}},
 {name:'store.open',title:'每个请求打开数据库（建表、迁移检查）',rounds:30,
  setup(){const s=library('open');s.store=req('services/store.cjs');return s;},
  run(s){s.store.openStore(s.root).close();},teardown(s){F.removeRoot(s.root);}},
 dispatchCase('page.home','首页 / 游戏库数据（2000 部游戏）',{action:'home'},{rounds:5}),
 dispatchCase('page.history','历史页：阅读记录',{action:'history',includeBooks:true}),
 dispatchCase('page.dialogue','历史页：对话记录',{action:'dialogue',includeBooks:true},{rounds:5}),
 dispatchCase('page.settings','设置页数据',{action:'settings_get'}),
 dispatchCase('page.vocabulary','生词本（5000 词）',{action:'vocabulary'}),
 dispatchCase('page.study','学习页：本作生词',{action:'study_words'},{rounds:5}),
 dispatchCase('page.statistics','学习统计',{action:'statistics'}),
 {name:'reader.word_states',title:'阅读层单词状态批量查询（一句 200 个词形）',rounds:50,
  setup(){const s=library('states');const store=req('services/store.cjs'),db=store.openStore(s.root);s.forms=db.prepare('SELECT spelling FROM vocabulary ORDER BY id DESC LIMIT 200').all().map(r=>r.spelling);db.close();
   const {Reader}=req('services/reader.cjs');s.reader=new Reader({root:s.root,folder:path.join(s.root,'data','config'),libraryOnly:()=>false,emit(){}});return s;},
  async run(s){const r=await s.reader.invoke('word_states',{forms:s.forms});return r.length+' words';},teardown(s){F.removeRoot(s.root);}},
 {name:'library.scan',title:'游戏库扫描（300 个游戏文件夹，不联网）',rounds:3,
  setup(){const s=library('scan',{games:0,sessions:0,events:0,words:10,lookups:0});const games=path.join(s.root,'games');
   for(let i=0;i<300;i++){const dir=path.join(games,'Game'+i);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,'game'+i+'.exe'),'MZ');fs.writeFileSync(path.join(dir,'data.xp3'),'XP3\r\n \n\x1a\x8b\x67\x01');}
   const {Runtime}=req('services/runtime.cjs');s.runtime=new Runtime(s.root,()=>{});s.runtime.library().settings({folders:games,steamPath:'',setupDone:true});return s;},
  async run(s){const r=await s.runtime.call({action:'library_scan'});return (r?.added??'')+' added';},
  async teardown(s){try{await s.runtime.stop();}catch{}F.removeRoot(s.root);}},
 {name:'archive.xp3',title:'封包读取：20000 个文件的 XP3 索引与剧本读取（~60 MB）',rounds:5,
  setup(){const root=F.makeRoot('xp3');process.env.MEGULIT_ROOT=root;const dir=path.join(root,'game');fs.mkdirSync(dir);
   writeXp3(path.join(dir,'data.xp3'),20000);fs.writeFileSync(path.join(dir,'game.exe'),'MZ');return {root,dir,xp3:req('services/original-engines/xp3.cjs'),scenes:req('services/original-engines/scenes.cjs')};},
  run(s){const t=s.xp3.list(path.join(s.dir,'data.xp3'));const lines=s.scenes.read('kirikiri',s.dir).reduce((n,x)=>n+x.lines.length,0);return t.files.length+' files, '+lines+' lines';},
  teardown(s){F.removeRoot(s.root);}},
 {name:'anki.sync',title:'Anki 同步（5000 张已关联卡片，含复习记录）',rounds:5,
  setup(){const s=library('anki',{games:10,sessions:0,events:0,words:5000,lookups:0});const store=req('services/store.cjs');s.db=store.openStore(s.root);
   const {AnkiSync,link}=req('services/anki-sync.cjs');const ids=s.db.prepare('SELECT id,spelling,reading FROM vocabulary').all();
   s.notes=ids.map((w,i)=>{link(s.db,w.id,100000+i);return {noteId:100000+i,word:w.spelling,reading:w.reading,status:i%4,reviews:[1700000000000+i]};});
   s.make=()=>new AnkiSync({db:s.db,config:{},anki:{stats:async()=>s.notes}});return s;},
  async run(s,round){s.notes.forEach((n,i)=>{n.status=(i+round)%4;});const r=await s.make().run();return JSON.stringify(r).slice(0,60);},
  teardown(s){s.db.close();F.removeRoot(s.root);}},
 /* --- the tokenizer (needs --runtime) --- */
 {name:'learn.first-line',needs:'runtime',title:'阅读层第一句：分词+注音+词典（含词典加载）；之后每句新台词',rounds:12,
  setup(ctx){const root=learningRoot(ctx,'learn');const {LocalLearning}=req('core/learning-native.cjs');const L=new LocalLearning(root,()=>{});return {root,L,extra:{}};},
  async run(s,round){const line=LINES[round%LINES.length]+(round>=LINES.length?'　'+round:'');const t=await s.L.tokenize(line,{names:true});if(!round)s.extra.heapMB=Math.round(process.memoryUsage().heapUsed/1e6);return t.length+' tokens';},
  async teardown(s){s.L.stop();await new Promise(r=>setTimeout(r,300));F.removeRoot(s.root);}},
 {name:'learn.lookup',needs:'runtime',title:'点读：点一个词到释义（词典已加载）',rounds:20,
  async setup(ctx){const root=learningRoot(ctx,'lookup');const {LocalLearning}=req('core/learning-native.cjs');const L=new LocalLearning(root,()=>{});await L.tokenize(LINES[0]);return {root,L};},
  async run(s,round){const line=LINES[round%LINES.length];const r=await s.L.request('lookup_at_position',{text:line,position:3+round%5},'zh',{names:true});return (r?.entries?.length??0)+' entries';},
  async teardown(s){s.L.stop();await new Promise(r=>setTimeout(r,300));F.removeRoot(s.root);}},
 {name:'learn.dictionary',needs:'runtime',title:'词典页本地查词（服务端 dictionary 请求，冷启动含词典加载）',rounds:20,
  setup(ctx){const root=learningRoot(ctx,'dict');const store=req('services/store.cjs');store.openStore(root).close();const {Runtime}=req('services/runtime.cjs');return {root,runtime:new Runtime(root,()=>{}),dispatch:req('services/bridge.cjs').dispatch};},
  async run(s,round){const q=['言葉','気持ち','約束','世界','時間','学校','先生','友達'][round%8];const r=await s.dispatch({action:'dictionary',query:q},s.runtime);return r.length+' entries';},
  async teardown(s){try{await s.runtime.stop();}catch{}await new Promise(r=>setTimeout(r,300));F.removeRoot(s.root);}},
 {name:'novel.annotate',needs:'runtime',title:'小说阅读器：2 万字章节分页注音（无缓存）',rounds:3,
  async setup(ctx){const root=learningRoot(ctx,'novel');const {LocalLearning}=req('core/learning-native.cjs');const L=new LocalLearning(root,()=>{});await L.tokenize(LINES[0]);
   const store=req('services/store.cjs');const db=store.openStore(root);const r=F.rng(7);const paragraphs=[];let n=0;while(n<20000){const p=Array.from({length:3},()=>LINES[Math.floor(r()*LINES.length)]).join('')+F.line(r,20);paragraphs.push(p);n+=p.length;}
   const dir=path.join(root,'data','novel-cache','bench');fs.mkdirSync(dir,{recursive:true});s_write(dir,paragraphs);
   return {root,L,db,dir,paragraphs,annotate:req('services/novel/annotate.cjs'),extra:{chars:n,paragraphs:paragraphs.length}};},
  async run(s,round){/* a fresh chapter each round: the ruby cache and the tokenizer cache never answer */
   s_write(s.dir,s.paragraphs.map(p=>p+'　'.repeat(round)));try{fs.rmSync(path.join(s.dir,'0.ruby.json'));}catch{}s.L.cache.clear();
   const r=await s.annotate.chapter(s.root,{learning:()=>s.L},'bench',0,s.db);return r.paragraphs.length+' paragraphs';},
  async teardown(s){s.db.close();s.L.stop();await new Promise(r=>setTimeout(r,300));F.removeRoot(s.root);}},
];
function s_write(dir,paragraphs){fs.writeFileSync(path.join(dir,'0.json'),JSON.stringify({idx:0,title:'第一章',paragraphs}));}

/* a plain XP3 (header, uncompressed index) of n KAG scripts, about 3 KB each */
function writeXp3(file,n){
 const u64=v=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(v));return b;},u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v);return b;},u16=v=>{const b=Buffer.alloc(2);b.writeUInt16LE(v);return b;};
 const chunk=(tag,body)=>Buffer.concat([Buffer.from(tag,'latin1'),u64(body.length),body]);
 const MAGIC=req('services/original-engines/xp3.cjs').MAGIC;const r=F.rng(3);
 const out=fs.openSync(file,'w');const index=[];let at=MAGIC.length+8;
 fs.writeSync(out,Buffer.concat([MAGIC,u64(0)]));
 for(let i=0;i<n;i++){const name='scenario/s'+i+'.ks';const body=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('*start\r\n'+Array.from({length:40},()=>F.line(r,20)+'[p]\r\n').join('')+'@s\r\n','utf16le')]);
  fs.writeSync(out,body);const nm=Buffer.from(name,'utf16le');
  index.push(chunk('File',Buffer.concat([chunk('info',Buffer.concat([u32(0),u64(body.length),u64(body.length),u16(name.length),nm])),chunk('segm',Buffer.concat([u32(0),u64(at),u64(body.length),u64(body.length)])),chunk('adlr',u32(0))])));at+=body.length;}
 const idx=Buffer.concat(index);fs.writeSync(out,Buffer.concat([Buffer.from([0]),u64(idx.length),idx]));
 fs.writeSync(out,u64(at),0,8,MAGIC.length);fs.closeSync(out);
}

module.exports=CASES;
