'use strict';
/* README screenshots: 阅读层 (web/reader) and the Alt+T panel, drawn by the real reader page in headless Edge.
   No game and no desktop app: the Tauri transport is a stub that answers like the service would, over invented demo text.
   Usage: node tools/readme-shots/shots-reader.cjs [reader|altt ...] */
const {openDemo,sleep}=require('./lib.cjs');
const want=process.argv.slice(2).filter(a=>!a.startsWith('-')&&!/^\d+x\d+$/.test(a));
const run=n=>!want.length||want.includes(n);

/* the service side of the reader: nothing real, nothing on disk */
const STUB=`(()=>{window.__sent=[];localStorage.clear();
 window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=args&&args.request||{};
  if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};
  if(r.action==='reader_message'){const m=r.message||{};window.__sent.push(m);
   if(m.id&&typeof m.text==='string'&&!m.type)return {replies:[{method:'deliver',args:[m.id,(window.__TR||{})[m.text]||'',''] }]};
   if(m.type==='v4'&&m.action==='word')return {replies:[{method:'v4Deliver',args:[m.id,{reading:'よる',surface:'夜',pitch:[1],pitchSource:'UniDic',pronunciationForm:'surface'},'']}]};
   return {replies:[]};}return {};}};})();`;

/* 星降る丘の約束 (invented): a scene on the hill, three speakers, a choice */
const SCENE={
 line:'「約束の星が降る夜、ここでもう一度会いましょう」',
 speaker:'ひなた',color:'#ffb3d4',
 tr:'“在约定的流星坠落之夜，我们在这里再见一面吧。”',
 choices:[{jp:'「もちろん、必ず行くよ」',cn:'“当然，我一定会去。”'},{jp:'「その前に、君の名前を教えて」',cn:'“在那之前，告诉我你的名字。”'},{jp:'黙って星空を見上げる',cn:'默默地仰望星空'}]};

const BACKDROP=`(()=>{const f=document.createElement('div');f.id='demo-backdrop';f.style.cssText='position:fixed;inset:0;z-index:-2147483647;pointer-events:none;overflow:hidden';
 f.innerHTML='<svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><defs>'
 +'<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1f4a"/><stop offset=".55" stop-color="#5a4a86"/><stop offset=".8" stop-color="#d98a8e"/><stop offset="1" stop-color="#f3b98a"/></linearGradient>'
 +'<radialGradient id="moon"><stop offset="0" stop-color="#fff8e0" stop-opacity=".95"/><stop offset=".25" stop-color="#fff2c8" stop-opacity=".5"/><stop offset="1" stop-color="#fff2c8" stop-opacity="0"/></radialGradient></defs>'
 +'<rect width="1600" height="900" fill="url(#sky)"/><circle cx="1180" cy="190" r="190" fill="url(#moon)"/><circle cx="1180" cy="190" r="46" fill="#fff6dc"/>'
 +'<g fill="#fff" id="stars"></g>'
 +'<path d="M0 640 C220 560 380 580 560 620 S900 600 1100 560 1400 540 1600 590 V900 H0Z" fill="#3b3466"/>'
 +'<path d="M0 720 C260 650 460 690 700 700 S1180 650 1600 700 V900 H0Z" fill="#2a2650"/>'
 +'<path d="M0 800 C300 760 520 790 800 790 S1300 760 1600 800 V900 H0Z" fill="#1c1a3a"/>'
 +'<g fill="#171533"><path d="M300 700 q-6 -90 0 -170 q6 80 0 170z"/><circle cx="300" cy="500" r="64"/><circle cx="262" cy="540" r="44"/><circle cx="342" cy="538" r="46"/></g>'
 +'</svg>';document.body.prepend(f);
 let s='',seed=7;const rnd=()=>(seed=(seed*9301+49297)%233280)/233280;for(let i=0;i<90;i++)s+='<circle cx="'+(rnd()*1600).toFixed(0)+'" cy="'+(rnd()*420).toFixed(0)+'" r="'+(0.6+rnd()*1.6).toFixed(1)+'" opacity="'+(0.35+rnd()*.6).toFixed(2)+'"/>';
 f.querySelector('#stars').innerHTML=s;})()`;


/* the game's own dialogue box, name plate and option buttons are the game's, not the reader's: a demo paints stand-ins so the reader's layer sits on something like a game */
const FAKE_UI=(name,items)=>'(()=>{const w=document.createElement("div");w.id="demo-ui";w.style.cssText="position:fixed;inset:0;z-index:-2147483646;pointer-events:none";'
 +'const mk=(css,txt)=>{const n=document.createElement("div");n.style.cssText=css;if(txt)n.textContent=txt;w.append(n);return n;};'
 +'mk("position:absolute;left:130px;top:590px;width:1340px;height:270px;border-radius:18px;background:linear-gradient(180deg,rgba(24,22,58,.62),rgba(14,12,36,.8));border:1.5px solid rgba(255,255,255,.28);box-shadow:0 10px 40px rgba(0,0,0,.35)");'
 +'mk("position:absolute;left:160px;top:546px;padding:0 28px;height:46px;border-radius:12px 12px 0 0;background:linear-gradient(180deg,#5a4a96,#3a2f72);border:1.5px solid rgba(255,255,255,.35);border-bottom:none;color:#fff;font:700 24px/46px Yu Gothic,Meiryo,sans-serif;letter-spacing:.08em",'+JSON.stringify(name)+');'
 +JSON.stringify(items)+'.forEach(it=>{mk("position:absolute;left:760px;top:"+(it.y0-34)+"px;width:660px;height:142px;box-sizing:border-box;border:2px solid rgba(255,255,255,.55);border-radius:14px;background:linear-gradient(180deg,rgba(52,46,112,.86),rgba(28,24,68,.9));box-shadow:0 6px 22px rgba(0,0,0,.3)");mk("position:absolute;left:"+it.x0+"px;top:"+(it.y0+14)+"px;white-space:nowrap;color:#fff;font:28px/"+(it.y1-it.y0)+"px Yu Gothic,Meiryo,sans-serif",it.text);});'
 +'document.body.prepend(w);})()';

async function boot(d){
 await d.send('Page.addScriptToEvaluateOnNewDocument',{source:STUB});
 const origin=await d.evaluate('location.origin');
 await d.send('Page.navigate',{url:origin+'/reader/index.html'});
 for(let i=0;i<160;i++){await sleep(250);if(await d.evaluate('!!window.__MEGULIT_READER_READY__').catch(()=>false))break;}
 await d.evaluate(BACKDROP);
}

/* the reader's layer over the demo scene: a line with furigana and its translation, options with translations */
async function scene(d,{choices=true}={}){
 await boot(d);
 const items=!choices?[]:SCENE.choices.map((c,i)=>{const w=[...c.jp].length*28;return {text:c.jp,x0:Math.round(1090-w/2),y0:100+i*150,x1:Math.round(1090+w/2),y1:100+i*150+52};});
 await d.evaluate(FAKE_UI(SCENE.speaker,items));
 await d.evaluate('(()=>{const b=window.__megulitChinese;window.__megulitMode.set("translation");b.galStatus({bound:true,interfaceMode:"translation"});'
  +'b.galLayout({clientX:0,clientY:0,clientWidth:1600,clientHeight:900,readerX:170,readerY:640,readerWidth:1260,readerHeight:200,surfaceWidth:1600,surfaceHeight:900});})()');
 await d.evaluate(`(()=>{const b=window.__megulitChinese,S=${JSON.stringify(SCENE)};window.__TR={[S.line]:S.tr};
  const DICT={'約束':'ヤクソク','星空':'ホシゾラ','星':'ホシ','降る':'フル','夜':'ヨル','一度':'イチド','会い':'アイ','来':'キ','必ず':'カナラズ','行く':'イク','前':'マエ','君':'キミ','名前':'ナマエ','教え':'オシエ','黙っ':'ダマッ','見上げる':'ミアゲル'};
  const keys=Object.keys(DICT).sort((x,y)=>y.length-x.length);
  b.localTokenize=async text=>{const out=[];for(let i=0;i<text.length;){const k=keys.find(k=>text.startsWith(k,i));if(k){out.push({surface:k,reading:DICT[k],source:'SudachiDict Full',pos:'名詞'});i+=k.length;}else{out.push({surface:text[i],reading:text[i],source:'SudachiDict Full',pos:'助詞'});i++;}}return out;};
  b.localLookup=async(cmd,args)=>({surface:'夜',start:args.position,end:args.position+1,morphology:{base:'夜',reading:'よる',wordClass:'名词'},
   entries:[{id:1,spellings:['夜'],readings:['よる'],pos:['名词'],definitions:['夜，夜晚，晚上','夜间；夜里']},{id:2,spellings:['夜'],readings:['よ'],pos:['名词'],definitions:['夜，夜晚；（比喻）时代、世道']}]});
  b.restoreGalSettings({display:'bilingual',furigana:true,translationBlur:false});
  b.galStatus({hookActive:true,hookSource:S.line,hookSpeaker:S.speaker,hookSequence:1});
  b.lineStyleSample({type:'lineStyleSample',text:S.line,style:{fill:S.color,alpha:1},origin:'draw-gpu'});
  if(${choices})b.galStatus({hookChoices:{sw:1600,sh:900,items:${JSON.stringify(items)}}});})()`);
 await sleep(1500);
 await d.evaluate(`(()=>{const b=window.__megulitChinese,S=${JSON.stringify(SCENE)},m=window.__sent.filter(x=>x.type==='choiceTranslations').at(-1);
  if(m)b.deliverChoiceTranslations(m.request,{target:b.translationTarget(),rows:S.choices.map(c=>({text:c.cn}))});})()`);
 await sleep(2500);
}

async function reader(d){
 await scene(d);
 const at=await d.evaluate(`(()=>{const t=[...document.querySelectorAll('.sentence-window.megulit-hook-reader .char-token')].find(n=>n.textContent.trim()==='夜');const r=t.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
 await d.click(at.x,at.y);await sleep(2000);
}

async function altt(d){
 await scene(d,{choices:false});
 await d.evaluate('window.__megulitChinese.toggleGalMenu()');await sleep(1200);
 await d.evaluate('document.querySelector(".megulit-cn-dialog[open] [data-menu-key=misc]").click()');await sleep(1800);
 /* README: only MeguLit's own panel, on a plain dark ground (no painted game scene, no fake dialogue box) */
 await d.evaluate(`(()=>{const b=document.getElementById('demo-backdrop');if(b)b.innerHTML='';if(b)b.style.background='linear-gradient(160deg,#14101a,#241822 60%,#1a1220)';const u=document.getElementById('demo-ui');if(u)u.remove();document.querySelectorAll('.sentence-window').forEach(n=>n.style.display='none');return 1;})()`);await sleep(600);
}

async function main(){
 const d=await openDemo({games:[],fixtures:{}});
 try{
  const todo=[['reader',reader],['altt',altt]].filter(([n])=>run(n));
  for(const [n,fn] of todo){await fn(d);console.log(await d.shot(n));}
 }finally{await d.close();}
}
main().catch(e=>{console.error(e);process.exit(1);});
