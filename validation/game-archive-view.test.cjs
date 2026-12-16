// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
/* 游戏详情页「游戏档案」：角色表和术语表可看、可改、可删、删了能恢复；用户改过的字段有标记，档案没生成时提示「正在从剧本生成…」。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));

const PAGE = `(async()=>{
 const {mountArchive}=await import('/detail-archive.js');
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const character=(id,o)=>({id,name:'',reading:'',aliases:[],zh:'',gender:'',firstPerson:[],calls:{},tics:[],style:'',note:'',lines:0,firstSeen:null,edited:false,changed:[],auto:{},completed:'',...o});
 const db={state:'missing',characters:[character('name:雪菜',{name:'雪菜',reading:'ゆきな',zh:'雪菜',changed:['zh'],edited:true,auto:{zh:'雪名'},note:'幼なじみ'}),character('name:ひなた',{name:'ひなた'})],
  terms:[{id:'t:司書',ja:'司書',reading:'ししょ',zh:'图书管理员',kind:'term',note:'',count:3,changed:[],auto:{}}],deleted:{characters:[{id:'name:猫',name:'猫'}],terms:[]}};
 const snap=()=>({id:'g',state:db.state,exists:db.state!=='missing',updatedAt:Date.now(),title:{ja:'',zh:''},characters:db.state==='missing'?[]:db.characters,terms:db.state==='missing'?[]:db.terms,deleted:db.deleted});
 window.__calls=[];window.__toasts=[];window.__db=db;window.__getFail=true;
 const api=async(action,req)=>{window.__calls.push([action,JSON.parse(JSON.stringify(req))]);
  if(action==='game_memory_get'){if(window.__getFail)throw Error('UNKNOWN_ACTION');return snap();}
  if(window.__fail){const e=Error(window.__fail);window.__fail='';throw e;}
  const list=req.kind==='characters'?db.characters:db.terms;let e=list.find(x=>x.id===req.entry);
  if(!e){e=req.kind==='characters'?character('name:'+req.changes.name,{name:req.changes.name}):{id:'t:'+req.changes.ja,ja:req.changes.ja,reading:'',zh:'',kind:'',note:'',count:0,changed:[],auto:{}};list.push(e);}
  for(const [k,v] of Object.entries(req.changes)){
   if(k==='deleted'){if(v){list.splice(list.indexOf(e),1);db.deleted[req.kind].push(req.kind==='characters'?{id:e.id,name:e.name}:{id:e.id,ja:e.ja});}else{const g=db.deleted[req.kind],i=g.findIndex(x=>x.id===e.id);if(i>=0)g.splice(i,1);}continue;}
   if(v===null){e[k]=e.auto?.[k]??'';e.changed=e.changed.filter(c=>c!==k);}else{e[k]=v;if(!e.changed.includes(k))e.changed.push(k);}}
  return {...snap(),entry:e.id};};
 const host=document.createElement('div');host.id='host';document.body.prepend(host);
 window.__mount=(el)=>mountArchive(el,{api,gameId:'game-1',locale:'zh',esc,toast:m=>window.__toasts.push(m),pollMs:150});
 window.__unmount=window.__mount(host);
 return 1;})()`;

test('the game profile shows, edits, deletes and restores characters and terms, and marks what the user changed', { skip: !hasEdge && 'Edge unavailable', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-archive-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const service = startService(root); let web, edge;
  t.after(async () => { await edge?.stop(); web?.close(); await service.stop(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  web = await startWeb(service); edge = await startEdge(path.join(temp, 'edge'));
  const { send, evaluate } = edge;
  const until = async (js, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(js).catch(() => false)) return; await sleep(100); } throw new Error('timed out waiting for ' + js); };
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await openAppPage(edge, 'home', `http://127.0.0.1:${web.address().port}/#%7B%7D`);
  await evaluate(PAGE);

  /* an older service that does not know the action is not reported as a damaged file; the page keeps retrying */
  await until("document.querySelector('#host .ga-empty')?.textContent.includes('稍后自动重试')");
  assert.equal(await evaluate("document.querySelector('#host [role=alert]')"), null);
  await evaluate("window.__getFail=false");

  /* not generated yet: say so, and when it will be (it is built once the game has run half a minute, so nothing spins as if it
     were being built while no game runs), and keep asking until it is there */
  await until("document.querySelector('#host .ga-banner')?.textContent.includes('还没有档案')");
  assert.match(await evaluate("document.querySelector('#host .ga-banner').textContent"), /开始游戏约半分钟后/, 'it says when the profile comes');
  assert.equal(await evaluate("!!document.querySelector('#host .ga-banner .ga-spin')"), false, 'no spinner while nothing is being built');
  assert.equal(await evaluate("!!document.querySelector('#host [data-edit]')"), false, 'nothing to edit before the profile exists');
  assert.equal(await evaluate("!!document.querySelector('#host [data-add]')"), true, 'but an entry can be added by hand while it is being generated');
  await evaluate("window.__db.state='ok'");
  await until("!!document.querySelector('#host [data-entry=\"name:雪菜\"]')");
  assert.ok(await evaluate("window.__calls.filter(c=>c[0]==='game_memory_get').length>=2"), 'it asked again while the profile was missing');

  /* what the user changed is marked, and can be put back to the automatic value */
  assert.equal(await evaluate("document.querySelector('[data-entry=\"name:雪菜\"] .ga-mark')?.textContent"), '已改');
  assert.equal(await evaluate("!!document.querySelector('[data-entry=\"name:ひなた\"] .ga-mark')"), false, 'untouched entries carry no mark');

  /* edit: only the fields that changed are sent */
  await evaluate("document.querySelector('[data-edit=\"name:雪菜\"]').click()");
  await until("!!document.querySelector('[data-form=\"name:雪菜\"]')");
  await evaluate("window.__calls.length=0;const e1=document.querySelector('[data-form=\"name:雪菜\"]');const i=e1.querySelector('[name=reading]');i.value='ゆきなん';e1.querySelector('[name=tics]').value='ふふっ、〜ですよ';e1.querySelector('[data-save]').click()");
  await until("window.__calls.some(c=>c[0]==='game_memory_edit')");
  const sent = await evaluate("window.__calls.find(c=>c[0]==='game_memory_edit')[1]");
  assert.deepEqual(sent, { id: 'game-1', kind: 'characters', entry: 'name:雪菜', changes: { reading: 'ゆきなん', tics: ['ふふっ', '〜ですよ'] } });
  await until("document.querySelector('[data-entry=\"name:雪菜\"]')?.textContent.includes('ゆきなん')");

  /* reset one field to its automatic value: it is saved with whatever else was typed, nothing is lost */
  await evaluate("document.querySelector('[data-edit=\"name:雪菜\"]').click()");
  await until("!!document.querySelector('[data-form] [data-reset=zh]')");
  await evaluate("window.__calls.length=0;const g=document.querySelector('[data-form]');g.querySelector('[name=reading]').value='ゆきち';g.querySelector('[data-reset=zh]').click();g.querySelector('[data-save]').click()");
  await until("window.__calls.some(c=>c[0]==='game_memory_edit')");
  assert.deepEqual(await evaluate("window.__calls.find(c=>c[0]==='game_memory_edit')[1].changes"), { reading: 'ゆきち', zh: null });
  await until("document.querySelector('[data-entry=\"name:雪菜\"]')?.textContent.includes('ゆきち')");

  /* a list the user did not touch is not re-split, even when an item contains a comma */
  await evaluate("window.__db.characters[1].tics=['あ、い'];window.__unmount();window.__unmount=window.__mount(document.querySelector('#host'))");
  await until("!!document.querySelector('[data-edit=\"name:ひなた\"]')");
  await evaluate("document.querySelector('[data-edit=\"name:ひなた\"]').click()");
  await until("!!document.querySelector('[data-form=\"name:ひなた\"]')");
  await evaluate("window.__calls.length=0;const h=document.querySelector('[data-form=\"name:ひなた\"]');h.querySelector('[name=reading]').value='ひなた2';h.querySelector('[data-save]').click()");
  await until("window.__calls.some(c=>c[0]==='game_memory_edit')");
  assert.deepEqual(await evaluate("window.__calls.find(c=>c[0]==='game_memory_edit')[1].changes"), { reading: 'ひなた2' });

  /* a new entry needs a name; an empty one is refused by the service and the user is told */
  await evaluate("document.querySelector('[data-add]').click()");
  await until("!!document.querySelector('[data-form=\"\"]')");
  await evaluate("window.__fail='GAME_MEMORY_NAME';document.querySelector('[data-form=\"\"] [data-save]').click()");
  await until("window.__toasts.includes('名字不能是空的')");
  await evaluate("document.querySelector('[data-form=\"\"] [name=name]').value='新角色';document.querySelector('[data-form=\"\"] [data-save]').click()");
  await until("!!document.querySelector('[data-entry=\"name:新角色\"]')");

  /* delete hides the entry; it is listed under deleted and comes back with restore */
  await evaluate("document.querySelector('[data-remove=\"name:ひなた\"]').click()");
  await until("!document.querySelector('[data-entry=\"name:ひなた\"]')");
  await evaluate("document.querySelector('[data-toggle-deleted]').click()");
  await until("!!document.querySelector('[data-restore=\"name:ひなた\"]')");
  assert.ok(await evaluate("!!document.querySelector('[data-restore=\"name:猫\"]')"), 'earlier deletions are listed too');
  await evaluate("window.__calls.length=0;document.querySelector('[data-restore=\"name:猫\"]').click()");
  await until("window.__calls.some(c=>c[0]==='game_memory_edit')");
  assert.deepEqual(await evaluate("window.__calls.find(c=>c[0]==='game_memory_edit')[1].changes"), { deleted: null });

  /* terms have their own table */
  await evaluate("document.querySelector('[data-kind=terms]').click()");
  await until("!!document.querySelector('[data-entry=\"t:司書\"]')");

  /* an unreadable file turns editing off */
  await evaluate("window.__unmount();window.__db.state='unreadable';window.__db.characters=[];window.__db.terms=[];window.__unmount=window.__mount(document.querySelector('#host'))");
  await until("document.querySelector('#host [role=alert]')?.textContent.includes('读不了')");
  assert.equal(await evaluate("!!document.querySelector('#host [data-edit],#host [data-add]')"), false, 'no way to edit an unreadable profile');
});
