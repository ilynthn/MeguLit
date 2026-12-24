// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24: two games that VNDB does not list were shown in the library with another work's name, cover and page: their program and
   folder carry one plain word, and a work whose title begins with that word (or that has it as an alias) was taken for them.
   The search answers are VNDB's, cut to the fields the match reads. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const vn=(id,title,alttitle,aliases=[])=>({id,title,alttitle,aliases,titles:[{title:alttitle||title}]});
const ANSWERS={
 ssd:[vn('v6638','Suki Suki Daisuki!','好き好き大好き！',['SSD']),vn('v57129','SSD Ore no Gakkou Seikatsu wa Kanojo ni Shihai Sarete Iru','SSD オレの学校生活は彼女に支配されている')],
 kyoumei:[vn('v35282','Kyoumei Lontano','共鳴ロンターノ'),vn('v44540','Kyoumei no Orgel','狂鳴のオルゴール')],
 atri:[vn('v27448','ATRI -My Dear Moments-',null)],
 '狂鳴のオルゴール':[vn('v44540','Kyoumei no Orgel','狂鳴のオルゴール')],
 wa2:[vn('v7771','White Album 2','WHITE ALBUM2',['WA2'])],
 umineko:[vn('v48738','Umineko Kareru',null),vn('v24','Umineko no Naku Koro ni','うみねこのなく頃に'),vn('v33017','Umineko: Letter to the Golden Witch',null)],
 'summer pockets':[vn('v20424','Summer Pockets',null),vn('v26000','Summer Pockets Reflection Blue',null)],
 '素晴らしき日々':[vn('v3144','Subarashiki Hibi ~Furenzoku Sonzai~','素晴らしき日々 ～不連続存在～')]};
const answer=async(url,options)=>{const f=JSON.parse(options.body).filters;return {ok:true,json:async()=>({results:f[0]==='search'?ANSWERS[String(f[2]).toLowerCase()]||[]:[]})};};
const {pickVn}=require('../services/game-enrichment.cjs');
const found=async word=>{const r=await answer('',{body:JSON.stringify({filters:['search','=',word]})});return pickVn((await r.json()).results,word)?.id||'';};

for(const word of ['ssd','Kyoumei','umineko'])test(`a game named only ${word} is not given another work's name`,async()=>{assert.equal(await found(word),'');});
test('names that do mean the work still find it: a marked subtitle, a longer name, a Japanese name',async()=>{
 assert.equal(await found('ATRI'),'v27448');assert.equal(await found('Summer Pockets'),'v20424');assert.equal(await found('素晴らしき日々'),'v3144');
});
test('the folder scan follows the same rule',async()=>{
 const vndb=name=>require('../core/library.cjs')._vndb(name,false,undefined,answer);
 assert.equal(await vndb('Kyoumei'),null);assert.equal((await vndb('Summer Pockets')).id,'v20424');assert.equal((await vndb('素晴らしき日々')).id,'v3144');
});
test('up to four letters are one work only when the game states that title itself',()=>{
 assert.equal(pickVn(ANSWERS.wa2,'WA2'),null);
 assert.equal(pickVn(ANSWERS.wa2,'WA2',{engine:['WHITE ALBUM2'],program:[]}).id,'v7771');
});

/* the two games as they come: the program's name says little, the title is in the engine's own configuration */
function ypf(files){const entries=[],datas=[];let index=0;
 for(const [name] of files)index+=4+1+name.length+18;let off=32+index;
 for(const [name,data] of files){const packed=zlib.deflateSync(data),n=Buffer.from(name,'latin1'),e=Buffer.alloc(4+1+n.length+18);
  e[4]=n.length^0xff;n.forEach((c,i)=>{e[5+i]=c^0xff;});const p=5+n.length;e[p+1]=1;e.writeUInt32LE(data.length,p+2);e.writeUInt32LE(packed.length,p+6);e.writeUInt32LE(off,p+10);off+=packed.length;entries.push(e);datas.push(packed);}
 const head=Buffer.alloc(32);head.write('YPF\0',0,'latin1');head.writeUInt32LE(450,4);head.writeUInt32LE(files.length,8);head.writeUInt32LE(index,12);
 return Buffer.concat([head,...entries,...datas]);}
const EXE=Buffer.concat([Buffer.from('MZ'),Buffer.alloc(220000)]);
function game(root,folder,exe,files){const dir=path.join(root,'Games',folder);for(const [name,bytes] of [[exe,EXE],...files]){fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),bytes);}return path.join(dir,exe);}
const captioned=ascii=>{const c=Buffer.from(ascii,'latin1'),head=Buffer.alloc(78);head.write('YSCF');head.writeUInt16LE(c.length,76);return Buffer.concat([head,c]);};
const starDream=root=>game(root,'ssd','ssd.exe',[['pac/ysbin.ypf',ypf([['ysbin\\yscfg.ybn',captioned('sugar*star*dream*(\x91\xcc\x8c\xb1\x94\xc5ver1.00)')]])]]);
const orgel=root=>game(root,'windows_20201120_01343','Kyoumei.exe',[['data/system/Config.tjs',';System.title=狂鳴のオルゴール-フリー体験版-\r\n']]);
const setup=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-own-title-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};
const network=async(url,options={})=>{url=String(url);
 if(url==='https://api.vndb.org/kana/vn'){const f=JSON.parse(options.body).filters,all=Object.values(ANSWERS).flat(),results=f[0]==='search'?ANSWERS[String(f[2]).toLowerCase()]||[]:f[0]==='id'?all.filter(v=>v.id===f[2]).slice(0,1):[];
  return Response.json({results:results.map(v=>({...v,image:{url:'https://t.vndb.org/cv/00/'+v.id+'.jpg'},developers:[]}))});}
 if(url==='https://api.vndb.org/kana/release')return Response.json({results:[]});
 if(url.startsWith('https://t.vndb.org/'))return new Response(Buffer.from([0xff,0xd8,0xff,0xe0]));
 return new Response('',{status:404});};
const read=root=>{const db=require('../services/store.cjs').openStore(root);try{const r=db.prepare('SELECT title,cover,original FROM games WHERE id=?').get('g');return {title:r.title,cover:r.cover,...JSON.parse(r.original)};}finally{db.close();}};
async function enrich(t,exe,root,{title,original,cover=''}){const real=globalThis.fetch;globalThis.fetch=network;
 const db=require('../services/store.cjs').openStore(root);try{db.prepare("INSERT INTO games(id,title,executable,cover,source,original) VALUES('g',?,?,?,'folder',?)").run(title,exe,cover,JSON.stringify(original));}finally{db.close();}
 try{await new (require('../services/game-enrichment.cjs').GameEnrichment)(root,()=>{},network,async()=>'').run('g','zh',true);}finally{globalThis.fetch=real;}return read(root);}

test('the add dialog offers the title the game states, not a work that shares its initials or first word',async t=>{
 const root=setup(t),{lookupTitle}=require('../services/game-enrichment.cjs');
 assert.equal((await lookupTitle(root,starDream(root),network)).title,'sugar*star*dream*');
 assert.equal((await lookupTitle(root,orgel(root),network)).title,'狂鳴のオルゴール');
 assert.equal((await lookupTitle(root,orgel(root),async()=>{throw Error('offline');})).title,'狂鳴のオルゴール');
});
test('an added game whose title no work has shows its own title and no cover',async t=>{
 const root=setup(t),g=await enrich(t,starDream(root),root,{title:'ssd',original:{titleSource:'folder'}});
 assert.equal(g.title,'sugar*star*dream*');assert.equal(g.cover,'');assert.ok(!g.library.vndbId);
});
test('a game already listed as another work is put right: its own title without that cover, or the work it is',async t=>{
 for(const [make,wrong,title,vnid] of [[starDream,ANSWERS.ssd[1],'sugar*star*dream*',''],[orgel,ANSWERS.kyoumei[0],'狂鳴のオルゴール','v44540']]){
  const root=setup(t),g=await enrich(t,make(root),root,{title:wrong.alttitle,cover:'https://t.vndb.org/cv/00/'+wrong.id+'.jpg',original:{titleSource:'work',vndbTitle:wrong.alttitle,library:{vndbId:wrong.id,names:[wrong.title,wrong.alttitle]}}});
  assert.equal(g.title,title);assert.equal(g.library.vndbId||'',vnid);assert.ok(!(g.library.names||[]).includes(wrong.alttitle));assert.equal(!!g.cover,!!vnid);
 }
});
test('a title the user typed and a work the user picked stay',async t=>{
 const root=setup(t),wrong=ANSWERS.ssd[1],g=await enrich(t,starDream(root),root,{title:'My name',original:{titleSource:'user',vndbManual:wrong.id,library:{vndbId:wrong.id}}});
 assert.equal(g.title,'My name');assert.equal(g.library.vndbId,wrong.id);
});
test('a folder scan lists both games, each under its own title',async t=>{
 const root=setup(t);starDream(root);orgel(root);const {Library}=require('../core/library.cjs'),library=new Library({root,config:path.join(root,'data','config')});
 library.settings({folders:path.join(root,'Games')});t.mock.method(globalThis,'fetch',network);
 await library.scan(()=>{},{incremental:false});
 assert.deepEqual(library.load().games.map(g=>[g.title,g.vndbId||'']).sort(),[['sugar*star*dream*',''],['狂鳴のオルゴール','v44540']]);
});
test('a program named with the Japanese title is searched by it',()=>{
 const {candidates}=require('../services/game-enrichment.cjs'),of=(folder,exe)=>candidates({row:{title:folder,executable:'D:\\Games\\'+folder+'\\'+exe},original:{}});
 assert.deepEqual(of('game','月姫.exe'),['game','月姫']);assert.deepEqual(of('game','環境設定.exe'),['game']);
});
