// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The work's other titles (every VNDB title, the Chinese one too) come from the online lookup
   (services/game-enrichment.cjs). The detail page shows the Chinese one under the title. A rescan of the same
   installation brings only what the scanner knows (the folder title, VNDB's main title) and must not wipe the rest. */
process.env.MEGULIT_RELAY_BASE??='off';/* the service it starts never reaches the real relay (tools/no-live-relay.cjs) */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {reconcile}=require('../services/library.cjs');
const {GameEnrichment}=require('../services/game-enrichment.cjs');
const store=require('../services/store.cjs');

const CHINESE='某作品 -中文名-';

test('a rescan of the same work keeps the Chinese title the online lookup found',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-rescan-names-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'Games','Some Work'),exe=path.join(dir,'game.exe');
 fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(exe,Buffer.alloc(220000));
 const scanned={key:'k1',source:'steam',appid:'4242',title:'Some Work',names:['Some Work'],dir,exe,engine:'',hook:'',vndbId:'v9',cover:'',variants:[]};
 const fetcher=t.mock.method(globalThis,'fetch',async url=>{
  if(String(url).endsWith('/kana/release'))return Response.json({results:[{vns:[{id:'v9'}]}]});
  if(String(url).endsWith('/kana/vn'))return Response.json({results:[{id:'v9',title:'Some Work',alttitle:'サムワーク',titles:[{title:'Some Work'},{title:CHINESE}]}]});
  return Response.json({results:[]});
 });
 const names=()=>{const db=store.openStore(root);try{
  const [game]=store.games(db,root);return {id:game.id,names:require('../services/game-detail.cjs').detail(db,root,game.id,'zh').info.names};
 }finally{db.close();}};

 reconcile(root,[scanned]);
 const {id}=names();
 await new GameEnrichment(root,()=>{},fetcher).run(id,'zh',true);
 assert.ok(names().names.includes(CHINESE),'the online lookup adds the Chinese title');

 reconcile(root,[{...scanned}]);
 assert.ok(names().names.includes(CHINESE),'a rescan of the same work keeps it');

 /* a scan that finds the scanner's own lookup failed (no VNDB id) is still the same installation */
 reconcile(root,[{...scanned,vndbId:null}]);
 assert.ok(names().names.includes(CHINESE),'a rescan without a VNDB answer keeps it');

 /* a different work in the same folder does not inherit the old work's titles */
 reconcile(root,[{...scanned,appid:'5555',vndbId:'v77',title:'Other Work',names:['Other Work']}]);
 assert.ok(!names().names.includes(CHINESE),'another work does not keep the old titles');
});
