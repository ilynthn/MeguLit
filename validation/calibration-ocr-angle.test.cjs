// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-03 (owner, test pack combined-1203a, 魔法少女ノ魔女裁判): after Alt+T → 校准 → 校准当前句 the reader's Japanese stood 26 px left of
   and 38 px above the game's line, both times. Measured on the running game (1.1.2, 1600x900 window): the reader went exactly where
   GameStyleProbe said the game's first ink was, and the probe said (331,689) for a line whose first glyph is drawn at (363,729).
   Windows OCR reported TextAngle -5 for that frame (chalk scrawls on the classroom blackboard) and gives its word boxes in the
   picture turned upright by that angle; the probe used them as picture coordinates.
   1. the probe's real measurement, entered through its command line, is given the answer Windows OCR gave for that frame
      (TextAngle and word boxes, recorded) and has to report the line where the game drew it;
   2. the reader page gets the messages of that calibration in the order recorded from the running app, with what that probe
      run reported, and has to draw its first glyph on the game's. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),zlib=require('node:zlib');
const {spawnSync,execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),WEB=path.join(root,'web'),sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* The probe's real source (this tree, or MEGULIT_OCR_ANGLE_TEST_REV=<git rev> for another commit) compiled with
   validation/helpers/OcrAngleReplay.cs: the system OCR is replaced at its API by the answer it gave for that frame, and the probe is
   entered through its own `--image` command line. What it reports is what the reader would be told. */
function probe(t,angle){
 const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-probe-angle-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const rev=process.env.MEGULIT_OCR_ANGLE_TEST_REV,files=[];
 for(const name of ['CaptureSchedule.cs','GameStyleProbe.cs','GameCapture.cs','OcrGeometry.cs']){let text;
  try{text=rev?execFileSync('git',['show',rev+':native/'+name],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}):fs.readFileSync(path.join(root,'native',name),'utf8');}
  catch(error){if(name==='OcrGeometry.cs'&&rev)continue;throw error;} // a commit from before the shared file
  fs.writeFileSync(path.join(work,name),text);files.push(name);}
 const exe=path.join(work,'OcrAngleReplay.exe');
 execFileSync(path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),['/nologo','/nowarn:1685','/codepage:65001','/main:OcrAngleReplay','/reference:System.Drawing.dll','/reference:System.Core.dll','/reference:System.Web.Extensions.dll','/reference:System.Windows.Forms.dll','/out:'+exe,...files,path.join(__dirname,'helpers','OcrAngleReplay.cs')],{cwd:work,windowsHide:true,encoding:'utf8'});
 const run=spawnSync(exe,[String(angle),work],{encoding:'utf8',windowsHide:true,timeout:30000});
 assert.equal(run.status,0,run.stdout+run.stderr);
 return JSON.parse(run.stdout.replace(/^\uFEFF/,'').trim().split(/\r?\n/).pop());
}
test('CLANNAD（克兰娜德）逐字识别时，校准让相隔十五格的字仍相距 510 像素',{skip:process.platform!=='win32'&&'Windows only'},t=>{
 const r=probe(t,'single');
 assert.equal(r.valid,true,r.reason);
 assert.ok(Math.abs(r.advance*15-510)<8,'校准后从「岡」到「ぜ」的字心距离 '+r.advance*15+' px');
});
const DRAWN={left:363,top:729,right:677,secondTop:777}; // where the game drew the line in that frame (client px, from its pixels)
test('GameStyleProbe, OCR answer recorded on the running game (TextAngle -5): the line is reported where the game drew it',{skip:process.platform!=='win32'&&'Windows only',timeout:120000},t=>{
 const r=probe(t,-5);t.diagnostic(JSON.stringify({inkLeft:r.inkLeft,inkTop:r.inkTop,rows:r.rows,lineStep:r.lineStep,x:r.style?.x,y:r.style?.y,width:r.style?.width}));
 assert.equal(r.valid,true,r.reason);assert.equal(r.rows,2);
 assert.ok(Math.abs(r.inkLeft-DRAWN.left)<=6&&Math.abs(r.inkTop-DRAWN.top)<=6,'first glyph reported at ('+r.inkLeft+','+r.inkTop+'), the game drew it at ('+DRAWN.left+','+DRAWN.top+')');
 assert.ok(Math.abs(r.style.x*r.width/100-DRAWN.left)<=6&&Math.abs(r.style.y*r.height/100-DRAWN.top)<=6,'the box the reader is given starts on the line: '+JSON.stringify([r.style.x,r.style.y]));
 assert.ok(Math.abs(r.inkLeft+r.style.width*r.width/100-DRAWN.right)<=8,'the measured width ends where the first row ends: '+(r.inkLeft+r.style.width*r.width/100));
 assert.ok(Math.abs(r.lineStep-(DRAWN.secondTop-DRAWN.top))<=3,'row distance '+r.lineStep);
 assert.ok(Math.abs(r.advance-28.5)<1.5,'相邻日文字间的距离 '+r.advance+' px');
});
test('GameStyleProbe, the same boxes from an upright picture (TextAngle 0) are reported as they are',{skip:process.platform!=='win32'&&'Windows only',timeout:120000},t=>{
 const r=probe(t,0);
 assert.equal(r.valid,true,r.reason);assert.equal(r.inkLeft,331);assert.equal(r.inkTop,689);
});

/* ---- the reader page in headless Edge, as validation/tmp-box-size-calibration.test.cjs runs it ---- */
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge}=require('./library-views-perf.cjs');
const hasEdge=[process.env.MEGULIT_EDGE,'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p=>p&&fs.existsSync(p));
const STUB=`<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.json':'application/json'};
function serve(){const server=http.createServer((req,res)=>{const rel=decodeURIComponent(new URL(req.url,'http://x').pathname),file=path.join(WEB,rel);
 if(!file.startsWith(WEB)||!fs.existsSync(file)||!fs.statSync(file).isFile()){if(/^\/reader\/modules\/[a-z0-9-]+\.js$/.test(rel)){res.writeHead(200,{'content-type':'text/javascript'});return res.end('');}res.writeHead(404);return res.end();}
 let data=fs.readFileSync(file);if(rel==='/reader/index.html')data=Buffer.from(String(data).replace('<head>','<head>'+STUB));
 res.writeHead(200,{'content-type':TYPES[path.extname(file)]||'application/octet-stream'});res.end(data);});
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));}
/* an 8-bit RGB / RGBA PNG (what Page.captureScreenshot gives) as rows of pixels */
function png(buffer){let at=8,width=0,height=0,channels=4;const parts=[];
 while(at<buffer.length){const size=buffer.readUInt32BE(at),type=buffer.toString('latin1',at+4,at+8),data=buffer.subarray(at+8,at+8+size);at+=12+size;
  if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);assert.equal(data[8],8);channels=data[9]===6?4:data[9]===2?3:assert.fail('PNG colour type '+data[9]);}else if(type==='IDAT')parts.push(data);}
 const raw=zlib.inflateSync(Buffer.concat(parts)),stride=width*channels,out=Buffer.alloc(height*stride);
 for(let y=0;y<height;y++){const filter=raw[y*(stride+1)],line=raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)),here=y*stride;
  for(let x=0;x<stride;x++){const a=x>=channels?out[here+x-channels]:0,b=y?out[here-stride+x]:0,c=x>=channels&&y?out[here-stride+x-channels]:0;
   let v=line[x];if(filter===1)v+=a;else if(filter===2)v+=b;else if(filter===3)v+=(a+b)>>1;else if(filter===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);v+=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}out[here+x]=v&255;}}
 return {width,height,bright:(x,y)=>{const i=y*stride+x*channels;return Math.min(out[i],out[i+1],out[i+2])>200;}};}
/* rows of light pixels in a screen rectangle: [top, bottom, left, right] each */
function bands(image,x0,y0,x1,y1){const rows=[];let start=-1;
 for(let y=y0;y<=y1;y++){let n=0;if(y<y1)for(let x=x0;x<x1;x++)if(image.bright(x,y))n++;
  if(n>3&&start<0)start=y;else if(n<=3&&start>=0){let left=x1,right=x0;for(let yy=start;yy<y;yy++)for(let x=x0;x<x1;x++)if(image.bright(x,yy)){if(x<left)left=x;if(x>right)right=x;}rows.push([start,y-1,left,right]);start=-1;}}
 return rows;}

/* the game window of that session: client 1600x900 at (319,131) of a 1920x1080 screen; the two lines the player saw */
const CLIENT={x:319,y:131,width:1600,height:900};
const BEFORE='――ここは牢獄だ。',LINE='桜羽エマは周囲の悪意に耳を塞ぎたかった。'; // LINE is the line of the recorded OCR answer

test('CLANNAD（克兰娜德）自动校准后的文字按游戏间距排开，不在一行末尾越缩越短',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-single-advance-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(done);}));
 const cdp=await startEdge(path.join(temp,'edge'));t.after(async()=>{await cdp.stop();await sleep(400);});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1243,height:933,deviceScaleFactor:1,mobile:false});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 const key='116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d';
 const measured=probe(t,'single'),line='岡崎、僕の背中はおまえに任せるぜ';
 const display=await cdp.evaluate(`(async()=>{
  const b=__megulitChinese;__megulitMode.set('translation');
  b.galLayout({readerX:260,readerY:736,readerWidth:745,readerHeight:197,clientX:0,clientY:0,clientWidth:1243,clientHeight:933,surfaceWidth:1243,surfaceHeight:933});
  b.galStatus({bound:true,interfaceMode:'translation',dialogVisible:true});
  b.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'${key}',gameStyleIdentity:'2|3',gameStyleEffectivePrefs:{x:21,y:78,width:60,height:22}});
  b.applyGalPreferences({japaneseFont:'originalGothic',japaneseSize:33,autoScale:true,typewriter:false,furigana:true,japaneseSpacingPx:0,sizeSource:''},{preview:true});
  b.galStatus({hookActive:true,processAttached:true,hookSource:${JSON.stringify(line)},hookSequence:1});
  await document.fonts.ready;
  b.gameStyleStatus({gameStyleState:'measured',gameStyleKey:'${key}',gameStyleAutomatic:true,gameStylePurpose:'text',gameStyle:${JSON.stringify(measured)}});
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const glyphs=[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].filter(n=>n.getBoundingClientRect().height);
  const x=c=>glyphs.find(n=>n.textContent===c)?.getBoundingClientRect().x;
  return {text:glyphs.map(n=>n.textContent).join(''),span:x('ぜ')-x('岡'),size:glyphs[0]&&getComputedStyle(glyphs[0]).fontSize,spacing:glyphs[0]&&getComputedStyle(glyphs[0]).letterSpacing};
 })()`);
 t.diagnostic(JSON.stringify(display));
 assert.equal(display.text,line);
 // Siglus draws the 36 px glyphs at a 35 px advance on its 1280 px canvas.
 assert.ok(Math.abs(parseFloat(display.size)-36*1243/1280)<1.25,'游戏正文字号约 35 px，实际 '+display.size);
 assert.ok(Math.abs(display.span-510)<8,'最后一字和游戏相差 '+(display.span-510)+' px');
});

test('校准当前句, replayed in the recorded message order: the reader draws its first glyph on the game\'s',{skip:!hasEdge&&'Edge not installed',timeout:120000},async t=>{
 /* every resource is handed to the cleanup the moment it exists: an Edge that never opens its port must not leave the server listening */
 const temp=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'megulit-calibration-replay-'));
 t.after(()=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}});
 const server=await serve();
 t.after(()=>new Promise(done=>{server.closeAllConnections?.();server.close(()=>done());}));
 const cdp=await startEdge(path.join(temp,'edge'));
 t.after(async()=>{await cdp.stop();await sleep(400);});
 await cdp.send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await cdp.send('Emulation.setDefaultBackgroundColorOverride',{color:{r:0,g:0,b:0,a:255}});
 await openAppPage(cdp,'reader',`http://127.0.0.1:${server.address().port}/reader/index.html`);
 /* what the probe (real source, recorded OCR answer of that frame) reports for LINE is what the page is told */
 const MEASURED=probe(t,-5),GAME_INK={left:DRAWN.left,top:DRAWN.top};
 const settings=require('../core/profiles/index.cjs').profileFor({exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 /* the host answers every change of the box settings with the reader rectangle it gives the page (recorded: x 20.6875 -> readerX 650,
    y 76.556 -> readerY 820, 960 x 216) */
 await cdp.evaluate(`(()=>{const b=__megulitChinese;__megulitMode.set('translation');
  window.MeguLitProfile={get:(key,def)=>key.split('.').reduce((o,k)=>o?.[k],${JSON.stringify(settings)})??def};
  window.__host=()=>{const p=b.galPreferences();b.galLayout({clientX:${CLIENT.x},clientY:${CLIENT.y},clientWidth:${CLIENT.width},clientHeight:${CLIENT.height},readerX:${CLIENT.x}+Math.round(p.x*16),readerY:${CLIENT.y}+Math.round(p.y*9),readerWidth:960,readerHeight:216,surfaceWidth:1920,surfaceHeight:1080});};
  /* the first-launch tour dims the page; this player has skipped it */
  {const O=window.MeguLitOnboarding;if(O)localStorage.setItem(O.KEY,JSON.stringify(O.stop(O.clean(null))));}
  b.galStatus({bound:true,interfaceMode:'translation'});
  b.restoreGalSettings({display:'bilingual',translationInline:false,furigana:true});
  b.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'${'a'.repeat(64)}',gameStyleIdentity:'1|1',gameStyleEffectivePrefs:{x:21.0625,y:73.97916666666667,width:60,height:24}});
  __host();b.galStatus({hookActive:true,processAttached:true,hookSource:${JSON.stringify(BEFORE)},hookSequence:1});})()`);
 await sleep(600);
 const notice=await cdp.evaluate(`(async()=>{const w=ms=>new Promise(r=>setTimeout(r,ms)),b=__megulitChinese;
  b.toggleGalMenu();await w(400);const d=document.querySelector('.megulit-cn-dialog[open]');d.querySelector('[data-menu-key=calibrate]').click();await w(300);
  const requests=[],transport=window.__megulitTranslateRequest;window.__megulitTranslateRequest=raw=>{requests.push(JSON.parse(raw));return transport(raw);};
  d.querySelector('[data-game-style-sync]').click();await w(30);
  const start=requests.find(m=>m.type==='gameStyleSync'),status=(state,extra={})=>b.gameStyleStatus({gameStyleState:state,gameStyleKey:start.key,gameStyleOwner:start.owner,gameStylePurpose:start.part,...extra});
  /* recorded, ms after the click: 30 preview off, 35 revealing, 43 sampling, 50 advance */
  b.galStatus({gameStylePreview:false});status('revealing');status('sampling');status('advance');await w(400);
  /* the player advances: the reader steps aside, the new line arrives, the probe is asked */
  b.galStatus({gameStyleReveal:true});b.galStatus({hookActive:true,processAttached:true,hookSource:${JSON.stringify(LINE)},hookSequence:2});
  status('measuring');await w(20);status('measuring');await w(600);
  /* the probe answers: preview off, sampling, measured; then the controller ends the calibration */
  b.gameStyleStatus({gameStylePreview:false});status('sampling');status('measured',{gameStyle:${JSON.stringify(MEASURED)}});
  await w(15);b.galStatus({gameStyleReveal:false});b.gameStyleStatus({gameStylePreview:false});b.galStatus({gameStylePreview:false});status('applied');
  /* the host's layout for the previewed box came 77 ms after 'applied', the one for the corrected box 37 ms after that correction */
  let last='';for(let i=0;i<40;i++){await w(40);const p=b.galPreferences(),key=p.x+'|'+p.y;if(key!==last){last=key;await w(40);__host();}}
  window.__megulitTranslateRequest=transport;/* the menu stays open: closing it with an unsaved preview discards the preview */return d.querySelector('[data-game-style-state]').textContent;})()`);
 assert.match(notice,/已按当前句调整固定位置/);
 await cdp.evaluate(`Promise.all([...document.fonts].map(f=>f.load().catch(()=>{}))).then(()=>document.fonts.ready)`);await sleep(300);
 const shot=png(Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 /* the Japanese rows are the tall ones (furigana and the pending translation note are lower or elsewhere); the first is the line's first row */
 const rows=bands(shot,CLIENT.x+200,CLIENT.y+600,CLIENT.x+1400,CLIENT.y+900).filter(r=>r[1]-r[0]>=18);
 t.diagnostic(JSON.stringify(rows));
 assert.ok(rows.length>=1,'the reader drew the line');
 const first={left:rows[0][2]-CLIENT.x,top:rows[0][0]-CLIENT.y};
 assert.ok(Math.abs(first.left-GAME_INK.left)<=6&&Math.abs(first.top-GAME_INK.top)<=6,'the reader\'s first glyph ink '+JSON.stringify(first)+' is on the game\'s '+JSON.stringify(GAME_INK));
});
