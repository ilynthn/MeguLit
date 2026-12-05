'use strict';
/* QQ #1139 (2026-11-23): a phrase selected by dragging (or a long press) is looked up word by word but never translated. The card
   now shows 选区翻译 from the same translation chain as the lines, without touching the lines' context, cache or backfill. */
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');

test('a detached phrase uses the recent lines as context but never becomes one of them',async()=>{
 const {createTranslationService}=require('../core/providers.cjs'),calls=[];
 const translator=createTranslationService(async(url,request)=>{calls.push(JSON.parse(request.body));return {ok:true,json:async()=>({choices:[{message:{content:'译文'+calls.length}}]})};},'fixture-key');
 const common={provider:'gpt',contextEnabled:true,contextLines:4};
 await translator.translate('一行目のセリフ。',common);
 await translator.translate('二行目のセリフだ。',common);
 await translator.translate('セリフだ',{...common,detached:true});
 await translator.translate('三行目のセリフです。',common);
 const text=call=>JSON.stringify(call.messages);
 assert.ok(text(calls[2]).includes('二行目のセリフだ。'),'the phrase sees the line it came from');
 assert.ok(!text(calls[3]).includes('"セリフだ"')&&!/source[^}]*セリフだ"/.test(text(calls[3])),'the next line does not see the phrase as a line');
 assert.ok(text(calls[3]).includes('二行目のセリフだ。'),'the game lines stay its context');
});
test('the reader translates a selection without treating it as a historical line',async()=>{
 const {Reader}=require('../services/reader.cjs');
 const reader=Object.create(Reader.prototype),requests=[];
 const translator={
  hasKey:()=>true,
  async translate(text,{provider,detached,historical}){
   requests.push({text,provider,detached,historical});
   return '选中的词';
  },
 };
 Object.assign(reader,{
  runtime:{libraryOnly:()=>false},
  prefs:()=>({provider:'gpt',learnerLanguage:'zh'}),
  zeroLatencyEnabled:()=>false,
  loadKeys(){},
  translator:()=>translator,
 });
 const {replies}=await reader.message({
  type:'lookupTranslate',id:7,args:{text:'その選んだ言葉を使う。',start:2,end:7},
 });
 assert.deepStrictEqual(requests,[{text:'選んだ言葉',provider:'gpt',detached:true,historical:false}]);
 assert.deepStrictEqual(replies,[{
  method:'lookupDeliver',args:[7,{text:'选中的词',kind:'translation',source:'api',provider:'gpt'},''],
 }]);
});
test('the lookup card asks for and shows 选区翻译 for a drag selection only',()=>{
 const s=read('web/reader/modules/selection.js');
 assert.match(s,/send\(\{type:'lookupTranslate',id,args:\{text:args\.text,start:args\.start,end:args\.end\}\}\)/);
 assert.match(s,/const drag=!result;\s*if\(drag&&\[\.\.\.String\(args\.text\|\|''\)\]\.slice\(args\.start,args\.end\)\.join\(''\)\.trim\(\)\)\{const label='选区翻译'/);
 assert.match(s,/card\.append\(top,actions,ai,translated,body,origin\)/,'after the AI result box, so the AI buttons keep reading their own box');
 assert.match(s,/translateSelection\(mine\)\.then\(value=>\{if\(current!==mine\|\|!card\)return;/,'an answer for a closed or replaced card is dropped');
});
test('closing the card drops its selection translation, so queued attempts and fallbacks stop (Codex #1175)',()=>{
 const reader=read('services/reader.cjs');
 assert.match(reader,/case 'lookupCancel':this\.lookup\+\+;this\.lookupTranslation=\(this\.lookupTranslation\|\|0\)\+1;/);
});
test('the selection translation is never rewritten by polish.js as AI explanation rows (RRFZ #1175)',()=>{
 const s=read('web/reader/modules/selection.js'),polish=read('web/reader/modules/polish.js');
 const block=/const label='选区翻译';[^]*?选区翻译失败'\)\);place\(\);\}\);\}/.exec(s);
 assert.ok(block,'selection translation block found');
 const make=/const line=\(cls,text\)=>\{(const n=el\('div',cls,text\);n\.dataset\.mgLines='1';return n;)\}/.exec(block[0]);
 assert.ok(make,'every line of the box is created marked');
 const line=new Function('el','return (cls,text)=>{'+make[1]+'}')((tag,cls,text)=>({tag,className:cls,textContent:text,dataset:{}}));
 assert.equal(line('','注意：这是译文').dataset.mgLines,'1');
 assert.equal((block[0].match(/el\('div'/g)||[]).length,1,'no unmarked div is put in the box');
 assert.equal((block[0].match(/line\('/g)||[]).length,4,'pending, answer, fallback detail and error lines all marked');
 for(const m of polish.matchAll(/document\.querySelectorAll\('\.megulit-ai-result > div([^']*)'\)/g))assert.equal(m[1],':not([data-mg-lines])','polish skips marked boxes');
});

test('超过半分钟的原引擎结果和认证失败后的回退仍能显示在打开的选区卡里', async t => {
 const edge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));
 if(!edge)return t.skip('Edge not installed');
 const profile=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'selection-wait-'));
 const browser=await require('./library-views-perf.cjs').startEdge(profile);
 t.after(async()=>{try{await browser.stop();}finally{fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}});
 const {waitForReader}=require('./helpers/novel-reader-test.cjs');
 for(const [elapsed,source] of [[31000,{provider:'claude'}],[70000,{provider:'microsoft',fallback:{from:'claude',reason:'auth'}}]]){
  await browser.send('Page.navigate',{url:'about:blank'});
  await browser.evaluate(`window.__megulitChinese={localLookup:async()=>({surface:'朝',entries:[],selection_analysis:{parts:[]}}),options:()=>({})};
   const timers=new Map(),realSet=window.setTimeout.bind(window),realClear=window.clearTimeout.bind(window);
   window.setTimeout=(fn,ms,...args)=>{if(ms<30000)return realSet(fn,ms,...args);const id={};timers.set(id,{fn,ms});return id;};
   window.clearTimeout=id=>{if(!timers.delete(id))realClear(id);};
   window.elapse=ms=>{for(const [id,item] of timers)if(item.ms<=ms){timers.delete(id);item.fn();}};
   window.__megulitTranslateRequest=json=>{const m=JSON.parse(json);if(m.type==='lookupTranslate')window.phraseId=m.id;};`);
  await browser.evaluate(read('web/reader/modules/selection.js'));
  await browser.evaluate("window.__megulitChinese.lookupRange({text:'朝',start:0,end:1,rects:[{left:200,top:100,bottom:130,right:230,width:30,height:30}]});true");
  await waitForReader(browser,'Boolean(window.phraseId)');
  await browser.evaluate(`window.elapse(${elapsed});window.__megulitChinese.lookupDeliver(window.phraseId,${JSON.stringify({...source,kind:'translation',text:'清晨'})},'');true`);
  const shown=await browser.evaluate("document.querySelector('.megulit-selection-translation').textContent");
  assert.match(shown,/清晨/);
  assert(shown.toLowerCase().includes(source.provider));
 }
});
