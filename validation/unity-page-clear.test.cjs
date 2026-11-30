'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const source=fs.readFileSync(path.join(__dirname,'../native/unitytext/MeguLitUnityText.cs'),'utf8');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
function methodSource(signature){
 const start=source.indexOf(signature);
 if(start<0)return '';
 let at=source.indexOf('{',start),depth=0,end=at;for(;end<source.length;end++){if(source[end]==='{')depth++;else if(source[end]==='}'&&--depth===0)break;}
 return source.slice(start,end+1);
}
test('production clear retires a published page once, preserves the old id and allows identical text on the next page',()=>{
 const method=methodSource('void ClearPublished()');assert.ok(method);
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-unity-clear-'));
 try{
  const harness=`using System;using System.Collections.Generic;static class Screen{public static int width=1280,height=720;}
class H{bool published;string lastKey="",lastText="";int line;List<string> output=new List<string>();void Send(string text){output.Add(text);}
${method}
void Run(){ClearPublished();if(output.Count!=0)throw new Exception("unpublished");
 line=41;published=true;lastKey="old";lastText="同じ文";ClearPublished();ClearPublished();
 if(output.Count!=1||published||lastKey!=""||lastText!=""||line!=41)throw new Exception("clear identity");Console.WriteLine(output[0]);
 /* EmbedTick can clear the geometry dedup key before the previously published line is retired */
 line=42;published=true;lastKey="";lastText="同じ文";ClearPublished();if(output.Count!=2)throw new Exception("empty key");Console.WriteLine(output[1]);
 /* A never-published candidate must not manufacture a clear for someone else's line */
 line=43;ClearPublished();if(output.Count!=2)throw new Exception("candidate");Console.WriteLine("PASS");}
static void Main(){new H().Run();}}`;
  fs.writeFileSync(path.join(dir,'clear.cs'),harness);
  compileRoslyn(['/nologo','/out:'+path.join(dir,'clear.exe'),path.join(dir,'clear.cs')]);
  const r=spawnSync(path.join(dir,'clear.exe'),[],{encoding:'utf8',windowsHide:true,timeout:5000});assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
  const lines=r.stdout.trim().split(/\r?\n/);assert.equal(lines.pop(),'PASS');
  const {parseChars}=require('../core/text-paths.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
  const sent=[],place=new OverlayPlacement({send:m=>sent.push(m)});place.wanted=()=>true;place.configure({},{bound:true,clientWidth:1280,clientHeight:720});sent.length=0;
  const frame=id=>({type:'hookCharRects',engine:'unity',line:id,hidden:true,sw:1280,sh:720,viewport:[0,0,1280,720],rects:[[20,500,24,24],[44,500,24,24],[68,500,24,24]],text:'同じ文'});
  place.hook(frame(41));assert.equal(sent.pop().text,'同じ文');
  place.hook(parseChars(lines[0]));assert.deepEqual(sent.pop(),{type:'textPlace',gone:true,text:'同じ文'});
  place.hook(parseChars(lines[0]));assert.equal(sent.length,0,'duplicate clear is silent');
  place.hook(frame(42));assert.equal(sent.pop().text,'同じ文','same sentence with a new page id is drawn again');
  place.hook(parseChars(lines[1]));assert.deepEqual(sent.pop(),{type:'textPlace',gone:true,text:'同じ文'});
  place.stop();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('legacy dialogue hides only its renderer and restores its original state on toggle, disconnect and teardown',()=>{
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-unity-hide-'));
 try{
  const harness=`using System;
using System.Reflection;
static class Time { public const float unscaledTime = 0; }
static class Screen { public const int width = 1280, height = 720; }
static class Logger { public static void LogWarning(string message) { throw new Exception(message); } }
class MeshRenderer { bool visible = true; public int Writes; public bool enabled { get { return visible; } set { Writes++; visible = value; } } }
class TextArea {
 public MeshRenderer Renderer = new MeshRenderer();
 public int Reads, Lookups;
 public string text { get { Reads++; return "Chinese dialogue"; } }
 public T GetComponent<T>() where T : class { Lookups++; return Renderer as T; }
}
class KemcoPages { public void Reset(int width, int height, Action<string> send) {} }
class H {
 TextArea legacyDialogue = new TextArea(), current = null;
 PropertyInfo legacyDialogueText = typeof(TextArea).GetProperty("text");
 MeshRenderer legacyDialogueRenderer;
 MeshRenderer legacyHiddenRenderer;
 bool legacyRendererWasEnabled, hideAsked, connected = true, drawEmbed, hidingCurrent;
 float nextScan = 1;
 string wanted = "Japanese hook text";
 KemcoPages kemcoPages = new KemcoPages();
 bool Shown(TextArea area) { return area != null; }
 void Send(string message) { if (message.IndexOf("Chinese dialogue") >= 0) throw new Exception("rendered text leaked into the hook stream"); }
 void Scan() {} void EmbedTick() {} void ClearPublished() {} void Restore() {} void HideSet(TextArea area, bool hide) {}
 ${methodSource('void HideLegacyDialogue(bool hide)')}
 ${methodSource('void LateUpdate()')}
 ${methodSource('void OnDestroy()')}
 void Run() {
  var dialogue = legacyDialogue.Renderer;
  legacyDialogueRenderer = dialogue;
  var menu = new TextArea().Renderer;
  hideAsked = true; LateUpdate();
  if (dialogue.enabled || !menu.enabled || legacyDialogue.text != "Chinese dialogue") throw new Exception("dialogue should hide without changing its text or menu rendering");
  hideAsked = false; LateUpdate();
  if (!dialogue.enabled) throw new Exception("toggle did not restore dialogue");
  hideAsked = true; LateUpdate(); connected = false; LateUpdate();
  if (!dialogue.enabled) throw new Exception("disconnect did not restore dialogue");
  connected = true; LateUpdate(); OnDestroy();
  if (!dialogue.enabled) throw new Exception("teardown did not restore dialogue");
  dialogue.enabled = false; LateUpdate(); hideAsked = false; LateUpdate();
  if (dialogue.enabled) throw new Exception("a disabled renderer should stay disabled");
  dialogue.enabled = true; hideAsked = true; LateUpdate();
  int writes = dialogue.Writes, reads = legacyDialogue.Reads, lookups = legacyDialogue.Lookups;
  var clock = System.Diagnostics.Stopwatch.StartNew();
  for (int frame = 0; frame < 200000; frame++) LateUpdate();
  clock.Stop();
  Console.WriteLine("steady frames=200000 ms=" + clock.Elapsed.TotalMilliseconds.ToString("F3") +
    " writes=" + (dialogue.Writes-writes) + " textReads=" + (legacyDialogue.Reads-reads) + " lookups=" + (legacyDialogue.Lookups-lookups));
  if (dialogue.enabled || dialogue.Writes != writes || legacyDialogue.Reads != reads || legacyDialogue.Lookups != lookups)
   throw new Exception("an already hidden body must stay hidden without rewriting the renderer or rereading the text each frame");
 }
 static void Main() { new H().Run(); }
}`;
  const entry=path.join(dir,'hide.cs'),exe=path.join(dir,'hide.exe');
  fs.writeFileSync(entry,harness);
  compileRoslyn(['/nologo','/out:'+exe,entry]);
  const result=spawnSync(exe,[],{encoding:'utf8',windowsHide:true,timeout:5000});
  if(process.env.MEGULIT_UNITY_FRAME_TIMING)console.log(result.stdout.trim());
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stdout+result.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('all actual retirement paths use the publication lifecycle',()=>{
 assert.match(source,/if \(best != current\) \{ ClearPublished\(\); Restore\(\);/);
 assert.match(source,/if \(current == null \|\| !Shown\(current\)\) \{ ClearPublished\(\);/);
 assert.match(source,/if \(all.Count == 0\) \{ ClearPublished\(\); return; \}/);
 assert.match(source,/if \(rects.Count == 0\) \{ ClearPublished\(\); return; \}/);
 assert.match(source,/lastKey = key; lastText = flat; published = true;/);
 const teardown=source.match(/void OnDestroy\(\)\s*\{([^{}]*)\}/)?.[1];
 assert.ok(teardown,'Unity plugin teardown');
 assert.match(teardown,/ClearPublished\(\);\s*Restore\(\);/);
 assert.match(teardown,/HideLegacyDialogue\(false\);/);
});
