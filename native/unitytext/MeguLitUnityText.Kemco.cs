// SPDX-License-Identifier: GPL-3.0-or-later
// KEMCO's own Unity message component (docs/re-unity-kemco.md, draw.kemcoSprites; DRAW kemcoSprites=1). Not TextMeshPro or uGUI: a
// page is one legacy TextMesh glyph per character (Game.NewText, with a black shadow copy as its child), kept in
// Message.messageSprite row by row. Every fixed step Message.FixedUpdate lays the page out again from each glyph's Renderer.bounds
// and reveals it (SetActive while waitArray[i] <= CurrentFrame); ruby is a separate TextMesh list per Message.Ruby. MainScene holds
// the body (message), the name plate (nameMessage) and the offered choices (dialogList: Button objects whose Text is one TextMesh).
// Known by these classes, fields and the Mes(string,bool):string method, never by an assembly hash.
//   - position: each glyph's renderer bounds through the camera that draws it, read after the frame;
//   - progress: the game's own reveal (a glyph is shown while it is active), so MeguLit follows the typewriter;
//   - hiding (HIDE 1): every glyph of the body, the name plate and the offered choices, with its shadow and ruby, is drawn with
//     vertex alpha 0 (TextMesh.color: the game sets it only when it makes the glyph, its fades go through the material and still
//     multiply). Bounds, layout, reveal and clicks stay the game's; each colour is given back the moment MeguLit stops hiding, the
//     socket drops, or the glyph leaves the page. Done in LateUpdate, before the frame is drawn, so a new glyph is never seen.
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
  string expected=kemcoLastMes.GetValue(message) as string;
  if(p==null || expected==null || expected.TrimEnd('\n')!=p.whole) { KemcoSendSource("pending",page,""); return; }
  KemcoSendSource("full",page,p.whole);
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
   // the build, for the source record (which assembly the text came from), not a gate
   if (kemcoReady) using (var sha=SHA256.Create()) using (var s=File.OpenRead(a.Location)) kemcoAssembly=BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();
   break;
  }
  Send("ToMe_UNITY status kemco-sprites schema="+(kemcoReady?"message":"unsupported")); return kemcoReady;
 }

 // ---- hiding: vertex alpha 0 on the page's TextMeshes, the game's colour kept to give back -----------------------------------
 readonly Dictionary<int, KeyValuePair<TextMesh, Color>> kemcoHeld = new Dictionary<int, KeyValuePair<TextMesh, Color>>();
 void KemcoHold(GameObject go, HashSet<int> keep) {
  if (go==null) return;
  foreach (var mesh in go.GetComponentsInChildren<TextMesh>(true)) {
   int id=mesh.GetInstanceID(); keep.Add(id);
   if (!kemcoHeld.ContainsKey(id)) kemcoHeld[id]=new KeyValuePair<TextMesh, Color>(mesh,mesh.color);
   var c=mesh.color; if (c.a!=0f) { c.a=0f; mesh.color=c; }
  }
 }
 void KemcoGiveBack(HashSet<int> keep) {
  if (kemcoHeld.Count==0) return;
  foreach (int id in new List<int>(kemcoHeld.Keys)) {
   if (keep!=null && keep.Contains(id)) continue;
   var held=kemcoHeld[id]; kemcoHeld.Remove(id);
   if (held.Key!=null) held.Key.color=held.Value;
  }
 }
 // the colour the game gave the glyph (while it is held, the kept one)
 float KemcoAlpha(TextMesh mesh) { KeyValuePair<TextMesh, Color> held; return kemcoHeld.TryGetValue(mesh.GetInstanceID(),out held) ? held.Value.a : mesh.color.a; }
 void KemcoHoldMessage(Component message, HashSet<int> keep) {
  if (message==null) return;
  var rows=kemcoRows.GetValue(message) as List<List<GameObject>>;
  if (rows!=null) foreach (var row in rows) if (row!=null) foreach (var root in row) KemcoHold(root,keep);
  var rubies=kemcoRubies.GetValue(message) as System.Collections.IList;
  if (rubies!=null) foreach (var ruby in rubies) { var font=ruby==null?null:kemcoRubyFont.GetValue(ruby) as List<TextMesh>; if (font!=null) foreach (var m in font) if (m!=null) KemcoHold(m.gameObject,keep); }
 }
 // LateUpdate: every frame while MeguLit hides, before the frame is drawn
 void KemcoHideFrame(bool want) {
  if (!want || !kemcoAsked || !kemcoReady || kemcoScene==null || !Shown(kemcoScene)) { KemcoGiveBack(null); return; }
  var keep=new HashSet<int>();
  KemcoHoldMessage(kemcoBody.GetValue(kemcoScene) as Component,keep);
  KemcoHoldMessage(kemcoName.GetValue(kemcoScene) as Component,keep);
  foreach (var choice in KemcoChoices(kemcoScene)) KemcoHold(choice.text,keep);
  KemcoGiveBack(keep);
 }
 bool KemcoAllHeld(GameObject go) {
  if (go==null) return false; bool any=false;
  foreach (var mesh in go.GetComponentsInChildren<TextMesh>(true)) { any=true; if (!kemcoHeld.ContainsKey(mesh.GetInstanceID()) || mesh.color.a!=0f) return false; }
  return any;
 }

 // ---- reading -------------------------------------------------------------------------------------------------------------
 // A point the camera draws lies between its clip planes. WorldToScreenPoint's z is the depth along the camera; an orthographic
 // camera may clip from a negative near plane (Raging Loop's MainCamera: -10000..10000, its text at depth -520), so "in front" is
 // the camera's own range, not z>0
 internal static bool KemcoDepth(float z,float near,float far) { return !float.IsNaN(z) && !float.IsInfinity(z) && z>=near && z<=far; }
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
  var cameras=Camera.allCameras; if (cameras.Length>8) { shown=true; return null; }
  Camera camera=null;
  foreach (var c in cameras) if (c!=null && c.enabled && c.gameObject.activeInHierarchy && c.targetTexture==null && (c.cullingMask & (1<<root.layer))!=0) { if (camera!=null) { shown=true; return null; } camera=c; }
  if (camera==null) return null;
  shown=true; var bounds=renderer.bounds; var lo=bounds.min; var hi=bounds.max;
  float x=float.PositiveInfinity,y=x,r=float.NegativeInfinity,b=r;
  for (int i=0;i<8;i++) {
   var p=camera.WorldToScreenPoint(new Vector3((i&1)==0?lo.x:hi.x,(i&2)==0?lo.y:hi.y,(i&4)==0?lo.z:hi.z));
   if (!KemcoDepth(p.z,camera.nearClipPlane,camera.farClipPlane) || float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsInfinity(p.x) || float.IsInfinity(p.y)) return null;
   x=Math.Min(x,p.x); r=Math.Max(r,p.x); y=Math.Min(y,Screen.height-p.y); b=Math.Max(b,Screen.height-p.y);
  }
  // Completely parked glyphs are a typewriter suffix; a partially clipped glyph is unsupported
  if (r<=0 || b<=0 || x>=Screen.width || y>=Screen.height) { shown=false; return null; }
  var box=new[]{x,y,r-x,b-y}; var viewport=camera.pixelRect;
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
    var mesh=root.GetComponent<TextMesh>(); if (mesh==null) return null;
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
 sealed class KemcoChoice { internal int id; internal GameObject text; }
 // the offered choices: enabled Buttons of MainScene.dialogList (a locked one is disabled and loses its Text)
 List<KemcoChoice> KemcoChoices(Component main) {
  var list=new List<KemcoChoice>(); var dialogs=kemcoDialogs.GetValue(main) as List<GameObject>;
  if (dialogs==null || dialogs.Count>32) return list;
  var seen=new HashSet<int>();
  foreach (var go in dialogs) {
   if (go==null || !go.activeInHierarchy || !seen.Add(go.GetInstanceID())) continue;
   var button=go.GetComponent(kemcoButton); if (button==null || !(bool)kemcoButtonEnabled.GetValue(button)) continue;
   var text=kemcoButtonText.GetValue(button) as GameObject; if (text==null || text.GetComponent<TextMesh>()==null) continue;
   list.Add(new KemcoChoice { id=go.GetInstanceID(),text=text });
   if (list.Count==16) break;
  }
  return list;
 }
 void KemcoDrop() { kemcoPages.Reset(Screen.width,Screen.height,Send); }
 void KemcoTick() {
  int epoch; lock(gate) epoch=kemcoEpoch;
  if (epoch!=kemcoObservedEpoch) { KemcoDrop(); kemcoObservedEpoch=epoch; }
  if (!connected || !kemcoAsked) { KemcoDrop(); kemcoScene=null; return; }
  if (Time.unscaledTime<kemcoNext) return; kemcoNext=Time.unscaledTime+0.1f;
  if (!KemcoSchema()) { KemcoDrop(); return; }
  var all=UnityEngine.Object.FindObjectsOfType(kemcoMain); Component main=null; int active=0;
  foreach (var obj in all) { var c=obj as Component; if (Shown(c)) { main=c; active++; } }
  kemcoScene=active==1?main:null;
  if (active!=1) { KemcoDrop(); KemcoSendSource("gone",0,""); return; }
  int generation; var bodyMessage=kemcoBody.GetValue(main) as Component; var body=KemcoRead(bodyMessage,out generation);
  var bodyParent=bodyMessage==null?null:kemcoParent.GetValue(bodyMessage) as GameObject;
  kemcoPages.Body(generation,body,KemcoAllHeld(bodyParent),Screen.width,Screen.height,KemcoSend);
  KemcoSource(bodyMessage,generation,body);
  var nameMessage=kemcoName.GetValue(main) as Component; var name=KemcoRead(nameMessage,out generation);
  var nameParent=nameMessage==null?null:kemcoParent.GetValue(nameMessage) as GameObject;
  var names=new List<KemcoSpriteSnapshot.Item>();
  if (name!=null && name.complete) names.Add(new KemcoSpriteSnapshot.Item { text=name.text,rects=name.rects,box=KemcoUnion(name.rects) });
  kemcoPages.Role("name",generation,names,KemcoAllHeld(nameParent),Screen.width,Screen.height,KemcoSend);
  var items=new List<KemcoSpriteSnapshot.Item>(); int set=17; bool hidden=true;
  foreach (var choice in KemcoChoices(main)) {
   bool shown; var mesh=choice.text.GetComponent<TextMesh>(); var box=KemcoBox(choice.text,out shown);
   if (!shown || box==null) continue;
   items.Add(new KemcoSpriteSnapshot.Item { text=mesh.text,rects=KemcoSplit(mesh,box),box=box });
   hidden&=KemcoAllHeld(choice.text); set=set*31+choice.id;
  }
  if (set==0) set=1;
  kemcoPages.Role("choice",items.Count==0?0:set,items,hidden,Screen.width,Screen.height,KemcoSend);
 }
}
