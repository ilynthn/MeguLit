// SPDX-License-Identifier: GPL-3.0-or-later
/* 首页推荐的数据（services/seed-discover.cjs）：The Seed 作品带上 VNDB 评分、人数、中文版和类型；成人作品、封面不是全年龄的不给；
   问过的存起来，30 天内不再问。VNDB 用假的 fetch，不联网，数据放临时目录。 */
const test=require('node:test'),assert=require('node:assert');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {discover}=require('../services/seed-discover.cjs');

const seeds={games:[['a','v1'],['b','v2'],['c','v3']].map(([key,vndb])=>({key,engine:'kirikiri',status:'ok',prints:{vndb}}))};
const image=sexual=>({url:'https://t.vndb.org/cv/01/1.jpg',sexual,violence:0});
const catalogAnswer=[{id:'v1',title:'Umineko',alttitle:'うみねこのなく頃に',developers:[{id:'p1',name:'07th Expansion',original:'07th Expansion'}],image:image(0)},
 {id:'v2',title:'Adult Game',alttitle:'成人',developers:[],image:image(0)},{id:'v3',title:'Lewd Cover',alttitle:'えっち',developers:[],image:image(2)}];
const detailAnswer=[{id:'v1',rating:88.7,votecount:14000,released:'2007-08-17',languages:['ja','zh-Hans'],titles:[{lang:'zh-Hans',title:'海猫鸣泣之时'},{lang:'ja',title:'うみねこのなく頃に'}],
  tags:[{id:'g19',rating:2.8,spoiler:0,category:'cont'},{id:'g7',rating:2.1,spoiler:0,category:'cont'}]},
 {id:'v2',rating:70,votecount:300,released:'2010',languages:['ja'],titles:[],tags:[{id:'g96',rating:2,spoiler:0,category:'cont'},{id:'g23',rating:2.5,spoiler:0,category:'ero'}]}];

function fakeVndb(){
 const calls=[];
 const fetch=async(url,init)=>{const body=JSON.parse(init.body);calls.push(body.fields);
  const ids=JSON.stringify(body.filters).match(/v\d+/g)||[];
  const pool=body.fields.includes('votecount')?detailAnswer:catalogAnswer;
  return {ok:true,status:200,json:async()=>({results:pool.filter(x=>ids.includes(x.id)),more:false})};};
 return {fetch,calls};
}
const tempRoot=()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'seed-discover-'));fs.mkdirSync(path.join(root,'data','config'),{recursive:true});return root;};

test('首页推荐只给全年龄的 The Seed 作品，带评分、人数、中文版和类型', async()=>{
 const root=tempRoot(),vndb=fakeVndb();
 try{
  const r=await discover(root,{seeds,fetch:vndb.fetch,now:Date.now()});
  assert.equal(r.offline,false);
  assert.deepEqual(r.works.map(w=>w.vndb),['v1'],'成人作品（v2）和成人封面（v3）都不出现在首页');
  const [w]=r.works;
  assert.equal(w.alttitle,'うみねこのなく頃に');
  assert.equal(w.zh,'海猫鸣泣之时');
  assert.equal(w.rating,8.87);
  assert.equal(w.votes,14000);
  assert.equal(w.year,2007);
  assert.equal(w.chinese,true);
  assert.deepEqual(w.genres.sort(),['horror','mystery']);
  assert.equal(w.gameId,undefined,'没有库就不标在库中');
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('问过的作品资料 30 天内直接用，不再问 VNDB', async()=>{
 const root=tempRoot(),vndb=fakeVndb();
 try{
  await discover(root,{seeds,fetch:vndb.fetch,now:Date.now()});
  const asked=vndb.calls.length;
  const again=await discover(root,{seeds,fetch:vndb.fetch,now:Date.now()+29*864e5});
  assert.equal(vndb.calls.length,asked);
  assert.deepEqual(again.works.map(w=>w.vndb),['v1']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
