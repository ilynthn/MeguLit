// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Small study dictionaries, a key of the test's own and a local download server, around the shipped download code. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'study-packs-'));
process.env.MEGULIT_ROOT=process.env.MEGULIT_WORK=root;
process.on('exit',()=>{try{fs.rmSync(root,{recursive:true,force:true,maxRetries:5});}catch{}});
const study=require('../../core/study-dictionary.cjs'),packsLib=require('../../core/study-packs.cjs'),{RuntimePacks}=require('../../core/runtime-packs.cjs');
const {StudyLearning}=require('../../services/study-learning.cjs'),{zip}=require('../../services/diagnostics.cjs');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
const keys=[{id:'m1',alg:'ed25519',publicKey:publicKey.export({format:'der',type:'spki'}).toString('base64')}];

function pack(lang,version,fill) {
  const dir=fs.mkdtempSync(path.join(root,'build-')),file=path.join(dir,study.filename),db=new DatabaseSync(file),rows=study.writer(db);
  db.exec('BEGIN');fill(rows);rows.finish();db.exec('COMMIT');db.close();
  const members=[[study.filename,fs.readFileSync(file)],['sources.json','{}'],['NOTICES.txt','CC BY-SA'],['pack.json',JSON.stringify({pack:'study-'+lang,version,contract:study.version})]]
    .map(([name,data])=>({name,data:Buffer.from(data)}));
  const data=zip(members,new Date(2000,0,1));
  return {data,entry:{size:data.length,unpacked:members.reduce((n,m)=>n+m.data.length,0),contract:study.version,version,sha256:crypto.createHash('sha256').update(data).digest('hex').toUpperCase(),
    onDemand:true,hidden:true,dest:'runtime/dictionaries/study/'+lang,files:packsLib.files}};
}
const english=(version='1.0.0',gloss='an important question')=>pack('en',version,rows=>{
  rows.add('en','oewn',{word:'issue',pos:'n',definitions:[{gloss,ili:'i1'}]});rows.equivalent('i1',['问题']);
  rows.add('en','oewn',{word:'run',pos:'v',definitions:[{gloss:'move fast'}]});
  /* incompressible bulk, so that a transfer can be cut half way */
  for(let i=0;i<9000;i++)rows.add('en','oewn',{word:'x'+i,pos:'n',definitions:[{gloss:crypto.randomBytes(400).toString('base64')}]});
});
const korean=()=>pack('ko','1.0.0',rows=>rows.add('ko','krdict',{word:'먹다',pos:'동사',grade:'초급',id:1,readings:['먹따'],forms:[],definitions:[{ko:'먹다',zh:'吃'}]}));
const chinese=()=>pack('zh','1.0.0',rows=>rows.add('zh','cedict',{word:'银行',traditional:'銀行',pinyin:'yin2 hang2',definitions:['bank']},['銀行','银行']));

/* one program folder and one server; serve.cut stops every answer after that many bytes of the file */
async function rig(t,built) {
  const home=fs.mkdtempSync(path.join(root,'app-')),serve={files:new Map(),cut:Infinity,ranges:[],slow:0};
  const server=http.createServer((req,res)=>{
    const data=serve.files.get(req.url),m=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');
    if(!data){res.writeHead(404).end();return;}
    const from=m?+m[1]:0,to=m&&m[2]?+m[2]+1:data.length;serve.ranges.push(from);
    res.writeHead(m?206:200,{'content-length':to-from,...(m&&{'content-range':`bytes ${from}-${to-1}/${data.length}`})});
    if(from>=serve.cut){res.destroy();return;}
    if(serve.slow){res.write(data.subarray(from,Math.min(to,from+4096)));return;}
    if(to>serve.cut){res.write(data.subarray(from,serve.cut),()=>setTimeout(()=>res.destroy(),20));return;}
    res.end(data.subarray(from,to));
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>{server.closeAllConnections();server.close();learning.close();});
  const manifest=path.join(home,'setup','runtime.json');fs.mkdirSync(path.dirname(manifest));
  const learning=new StudyLearning(home),packs=new RuntimePacks(home);packs.studyKeys=keys;
  const publish=(all,{signed=true}={})=>{
    const entries={};
    for(const [lang,p] of Object.entries(all)){
      const url='/'+lang+'-'+p.entry.version+'.zip';serve.files.set(url,p.data);
      entries['study-'+lang]={...p.entry,urls:[`http://127.0.0.1:${server.address().port}${url}`]};
      if(signed)entries['study-'+lang].signature=require('../../services/adapter-packs.cjs').sign(packsLib.signed('study-'+lang,entries['study-'+lang]),privateKey,'m1').signature;
    }
    fs.writeFileSync(manifest,JSON.stringify({packs:entries,mirrors:[]}));return entries;
  };
  publish(built);
  const state=lang=>packsLib.status(packs).dictionaries.find(d=>d.language===lang);
  const settle=async()=>{while(packs.running)await packs.running;};
  const word=(text,lang)=>learning.request('lookup_exact',{text,start:0,end:[...text].length},lang,'zh');
  return {home,packs,publish,serve,state,settle,word,learning,manifest};
}

/* the shipped main page with only the calls named in answer; everything else is empty */
async function openMain(t,answer,{locale='zh',width=1440,height=900,section='',setup=async()=>{}}={}) {
  const web=path.resolve(__dirname,'../../web');let chromium;
  try{({chromium}=require('./playwright.cjs'));}catch{t.skip('playwright-core unavailable');return null;}
  const browser=await chromium.launch({channel:'msedge',headless:true});t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await setup(page);
  await page.route('**/*',route=>{const url=new URL(route.request().url()),file=path.resolve(web,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
    return url.origin==='https://study.test'&&file.startsWith(web+path.sep)&&fs.statSync(file,{throwIfNoEntry:false})?.isFile()?route.fulfill({path:file}):route.fulfill({status:404,body:''});});
  await page.exposeFunction('studyAnswer',async request=>await answer(request)??(request.action==='settings_get'?await require('../../services/bridge.cjs').dispatch(request):null));
  page.setDefaultTimeout(12000);
  await page.addInitScript(([locale,section])=>{
    try{if(section)localStorage.setItem('megulit-settings-section',section);localStorage.setItem('megulit-settings-open-categories',JSON.stringify([]));localStorage.setItem('megulit-first-run-folders','1');localStorage.setItem('megulit-onboarding',JSON.stringify({seen:true}));sessionStorage.setItem('megulit.startupNoticeShown','1');}catch{}
    const fixed={home:{games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:locale,themeMode:'dark',accent:'#ad1539'}},anki_status:{connected:false},update_required_status:null,update_take_failure:'',jp_auto_notices:[]};
    window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{if(command!=='service')return {};const q=args?.request||{},mine=await window.studyAnswer(q);if(mine!==null)return mine;
      return q.action in fixed?structuredClone(fixed[q.action]):/^(vocabulary|unknown_words|learning_activity|sentences|user_dict_list)/.test(q.action)?[]:{};};
  },[locale,section]);
  await page.goto('https://study.test/');await page.waitForFunction(()=>document.querySelector('[data-route="learning"]')&&document.querySelector('#main')?.childElementCount,null,{timeout:30000});
  const clean=()=>page.evaluate(()=>document.querySelectorAll('dialog,.lv-backdrop').forEach(d=>{try{d.close?.();}catch{}d.remove();}));await clean();
  return {page,errors,clean};
}
module.exports={openMain,pack,root,study,packsLib,RuntimePacks,privateKey,keys,english,korean,chinese,rig};
