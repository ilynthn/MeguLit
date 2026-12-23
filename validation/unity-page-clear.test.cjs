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
const box=source.slice(source.indexOf(' string lastBox ='),source.indexOf(' string DialogueBox('));
test('production clear retires a published page once, preserves the old id and allows identical text on the next page',()=>{
 const method=methodSource('void ClearPublished()');assert.ok(method);
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-unity-clear-'));
 try{
  const harness=`using System;using System.Collections.Generic;static class Screen{public static int width=1280,height=720;}
class H{bool published;string lastKey="",lastText="";int line;List<string> output=new List<string>();void Send(string text){output.Add(text);}
${box}
${method}
void Run(){ClearPublished();if(output.Count!=0)throw new Exception("unpublished");
 line=41;published=true;lastKey="old";lastText="同じ文";ClearPublished();ClearPublished();
 if(output.Count!=1||published||lastKey!=""||lastText!=""||line!=41)throw new Exception("clear identity");Console.WriteLine(output[0]);
 /* EmbedTick can clear the geometry dedup key before the previously published line is retired */
 line=42;published=true;lastKey="";lastText="同じ文";ClearPublished();if(output.Count!=2)throw new Exception("empty key");Console.WriteLine(output[1]);
 /* A never-published candidate must not manufacture a clear for someone else's line */
 line=43;ClearPublished();if(output.Count!=2)throw new Exception("candidate");
 lastBox="previous";ClearPublished();ClearPublished();
 if(output.Count!=3||output[2]!="ToMe_UNITY tmpBox clear")throw new Exception("stale dialogue box");Console.WriteLine("PASS");}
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
using System.Collections.Generic;
using System.Reflection;
using System.Text;
static class Time { public static float unscaledTime; }
static class Screen { public const int width = 1280, height = 720; }

class Renderer {
 static int nextId;
 readonly int id = ++nextId;
 public bool enabled = true;
 public int GetInstanceID() { return id; }
}
class MeshRenderer : Renderer {}
class CanvasRenderer : Renderer {
 float alpha = 1f;
 public float GetAlpha() { return alpha; }
 public void SetAlpha(float value) { alpha = value; }
}
class Transform {
 public Transform parent;
 public bool IsChildOf(Transform root) { return parent == root; }
}
class Component {
 public Transform transform = new Transform();
 public MeshRenderer Renderer = new MeshRenderer();
 public string text { get; set; }
 public int GetInstanceID() { return Renderer.GetInstanceID(); }
 public T GetComponent<T>() where T : class { return Renderer as T; }
 public T[] GetComponentsInChildren<T>(bool includeInactive) where T : class {
  var child = GetComponent<T>();
  return child == null ? new T[0] : new[] { child };
 }
}
class TextArea : Component {}
class MenuText : Component {}
class Behaviour : Component { public bool isActiveAndEnabled = true; }
namespace UnityEngine.Events {
 class UnityEventBase {
  public Component[] targets;
  public string[] methods;
  public int GetPersistentEventCount() { return targets.Length; }
  public string GetPersistentMethodName(int i) { return methods[i]; }
  public Component GetPersistentTarget(int i) { return targets[i]; }
 }
}
namespace Naninovel.UI {
 class BacklogMessageUI : Behaviour {
  public UnityEngine.Events.UnityEventBase onMessageChanged, onAuthorChanged;
  public Component _authorLabel;
 }
}
class UnityException : Exception {}
class GameObject {
 public static Component Body;
 public static GameObject FindGameObjectWithTag(string tag) { return tag == "TextArea" && Body != null ? new GameObject() : null; }
 public Component GetComponent(Type type) { return type.IsInstanceOfType(Body) ? Body : null; }
}
namespace UnityEngine {
 static class Object {
  public static Component Menu;
  public static Component[] FindObjectsOfType(Type type) {
   return type.IsInstanceOfType(Menu) ? new[] { Menu } : new Component[0];
  }
 }
}
class KemcoPages { public void Reset(int width, int height, Action<string> send) {} }
class H {
 bool stopping;
 void logWarning(string message) { throw new Exception(message); }
 Type legacyDialogueType = typeof(TextArea), tmpType = typeof(MenuText), uguiText;
 Component legacyDialogue, current, embComp;
 PropertyInfo legacyDialogueText = typeof(TextArea).GetProperty("text");
 MeshRenderer legacyHiddenRenderer;
 bool legacyRendererWasEnabled, hideAsked, connected = true, drawEmbed, hidingCurrent, drawRoles, drawBacklog, published;
 float nextScan;
 int line, ui;
 const string RenderedText = "\\\"哈哈哈！";
 string wanted = "「あっははは！", lastKey = "", lastText = "";
 readonly Dictionary<int, string> seen = new Dictionary<int, string>();
 readonly Dictionary<int, float> changedAt = new Dictionary<int, float>(), saved = new Dictionary<int, float>();
 readonly List<string> output = new List<string>();
 KemcoPages kemcoPages = new KemcoPages();
 bool Shown(Component area) { return area != null; }
 bool Seen(Component area) { return true; }
 string TextOf(Component area) { return area.text; }
 float GetAlpha(Component area) { return 1f; }
 void SetAlpha(Component area, float alpha) { throw new Exception("unexpected alpha fallback"); }
 void Send(string message) { output.Add(message); }
 void FindTypes() {} void EmbedTick() {} void RoleScan(List<Component> visible) {}
 // No optional component family owns the legacy dialogue in this scene.
 static H self;
 bool unpatched;
 void FamilyScan(string target) {}
 bool FamilyFrame(bool want) { return false; }
 void KemcoHideFrame(bool want) { }
 void KemcoGiveBack(HashSet<int> keep) { }
 void FamilyDrop() {}
 void Unpatch() {
  if (self != null || published || !GameObject.Body.Renderer.enabled)
   throw new Exception("unpatched before releasing the dialogue");
  unpatched = true;
 }
 bool ScanForm() { return false; } // The legacy dialogue scene has no name form.
 ${source.slice(source.indexOf(' readonly List<Component> backlogLabels'),source.indexOf(' string BacklogRow('))}
 string BacklogRow(Component label, HashSet<CanvasRenderer> keep) { throw new Exception("legacy scene has no backlog rows"); }
 ${methodSource('void BacklogFrame(')}
 ${methodSource('static string Norm(')}
 ${methodSource('static int Cjk(')}
 ${methodSource('void Scan()')}
 ${methodSource('void HideSet(Component c, bool on)')}
 ${methodSource('void Restore()')}
 ${box}
 ${methodSource('void ClearPublished()')}
 ${methodSource('void HideLegacyDialogue(bool hide)')}
 ${methodSource('void LateUpdate()')}
 ${methodSource('void OnDestroy()')}
 void ExpectHidden(TextArea body, MenuText menu) {
  if (body.Renderer.enabled) throw new Exception("legacy dialogue renderer should be hidden");
  if (!menu.Renderer.enabled) throw new Exception("a matching menu label should remain visible");
  if (body.text != RenderedText || output.Exists(message => message.Contains(RenderedText))) throw new Exception("hiding must preserve the displayed language without publishing it");
 }
 void Run() {
  var row = new Naninovel.UI.BacklogMessageUI();
  var caption = new MenuText { text = "昨日" };
  var speaker = new MenuText { text = "空" };
  var unrelated = new MenuText { text = "戻る" };
  var outside = new MenuText { text = "昨日" };
  caption.transform.parent = speaker.transform.parent = unrelated.transform.parent = row.transform;
  row.onMessageChanged = new UnityEngine.Events.UnityEventBase {
   targets = new Component[] { caption, unrelated, outside }, methods = new[] { "set_text", "set_name", "set_text" }
  };
  row.onAuthorChanged = new UnityEngine.Events.UnityEventBase { targets = new Component[] { speaker }, methods = new[] { "set_text" } };
  row._authorLabel = speaker;
  UnityEngine.Object.Menu = row;
  FindBacklog();
  if (backlogLabels.Count != 2 || !backlogLabels.Contains(caption) || !backlogLabels.Contains(speaker))
   throw new Exception("Naninovel: only the row's own message and author should move to the reader");
  row.isActiveAndEnabled = false; FindBacklog();
  if (backlogLabels.Count != 0) throw new Exception("inactive history row survived");
  var body = new TextArea { text = RenderedText };
  var dialogue = body.Renderer;
  var menu = new MenuText { text = wanted };
  GameObject.Body = body;
  UnityEngine.Object.Menu = menu;
  hideAsked = true; LateUpdate(); ExpectHidden(body, menu);
  Time.unscaledTime = 1; drawRoles = true; drawBacklog = true; LateUpdate(); ExpectHidden(body, menu);
  hideAsked = false; LateUpdate();
  if (!dialogue.enabled) throw new Exception("toggle did not restore dialogue");
  hideAsked = true; LateUpdate(); ExpectHidden(body, menu);
  connected = false; LateUpdate();
  if (!dialogue.enabled) throw new Exception("disconnect did not restore dialogue");
  dialogue.enabled = false; connected = true; LateUpdate();
  hideAsked = false; LateUpdate();
  if (dialogue.enabled) throw new Exception("a disabled renderer should stay disabled");
  dialogue.enabled = true; hideAsked = true; LateUpdate(); ExpectHidden(body, menu);
  line = 42; published = true; lastText = wanted; self = this;
  OnDestroy();
  if (!unpatched) throw new Exception("teardown left the patch active");
  if (!dialogue.enabled) throw new Exception("teardown did not restore dialogue");
  if (published || !output.Exists(message => message.StartsWith("ToMe_CHARS engine=unity line=42 hidden=0 "))) throw new Exception("teardown left the published dialogue on the reader");
 }
 static void Main() { new H().Run(); }
}`;
  const entry=path.join(dir,'hide.cs'),exe=path.join(dir,'hide.exe');
  fs.writeFileSync(entry,harness);
  compileRoslyn(['/nologo','/codepage:65001','/out:'+exe,entry]);
  const result=spawnSync(exe,[],{encoding:'utf8',windowsHide:true,timeout:5000});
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
 const teardown=methodSource('void OnDestroy()');
 assert.ok(teardown,'Unity plugin teardown');
 assert.match(teardown,/ClearPublished\(\);\s*Restore\(\);/);
 assert.match(teardown,/HideLegacyDialogue\(false\);/);
});
