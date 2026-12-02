'use strict';
// A folder game is named the way its folder is. VNDB often keeps that name only as an alias (千恋万花 for
// 千恋＊万花, 拔作岛 for 抜きゲーみたいな島に…). The search finds the work, but the match ignored aliases, so the game got
// no VNDB entry and no cover.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const store=require('../services/store.cjs'),{GameEnrichment,pickVn}=require('../services/game-enrichment.cjs');

const SENREN={id:'v19073',title:'Senren * Banka',alttitle:'千恋＊万花',titles:[{title:'Senren * Banka'},{title:'千恋＊万花'},{title:'千戀＊萬花'}],aliases:['Senren * Banka: A Thousand Colors of Love','千変万化','千恋万花'],image:{url:'https://t.vndb.org/cv/00/1.jpg'}};
const JPEG=Buffer.from([0xff,0xd8,0xff,0xe0,0x56,0x4e,0x44,0x42]);

test('a VNDB alias that equals the folder name is a match',()=>{
 assert.equal(pickVn([SENREN],'千恋万花')?.id,'v19073');
});

for(const [scenario,title,program,expectedLookup] of [
 ['seeded game','千恋万花','SenrenBanka.exe',['id','=','v19073']],
 ['unseeded folder alias','Fixture-only alias','game.exe',['search','=','Fixture-only alias']]
]){
 test(scenario+' gets its VNDB entry and cover',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-alias-')),exe=path.join(root,title,program);
  fs.mkdirSync(path.dirname(exe),{recursive:true});fs.writeFileSync(exe,'MZ');
  const db=store.openStore(root);
  t.after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});
  db.prepare('INSERT INTO games(id,title,executable,cover,source,original) VALUES(?,?,?,?,?,?)')
   .run('game-1',title,exe,'','folder',JSON.stringify({library:{names:[title]}}));
  const lookups=[];
  const network=async(url,options={})=>{
   if(String(url)==='https://api.vndb.org/kana/vn'){
    const {fields,filters}=JSON.parse(options.body);
    const vn={...SENREN,description:'A test.',aliases:[...SENREN.aliases,'Fixture-only alias']};
    // VNDB always returns id; all other response fields depend on the query.
    const result={id:vn.id};
    for(const field of fields.split(',')){
     const name=field.split('.')[0];if(Object.hasOwn(vn,name))result[name]=vn[name];
    }
    if(fields.includes('image.url'))lookups.push(filters);
    return Response.json({results:[result]});
   }
   if(String(url)===SENREN.image.url)return new Response(JPEG);
   return Response.json({results:[],list:[]});
  };
  t.mock.method(globalThis,'fetch',network);
  await new GameEnrichment(root,()=>{},network,async()=>'').run('game-1','zh',false);
  const row=db.prepare('SELECT cover,original FROM games WHERE id=?').get('game-1');
  assert.deepEqual(lookups,[expectedLookup]);
  assert.equal(JSON.parse(row.original).library.vndbId,'v19073');
  assert.deepEqual(fs.readFileSync(path.join(root,'data','assets','covers',row.cover)),JPEG);
 });
}
