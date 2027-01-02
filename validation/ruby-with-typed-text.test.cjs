// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01, 魔法使いの夜（魔法使之夜）(HuneX, not calibrated): the Japanese was typed out bare and all its readings came at once when the sentence was
   finished. Every engine whose rows are drawn as they are typed (page.rowsAsTyped) did the same. Engine records go through the kernel's placement
   with the engine's own uncalibrated profile into the real reader page (headless Edge, off screen), and every frame is looked at: a reading is there
   from the frame its first kanji is, fades in from then on, and never goes away or fades a second time. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const Profiles=require('../core/profiles/index.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const {Matcher}=require('../services/original-text.cjs'),{HookNative}=require('../core/hook-native.cjs');
let chromium=null;try{({chromium}=require('./helpers/playwright.cjs'));}catch{}

const BOTH=['彼女は今日も夜の坂道を歩いていた。','西館の窓に青い灯が見える。'],LAST='誰もいない部屋。',G=30,FADE=240,ROWS=BOTH;
const RUBY=[['彼女','かのじょ'],['今日','きょう'],['夜','よる'],['坂道','さかみち'],['歩','ある'],['西館','にしかん'],['窓','まど'],['青','あお'],['灯','あかり'],['見','み'],['誰','だれ'],['部屋','へや'],['博文','ひろぶみ'],['部','ぶ'],['坂','さか'],['今','いま'],['西','にし']];

test('the script says which sentence the characters typed so far begin, without moving the reading position',()=>{
 const m=new Matcher(['「はい」','「いいえ、違います」','「はい、そうです」','彼女は坂道を','歩いていた。','彼女は泣いた。','彼女は坂道で転んだ。','bg_041'],[]);
 assert.equal(m.begins('「'),null,'nothing read yet, one character says nothing');
 m.match('「はい」');assert.equal(m.last,0);
 assert.equal(m.begins('「').text,'「いいえ、違います」','the next row');
 assert.equal(m.begins('「はい、').text,'「はい、そうです」','or the one after it');
 assert.equal(m.begins('彼女は坂').text,'彼女は坂道を');
 assert.equal(m.begins('彼女は坂道を　歩い').text,'彼女は坂道を歩いていた。','a message over two rows');
 assert.equal(m.begins('「いいえ').next,'「はい、そうです」');assert.equal(m.begins('彼女は笑'),null);assert.equal(m.last,0,'where the reader is did not change');
 m.last=-1;assert.equal(m.begins('彼女は坂'),null,'two sentences begin so');assert.equal(m.begins('彼女は坂道で').text,'彼女は坂道で転んだ。');
});

test('the row goes to the page with its whole sentence; asked once, and again when the game types something else',()=>{
 const asked=[],hooks=Object.create(HookNative.prototype);hooks.originalText={position:()=>3,begins:t=>{asked.push(t);return '夜の坂道'.startsWith(t)?{text:'夜の坂道',ruby:[['坂道','さかみち']]}:null;}};
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m),typedWhole:t=>hooks.typedWhole(t)});p.profile=Profiles.profileFor({engine:'hunex'});p.configure({hookProfile:'embed'},{bound:true,clientWidth:800,clientHeight:600});
 const type=(text,more={})=>p.hook({type:'hookCharRects',engine:'hunex',line:1,hidden:true,typing:true,sw:800,sh:600,viewport:[0,0,0,0],text,rects:[...text].map((_,i)=>[100+i*G,400,G,G]),...more});
 for(const t of ['夜','夜の','夜の坂'])type(t);
 assert.deepEqual(asked,['夜']);assert.deepEqual(sent.at(-1).lines[0].whole,{text:'夜の坂道',ruby:[['坂道','さかみち']]});
 type('夜は');assert.deepEqual(asked,['夜','夜は']);assert.equal(sent.at(-1).lines[0].whole,undefined);
 hooks.originalText=null;type('夜は青');assert.equal(sent.at(-1).lines[0].text,'夜は青','no script: as before');
});

/* mode: script — the script names each row; bare — nothing does; late — it does, and the word splitter takes 700 ms; pieces — the first row stops for a
   click after CUT characters and its second half is a line of its own in the same row; grows — the same, and the engine goes on with its one line */
/* named — the speaker's name opens the row and comes with its first character, as LiveMaker draws it */
const NAMED=['【博文】あれ、いない。','【博文】どこへいった？'];
/* spaced — the same with a space inside the name, and a kanji right after it, all drawn at once */
const SPACED=['【博　文】あれ、いない。','【博　文】窓を見て。'];
/* gaps — the script knows the sentence, and the game draws spaces inside it that the script's sentence is told without */
const GAPS=['【博　文】窓を見た！　誰もいない。','【博　文】西館の窓に、　青い灯が見える。'],bare=s=>s.replace(/\s/g,'');
const CUT=6;
function script(engine,mode){const ROWS=mode==='named'?NAMED:mode==='spaced'?SPACED:mode==='gaps'?GAPS:BOTH,begin=mode==='named'?5:mode==='spaced'?6:1;
 const profile=Profiles.profileFor({engine}),steps=[];let now=[];
 const placement=new OverlayPlacement({send:m=>now.push(m),typedWhole:t=>['bare','burst','told','named','spaced'].includes(mode)?null:(text=>text?{text:bare(text),ruby:text===ROWS[1]?[['灯','ひ']]:[],next:text===ROWS[0]?bare(ROWS[1]):''}:null)((mode==='pieces'?[ROWS[0].slice(0,CUT),ROWS[0].slice(CUT),ROWS[1]]:ROWS).find(r=>bare(r).startsWith(bare(t))))});
 placement.profile=profile;placement.configure({hookProfile:'embed'},{bound:true,clientWidth:1280,clientHeight:720});
 const spoken=engine==='kirikiri'?'krkr':engine/* the name its reports go by */;
 const say=(line,text,y,typing,x=200)=>placement.hook({type:'hookCharRects',engine:spoken,line,hidden:true,...(typing&&{typing}),sw:1280,sh:720,viewport:[0,0,0,0],text,rects:[...text].map((_,i)=>[x+i*G,y,G,G])});
 const step=(after,run)=>{now=[];run();steps.push({after,messages:now.filter(m=>/^textPlace|^lineTokens$/.test(m.type)||m.hookSource)});};
 const sentence=(seq,text,more)=>now.push({...more,hookActive:true,hookSource:text,hookSequence:seq,hookSourceOrigin:'live',hookSourceEngine:spoken,hookSourceLine:seq,...(!['bare','burst','told','named','spaced'].includes(mode)&&text===ROWS[1]&&{hookSourceRuby:[['灯','ひ']]})});
 step(0,()=>{say(1,LAST,300,false);sentence(1,LAST);});
 step(700,()=>placement.hook({type:'hookCharRects',engine:spoken,line:1,hidden:false,rects:[],text:'',sw:1280,sh:720,viewport:[0,0,0,0]}));
 /* two paragraphs of one page: the second is typed under the first once that one was read */
 ROWS.forEach((text,i)=>{
  if(!i&&(mode==='pieces'||mode==='grows')){
   const own=mode==='pieces',chars=[...text],piece=(from,n)=>chars.slice(own?from:0,n).join('');
   for(const [from,to,seq] of [[0,CUT,2],[CUT,chars.length,3]]){const id=own&&from?12:11,at=200+(own?from*G:0);
    for(let n=from+1;n<=to;n++)step(n===1||n===from+1?500:60,()=>say(id,piece(from,n),300,true,at));
    step(60,()=>{say(id,piece(from,to),300,false,at);sentence(seq,chars.slice(0,to).join(''),from?{hookSourceContinues:from}:{});});
   }
   return;
  }
  /* the engine draws the row at once and tells its characters one by one, within a few ms */
  if(mode==='burst'){step(i?900:400,()=>{for(let n=1;n<=text.length;n++)say(22+i,[...text].slice(0,n).join(''),300+i*60,true);});return step(400,()=>{say(22+i,text,300+i*60,false);sentence(22+i,text);});}
  /* the engine hands over the sentence as it begins to type it: the service splits it at once (services/reader.cjs readAhead) */
  for(let n=begin;n<=text.length;n++)step(n===begin?400:60,()=>{if(mode==='told'&&n===1)now.push({type:'lineTokens',text:'　'+text});if(mode==='told'&&n===2)now.push({type:'lineTokens',text:'　'+text,tokens:'split'});say(22+i,[...text].slice(0,n).join(''),300+i*60,true);});
  step(60,()=>{say(22+i,text,300+i*60,false);sentence(22+i,text);});
 });
 steps.push({after:900,messages:[]});
 return {profile,steps};
}
async function play(engine,mode){
 const {profile,steps}=script(engine,mode),browser=await chromium.launch({channel:'msedge',headless:true,args:['--window-position=-32000,-32000']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.route('http://reader.test/**',route=>{const asset=path.join(root,'web',new URL(route.request().url()).pathname);return fs.existsSync(asset)?route.fulfill({path:asset}):route.fulfill({status:404});});
  await page.addInitScript(()=>{let handler;window.__TAURI_INTERNALS__={transformCallback(fn){handler=fn;return 1;},async invoke(cmd,args){if(args?.event==='reader-event'){const l=handler;window.readerEvent=m=>l({payload:m});}
   switch(args?.request?.action){case 'home':return {preferences:{language:'zh',themeMode:'dark'},games:[]};case 'reader_bootstrap':return {engines:[],native:{}};case 'reader_message':return {replies:[]};default:return {};}}};});
  await require('./helpers/edge-page-ready.cjs').openAppPage(page,'reader','http://reader.test/reader/index.html');
  return await page.evaluate(async({profile,steps,RUBY,FADE,mode})=>{const b=window.__megulitChinese,send=window.readerEvent,wait=ms=>new Promise(r=>setTimeout(r,ms));
   const kata=s=>s.replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));const asked=[];
   const split=text=>{const out=[];for(let i=0;i<text.length;){const hit=RUBY.find(([w])=>text.startsWith(w,i));if(hit){out.push({surface:hit[0],reading:kata(hit[1]),pos:'名詞',source:'SudachiDict Full'});i+=hit[0].length;continue;}const c=text[i++];out.push({surface:c,reading:/[ぁ-ヿ]/.test(c)?kata(c):'',pos:'助詞',source:'SudachiDict Full'});}return out;};
   b.localTokenize=async text=>{asked.push(text);await wait(mode==='late'||mode==='told'||mode==='named'&&/ど/.test(text)||mode==='spaced'&&/窓/.test(text)?700:25);return split(text);};
   window.__megulitMode.set('translation');send({bound:true});send({gameProfile:profile});
   b.galLayout({clientX:0,clientY:0,clientWidth:1280,clientHeight:720,readerX:50,readerY:500,readerWidth:1180,readerHeight:190});
   b.galStatus?.({bound:true,interfaceMode:'translation',dialogVisible:true,hookActive:true});
   b.applyGalPreferences({furigana:true,japaneseSize:28,rubyScale:.5,rubyFade:FADE,typewriter:true,typewriterSpeed:35},{persist:false});
   b.textPlaceMode({on:true,game:'1'});await wait(300);
   const html=document.documentElement;while(/megulit-mode-/.test(html.className))await wait(20);html.classList.add('megulit-mode-in-translation');
   const frames=[];let going=true,told=0,step=-1;
   const look=()=>{if(!going)return;const chars={},ruby={};
    for(const t of document.querySelectorAll('.sentence-window .char-token')){const r=t.getBoundingClientRect();if(!r.width||!t.checkVisibility({visibilityProperty:true,opacityProperty:true}))continue;const at=Math.round(r.top+r.height/2)+':'+Math.round((r.left+r.width/2-215)/30);chars[at]=(chars[at]||'')+t.textContent;
     const base=t.closest('.megulit-ruby-base');if(!base||base.querySelector('.char-token')!==t)continue;const s=getComputedStyle(base,'::before');if(s.content==='none'||s.visibility==='hidden')continue;(ruby[at]??=[]).push([base.dataset.megulitReading,Number(s.opacity)]);}
    /* a reading with no kanji under it */
    const alone=[...document.querySelectorAll('.sentence-window .megulit-ruby-base')].filter(x=>{const s=getComputedStyle(x,'::before');return s.content!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&x.checkVisibility({visibilityProperty:true})&&!x.firstElementChild.getBoundingClientRect().width;}).map(x=>x.dataset.megulitReading);
    frames.push({t:performance.now(),step,chars,ruby,alone});requestAnimationFrame(look);};
   requestAnimationFrame(look);
   for(const s of steps){const seen=frames.length;await wait(s.after);while(frames.length<seen+2)await wait(4);for(const m of s.messages)send(m.tokens==='split'?{...m,tokens:split(m.text)}:m);step++;}
   going=false;return {frames,asked};},{profile,steps,RUBY,FADE,mode});
 }finally{await browser.close();}
}
/* every word with a reading on the two rows: [position, the kanji, reading] */
const wordsOf=rows=>rows.flatMap((row,i)=>{const out=[],cells=[...row].flatMap((c,k)=>/\s/.test(c)?[]:[k]),text=bare(row);for(let k=0;k<text.length;){const hit=RUBY.find(([w])=>text.startsWith(w,k));if(hit){out.push([(315+i*60)+':'+cells[k],hit[0],hit[0]==='灯'?'ひ':hit[1]]);k+=hit[0].length;}else k++;}return out;}),WORDS=wordsOf(ROWS);
function checkTyping(frames){
 const from=frames.findIndex(f=>f.step===1),own=frames.slice(from);let most=0;
 for(const f of own){const n=Object.keys(f.chars).length;assert.ok(n>=most||f.step<=1,'no character goes away: '+n+' after '+most+' at step '+f.step);if(f.step>1)most=Math.max(most,n);assert.deepEqual(f.alone,[],'no reading before its kanji');assert.ok(Object.values(f.chars).every(c=>c.length===1),'nothing is drawn twice');}
 assert.equal(most,ROWS.join('').length);return own.filter(f=>f.step>1);
}
/* a reading that came stays, and comes once */
function once(own,at,reading){
 let top=0;for(const f of own){const r=f.ruby[at];if(!r){assert.equal(top,0,reading+' went away at step '+f.step);continue;}assert.equal(r.length,1);if(r[0][0]!==reading&&!top)continue;assert.equal(r[0][0],reading);assert.ok(r[0][1]>=top-.02,reading+' faded again: '+r[0][1]+' after '+top+' at step '+f.step);top=Math.max(top,r[0][1]);}
 assert.equal(top,1,reading+' is there in the end');
}
for(const engine of ['hunex','kirikiri'])test(engine+': the script knows the sentence: each reading comes in together with its kanji, once',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play(engine,'script'),own=checkTyping(frames);
 for(const [at,word,reading] of WORDS){
  const first=own.findIndex(f=>f.chars[at]),f=own.slice(first);assert.ok(first>=0,word);
  /* the very first word is asked for when its first character comes: the word splitter takes its 25 ms. The next row is asked for ahead */
  const there=f.findIndex(x=>x.ruby[at]),wait=f[there]?.t-f[0].t;assert.ok(there>=0&&(at==='315:0'?wait<=120:there===0),word+': the reading came '+wait+' ms after the kanji');
  const begun=f[there].ruby[at][0][1],full=f.find(x=>x.ruby[at]?.[0][1]===1);assert.ok(begun<.6,word+' fades in, it began at '+begun);
  assert.ok(full.t-f[there].t>=FADE*.5&&full.t-f[there].t<=FADE*3,word+' took '+(full.t-f[there].t)+' ms');
  once(own,at,reading);
 }
});
/* 2027-01-02 (a third of the games of the cloud runs): one space in a row and the script's sentence was not known for it any more; its words were read one by
   one again, each after the characters behind it */
test('a space the game draws inside a row: the script\'s sentence is still known, each reading comes in together with its kanji',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex','gaps'),own=frames.slice(frames.findIndex(f=>f.step===1)).filter(f=>f.step>1),words=wordsOf(GAPS);
 assert.equal(words.length,10);
 for(const [at,word,reading] of words){
  const first=own.findIndex(f=>f.chars[at]),f=own.slice(first);assert.ok(first>=0,word);
  const there=f.findIndex(x=>x.ruby[at]),wait=f[there]?.t-f[0].t;assert.ok(there>=0&&(at.startsWith('315:')?wait<=120:there===0),word+' at '+at+': the reading came '+wait+' ms after the kanji');
  once(own,at,reading);
 }
});
for(const mode of ['pieces','grows'])test(mode+': a row that goes on after a click keeps the readings of its first half as they are',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex',mode),own=checkTyping(frames);
 for(const [at,word,reading] of WORDS){
  const f=own.slice(own.findIndex(x=>x.chars[at])),there=f.findIndex(x=>x.ruby[at]),wait=f[there]?.t-f[0].t;assert.ok(wait<=120,word+': the reading came '+wait+' ms after the kanji');
  assert.ok(f[there].ruby[at][0][1]<.6,word+' fades in');once(own,at,reading);
 }
});
test('no script: a word gets its reading once it has ended, while the sentence is still typed',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames,asked}=await play('hunex','bare'),own=checkTyping(frames);
 for(const [at,word,reading] of WORDS.filter(w=>w[1]!=='灯')){
  const k=Number(at.split(':')[1])+word.length-1,end=at.replace(/:.*/,':'+(k+2)),typed=own.findIndex(f=>f.chars[end]),there=own.findIndex(f=>f.ruby[at]);
  if(typed>=0)assert.ok(there>=0&&own[there].t-own[typed].t<=300,word+': '+(own[there]?.t-own[typed].t)+' ms after it ended');
  once(own,at,reading);
 }
 assert.ok(asked.length&&asked.length<=WORDS.length+5,'about one question a word, and none a character, for its underlines either: '+asked.join(' / '));
});
/* 2027-01-02 (a LiveMaker game, cloud run): every sentence begins with the speaker's name, and the whole row waited up to 50 ms for the reading of a name that had been
   read in the sentence before; the box stood empty 84 to 133 ms. Here the second row's words take 700 ms: its name does not wait for them */
test('a speaker\'s name that was read before has its reading from the first frame, whatever the rest of the row waits for',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex','named'),own=frames.slice(frames.findIndex(f=>f.step===1)),at='375:1',f=own.find(x=>x.chars[at]);
 assert.ok(own.some(x=>x.ruby['315:1']?.[0][0]==='ひろぶみ'),'the name of the first row was read');
 assert.ok(f,'the second row came');assert.equal(f.ruby[at]?.[0][0],'ひろぶみ','the name came without its reading');
});
test('the name does not wait for the kanji the game draws together with it',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex','spaced'),own=frames.slice(frames.findIndex(f=>f.step===1)),at='375:1',f=own.find(x=>x.chars[at]);
 assert.ok(own.some(x=>x.ruby['315:1']?.[0][0]==='ひろぶみ'),'the name of the first row was read');
 assert.ok(f,'the second row came');assert.equal(f.ruby[at]?.[0][0],'ひろぶみ','the name came without its reading');
 assert.ok(!f.chars['375:5'],'the name waited for the word after it');assert.ok(own.some(x=>x.chars['375:5']),'the word after it came');
});
test('readings that come late keep no character waiting',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex','late'),own=checkTyping(frames);
 ROWS.forEach((text,i)=>{for(let k=0;k<text.length;k++){const at=(315+i*60)+':'+k,told=2+(i?ROWS[0].length+1:0)+k,step=own.find(f=>f.step>=told),seen=own.find(f=>f.chars[at]);assert.ok(seen.t-step.t<=100,text[k]+' waited '+(seen.t-step.t)+' ms');}});
 for(const [at,,reading] of WORDS)once(own,at,reading);
});
/* 2027-01-02, マブラヴ（Muv-Luv） (rUGP): a row drawn at once stood there for 0.2 s as its first few characters, and its readings came later still */
test('no script, a row drawn at once: it comes whole, with its readings, within 0.1 s',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames}=await play('hunex','burst'),own=checkTyping(frames);
 ROWS.forEach((text,i)=>{
  const mine=f=>Object.keys(f.chars).filter(at=>at.startsWith((315+i*60)+':')).length,told=own.find(f=>f.step>=2+i*2),first=own.find(mine);
  assert.equal(mine(first),text.length,'the first frame shows all of '+text);assert.ok(first.t-told.t<=100,text+' waited '+(first.t-told.t)+' ms');
  for(const [at,word] of WORDS.filter(w=>w[0].startsWith((315+i*60)+':')))assert.ok(first.ruby[at],word+' has its reading in that frame');
 });
});
/* ほたるゆき（萤雪） (NScripter): each part that was typed was a question of its own, in front of the one for the whole sentence, on a machine that took 0.5 s for the
   first answer; the sentence had been handed over, and asked for, before its first character was drawn */
test('the sentence is being split already: nothing else is asked for, and each reading comes together with its kanji',{skip:!chromium&&'playwright-core unavailable',timeout:90000},async()=>{
 const {frames,asked}=await play('hunex','told'),own=checkTyping(frames);
 assert.deepEqual(asked.filter(text=>text!==LAST),[],'asked for again');
 for(const [at,word,reading] of WORDS.map(w=>w[1]==='灯'?[w[0],w[1],'あかり']:w)){
  const last=at.replace(/\d+$/,k=>Number(k)+word.length-1),f=own.slice(own.findIndex(x=>x.chars[last])),there=f.findIndex(x=>x.ruby[at]);
  assert.ok(there>=0&&f[there].t-f[0].t<=40,word+': the reading came '+(f[there]?.t-f[0].t)+' ms after the last of its kanji');once(own,at,reading);
 }
});
