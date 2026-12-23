// SPDX-License-Identifier: GPL-3.0-or-later
// KEMCO's own Unity message component (docs/re-unity-kemco.md, draw.kemcoSprites; DRAW kemcoSprites=1). Not TextMeshPro or uGUI: a
// page is one legacy TextMesh glyph per character (Game.NewText, with a black shadow copy as its child), kept in
// Message.messageSprite row by row. Every fixed step Message.FixedUpdate lays the page out again from each glyph's Renderer.bounds
// and reveals it (SetActive while waitArray[i] <= CurrentFrame); ruby is a separate TextMesh list per Message.Ruby. MainScene holds
// the body (message), the name plate (nameMessage) and the offered choices (dialogList: Button objects whose Text is one TextMesh).
// Known by these classes, fields and the Mes(string,bool):string method, never by an assembly hash.
//   - position: each glyph's renderer bounds through the camera that draws it, read after the frame;
//   - progress: the game's own reveal (a glyph is shown while it is active), so MeguLit follows the typewriter;
//   - hiding (HIDE 1): the body, the name plate and the offered choices, each only while the reader has it to draw (KemcoLook); what
//     cannot be read stays the game's. Every glyph, with its shadow and ruby, is drawn with vertex alpha 0 (TextMesh.color: the
//     game's fades go through the material and still multiply). Bounds, layout, reveal and clicks stay the game's; each colour is
//     given back the moment MeguLit stops hiding, the socket drops, the page cannot be read, or the glyph leaves the page. Done in
//     LateUpdate, before the frame is drawn, and told to the reader in the same step, so a new glyph is never seen.
// Nothing is hooked; no text, save, setting or file of the game is written.
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

internal sealed partial class UnityTextCore {
 volatile bool kemcoAsked;
 int kemcoEpoch, kemcoObservedEpoch=-1;
 string kemcoScope=""; long kemcoSequence;
 int kemcoPid; long kemcoStarted;
 void KemcoOwner() { try { using(var self=System.Diagnostics.Process.GetCurrentProcess()) { kemcoPid=self.Id; kemcoStarted=self.StartTime.ToUniversalTime().Ticks; } } catch { kemcoPid=0; kemcoStarted=0; } }
 bool kemcoTried, kemcoReady; float kemcoNext; string kemcoAssembly="";
 Type kemcoMain, kemcoMessage, kemcoButton;
 FieldInfo kemcoBody, kemcoName, kemcoDialogs, kemcoRows, kemcoParent, kemcoLastMes, kemcoButtonText, kemcoButtonEnabled, kemcoRubies, kemcoRubyFont;
 Component kemcoScene; // the active MainScene the last observation found
 readonly KemcoSpriteSnapshot kemcoPages = new KemcoSpriteSnapshot();
 void KemcoControl(bool on) { lock(gate) { kemcoAsked=on; kemcoScope=""; kemcoEpoch++; } }
 void KemcoSend(string wire) { lock(gate) { if (connected && kemcoAsked && kemcoObservedEpoch==kemcoEpoch) Send(wire); } }
 void KemcoScope(string scope) {
  bool valid=scope.Length==32;
  if(valid) foreach(char c in scope) if (!(c>='a'&&c<='f'||c>='0'&&c<='9')) valid=false;
  lock(gate) { string next=kemcoAsked&&valid?scope:""; if(next==kemcoScope)return; kemcoScope=next; kemcoEpoch++; }
 }
 void KemcoSendSource(string kind,int page,string text) {
  lock(gate) {
   if(!connected || !kemcoAsked || kemcoScope.Length!=32 || kemcoObservedEpoch!=kemcoEpoch || kemcoPid<=0 || kemcoStarted<=0 || kemcoAssembly.Length!=64) return;
   if(text.Length>4127 || Encoding.UTF8.GetByteCount(text)>8223) { kind="pending"; text=""; }
   if(kemcoSequence>=9007199254740991L) return;
   string encoded=Convert.ToBase64String(Encoding.UTF8.GetBytes(text));
   Send("ToMe_UNITY kemco2 "+kemcoScope+"\t"+(++kemcoSequence).ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+page.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+kind+"\t"+kemcoAssembly+"\t"+kemcoPid.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+kemcoStarted.ToString(System.Globalization.CultureInfo.InvariantCulture)+"\t"+encoded);
  }
 }
 // The page's whole text goes out as soon as the game made it (LastMes, the string Mes built, is the same characters): MeguLit reads
 // and translates the line while the game still reveals it
 void KemcoSource(Component message,int page,KemcoSpriteSnapshot.Page p) {
  if(message==null || page==0) { KemcoSendSource("gone",0,""); return; }
  if(KemcoFull(message,p)) KemcoSendSource("full",page,p.whole); else KemcoSendSource("pending",page,"");
 }
 // the line itself goes out with the page (KemcoSendSource's limits), so the reader has something to draw
 bool KemcoFull(Component message,KemcoSpriteSnapshot.Page p) {
  string expected=p==null?null:kemcoLastMes.GetValue(message) as string;
  return expected!=null && expected.TrimEnd('\n')==p.whole && p.whole.Length<=4000 && Encoding.UTF8.GetByteCount(p.whole)<=8223;
 }
 internal static bool KemcoFlag(string command,string name="kemcoSprites") {
  int count=0; bool on=false;
  foreach (string token in command.Split(' ')) if (token.StartsWith(name+"=",StringComparison.Ordinal)) { count++; on=token==name+"=1"; }
  return count==1 && on;
 }
 static FieldInfo KemcoField(Type t,string name,Type value) {
  if (t==null || value==null) return null;
  var f=t.GetField(name,BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
  return f!=null && f.FieldType==value ? f : null;
 }
 internal static bool KemcoMethod(Type type) {
  if (type==null) return false;
  var mes=type.GetMethod("Mes",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance,null,new[]{typeof(string),typeof(bool)},null);
  return mes!=null && mes.ReturnType==typeof(string);
 }
 // The component by its shape: MainScene / Message / Button in the game's Assembly-CSharp with these fields and Mes
 bool KemcoSchema() {
  if (kemcoTried) return kemcoReady; kemcoTried=true;
  foreach (var a in AppDomain.CurrentDomain.GetAssemblies()) {
   if (a.GetName().Name!="Assembly-CSharp") continue;
   kemcoMain=a.GetType("MainScene",false); kemcoMessage=a.GetType("Message",false); kemcoButton=a.GetType("Button",false);
   if (kemcoMain==null || kemcoMessage==null || kemcoButton==null || !typeof(MonoBehaviour).IsAssignableFrom(kemcoMain) || !typeof(MonoBehaviour).IsAssignableFrom(kemcoMessage) || !typeof(Component).IsAssignableFrom(kemcoButton)) break;
   var ruby=kemcoMessage.GetNestedType("Ruby",BindingFlags.Public|BindingFlags.NonPublic);
   kemcoBody=KemcoField(kemcoMain,"message",kemcoMessage); kemcoName=KemcoField(kemcoMain,"nameMessage",kemcoMessage);
   kemcoDialogs=KemcoField(kemcoMain,"dialogList",typeof(List<GameObject>));
   kemcoRows=KemcoField(kemcoMessage,"messageSprite",typeof(List<List<GameObject>>)); kemcoParent=KemcoField(kemcoMessage,"parentObject",typeof(GameObject));
   kemcoLastMes=KemcoField(kemcoMessage,"LastMes",typeof(string));
   kemcoRubies=ruby==null?null:KemcoField(kemcoMessage,"rubyArray",typeof(List<>).MakeGenericType(ruby)); kemcoRubyFont=KemcoField(ruby,"fontSprite",typeof(List<TextMesh>));
   kemcoButtonText=KemcoField(kemcoButton,"Text",typeof(GameObject)); kemcoButtonEnabled=KemcoField(kemcoButton,"Enabled",typeof(bool));
   kemcoReady=kemcoBody!=null && kemcoName!=null && kemcoDialogs!=null && kemcoRows!=null && kemcoParent!=null && kemcoLastMes!=null && kemcoRubies!=null && kemcoRubyFont!=null && kemcoButtonText!=null && kemcoButtonEnabled!=null && KemcoMethod(kemcoMessage);
   KemcoStatusOf(kemcoMain);
   // the build, for the source record (which assembly the text came from), not a gate
   if (kemcoReady) using (var sha=SHA256.Create()) using (var s=File.OpenRead(a.Location)) kemcoAssembly=BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();
   break;
  }
  Send("ToMe_UNITY status kemco-sprites schema="+(kemcoReady?"message":"unsupported")); return kemcoReady;
 }

 // ---- hiding: vertex alpha 0 on the page's TextMeshes, the game's colour kept to give back -----------------------------------
 readonly Dictionary<int, KeyValuePair<TextMesh, Color>> kemcoHeld = new Dictionary<int, KeyValuePair<TextMesh, Color>>();
 // Turning the page takes the game a frame or two: LastMes is the next line's while the old glyphs stand, new glyphs are not laid out
 // yet. What cannot be read stays hidden that long; only a page that stays unreadable goes back to the game
 const float KemcoTurn=0.1f;
 float kemcoBodyDrawn, kemcoNameDrawn, kemcoChoicesDrawn; // when each part was last the reader's to draw, or empty
 static bool KemcoKeep(bool drawn,bool empty,ref float last) { if (drawn || empty) last=Time.unscaledTime; return drawn || !empty && Time.unscaledTime-last<KemcoTurn; }
 int kemcoHeldBody, kemcoHeldName, kemcoHeldChoices; // the page, name plate and choice set held now (0: the game draws it)
 // Held text has alpha 0 and a blue one step off the game's: an alpha 0 the game sets itself has its own blue, and stays its own
 static float KemcoBlue(float b) { return b>0.5f?b-1f/255f:b+1f/255f; }
 static bool KemcoOurs(Color now,Color kept) { return now.a==0f && Math.Abs(now.b-KemcoBlue(kept.b))<0.4f/255f; }
 void KemcoHold(GameObject go, HashSet<int> keep) {
  if (go==null) return;
  foreach (var mesh in go.GetComponentsInChildren<TextMesh>(true)) {
   int id=mesh.GetInstanceID(); var c=mesh.color; KeyValuePair<TextMesh, Color> held;
   // a visible colour is the game's: its first one, or one it set since; an invisible one the game set is nothing to hide
   if (c.a!=0f) { keep.Add(id); kemcoHeld[id]=new KeyValuePair<TextMesh, Color>(mesh,c); c.a=0f; c.b=KemcoBlue(c.b); mesh.color=c; }
   else if (kemcoHeld.TryGetValue(id,out held) && KemcoOurs(c,held.Value)) keep.Add(id);
  }
 }
 void KemcoGiveBack(HashSet<int> keep) {
  if (keep==null) kemcoHeldBody=kemcoHeldName=kemcoHeldChoices=0;
  if (kemcoHeld.Count==0) return;
  foreach (int id in new List<int>(kemcoHeld.Keys)) {
   if (keep!=null && keep.Contains(id)) continue;
   var held=kemcoHeld[id]; kemcoHeld.Remove(id);
   if (held.Key==null) continue;
   // only what was taken goes back: a colour the game set since stays the game's
   var c=held.Key.color; if (KemcoOurs(c,held.Value)) { c.a=held.Value.a; c.b=held.Value.b; held.Key.color=c; }
  }
 }
 // the alpha the game gave the glyph (while it is held, the kept one)
 float KemcoAlpha(TextMesh mesh) { KeyValuePair<TextMesh, Color> held; var c=mesh.color; return c.a==0f && kemcoHeld.TryGetValue(mesh.GetInstanceID(),out held) && KemcoOurs(c,held.Value) ? held.Value.a : c.a; }
 void KemcoHoldMessage(Component message, HashSet<int> keep) {
  if (message==null) return;
  var rows=kemcoRows.GetValue(message) as List<List<GameObject>>;
  if (rows!=null) foreach (var row in rows) if (row!=null) foreach (var root in row) KemcoHold(root,keep);
  var rubies=kemcoRubies.GetValue(message) as System.Collections.IList;
  if (rubies!=null) foreach (var ruby in rubies) { var font=ruby==null?null:kemcoRubyFont.GetValue(ruby) as List<TextMesh>; if (font!=null) foreach (var m in font) if (m!=null) KemcoHold(m.gameObject,keep); }
 }
 // LateUpdate: every frame while MeguLit hides, before the frame is drawn. Only what the reader can draw is hidden, and the reader is
 // told in this same step when that changed; everything else stays (or goes back to) the game's
 void KemcoHideFrame(bool want) {
  KemcoSync();
  bool can; lock(gate) can=want && connected && kemcoAsked && kemcoScope.Length==32 && kemcoPid>0 && kemcoStarted>0;
  if (!can || !kemcoReady || kemcoScene==null || !Shown(kemcoScene)) { KemcoGiveBack(null); kemcoView=null; return; }
  if (kemcoCovered) { if (!KemcoOnTop(kemcoScene)) return; kemcoCovered=false; }
  // nothing on screen moved since the frame that was settled: what is hidden is still hidden
  bool still=kemcoSettled && kemcoView!=null && KemcoSign(kemcoScene)==kemcoSign; kemcoSettled=false;
  var view=still?kemcoView:KemcoSee(kemcoScene); var keep=still?null:new HashSet<int>();
  bool body=KemcoKeep(view.bodyDrawn,view.bodyEmpty,ref kemcoBodyDrawn), name=KemcoKeep(view.nameDrawn,view.nameEmpty,ref kemcoNameDrawn), choices=KemcoKeep(view.choicesDrawn,view.choiceTexts.Count==0,ref kemcoChoicesDrawn);
  if (still) { kemcoSettled=true; return; }
  kemcoHeldBody=body?view.bodyPage:0; kemcoHeldName=name?view.namePage:0; kemcoHeldChoices=choices?view.choiceSet:0;
  if (body) KemcoHoldMessage(view.body,keep);
  if (name) KemcoHoldMessage(view.name,keep);
  if (choices) foreach (var text in view.choiceTexts) KemcoHold(text,keep);
  KemcoGiveBack(keep);
  if (body!=view.bodyDrawn || name!=view.nameDrawn || choices!=view.choicesDrawn) return; // mid-turn: nothing new to tell yet
  if (!kemcoPages.Told("body",view.page==null?0:view.bodyPage,view.bodyDrawn) || !kemcoPages.Told("name",view.names.Count==0?0:view.namePage,view.nameDrawn)
   || !kemcoPages.Told("choice",view.items.Count==0?0:view.choiceSet,view.choicesDrawn)) KemcoReport(view);
  kemcoSign=KemcoSign(kemcoScene); kemcoSettled=true;
 }

 // Reading every glyph anew takes arrays, strings and font lookups; it is done when something moved, not every frame. KemcoSign is
 // a sum over what the last reading looked at (without allocating): the page objects, each text's box, state and alpha, the cameras
 struct KemcoEye { internal GameObject go; internal TextMesh mesh; internal Renderer renderer; }
 readonly List<KemcoEye> kemcoEyes = new List<KemcoEye>();
 static Camera[] kemcoCameras = new Camera[8]; static int kemcoCameraCount;
 KemcoView kemcoView; long kemcoSign; bool kemcoSettled, kemcoCovered; // covered: another of the game's screens is open over the line
 void KemcoWatch(GameObject go,TextMesh mesh,Renderer renderer) { if (go!=null) kemcoEyes.Add(new KemcoEye { go=go,mesh=mesh,renderer=renderer }); }
 KemcoView KemcoSee(Component main) { kemcoEyes.Clear(); KemcoCameras(); return kemcoView=KemcoLook(main); }
 static void KemcoCameras() {
  int n=Camera.allCamerasCount; if (n>kemcoCameras.Length) kemcoCameras=new Camera[n];
  kemcoCameraCount=Camera.GetAllCameras(kemcoCameras);
 }
 static long KemcoMix(long h,int v) { return h*1000003+v; }
 static long KemcoMix(long h,float v) { return KemcoMix(h,v.GetHashCode()); }
 static long KemcoMix(long h,Vector3 v) { return KemcoMix(KemcoMix(KemcoMix(h,v.x),v.y),v.z); }
 long KemcoSignPage(long h,Component message) {
  if (message==null) return KemcoMix(h,0);
  var parent=kemcoParent.GetValue(message) as GameObject; var last=kemcoLastMes.GetValue(message) as string;
  h=KemcoMix(KemcoMix(h,Shown(message)?1:2),parent==null?0:parent.GetInstanceID()); h=KemcoMix(h,last==null?0:last.GetHashCode());
  var rows=kemcoRows.GetValue(message) as List<List<GameObject>>; if (rows!=null) for (int i=0;i<rows.Count;i++) h=KemcoMix(h,rows[i]==null?-1:rows[i].Count);
  var rubies=kemcoRubies.GetValue(message) as System.Collections.IList; return KemcoMix(h,rubies==null?0:rubies.Count);
 }
 long KemcoSign(Component main) {
  KemcoCameras(); long h=KemcoMix(KemcoMix(17,Screen.width),Screen.height);
  for (int i=0;i<kemcoCameraCount;i++) {
   var c=kemcoCameras[i]; if (c==null) continue; var r=c.pixelRect; var t=c.transform;
   h=KemcoMix(KemcoMix(KemcoMix(h,c.GetInstanceID()),c.enabled && c.gameObject.activeInHierarchy && c.targetTexture==null?1:2),c.cullingMask);
   h=KemcoMix(KemcoMix(KemcoMix(h,t.position),t.eulerAngles),c.orthographic?c.orthographicSize:c.fieldOfView);
   h=KemcoMix(KemcoMix(KemcoMix(KemcoMix(h,r.xMin),r.yMin),r.xMax),r.yMax);
  }
  h=KemcoSignPage(KemcoSignPage(h,kemcoBody.GetValue(main) as Component),kemcoName.GetValue(main) as Component);
  var dialogs=kemcoDialogs.GetValue(main) as List<GameObject>; h=KemcoMix(h,dialogs==null?-1:dialogs.Count);
  if (dialogs!=null) for (int i=0;i<dialogs.Count;i++) {
   var button=dialogs[i]==null?null:dialogs[i].GetComponent(kemcoButton);
   h=KemcoMix(h,button==null?0:!dialogs[i].activeInHierarchy?1:(bool)kemcoButtonEnabled.GetValue(button)?2:3);
  }
  for (int i=0;i<kemcoEyes.Count;i++) {
   var e=kemcoEyes[i]; if (e.go==null) { h=KemcoMix(h,-7); continue; }
   h=KemcoMix(h,e.go.activeInHierarchy?1:2);
   if (e.mesh!=null) h=KemcoMix(h,KemcoAlpha(e.mesh)>0?1:2);
   if (e.renderer==null) continue;
   var b=e.renderer.bounds; var m=e.renderer.sharedMaterial;
   h=KemcoMix(KemcoMix(KemcoMix(h,b.min),b.max),e.renderer.enabled && (e.mesh==null || m!=null && m.HasProperty("_Color") && m.color.a>0)?1:2);
  }
  // text held now that the game has given a colour of its own
  foreach (var held in kemcoHeld) h=KemcoMix(h,held.Value.Key!=null && KemcoOurs(held.Value.Key.color,held.Value.Value)?1:2);
  return h;
 }

 // ---- reading -------------------------------------------------------------------------------------------------------------
 // A point the camera draws lies between its clip planes. WorldToScreenPoint's z is the depth along the camera; an orthographic
 // camera may clip from a negative near plane (Raging Loop's MainCamera: -10000..10000, its text at depth -520), so "in front" is
 // the camera's own range, not z>0
 internal static bool KemcoDepth(float z,float near,float far) { return !float.IsNaN(z) && !float.IsInfinity(z) && z>=near && z<=far; }
 // The game opens its log, chart, save and option screens as scenes of their own over the running one and makes them the active scene;
 // the text underneath is dimmed or covered there, so it is the game's until the scene is active again. By name: this plugin is built
 // against a Unity older than scenes, and such a game has only the one
 static readonly PropertyInfo kemcoSceneOf=typeof(GameObject).GetProperty("scene");
 static readonly Type kemcoScenes=typeof(GameObject).Assembly.GetType("UnityEngine.SceneManagement.SceneManager",false);
 static readonly MethodInfo kemcoActive=kemcoScenes==null?null:kemcoScenes.GetMethod("GetActiveScene",Type.EmptyTypes);
 // Its menu, and a confirmation asked from the menu, are drawn in the running scene over the text: MainScene.status is not Normal then
 FieldInfo kemcoStatus; object kemcoNormal;
 void KemcoStatusOf(Type main) {
  var f=main.GetField("status",BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance);
  if (f!=null && f.FieldType.IsEnum && Enum.IsDefined(f.FieldType,"Normal")) { kemcoStatus=f; kemcoNormal=Enum.Parse(f.FieldType,"Normal"); }
 }
 bool KemcoOnTop(Component main) { return (kemcoStatus==null || kemcoNormal.Equals(kemcoStatus.GetValue(main))) && KemcoSceneOnTop(main); }
 static bool KemcoSceneOnTop(Component main) { return kemcoSceneOf==null || kemcoActive==null || kemcoSceneOf.GetValue(main.gameObject,null).Equals(kemcoActive.Invoke(null,null)); }
 // the one enabled screen camera that draws a layer (many: more than one does)
 static Camera KemcoCamera(int layer,out bool many) {
  many=false; Camera camera=null; if (kemcoCameraCount>8) { many=true; return null; }
  for (int i=0;i<kemcoCameraCount;i++) { var c=kemcoCameras[i]; if (c!=null && c.enabled && c.gameObject.activeInHierarchy && c.targetTexture==null && (c.cullingMask & (1<<layer))!=0) { if (camera!=null) { many=true; return null; } camera=c; } }
  return camera;
 }
 // a renderer's bounds on the screen, from the top left; null when a corner is outside the camera's range
 static float[] KemcoBounds(Renderer renderer,Camera camera) {
  var bounds=renderer.bounds; var lo=bounds.min; var hi=bounds.max;
  float x=float.PositiveInfinity,y=x,r=float.NegativeInfinity,b=r;
  for (int i=0;i<8;i++) {
   var p=camera.WorldToScreenPoint(new Vector3((i&1)==0?lo.x:hi.x,(i&2)==0?lo.y:hi.y,(i&4)==0?lo.z:hi.z));
   if (!KemcoDepth(p.z,camera.nearClipPlane,camera.farClipPlane) || float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsInfinity(p.x) || float.IsInfinity(p.y)) return null;
   x=Math.Min(x,p.x); r=Math.Max(r,p.x); y=Math.Min(y,Screen.height-p.y); b=Math.Max(b,Screen.height-p.y);
  }
  return new[]{x,y,r-x,b-y};
 }
 // Screen box of one glyph: its renderer bounds through the one enabled screen camera that draws its layer
 float[] KemcoBox(GameObject root,out bool shown) {
  shown=false; if (root==null || !root.activeInHierarchy) return null;
  var mesh=root.GetComponent<TextMesh>(); var renderer=root.GetComponent<Renderer>();
  if (mesh==null || renderer==null || !renderer.enabled) return null;
  float alpha=KemcoAlpha(mesh); if (float.IsNaN(alpha) || float.IsInfinity(alpha)) { shown=true; return null; } if (alpha<=0) return null;
  // Reading sharedMaterial avoids the instantiating material getter and preserves the game's ownership
  var material=renderer.sharedMaterial;
  if (material==null || !material.HasProperty("_Color")) { shown=true; return null; }
  alpha=material.color.a; if (float.IsNaN(alpha) || float.IsInfinity(alpha)) { shown=true; return null; } if (alpha<=0) return null;
  bool many; var camera=KemcoCamera(root.layer,out many); if (camera==null) { shown=many; return null; }
  shown=true; var box=KemcoBounds(renderer,camera); if (box==null) return null;
  float x=box[0],y=box[1],r=x+box[2],b=y+box[3];
  // Completely parked glyphs are a typewriter suffix; a partially clipped glyph is unsupported
  if (r<=0 || b<=0 || x>=Screen.width || y>=Screen.height) { shown=false; return null; }
  var viewport=camera.pixelRect;
  if (x<viewport.xMin || r>viewport.xMax || Screen.height-b<viewport.yMin || Screen.height-y>viewport.yMax) return null;
  return box;
 }
 KemcoSpriteSnapshot.Page KemcoRead(Component message,out int generation) {
  generation=0; if (message==null || !Shown(message)) return null;
  var parent=kemcoParent.GetValue(message) as GameObject; if (parent==null || !parent.activeInHierarchy) return null;
  generation=parent.GetInstanceID(); var source=kemcoRows.GetValue(message) as List<List<GameObject>>;
  if (source==null || source.Count>32) return null;
  var rows=new List<IList<KemcoSpriteSnapshot.Glyph>>(); int count=0;
  foreach (var row in source) {
   if (row==null || row.Count>256 || (count+=row.Count)>2048) return null;
   var glyphs=new List<KemcoSpriteSnapshot.Glyph>(); rows.Add(glyphs);
   foreach (var root in row) {
    if (root==null || root.transform.parent!=parent.transform) return null;
    var mesh=root.GetComponent<TextMesh>(); KemcoWatch(root,mesh,root.GetComponent<Renderer>()); if (mesh==null) return null;
    bool shown; var box=KemcoBox(root,out shown);
    glyphs.Add(new KemcoSpriteSnapshot.Glyph { id=root.GetInstanceID(),text=mesh.text,shown=shown,box=box });
   }
  }
  return KemcoSpriteSnapshot.Read(rows,Screen.width,Screen.height);
 }
 static float[] KemcoUnion(List<float[]> rects) {
  float x=float.PositiveInfinity,y=x,r=0,b=0;
  foreach(var q in rects) { x=Math.Min(x,q[0]); y=Math.Min(y,q[1]); r=Math.Max(r,q[0]+q[2]); b=Math.Max(b,q[1]+q[3]); }
  return new[]{x,y,r-x,b-y};
 }
 // A choice is one TextMesh: its box is spread over the characters by the font's advances (TextMesh lays a line out the same way)
 static List<float[]> KemcoSplit(TextMesh mesh,float[] box) {
  string s=mesh.text; var font=mesh.font;
  if (box==null || font==null || string.IsNullOrEmpty(s) || s.Length>512) return null;
  font.RequestCharactersInTexture(s,mesh.fontSize,mesh.fontStyle);
  var advance=new float[s.Length]; float total=0;
  for (int i=0;i<s.Length;i++) {
   CharacterInfo info; if (char.IsSurrogate(s[i]) || char.IsControl(s[i]) || !font.GetCharacterInfo(s[i],out info,mesh.fontSize,mesh.fontStyle)) return null;
   advance[i]=Math.Max(0,info.advance); total+=advance[i];
  }
  if (total<=0) return null;
  var rects=new List<float[]>(); float at=box[0];
  for (int i=0;i<s.Length;i++) { float w=box[2]*advance[i]/total; rects.Add(new[]{at,box[1],Math.Max(0.1f,w),box[3]}); at+=w; }
  return rects;
 }
 sealed class KemcoChoice { internal int id; internal GameObject text, button; }
 // the offered choices: enabled Buttons of MainScene.dialogList (a locked one is disabled and loses its Text)
 List<KemcoChoice> KemcoChoices(Component main) {
  var list=new List<KemcoChoice>(); var dialogs=kemcoDialogs.GetValue(main) as List<GameObject>;
  if (dialogs==null || dialogs.Count>32) return list;
  var seen=new HashSet<int>();
  foreach (var go in dialogs) {
   if (go==null || !go.activeInHierarchy || !seen.Add(go.GetInstanceID())) continue;
   var button=go.GetComponent(kemcoButton); if (button==null || !(bool)kemcoButtonEnabled.GetValue(button)) continue;
   var text=kemcoButtonText.GetValue(button) as GameObject; if (text==null || text.GetComponent<TextMesh>()==null) continue;
   list.Add(new KemcoChoice { id=go.GetInstanceID(),text=text,button=go });
   if (list.Count==16) break;
  }
  return list;
 }
 // whether a choice's button lies over this text: the game draws its text under the button, the reader could only draw over it
 static bool KemcoUnder(KemcoSpriteSnapshot.Page page,List<float[]> buttons) {
  if (page!=null) foreach (var q in page.rects) foreach (var b in buttons) if (q[0]<b[0]+b[2] && q[0]+q[2]>b[0] && q[1]<b[1]+b[3] && q[1]+q[3]>b[1]) return true;
  return false;
 }
 // What is on screen and which parts of it the reader can draw: the body when every shown glyph has its box and the line goes out as
 // source, the name plate when it is whole, both only while no choice covers them, the choices when each of them has its characters' boxes
 sealed class KemcoView {
  internal Component body, name; internal int bodyPage, namePage, choiceSet; internal KemcoSpriteSnapshot.Page page;
  internal readonly List<KemcoSpriteSnapshot.Item> names=new List<KemcoSpriteSnapshot.Item>(), items=new List<KemcoSpriteSnapshot.Item>();
  internal readonly List<GameObject> choiceTexts=new List<GameObject>();
  internal bool bodyDrawn, nameDrawn, choicesDrawn, bodyEmpty, nameEmpty;
 }
 // whether the game has any glyph of this message up at all
 bool KemcoAny(Component message) {
  var rows=message==null || !Shown(message)?null:kemcoRows.GetValue(message) as List<List<GameObject>>;
  if (rows!=null) foreach (var row in rows) if (row!=null) foreach (var root in row) if (root!=null && root.activeInHierarchy) return true;
  return false;
 }
 KemcoView KemcoLook(Component main) {
  var v=new KemcoView(); int w=Screen.width, h=Screen.height;
  v.body=kemcoBody.GetValue(main) as Component; v.page=KemcoRead(v.body,out v.bodyPage); v.bodyDrawn=KemcoFull(v.body,v.page); v.bodyEmpty=!KemcoAny(v.body);
  v.name=kemcoName.GetValue(main) as Component; var name=KemcoRead(v.name,out v.namePage);
  if (name!=null && name.complete) v.names.Add(new KemcoSpriteSnapshot.Item { text=name.text,rects=name.rects,box=KemcoUnion(name.rects) });
  if (!KemcoSpriteSnapshot.Sendable(v.names,w,h)) v.names.Clear();
  v.nameDrawn=KemcoSpriteSnapshot.Drawable(v.names,w,h); v.nameEmpty=!KemcoAny(v.name);
  int set=17; bool read=true; var buttons=new List<float[]>();
  foreach (var choice in KemcoChoices(main)) {
   bool shown; var mesh=choice.text.GetComponent<TextMesh>(); var box=KemcoBox(choice.text,out shown);
   KemcoWatch(choice.text,mesh,choice.text.GetComponent<Renderer>()); KemcoWatch(choice.button,null,choice.button.GetComponent<Renderer>());
   if (!shown) continue;
   bool many; var plate=choice.button.GetComponent<Renderer>(); var camera=KemcoCamera(choice.button.layer,out many);
   var over=plate==null || !plate.enabled || camera==null?box:KemcoBounds(plate,camera); if (over!=null) buttons.Add(over);
   v.choiceTexts.Add(choice.text); if (box==null) { read=false; continue; }
   v.items.Add(new KemcoSpriteSnapshot.Item { text=mesh.text,rects=KemcoSplit(mesh,box),box=KemcoSpriteSnapshot.Own(over,box,w,h) });
   set=set*31+choice.id;
  }
  v.choiceSet=set==0?1:set;
  if (!KemcoSpriteSnapshot.Sendable(v.items,w,h)) v.items.Clear();
  v.choicesDrawn=read && KemcoSpriteSnapshot.Drawable(v.items,w,h);
  if (KemcoUnder(v.page,buttons)) v.bodyDrawn=false;
  if (KemcoUnder(name,buttons)) v.nameDrawn=false;
  return v;
 }
 void KemcoReport(KemcoView v) {
  int w=Screen.width, h=Screen.height;
  kemcoPages.Body(v.bodyPage,v.page,v.page!=null && kemcoHeldBody==v.bodyPage,w,h,KemcoSend);
  KemcoSource(v.body,v.bodyPage,v.page);
  kemcoPages.Role("name",v.namePage,v.names,v.names.Count!=0 && kemcoHeldName==v.namePage,w,h,KemcoSend);
  kemcoPages.Role("choice",v.choiceSet,v.items,v.items.Count!=0 && kemcoHeldChoices==v.choiceSet,w,h,KemcoSend);
 }
 void KemcoDrop() { kemcoPages.Reset(Screen.width,Screen.height,Send); }
 // a new permission or scope: the reader starts over
 void KemcoSync() {
  int epoch; lock(gate) epoch=kemcoEpoch;
  if (epoch!=kemcoObservedEpoch) { KemcoDrop(); kemcoObservedEpoch=epoch; }
 }
 void KemcoTick() {
  KemcoSync();
  if (!connected || !kemcoAsked) { KemcoDrop(); kemcoScene=null; return; }
  if (Time.unscaledTime<kemcoNext) return; kemcoNext=Time.unscaledTime+0.1f;
  if (!KemcoSchema()) { KemcoDrop(); return; }
  var all=UnityEngine.Object.FindObjectsOfType(kemcoMain); Component main=null; int active=0;
  foreach (var obj in all) { var c=obj as Component; if (Shown(c)) { main=c; active++; } }
  kemcoScene=active==1?main:null;
  kemcoCovered=active==1 && !KemcoOnTop(main);
  if (active!=1 || kemcoCovered) { kemcoView=null; KemcoGiveBack(null); KemcoDrop(); KemcoSendSource("gone",0,""); return; }
  // the source is said again each time (UnityKemcoSource's lease); the page is read again only when it moved
  if (!kemcoSettled || kemcoView==null || KemcoSign(main)!=kemcoSign) { kemcoSettled=false; KemcoSee(main); }
  KemcoReport(kemcoView);
 }
}
