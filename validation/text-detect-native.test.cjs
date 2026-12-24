// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 cover mode on a game without its box (no coverFrameArea or dialogueArea): the bridge finds the dialogue box and its
   lines on the game picture (GameTextMask locate) with the text detection model on Windows ML (native/TextDetect.cs), only on the
   first line and on another scene.
    - no model file, or one Windows ML cannot load: no detector, and the box is read with Windows OCR as before (on a Windows without
      Japanese OCR, OCR's own message), never an error of the model's;
    - MEGULIT_TEXT_DETECT_SAMPLES=<dir> with annotations.json (game pictures annotated by hand: the box and each line; kept off GitHub)
      and the model (MEGULIT_TEXT_DETECT_MODEL, else native/text-detect/): the box and every annotated line are found with an IoU of
      0.7 or more, on the GPU and on the CPU; the median time of a run is printed for each;
    - the reader drops its box (the game's profile came again): Cover off and locate again, and the bridge answers again on the
      same scene (#2573 review);
    - vertical text (#2573 review: its columns were dropped and the box was found on a row of buttons, or not at all): the columns
      read from the right, readings beside them left out, and the box round them; with the model (MEGULIT_TEXT_DETECT_MODEL or
      native/text-detect/), also from what it detects on the picture;
    - a page of text (NVL, 2026-12-18: a page's second line lay on its first, a new page was not seen, and lace on the scene was
      taken for the line): line by line, the reader's line lies on the rows the game drew for that line, the next page's first
      line back at the top of the page, across and in columns; with MEGULIT_TEXT_DETECT_SAMPLES and nvl.json there, the same on
      pictures of NVL games read with the model. The page is read on every line; a game in a dialogue box (ADV) only once per
      scene, as before (no detection cost per line where it is not needed).
   The bridge sources are compiled with a small driver (helpers/TextDetectReplay.cs). Windows only. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const model=process.env.MEGULIT_TEXT_DETECT_MODEL||path.join(root,'native','text-detect','ch_PP-OCRv4_det_infer.onnx');

function build(t){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'text-detect-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319'),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const files=JSON.parse(fs.readFileSync(path.join(root,'native','native-builds.json'),'utf8')).find(x=>x.name==='galwindowbridge').sources.filter(f=>f.endsWith('.cs'));
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const exe=path.join(work,'TextDetectReplay.exe');
 const compiled=spawnSync(path.join(fw,'csc.exe'),['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/main:TextDetectReplay','/out:'+exe,
  ...refs.map(f=>'/reference:'+f),...files.map(f=>path.join(root,f)),path.join(__dirname,'helpers','TextDetectReplay.cs')],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:4*1024*1024});
 assert.equal(compiled.status,0,compiled.stdout+compiled.stderr);
 return {exe,work};
}
const line=(out,tag)=>out.split(/\r?\n/).filter(l=>l.startsWith(tag+' ')).map(l=>JSON.parse(l.slice(tag.length+1)));

test('cover mode: without the text detection model, or with one Windows ML cannot run, the box is read with Windows OCR',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe,work}=build(t);
 const run=spawnSync(exe,['--fallback',work],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'FALLBACK');
 t.diagnostic(JSON.stringify(report));
 assert.ok(report,run.stdout+run.stderr);
 for(const [name,r] of Object.entries({missing:report.missing,broken:report.broken})){
  assert.equal(r.available,false,name+': no detector');
  assert.ok(r.reader==='ocr'||/OCR/.test(r.message||''),name+': read with Windows OCR '+JSON.stringify(r));
 }
 assert.equal(report.missing.device,'missing');
 assert.match(report.broken.device,/^failed/);
 assert.equal(run.status,0,run.stdout+run.stderr);
});

test('cover mode: a box the reader dropped is found again on the same scene',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe}=build(t);
 const run=spawnSync(exe,['--relocate'],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'RELOCATE');
 t.diagnostic(JSON.stringify(report));
 assert.ok(report,run.stdout+run.stderr);
 assert.deepEqual([report.first,report.same,report.again],[true,false,true],'found, kept on the same scene, found again after Cover off');
});

/* 2026-12-18: the first line waited for the model (RTX 4080: 2447 ms, load and session and DirectML's first run at the game's
   size; ~90 ms each line after). Cover mode that has to find its box loads it when it is turned on, not on the first line; with
   the game's box, or off, nothing is loaded. */
test('cover mode: the text detection model is made ready when cover mode is turned on to find the box, not on the first line',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe,work}=build(t);
 const run=spawnSync(exe,['--prewarm',work,...(fs.existsSync(model)?[model]:[])],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'PREWARM');
 t.diagnostic(JSON.stringify(report));
 assert.ok(report,run.stdout+run.stderr);
 assert.equal(report.boxGiven,'','a game with its box: the model is not loaded');
 assert.equal(report.locate,'missing','turned on to find the box: the model is loaded before the first line');
 assert.equal(report.off,'','turned off: the model is let go');
 if(report.model){
  const m=report.model;
  assert.ok(m.firstMs<=Math.max(3*m.afterMs,m.afterMs+150),`the first line is read as fast as the lines after it: ${m.firstMs} ms against ${m.afterMs} ms (${m.device}, warmed in ${m.warmMs} ms)`);
 }else t.diagnostic('model: not here');
 assert.equal(run.status,0,run.stdout+run.stderr);
});

/* 2026-12-23 live test (沙耶の唄 (沙耶之歌), a busy PC): cover mode stopped looking for its box while the model was still being warmed
   (14 s), and the bridge's thread waited for the warm-up: the click regions, the layout and the layer stood still all that time */
test('cover mode turned off while the model is being warmed: the bridge does not wait for it, and the model is let go afterwards',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe,work}=build(t);
 const run=spawnSync(exe,['--release-busy',work],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'RELEASEBUSY');
 assert.ok(report,run.stdout+run.stderr);
 assert.equal(report.prompt,true,'turned off at once '+JSON.stringify(report));
 assert.equal(report.after,'','the model is let go once the warm-up is done');
 assert.equal(run.status,0,run.stdout+run.stderr);
});

test('cover mode: a game with vertical text has its box found from its columns, not from a row of buttons',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe}=build(t);
 const run=spawnSync(exe,['--vertical',...(fs.existsSync(model)?[model]:[])],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'VERTICAL');
 t.diagnostic(JSON.stringify(report));
 assert.ok(report,run.stdout+run.stderr);
 assert.equal(report.given.vertical,true,'found as vertical text '+JSON.stringify(report.given));
 assert.ok(report.given.boxIoU>=.7,'the box round the columns '+JSON.stringify(report.given));
 assert.deepEqual(report.given.lines.length,2,'the two columns, the readings left out '+JSON.stringify(report.given.lines));
 assert.ok(report.given.linesIoU.every(v=>v>=.7)&&report.given.lines[0][0]>report.given.lines[1][0],'the first column first (the right one) '+JSON.stringify(report.given));
 if(report.model&&typeof report.model==='object')assert.equal(report.model.ok,true,'from the model\'s detection too '+JSON.stringify(report.model));
 else t.diagnostic('model: '+(report.model||'not here'));
 assert.equal(run.status,0,run.stdout+run.stderr);
});

test('cover mode on a page of text (NVL): every line lies on the rows the game drew for it, and a new page\'s first line at its top',{skip:process.platform!=='win32',timeout:300000},t=>{
 const {exe}=build(t);
 const run=spawnSync(exe,['--nvl'],{encoding:'utf8',windowsHide:true,timeout:120000});
 const [report]=line(run.stdout,'NVL');
 assert.ok(report,run.stdout+run.stderr);
 for(const way of ['horizontal','vertical']){
  const r=report[way];
  for(const l of r.lines)t.diagnostic(`${way} line ${l.line}: reader ${JSON.stringify(l.reader)} game ${JSON.stringify(l.truth)} IoU ${l.iou}${l.page?' page':''}`);
  r.lines.forEach(l=>assert.ok(l.iou>=.7,`${way} line ${l.line}: the reader's line lies on ${JSON.stringify(l.reader)}, the game drew it at ${JSON.stringify(l.truth)}`));
  assert.ok(r.lines.slice(1).every(l=>l.page),way+': read as a page from its second line');
  assert.equal(r.reads,r.lines.length,way+': the page is read on every line');
 }
 /* the cost stays with pages: a game in a dialogue box is read once per scene, not once per line */
 t.diagnostic('ADV reads '+JSON.stringify(report.adv));
 assert.deepEqual(report.adv,{sameScene:1,withAnotherScene:2},'a dialogue box: one read for four lines on one scene, one more for another scene');
 assert.equal(run.status,0,run.stdout+run.stderr);
});

const samples=process.env.MEGULIT_TEXT_DETECT_SAMPLES;
const iou=(a,b)=>{const w=Math.min(a[2],b[2])-Math.max(a[0],b[0]),h=Math.min(a[3],b[3])-Math.max(a[1],b[1]);if(w<=0||h<=0)return 0;
 const i=w*h,area=r=>(r[2]-r[0])*(r[3]-r[1]);return i/(area(a)+area(b)-i);};
test('cover mode: on annotated game pictures the box and every line are found (IoU 0.7 or more), on the GPU and on the CPU',
 {skip:process.platform!=='win32'?'Windows only':!samples?'MEGULIT_TEXT_DETECT_SAMPLES not set (the pictures are kept off GitHub)':!fs.existsSync(model)&&'no model at '+model,timeout:300000},t=>{
 const {exe}=build(t);
 const truth=JSON.parse(fs.readFileSync(path.join(samples,'annotations.json'),'utf8'));
 const run=spawnSync(exe,['--samples',model,samples],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:16*1024*1024});
 const reports=line(run.stdout,'SAMPLES');
 assert.ok(reports.some(r=>r.results),run.stdout+run.stderr);
 for(const report of reports){
  const where=report.cpu?'cpu':'gpu';
  if(!report.results){t.diagnostic(where+': '+report.device);continue;}
  const all=[];
  for(const result of report.results){
   const want=truth.find(x=>x.file===result.file);all.push(...result.ms);
   const median=[...result.ms].sort((a,b)=>a-b)[result.ms.length>>1];
   const box=result.box?iou(result.box,want.box):0;
   const lines=want.lines.map(w=>Math.max(0,...result.lines.map(l=>iou(l,w))));
   t.diagnostic(`${where} (${report.device}) ${result.file}: box IoU ${box.toFixed(2)}, lines ${lines.map(v=>v.toFixed(2)).join(' ')}, median ${median.toFixed(1)} ms`);
   assert.ok(box>=.7,`${where} ${result.file}: box ${JSON.stringify(result.box)} against ${JSON.stringify(want.box)}: IoU ${box.toFixed(2)}`);
   lines.forEach((v,i)=>assert.ok(v>=.7,`${where} ${result.file}: line ${JSON.stringify(want.lines[i])}: IoU ${v.toFixed(2)} (found ${JSON.stringify(result.lines)})`));
  }
  all.sort((a,b)=>a-b);t.diagnostic(`${where} (${report.device}) median of all runs ${all[all.length>>1].toFixed(1)} ms`);
 }
});

test('cover mode on pictures of NVL games: every line lies on the rows the game drew for it, page after page',
 {skip:process.platform!=='win32'?'Windows only':!samples?'MEGULIT_TEXT_DETECT_SAMPLES not set (the pictures are kept off GitHub)':!fs.existsSync(path.join(samples,'nvl.json'))?'no nvl.json in the samples':!fs.existsSync(model)&&'no model at '+model,timeout:300000},t=>{
 const {exe}=build(t);
 const run=spawnSync(exe,['--nvl-samples',model,samples],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:16*1024*1024});
 const [report]=line(run.stdout,'NVLSAMPLES');
 assert.ok(report?.results,run.stdout+run.stderr);
 for(const r of report.results){
  for(const l of r.lines)t.diagnostic(`${r.name} line ${l.line}: reader ${JSON.stringify(l.reader)} game ${JSON.stringify(l.truth)} IoU ${l.iou}${l.page?' page':''}`);
  r.lines.forEach(l=>assert.ok(l.iou>=.7,`${r.name} line ${l.line}: the reader's line lies on ${JSON.stringify(l.reader)}, the game drew it at ${JSON.stringify(l.truth)}`));
 }
});
