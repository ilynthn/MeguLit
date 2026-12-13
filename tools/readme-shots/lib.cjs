'use strict';
/* README screenshots: the real web/ UI in headless Edge (CDP) on a temp data root with demo data.
   Never starts MeguLit itself, never opens a visible window, never touches the user's real library.
   Usage from a page script:  const {openDemo}=require('./lib.cjs');  const d=await openDemo({fixtures:{...}});  await d.go('library');  await d.shot('library');  await d.close();
   fixtures: {action: (request, real, ctx)=>data}  replaces the service answer for that action; call real() to get the real one first.
   Output: JPEG in docs/images/readme (or README_SHOTS_OUT), 1600x900, each under 300 KB. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
if(!process.argv.includes('--size'))process.argv.push('--size','1600x900');
const ROOT=path.resolve(__dirname,'..','..');
const {startService,startWeb,startEdge}=require(path.join(ROOT,'validation','library-views-perf.cjs'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const OUT=path.resolve(process.env.README_SHOTS_OUT||path.join(ROOT,'docs','images','readme'));
const MAX_BYTES=300*1024;

/* fictional demo works: no real title, no real library */
const GAMES=[
 {title:'星降る丘の約束',zh:'星落山丘的约定',dev:'Lumière Soft',hue:[232,55]},
 {title:'白鷺と硝子の街',zh:'白鹭与玻璃之街',dev:'あかね工房',hue:[190,60]},
 {title:'紅茶と夜明け前',zh:'红茶与黎明之前',dev:'Lumière Soft',hue:[12,62]},
 {title:'潮騒のレター',zh:'潮声的信',dev:'青灯舎',hue:[200,50]},
 {title:'花冠のアルカナ',zh:'花冠的奥秘',dev:'あかね工房',hue:[320,50]},
 {title:'雨宿りの停留所',zh:'避雨的车站',dev:'青灯舎',hue:[160,38]},
 {title:'月灯りの図書室',zh:'月光下的图书室',dev:'Lumière Soft',hue:[265,48]},
 {title:'猫とオルゴール',zh:'猫与八音盒',dev:'あかね工房',hue:[35,60]},
 {title:'夏空コンチェルト',zh:'夏空协奏曲',dev:'青灯舎',hue:[205,70]},
 {title:'終電のあとで',zh:'末班车之后',dev:'Lumière Soft',hue:[250,40]}];

/* painted in the page, so the covers are real images (sky, hills, petals) with the title, not flat colours */
const COVER_JS=`(g=>{const W=480,H=680,c=new OffscreenCanvas(W,H),x=c.getContext('2d');const [h,s]=g.hue;const hs=(hh,ss,l,a=1)=>'hsla('+((hh%360+360)%360)+','+ss+'%,'+l+'%,'+a+')';
 let k=x.createLinearGradient(0,0,0,H);k.addColorStop(0,hs(h,s,72));k.addColorStop(.55,hs(h+28,s,58));k.addColorStop(1,hs(h+60,s+8,24));x.fillStyle=k;x.fillRect(0,0,W,H);
 x.fillStyle=hs(h+10,s,92,.9);x.beginPath();x.arc(W*.68,H*.3,64,0,7);x.fill();let r=x.createRadialGradient(W*.68,H*.3,10,W*.68,H*.3,220);r.addColorStop(0,hs(h,s,95,.55));r.addColorStop(1,hs(h,s,95,0));x.fillStyle=r;x.fillRect(0,0,W,H);
 let seed=g.title.length*17+h;const rnd=()=>(seed=(seed*9301+49297)%233280)/233280;
 for(let i=0;i<46;i++){x.fillStyle=hs(h+rnd()*50,s,88,.25+rnd()*.35);x.beginPath();x.arc(rnd()*W,rnd()*H*.62,1+rnd()*3.4,0,7);x.fill();}
 for(let n=0;n<3;n++){x.fillStyle=hs(h+30+n*10,s-8,34-n*8,.92);x.beginPath();x.moveTo(0,H*(.62+n*.08));for(let i=0;i<=8;i++)x.lineTo(W*i/8,H*(.62+n*.08)-30*Math.sin(i*1.3+n+rnd()*1.2)-rnd()*26);x.lineTo(W,H);x.lineTo(0,H);x.fill();}
 x.fillStyle='rgba(12,6,10,.55)';x.fillRect(0,H*.74,W,H*.26);
 x.fillStyle='#fff';x.textAlign='center';x.shadowColor='rgba(0,0,0,.6)';x.shadowBlur=10;const t=g.title;const fs=t.length>8?44:54;x.font='700 '+fs+'px "Yu Mincho","Noto Serif JP",serif';
 const mid=Math.ceil(t.length/2);const lines=t.length>7?[t.slice(0,mid),t.slice(mid)]:[t];lines.forEach((ln,i)=>x.fillText(ln,W/2,H*.83+i*(fs+8)-(lines.length-1)*(fs+8)/2));
 return c.convertToBlob({type:'image/png'}).then(b=>b.arrayBuffer()).then(a=>{let s='';const u=new Uint8Array(a);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s);});})`;

/* README_REAL_FROM=<MeguLit install dir> (look at every image before committing: the library and nickname show up): the data folder is COPIED (read only) into the temp root, so the shots show the real library. Paths are rewritten before they reach the page. */
const REAL_FROM=process.env.README_REAL_FROM||'';
/* with real data these answers come from the copied data, not from a fixture; network pages (daily, community, torch, seed catalogue) keep theirs */
const REAL_LOCAL=/^(home|game_detail|learning_activity|kana_progress|kana_progress_save|kana_game_words|grammar_report|statistics|history)$/;
/* the per-page 「第一次来…要不要看 30 秒引导」 prompt is not part of any page shown here */
const QUIET_TUTORIAL={tutorial_state:async()=>({v:1,done:{},ever:{},step:{},asked:{},quiet:true})};
async function openDemo({fixtures={},games=GAMES,hash='%7B%7D',theme='dark',locale='zh',keepDialogs=false,after}={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'megu-readme-'));const root=path.join(temp,'root');fs.mkdirSync(root);
 if(REAL_FROM){const src=path.join(REAL_FROM,'data'),dst=path.join(root,'data');fs.mkdirSync(dst,{recursive:true});
  for(const name of fs.readdirSync(src)){if(/^(megulit.sqlite.*|preferences.json|ui-state.json|kana-progress.json|learning-level.json|grammar-.*.json|config|assets|cache)$/.test(name))fs.cpSync(path.join(src,name),path.join(dst,name),{recursive:true});}}
 fixtures={...QUIET_TUTORIAL,...fixtures};
 const service=startService(root);const real=service.call;
 const devOf={},nameOf={};
 /* every answer that could carry a local path or the account is rewritten here */
 service.call=async(req,ms)=>{if(process.env.README_TRACE)console.log('svc',req&&req.action);const fx=REAL_FROM&&!/^anki_/.test(req&&req.action||'')&&(process.env.README_REAL_ALL||REAL_LOCAL.test(req&&req.action||''))?null:fixtures[req&&req.action];/* anki_* never reaches the real service: a copied profile would point it at the live AnkiConnect */const getReal=()=>real(req,ms);
  if(fx)return fx(req,getReal,{devOf,nameOf});
  const out=await getReal();
  if(req&&req.action==='home'&&out&&out.games){for(const g of out.games)g.executable='D:\\Games\\'+(nameOf[g.id]||'Demo')+'\\game.exe';
   if(out.preferences){if(!REAL_FROM)out.preferences.username='';if(theme)out.preferences.themeMode=theme;if(locale)out.preferences.language=locale;}}
  if(req&&req.action==='game_detail'&&out&&out.game){out.game.executable='D:\\Games\\'+(nameOf[out.game.id]||'Demo')+'\\game.exe';if(out.info){out.info.executable=out.game.executable;out.info.developer=devOf[out.game.id]||out.info.developer;}}
  if(req&&req.action==='library_developers'&&out)out.byGame={...(out.byGame||{}),...devOf};
  return out;};
 const web=await startWeb(service);let edge;
 const close=async()=>{try{await edge?.stop();}catch{}web.close();await service.stop().catch(()=>{});await sleep(400);try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:300});}catch{}};
 try{edge=await startEdge(path.join(temp,'edge'));const {send,evaluate}=edge;
  if(!REAL_FROM)for(let i=0;i<games.length;i++){const g=games[i];const dir=path.join(temp,'g'+i);fs.mkdirSync(dir);const exe=path.join(dir,'game.exe');fs.writeFileSync(exe,'MZ');
   await service.call({action:'save_game',title:g.title,executable:exe});}
  const home=REAL_FROM?{games:[]}:await service.call({action:'home'});
  for(const [i,gm] of home.games.entries()){const meta=games.find(g=>g.title===gm.title)||games[i];devOf[gm.id]=meta.dev;nameOf[gm.id]='Demo'+(i+1);
   const b64=await evaluate(`${COVER_JS}(${JSON.stringify(meta)})`);const file=path.join(temp,'c'+i+'.png');fs.writeFileSync(file,Buffer.from(b64,'base64'));await service.call({action:'game_cover',id:gm.id,path:file});}
  /* the page pauses its animations while the window has no focus, and a headless page never has it */
  await send('Emulation.setFocusEmulationEnabled',{enabled:true}).catch(()=>{});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.navigate',{url:`http://127.0.0.1:${web.address().port}/#${hash}`});
  for(let i=0;i<120;i++){await sleep(250);if(await evaluate('!!(window.__megulitTest&&document.querySelector("#main"))').catch(()=>false))break;}
  await sleep(2500);
  const clean=()=>evaluate(`(()=>{if(${keepDialogs})return 0;document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});if(!document.getElementById('readme-clean')){const st=document.createElement('style');st.id='readme-clean';st.textContent='.toast,.toast-stack,[class*=toast],#reader-notice{display:none!important}';document.head.append(st);}return 1;})()`);
  await clean();
  const api={send,evaluate,sleep,temp,service,clean,
   /* a painted demo cover as a data: URL, for fixtures that answer cover requests */
   async coverURL(meta){return 'data:image/png;base64,'+await evaluate(`${COVER_JS}(${JSON.stringify(meta)})`);},
   async go(route,tab='',wait=2500){await evaluate(`window.__megulitTest.navigate(${JSON.stringify(route)},${JSON.stringify(tab)})`);await sleep(wait);await clean();},
   /* PNG from CDP, re-encoded as JPEG in the page; quality drops until the file is under the size cap */
   async shot(name,{clip,quality=.86}={}){fs.mkdirSync(OUT,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png',...(clip?{clip:{...clip,scale:1}}:{})});
    for(let q=quality;q>.4;q-=.06){const b64=await evaluate(`(async()=>{const i=new Image();i.src='data:image/png;base64,${r.data}';await i.decode();const c=new OffscreenCanvas(i.naturalWidth,i.naturalHeight),x=c.getContext('2d');x.drawImage(i,0,0);const b=await c.convertToBlob({type:'image/jpeg',quality:${q.toFixed(2)}});const a=new Uint8Array(await b.arrayBuffer());let s='';for(let k=0;k<a.length;k+=8192)s+=String.fromCharCode(...a.subarray(k,k+8192));return btoa(s);})()`);
     const buf=Buffer.from(b64,'base64');if(buf.length<=MAX_BYTES||q-.06<=.4){fs.writeFileSync(path.join(OUT,name+'.jpg'),buf);return {file:path.join(OUT,name+'.jpg'),bytes:buf.length,q};}}},
   async click(x,y){await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',buttons:0,clickCount:1});},
   hover:(x,y)=>send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y}),
   close};
  if(after)await after(api);
  return api;}catch(e){await close();throw e;}}
module.exports={REAL:!!REAL_FROM,openDemo,GAMES,sleep,OUT};
