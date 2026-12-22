// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-22 学习 → 五十音 with the interface in English or Japanese: the lesson, chart, practice, play, results, log and
   kanji pages still read Chinese (a few hundred strings). They now take their words from web/kana/i18n.js, picked by
   <html lang> like the kana index. Here: the three tables have the same keys, the English one holds no Chinese and the
   Japanese one no simplified-only characters, every stored code (run.why / run.ended) is named; then each page opened
   for real (headless Edge, the kana module mounted with its styles, service stubbed, no user directory touched) shows
   no Chinese in English and no simplified Chinese in Japanese, in its text and its aria-label / title / placeholder.
   The voice switch (.kn-voice) is checked by kana-voice-picker-language.test.cjs. */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const KANA=path.join(__dirname,'..','web','kana');
const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(p=>p&&fs.existsSync(p));

const HAN=/[\u4e00-\u9fff]/;
/* simplified forms Japanese never uses (its own forms differ): one of them in Japanese text is Chinese left behind */
const SIMPLIFIED='个题错对练习发这们还时间读写课复级认识辨进选击键盘页长浊后说话记录历换转实动现样为么让给过头边东车鸟鱼龙书专丝两乐买云产亲众优伞传伤罗马显应该设计词语听门开关网络单准难战种机结续见种类别图标试';
const SIMPLE_RE=new RegExp('['+[...new Set(SIMPLIFIED.replace(/写/g,''))].join('')+']');
const importKana=file=>import(pathToFileURL(path.join(KANA,file)).href);

/* every string a table can show: plain values, list items, and what each function returns for sample arguments */
function texts(value,out=[]){
 if(typeof value==='string')out.push(value);
 else if(typeof value==='function'){for(const args of [[3,'X','Y','Z','W'],[1,true,'X'],['X',false,'Y']]){let r;try{r=value(...args.slice(0,Math.max(1,value.length)));}catch{continue;}if(typeof r==='string')out.push(r);}}
 else if(Array.isArray(value))value.forEach(v=>texts(v,out));
 else if(value&&typeof value==='object')Object.values(value).forEach(v=>texts(v,out));
 return out;
}
function shape(value){
 if(typeof value==='function')return 'fn';
 if(Array.isArray(value))return value.map(shape);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,shape(value[k])]));
 return typeof value;
}

test('kana pages: the zh / en / ja tables have the same keys, English has no Chinese, Japanese no simplified Chinese',async()=>{
 const I=await importKana('i18n.js'),D=await importKana('data.js');
 const {zh,en,ja}=I.STRINGS;
 assert.deepEqual(shape(en),shape(zh),'English table: same keys, lists and functions as Chinese');
 assert.deepEqual(shape(ja),shape(zh),'Japanese table: same keys, lists and functions as Chinese');
 /* the only Han characters in English are the title of the recommended game 漢字でGO! */
 for(const s of texts(en))assert.doesNotMatch(s.replace(/漢字でGO!/g,''),HAN,'English: '+s);
 for(const s of texts(ja))assert.doesNotMatch(s,SIMPLE_RE,'Japanese: '+s);
 for(const s of texts(en.games.cfg))assert.ok(s.length<=90,'English practice rules stay short: '+s);
 /* stored run codes (play.js writes them) are named in every language */
 const play=fs.readFileSync(path.join(KANA,'views','play.js'),'utf8');
 for(const code of ['段错','行错','行段都错','超时','前一个错','后一个错','平片写反','写错','选错'])assert.ok(play.includes('"'+code+'"'),'play.js still writes '+code);
 for(const t of [zh,en,ja]){assert.deepEqual(Object.keys(t.common.why).sort(),['段错','行错','行段都错','超时','前一个错','后一个错','平片写反','写错','选错'].sort());assert.deepEqual(Object.keys(t.common.ended).sort(),['答完','时间到','错满 3 次'].sort());}
 /* tips and notes: the same keys as the Chinese in data.js */
 const groups=D.CONF_GROUPS.map(g=>g.join('-'));
 for(const l of ['en','ja']){
  assert.deepEqual(Object.keys(I.CONF_TIP_I18N[l]).sort(),Object.keys(D.CONF_TIP).sort(),l+' look-alike tips');
  assert.ok(groups.every(g=>g in I.CONF_TIP_I18N[l]),l+' tip for every look-alike group');
  assert.deepEqual(Object.keys(I.SOUND_NOTE_I18N[l]).sort(),Object.keys(D.SOUND_NOTE).sort(),l+' pronunciation notes');
 }
 for(const s of texts([I.CONF_TIP_I18N.en,I.SOUND_NOTE_I18N.en,I.GLOSS.en]))assert.doesNotMatch(s,HAN,'English: '+s);
 for(const s of texts([I.CONF_TIP_I18N.ja,I.SOUND_NOTE_I18N.ja,I.GLOSS.ja]))assert.doesNotMatch(s,SIMPLE_RE,'Japanese: '+s);
 /* every word meaning on these pages (data.js and the chart's own lists) has an English gloss */
 const gojuon=fs.readFileSync(path.join(KANA,'views','gojuon.js'),'utf8');
 const local=[...gojuon.matchAll(/^const WORD_[HK]=(\{[^]*?\});\r?$/gm)].flatMap(m=>Object.values(Function('return '+m[1])()).map(v=>v[1]));
 assert.ok(local.length>150,'the chart lists its words');
 const glosses=[...Object.values(D.WORD_H).map(v=>v[2]),...Object.values(D.WORD_K).map(v=>v[1]),...D.LESSONS.flatMap(l=>(l.pairs||[]).map(p=>p[2])),...local];
 for(const g of new Set(glosses))assert.ok(I.GLOSS.en[g],'English gloss for 「'+g+'」');
 /* special-row labels: one per row of the chart */
 const rows=[...gojuon.matchAll(/^ \["([^"]+)","",\[/gm)].map(m=>m[1]);
 assert.equal(rows.length,7);
 for(const t of [zh,en,ja])assert.deepEqual(Object.keys(t.gojuon.special).sort(),rows.slice().sort());
});

test('kana pages: hints, lesson titles and word meanings follow the interface language',async()=>{
 const D=await importKana('data.js');
 const at=lang=>{globalThis.document={documentElement:{lang}};};
 try{
  at('en');
  for(const k of [...D.SEION_LIST,...D.DAKU_LIST,...D.YOON_LIST,...D.SPECIAL_K,'っ'])assert.doesNotMatch(D.hintOf(k).replace(/「[^」]*」/g,''),HAN,'English hint for '+k+': '+D.hintOf(k));
  for(const L of D.LESSONS)assert.doesNotMatch(D.lessonTitle(L.title),HAN,'English lesson title '+L.title);
  assert.equal(D.wordOf('あ')[2],'rain');
  assert.equal(D.romaLabel(D.romaOf('ー')),'(long)');
  at('ja');
  for(const k of [...D.SEION_LIST,...D.DAKU_LIST,...D.YOON_LIST,...D.SPECIAL_K,'っ'])assert.doesNotMatch(D.hintOf(k),SIMPLE_RE,'Japanese hint for '+k+': '+D.hintOf(k));
  for(const L of D.LESSONS)assert.doesNotMatch(D.lessonTitle(L.title),SIMPLE_RE,'Japanese lesson title '+L.title);
  assert.equal(D.wordOf('あ')[2],'','Japanese: the example word needs no meaning');
  at('zh-CN');
  assert.equal(D.wordOf('あ')[2],'雨');
  assert.match(D.hintOf('し'),/读 shi，不是 si/);
 }finally{delete globalThis.document;}
});

test('kana pages: every page reads English / Japanese with no Chinese left',{skip:!hasEdge&&'Edge not installed',timeout:240000},async t=>{
 const {startEdge,startWeb}=require('./library-views-perf.cjs');
 const root=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-kana-i18n-'));let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb();browser=await startEdge(path.join(root,'edge'));
 await browser.send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
 await browser.send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/index.html'});
 for(let i=0;i<200&&!(await browser.evaluate('document.readyState==="complete"').catch(()=>false));i++)await new Promise(r=>setTimeout(r,50));
 const tour=lang=>browser.evaluate(`(async()=>{
  document.documentElement.lang=${JSON.stringify(lang)};
  /* timers run 40× faster so a lesson can be answered through to its end */
  if(!window.__fastTimers){const st=window.setTimeout.bind(window);window.setTimeout=(f,d,...a)=>st(f,(d||0)/40,...a);window.__fastTimers=1;}
  const D=await import('/kana/data.js'),{mountKana}=await import('/kana/kana.js');
  const now=Date.now(),day=864e5,log=(k,ok,why,t=2)=>({k,show:k,ok,why:ok?'':why,t,limit:null,hint:!ok&&why==='写错',brk:D.isBreak(k),br:null,streak:0});
  const whys=['段错','行错','行段都错','超时','前一个错','后一个错','平片写反','写错','选错'];
  const runs=[
   {id:now-3000,at:'',G:'pos',D:'std',script:'h',only:[],score:80,secs:65,best:3,ended:'答完',log:[...whys.map((w,i)=>log('あいうえおかきくけ'[i],false,w)),log('こ',true),log('シ',true),log('ツ',false,'写错')]},
   {id:now-2000,at:'',G:'conv',D:'chal',script:'m',only:[],score:90,secs:90,best:5,ended:'时间到',log:[log('か',true),log('ぬ',false,'写错')]},
   {id:now-1000,at:'',G:'seq',D:'intro',script:'h',only:['ね'],score:100,secs:20,best:2,ended:'错满 3 次',log:[log('ね',true,'',1)]}
  ];
  const data={mastery:{あ:3,い:2,う:1,か:2,シ:1},boxes:{あ:{box:2,due:now-1},い:{box:1,due:now+day}},runs,applied:[],lessons:{h0:now-day},prefs:{volume:0,voice:'ai'}};
  const api=async(c)=>{if(c==='kana_progress')return structuredClone(data);if(c==='kana_game_words')return {words:{}};if(c==='kana_progress_save')return {};throw Error('offline');};
  document.body.innerHTML='<div id="kana-target"></div>';
  const target=document.getElementById('kana-target');
  await mountKana(target,{api,invoke:null,toast(){},start:'index'});
  const host=target.querySelector('.kana-host'),sr=host.shadowRoot,kroot=sr.querySelector('.kana-root');
  const wait=ms=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,ms)));
  const view=()=>sr.querySelector('.kn-view');
  const go=async url=>{const before=view().firstElementChild,a=document.createElement('a');a.href=url;kroot.append(a);a.click();a.remove();for(let i=0;i<600&&view().firstElementChild===before;i++)await new Promise(r=>requestAnimationFrame(r));await wait(60);};
  const click=async sel=>{const b=view().querySelector(sel);if(b){b.click();await wait(30);}return !!b;};
  const key=async k=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,composed:true}));await wait(30);};
  const seen=[];
  const grab=label=>{
   const parts=[];
   const walk=n=>{for(const c of n.childNodes){
    if(c.nodeType===3){const s=c.textContent.trim();if(s)parts.push(s);}
    else if(c.nodeType===1){if(c.closest('svg,style,script,.kn-voice'))continue;for(const a of ['aria-label','title','placeholder','data-rare'])if(c.getAttribute(a))parts.push(c.getAttribute(a));walk(c);}
   }};
   walk(view());
   const cs=getComputedStyle(view().querySelector('.cell.rare')||document.body,'::after').content;if(cs&&cs!=='none'&&cs!=='normal')parts.push(cs.replace(/^"|"$/g,''));
   seen.push([label,parts.join(' ¦ ')]);
  };
  grab('index');
  /* lessons: a row lesson through to the end, a 促音 pair lesson, a loanword lesson */
  for(const id of ['h1','s0','sk1']){
   await go('lesson.html?id='+id);grab('lesson '+id+' learn');
   for(let i=0;i<12&&view().querySelector('#nx');i++)await click('#nx');
   for(let i=0;i<120&&view().querySelector('.choice');i++){
    const big=view().querySelector('.prompt .big'),ch=[...view().querySelectorAll('.choice')];
    let pick=ch[0];
    if(big&&!big.classList.contains('latin')){const r=D.toRomaji(big.textContent);pick=ch.find(b=>b.textContent.endsWith(r))||pick;}
    else if(big){pick=ch.find(b=>D.toRomaji(b.textContent.slice(1))===big.textContent)||pick;}
    pick.click();await wait(10);if(i===2)grab('lesson '+id+' quiz');
    for(let w=0;w<40&&view().querySelector('.choice.right');w++)await wait(15);
   }
   grab('lesson '+id+' done');
  }
  /* the chart: every category and script, a cell of each kind */
  await go('gojuon.html');
  for(const s of ['h','k'])for(const c of ['seion','daku','yoon','special']){
   view().querySelector('#script button[data-v="'+s+'"]').click();view().querySelector('#cat button[data-v="'+c+'"]').click();await wait(20);
   const cells=[...view().querySelectorAll('#table .cell')];
   for(const cell of [cells[0],cells[cells.length-1],cells[Math.floor(cells.length/2)]]){if(cell){cell.click();await wait(20);grab('gojuon '+s+' '+c+' '+cell.querySelector('.k').textContent);}}
  }
  await go('gojuon.html?k=ん');grab('gojuon ん');await go('gojuon.html?k=ぢ');grab('gojuon ぢ');
  /* practice: each game at each difficulty */
  await go('games.html');
  for(const g of [0,1,2])for(const d of [0,1,2,3]){view().querySelectorAll('.game')[g].click();await wait(10);view().querySelectorAll('.diff')[d].click();await wait(10);grab('games '+g+' '+d);}
  /* play: each game, choices and typed answers, hint, kana keyboard, a wrong answer */
  for(const q of ['g=pos&d=intro&s=h','g=pos&d=chal','g=seq&d=intro&s=h','g=seq&d=adv','g=conv&d=intro&s=k','g=conv&d=std&s=h','g=conv&d=adv&s=m']){
   await go('play.html?'+q);grab('play '+q);
   await click('#hintBtn');grab('play '+q+' hint');
   if(await click('#vkBtn'))grab('play '+q+' keyboard');
   const inp=view().querySelector('#ans');
   if(inp){inp.value='ｶ';view().querySelector('#submit').click();await wait(20);grab('play '+q+' typed');inp.value='ん';view().querySelector('#submit').click();await wait(20);}
   else if(view().querySelector('[data-row]')){await click('[data-row]');await click('[data-dan]');}
   else await click('#opts .ch');
   grab('play '+q+' answered');
  }
  /* results of the run with every kind of mistake, then the log */
  for(const r of runs){await go('results.html?run='+r.id);const bar=view().querySelector('.qc');if(bar){bar.dispatchEvent(new MouseEvent('mouseenter'));await wait(10);}grab('results '+r.G);}
  await go('records.html');grab('records');view().querySelector('#scr button[data-v="k"]')?.click();await wait(10);grab('records kata');
  await go('kanji.html');grab('kanji');
  await go('index.html');
  return JSON.stringify(seen);
 })()`);
 /* Japanese teaching content may show kanji in English: example words, kanji origins of kana, 漢字でGO!, and the
    decorative Japanese marks (壱 弐 参, the 復 新 進 seals, 漢) */
 const D=await importKana('data.js');
 const allowed=new Set([...Object.values(D.WORD_H).map(v=>v[0]).join(''),...Object.values(D.ORIGIN_H).join(''),...Object.values(D.ORIGIN_K).join(''),...'漢字壱弐参復新進']);
 const en=JSON.parse(await tour('en'));
 assert.ok(en.length>80,'pages visited: '+en.length);
 for(const [label,text] of en){
  const left=[...text].filter(c=>HAN.test(c)&&!allowed.has(c));
  assert.deepEqual(left,[],`English · ${label}: Chinese left in 「${text.slice(0,400)}」`);
  assert.doesNotMatch(text,SIMPLE_RE,`English · ${label}: ${text.slice(0,400)}`);
 }
 const ja=JSON.parse(await tour('ja'));
 for(const [label,text] of ja)assert.doesNotMatch(text,SIMPLE_RE,`Japanese · ${label}: ${text.slice(0,400)}`);
 assert.ok(ja.some(([,x])=>/練習/.test(x))&&ja.some(([,x])=>/五十音図/.test(x)),'Japanese pages show Japanese');
 const zh=JSON.parse(await tour('zh-CN'));
 assert.ok(zh.some(([,x])=>/个人最佳/.test(x))&&zh.some(([,x])=>/学习手帐/.test(x)),'Chinese pages unchanged');
});
