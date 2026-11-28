// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the game profile (core/game-memory.cjs, core/game-memory-build.cjs, services/game-memory-job.cjs): what is learned from
   a game's own script with no network and no model, how it is stored, and that the user's edits survive every rebuild. Synthetic
   scripts only (no game text); everything in a temporary MEGULIT_ROOT. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-game-memory-'));
process.env.MEGULIT_ROOT=path.join(tmp,'root');process.env.MEGULIT_WORK=path.join(tmp,'work');
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
const memory=require('../core/game-memory.cjs'),{build}=require('../core/game-memory-build.cjs');

/* a small script with speakers: 寧々 says 私 and ends with なのです, 柊史 says 俺 and calls her 綾地さん, 七緒 is not on VNDB */
function script(){
 const lines=[],who=[],ruby=[];const say=(w,t,r=null)=>{lines.push(t);who.push(w);ruby.push(r);};
 say('','放課後のオカルト研究部。');
 for(let i=0;i<8;i++){
  say('寧々','私はそう思うのです。'+i+'回目なのです。');
  say('柊史','俺は綾地さんに聞きたい'+i+'。');
  say('寧々','保科君、それは心の欠片の話なのです。',[['心の欠片','こころのかけら']]);
  say('七緒','オカルトなんてないよ'+i+'。');
 }
 say('寧々','私立の学校では私服なのです。');/* 私立 and 私服 are not her first person */
 say('？？？','……誰？');
 say('柊史','綾地さんと俺と、オカルト。',[['綾地','あやち'],['寧々','ねね']]);
 return {lines,who,ruby,sizes:[1,lines.length-1]};
}
const vndb=[{id:'c1',name:'Nene Ayachi',original:'綾地 寧々',aliases:['ネネ'],sex:['f','f']},{id:'c2',name:'Shuuji Hoshina',original:'保科 柊史',sex:['m','m']},{id:'c3',name:'Nobody',original:'出てこない 人'}];

test('the script teaches the profile: names, readings, first person, sentence endings, how one addresses another, terms',()=>{
 const p=build({...script(),vndbCharacters:vndb,title:{ja:'サノバウィッチ'},vndb:'v16044'});
 const by=Object.fromEntries(p.characters.map(c=>[c.name,c]));
 const nene=by['綾地寧々'],shuuji=by['保科柊史'];
 assert.ok(nene&&shuuji,'VNDB characters matched to the script speakers: '+Object.keys(by).join(','));
 assert.equal(nene.id,'vndb:c1');assert.equal(nene.gender,'f');assert.equal(nene.lines,17);
 assert.equal(nene.reading,'あやち ねね','reading from the script ruby of each part');
 assert.deepEqual(nene.firstPerson,['私'],'私立 / 私服 are not counted');
 assert.ok(nene.tics.some(t=>/のです$/.test(t)),'her ending: '+nene.tics.join(','));assert.ok(!nene.tics.includes('～です'),'not the bare です the longer ending covers');
 assert.deepEqual(shuuji.firstPerson,['俺']);
 assert.equal(shuuji.calls['綾地寧々'],'綾地さん');assert.equal(nene.calls['保科柊史'],'保科君');
 assert.deepEqual(nene.firstSeen,{scene:1,line:1},'first line is in the second scene');
 assert.ok(by['七緒']&&by['七緒'].id==='name:七緒','a speaker VNDB does not list is kept under the script name');
 assert.ok(!by['出てこない人'],'a VNDB character the script never mentions is left out');
 assert.ok(!p.characters.some(c=>/？/.test(c.name)),'an unknown speaker (？？？) is not a character');
 const terms=Object.fromEntries(p.terms.map(t=>[t.ja,t]));
 assert.equal(terms['心の欠片']?.reading,'こころのかけら');assert.ok(terms['オカルト'],'a repeated katakana word');
 assert.ok(!terms['ネネ']&&!terms['綾地'],'names are characters, not terms');
 assert.deepEqual(build({...script(),vndbCharacters:vndb}),build({...script(),vndbCharacters:vndb}),'the same script gives the same profile');
});

test('without speakers (no script names them) the VNDB characters still come with first appearance and the terms',()=>{
 const s=script();const p=build({lines:s.lines,ruby:s.ruby,vndbCharacters:vndb});
 const names=p.characters.map(c=>c.name);
 assert.ok(names.includes('綾地寧々')&&names.includes('保科柊史'));assert.ok(p.terms.some(t=>t.ja==='心の欠片'));
});

test('storage: the user\'s edits win and survive a rebuild; a deleted entry stays deleted; an entry the user added stays',()=>{
 const root=path.join(tmp,'store');const key='game-1';
 const first=memory.merge(memory.load(root,key),{...build({...script(),vndbCharacters:vndb}),key,updatedAt:1});memory.save(root,key,first);
 memory.edit(root,key,'characters','vndb:c1',{zh:'绫地宁宁',style:'丁寧語'});
 memory.edit(root,key,'terms','term:オカルト',{deleted:true});
 memory.edit(root,key,'terms','user:magic',{ja:'魔女',zh:'魔女'});
 /* a rebuild from a changed script */
 const s=script();s.lines.push('オカルトの話。');s.who.push('七緒');s.ruby.push(null);
 memory.save(root,key,memory.merge(memory.load(root,key),{...build({...s,vndbCharacters:vndb}),key,updatedAt:2}));
 const v=memory.view(memory.load(root,key));
 const nene=v.characters.find(c=>c.id==='vndb:c1');
 assert.equal(nene.zh,'绫地宁宁');assert.equal(nene.style,'丁寧語');assert.equal(nene.edited,true);assert.equal(nene.reading,'あやち ねね','automatic fields still filled');
 assert.ok(!v.terms.some(t=>t.ja==='オカルト'),'deleted by the user, not brought back');
 assert.ok(v.terms.some(t=>t.ja==='魔女'&&t.zh==='魔女'),'the user\'s own entry stays');
 /* a field set back to automatic */
 memory.edit(root,key,'characters','vndb:c1',{style:null});assert.equal(memory.view(memory.load(root,key)).characters.find(c=>c.id==='vndb:c1').style,'');
});

test('storage: a damaged file falls back to the previous copy; a key with a path in it is refused',()=>{
 const root=path.join(tmp,'damaged'),key='exe-'+'a'.repeat(64);
 memory.save(root,key,{...memory.empty(key),characters:[{id:'name:A',name:'A'}],updatedAt:1});
 memory.save(root,key,{...memory.empty(key),characters:[{id:'name:B',name:'B'}],updatedAt:2});
 fs.writeFileSync(memory.file(root,key),'{broken');
 assert.equal(memory.load(root,key).characters[0].name,'A','the .bak copy');
 assert.throws(()=>memory.file(root,'../x'),/GAME_MEMORY_KEY/);
});

test('the job: builds from the stored script and the cached VNDB names, in a worker thread; skips an unchanged script',async()=>{
 const job=require('../services/game-memory-job.cjs'),ot=require('../services/original-text.cjs');
 const root=path.join(tmp,'job'),game=path.join(tmp,'job-game');fs.mkdirSync(game,{recursive:true});
 const s=script();fs.writeFileSync(path.join(game,'first.ks'),'*start\r\n'+s.lines.map(l=>l+'[p]\r\n').join('')+'@s\r\n');fs.writeFileSync(path.join(game,'game.exe'),'MZ');
 const exe=path.join(game,'game.exe'),data=path.join(root,'data');
 assert.equal(ot.scanRunning(data,'1',exe).status,'native-japanese');
 assert.ok(ot.scriptIndexFile(data,exe,'1'),'the index the reader uses');
 fs.mkdirSync(path.join(data,'cache','vndb-names'),{recursive:true});
 fs.writeFileSync(path.join(data,'cache','vndb-names','v16044.json'),JSON.stringify({at:Date.now(),vndbId:'v16044',characters:vndb}));
 const value=await job.run({root:data,key:'1',exe,gameId:'1',vndbId:'v16044',titles:[],title:{ja:'テスト'}});
 assert.ok(value,'built in the worker');
 assert.ok(value.characters.some(c=>c.name==='綾地寧々'));assert.ok(value.terms.some(t=>t.ja==='オカルト'));
 assert.equal(value.vndb,'v16044');assert.ok(fs.existsSync(memory.file(data,'1')));
 const again=job.runNow({root:data,key:'1',exe,gameId:'1',vndbId:'v16044',now:value.updatedAt+1000});
 assert.equal(again.updatedAt,value.updatedAt,'an unchanged script and builder: not rebuilt');
 /* nothing to build from: no file is written */
 assert.equal(job.runNow({root:path.join(tmp,'none'),key:'2',exe:'',gameId:null}),null);
 assert.equal(fs.existsSync(memory.file(path.join(tmp,'none'),'2')),false);
});

test('scheduled after binding, dropped when the game changes first',async()=>{
 const job=require('../services/game-memory-job.cjs');const events=[];
 const reader={root:path.join(tmp,'sched'),workKey:'k1',emit:(e,d)=>events.push(d)};
 job.schedule(reader,{key:'k1',exe:'',game:null},{delay:5});reader.workKey='k2';job.schedule(reader,{key:'k2',exe:'',game:null},{delay:5});
 job.cancel(reader);await new Promise(r=>setTimeout(r,40));
 assert.equal(events.length,0);assert.equal(reader.gameMemoryTimer,null);
});

test('profiles stay on this computer: not in the diagnostics package, kept by the local backup',()=>{
 const diag=require('../services/diagnostics.cjs'),root=path.join(tmp,'diag');
 memory.save(root,'7',{...memory.empty('7'),characters:[{id:'name:秘密',name:'秘密の名前'}],updatedAt:1});
 fs.mkdirSync(path.join(root,'logs'),{recursive:true});fs.writeFileSync(path.join(root,'logs','reader-host.log'),'x\n');
 const {DatabaseSync}=require('node:sqlite'),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE games(id,title,library,last_launched_at)');db.prepare('INSERT INTO games VALUES (?,?,?,?)').run('7','T','{}',1);
 const pack=diag.buildAll(root,db,{version:'0',who:{user:'u',profile:'p',names:[]}});
 assert.ok(!pack.entries.some(e=>/game-memory/.test(e.name)),pack.entries.map(e=>e.name).join(','));
 assert.ok(!fs.readFileSync(pack.path).toString('utf8').includes('秘密の名前'));
 assert.match(fs.readFileSync(path.join(__dirname,'../services/backup.cjs'),'utf8'),/'game-memory'/);
});

test('no speaker column: the speaker named in the text (before the quote, or on its own line before it) is used; plain prose is not',()=>{
 const {inferSpeakers}=require('../core/game-memory-build.cjs');
 const own=[],inline=[];
 for(let i=0;i<12;i++){own.push('春希','v0'+String(100000+i),'「雪菜、待って'+i+'」','俺は走った。','雪菜','「春希くん、遅いよ'+i+'」');inline.push('春希「雪菜、待って'+i+'」','雪菜「春希くん、遅いよ'+i+'」','風が吹いた。');}
 const p=build({lines:own});
 const by=Object.fromEntries(p.characters.map(c=>[c.name,c]));
 assert.equal(p.sources.script.speakers,'text');
 assert.equal(by['春希']?.lines,12);assert.equal(by['雪菜']?.lines,12);
 assert.equal(by['雪菜'].calls['春希'],'春希くん','a name the script uses as a speaker is searched for in the others\' lines');
 assert.deepEqual(by['春希'].calls,{'雪菜':'雪菜'});
 const q=inferSpeakers(inline);assert.equal(q[0],'春希');assert.equal(q[1],'雪菜');assert.equal(q[2],'');
 /* prose with a few quotes and no names: no speakers at all */
 const prose=[];for(let i=0;i<30;i++)prose.push('「そうか'+i+'」','彼は静かに頷いた。');
 assert.equal(inferSpeakers(prose),null);assert.equal(build({lines:prose}).sources.script.speakers,'');
 /* a cut-off cry or a name suffix is not a way of speaking */
 const cries=[],who=[];for(let i=0;i<20;i++){cries.push('あっ','待ってさん'+i,'行くのだ');who.push('甲','甲','甲');cries.push('普通の文です。');who.push('乙');}
 const tics=build({lines:cries,who}).characters.find(c=>c.name==='甲').tics;
 assert.ok(!tics.some(t=>/っ$|さん$/.test(t)),tics.join(','));
});
