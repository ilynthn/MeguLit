// SPDX-License-Identifier: GPL-3.0-or-later
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));
const source=name=>fs.readFileSync(path.join(__dirname,'../web',name),'utf8');
const moduleURL=js=>'data:text/javascript;base64,'+Buffer.from(js).toString('base64');

async function dashboard(t){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-statistics-period-'));
 let browser;
 t.after(async()=>{try{await browser?.stop();}finally{await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:10,retryDelay:150});}});
 browser=await startEdge(profile);
 const view=source('statistics-view.js').replace('./statistics-i18n.js',moduleURL(source('statistics-i18n.js')));
 const covers=source('history-view.js').replace('./history-i18n.js',moduleURL(source('history-i18n.js')));
 const module=moduleURL(source('statistics-grimoire.js').replace('./statistics-view.js',moduleURL(view))
  .replace('./novel-shelf.js',moduleURL(source('novel-shelf.js').replace('./novel-flow-liquid.js',moduleURL(source('novel-flow-liquid.js')))))
 .replace('./history-view.js',moduleURL(covers)));
 return {browser,module};
}

test('rounded reading minutes carry into the next hour',{skip:!hasEdge},async t=>{
 const {browser,module}=await dashboard(t);
 const result=await browser.evaluate(`(async()=>{
  const {mountStatistics}=await import('${module}'),root=document.body,labels=[];
  for(const seconds of [0,59,3569,3570,7169,7170,7200]){
   const period={date:'2026-11-05',range:'day'},data={period,totals:{seconds},games:[],buckets:[],hours:[],weekdays:[],topLookups:[]};
   await mountStatistics(root,{api:async()=>data,env:{locale:'en',esc:String},selection:period});
   await new Promise(r=>setTimeout(r,0));
   labels.push(root.querySelector('[data-p="keys"] > div:nth-child(2) b').textContent);
  }
  return labels;
 })()`);
 assert.deepEqual(result,['0m','1m','59m','1h0m','1h59m','2h0m','2h0m']);
});

test('late statistics requests leave the selected period, panels and loading state intact',{skip:!hasEdge},async t=>{
 const {browser,module}=await dashboard(t);
 const result=await browser.evaluate(`(async()=>{
  const {mountStatistics}=await import('${module}');
  const root=document.body,requests=[],tick=()=>new Promise(r=>setTimeout(r,0));
  /* the periods here only move forward: a request for a period no later than the newest one asked is the key figures
     reading the period before to compare with (2026-12-16), answered at once; the periods shown are answered by the test */
  let newest='';
  const api=(_,period)=>{const answer=()=>({period,buckets:[{day:period.date}],totals:{},games:[],hours:[],weekdays:[],topLookups:[]});
   if(newest&&period.date<=newest)return Promise.resolve(answer());newest=period.date;
   return new Promise((resolve,reject)=>requests.push({done:()=>resolve(answer()),reject}));};
  await mountStatistics(root,{api,env:{locale:'en',esc:String},selection:{range:'month',date:'2026-11-05'}});
  const next=()=>root.querySelector('[data-shift="1"]').click(),keys=root.querySelector('[data-p="keys"]');
  next();requests[1].done();await tick();
  requests[0].done();await tick();
  const label=root.querySelector('[data-label]').textContent;
  next();next();requests[2].reject(Error('old request'));await tick();
  const loading=keys.classList.contains('stg-loading'),staleError=keys.textContent.includes('old request');
  requests[3].done();await tick();
  next();next();requests[5].done();await tick();
  const current=keys.innerHTML;
  requests[4].reject(Error('late failure'));await tick();
  const kept=keys.innerHTML===current;
  next();requests[6].reject(Error('current failure'));await tick();
  return {label,loading,staleError,kept,currentError:keys.textContent.includes('current failure'),finished:!keys.classList.contains('stg-loading')};
 })()`);
 assert.deepEqual(result,{label:'December 2026',loading:true,staleError:false,kept:true,currentError:true,finished:true});
});

test('学习统计的作品列表为文库记录加载封面', {skip:!hasEdge}, async t=>{
 const {browser,module}=await dashboard(t);
 const result=await browser.evaluate(`(async()=>{
  const period={date:'2026-11-05',range:'day'},art=document.createElement('canvas').toDataURL(),requested=[];
  const data={period,totals:{seconds:90},buckets:[],games:[],novels:[{id:'novel-1',title:'図書館',seconds:90,characters:50}]};
  const {mountStatistics}=await import('${module}');
  await mountStatistics(document.body,{selection:period,env:{locale:'zh',esc:String},
   api:async(action,args)=>{if(action==='novel_history_cover'){requested.push(args.id);return {cover:art};}return data;}});
  const panel=document.querySelector('[data-p=books]');
  for(let i=0;i<60&&!panel.querySelector('img.stg-cv');i++)await new Promise(requestAnimationFrame);
  return {title:panel.querySelector('.stg-book b')?.textContent,cover:!!panel.querySelector('img.stg-cv')?.naturalWidth,requested};
 })()`);
 assert.deepEqual(result,{title:'図書館',cover:true,requested:['novel-1']});
});
