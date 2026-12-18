// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 cover mode in place (原位换字): the bridge erases only the game's own rows of the line on a picture of this moment and
   the reader draws its line there (cover-frame.test.cjs has the reader's side). What a player sees of the bridge's patch:
    - on a plain or gradient box the game's text is gone and the box looks as it does empty (the patch against a picture of the
      empty box);
    - the box's own buttons (Backlog, Menu) and its click-wait mark are not touched;
    - a box with its line's text gone (a CG, the box drawn before the first character) gets no patch: nothing is erased there;
    - a line still typing out is erased where the rest of it will be too;
    - a patterned box is refined on a GPU, and without one this line goes on the blurred look instead of a smeared patch.
   native/TextErase.cs and TextDetect.Dialogue are compiled with a small driver (helpers/TextEraseReplay.cs) on synthetic pictures
   with a stand-in detector. MEGULIT_COVER_INPLACE_SAMPLES=<manifest> replays real pictures (Hakuoki, WHITE ALBUM2) with the text
   detection model, and MEGULIT_TEXT_ERASE_MODEL with the AOT refinement too. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const ROOT=path.join(__dirname,'..');
const csc=path.join(process.env.SystemRoot||'','Microsoft.NET','Framework64','v4.0.30319','csc.exe');

function build(t){
 const work=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),'text-erase-'));
 t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.dirname(csc),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const exe=path.join(work,'erase.exe');
 execFileSync(csc,['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/out:'+exe,...refs.map(f=>'/reference:'+f),
  ...['native/TextErase.cs','native/TextDetect.cs','validation/helpers/TextEraseReplay.cs'].map(f=>path.join(ROOT,f))],{windowsHide:true,timeout:240000});
 return exe;
}
const results=out=>Object.fromEntries(out.trim().split(/\r?\n/).filter(l=>/^[A-Za-z0-9-]+ \{/.test(l)).map(l=>{const i=l.indexOf(' ');return [l.slice(0,i),JSON.parse(l.slice(i+1))];}));

test('the bridge builds the erase in and the release carries its model',()=>{
 for(const f of ['native/Build-GalWindowBridge.ps1','native/native-builds.json','tools/build-reader-bridge.ps1'])assert.match(fs.readFileSync(path.join(ROOT,f),'utf8'),/TextErase\.cs/,f+' builds the erase into the bridge');
 const pack=fs.readFileSync(path.join(ROOT,'tools','package-text-erase.ps1'),'utf8');
 assert.match(pack,/native\/text-erase\/aot\.onnx/,'the model goes to native/text-erase');
 assert.match(pack,/[0-9a-f]{64}/,'checked by its sha256');
 assert.match(fs.readFileSync(path.join(ROOT,'Release.ps1'),'utf8'),/package-text-erase\.ps1/,'the release downloads it');
 assert.match(fs.readFileSync(path.join(ROOT,'.gitignore'),'utf8'),/native\/text-erase\/\*\.onnx/,'and the model is not committed');
 for(const f of ['native/text-erase/LICENSE','native/text-erase/NOTICE.md'])assert.ok(fs.existsSync(path.join(ROOT,f)),f);
});

test('the bridge\'s patch: the line\'s rows erased to the empty box, the buttons and the mark kept, nothing where the text is gone',
 {skip:!fs.existsSync(csc)&&'requires the Windows .NET Framework compiler',timeout:300000},t=>{
  const out=execFileSync(build(t),[],{windowsHide:true,encoding:'utf8',timeout:120000});
  const r=results(out);t.diagnostic(out);
  for(const kind of ['solid','gradient']){
   const v=r[kind];
   assert.equal(v.patch,true,kind+': the line is found');
   assert.equal(v.rows,2,kind+': both rows of the line, not the buttons');
   assert.ok(v.mean<=2&&v.p99<=8,kind+': where the text was, the box looks as it does empty '+JSON.stringify(v));
   assert.equal(v.kept,true,kind+': Backlog, Menu and the click-wait mark untouched');
   assert.deepEqual([v.textured,v.planGpu,v.planCpu],[false,'none','none'],kind+': a plain box needs no refinement');
   assert.ok(Math.abs(v.size-29.5)<=3&&Math.abs(v.pitch-28)<=3,kind+': the game\'s glyph size and pitch, for the reader\'s line '+JSON.stringify(v));
  }
  const p=r.textured;
  assert.equal(p.kept,true,'textured: the buttons and the mark untouched');
  assert.equal(p.textured,true,'a patterned box is told from a plain one '+JSON.stringify(p));
  assert.equal(p.planGpu,'aot','with a GPU it is refined');
  assert.equal(p.planCpu,'blur','without one this line goes on the blurred look');
  assert.ok(p.mean<=8,'the quick fill alone already hides the text '+JSON.stringify(p));
  assert.deepEqual([r.gone.rows,r.gone.patch],[0,false],'the line\'s text gone, the box\'s buttons still there: nothing erased '+JSON.stringify(r.gone));
  assert.equal(r.typing.coversLine,true,'a line typing out: erased where the rest of it will be '+JSON.stringify(r.typing));
 });

const samples=process.env.MEGULIT_COVER_INPLACE_SAMPLES,model=process.env.MEGULIT_TEXT_DETECT_MODEL||path.join(ROOT,'native','text-detect','ch_PP-OCRv4_det_infer.onnx');
test('the bridge\'s patch on real pictures: Hakuoki (薄桜鬼) and WHITE ALBUM2 (白色相簿2) (local pictures)',
 {skip:!(samples&&fs.existsSync(samples)&&fs.existsSync(csc))?'set MEGULIT_COVER_INPLACE_SAMPLES to the manifest of the recorded pictures':!fs.existsSync(model)&&'no model at '+model,timeout:300000},t=>{
  const out=execFileSync(build(t),['--files',samples,model],{windowsHide:true,encoding:'utf8',timeout:240000});
  const r=results(out);for(const [k,v] of Object.entries(r))t.diagnostic(k+' '+JSON.stringify(v));
  if(r.hakuoki){const v=r.hakuoki;
   assert.equal(v.patch,true);assert.equal(v.textured,false,'its plain box needs no refinement');
   assert.ok(v.mean<=3&&v.p99<=12,'Hakuoki: where the text was, the box looks as it does empty '+JSON.stringify(v));}
  if(r.wa2){const v=r.wa2;
   assert.equal(v.patch,true);assert.deepEqual([v.textured,v.planCpu],[true,'blur'],'WHITE ALBUM2\'s patterned box: blurred without a GPU');
   if(v.refined)assert.ok(v.meanRefined<v.mean,'the refinement is closer to the box than the quick fill '+JSON.stringify(v));}
 });
