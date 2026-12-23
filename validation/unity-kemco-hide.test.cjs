// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 (review of #2687) what the player sees of a KEMCO page while MeguLit hides the original: a page, name plate or choice
   is either drawn by the game or handed to the reader, never neither. The real native/unitytext/MeguLitUnityText.Kemco.cs runs
   against stand-ins of the Unity types and of the game's own classes (the program is named Assembly-CSharp, as KemcoSchema wants);
   each frame is LateUpdate, the picture, EndOfFrame, and the records it sent go through the reader's real parser and channel. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {compileRoslyn}=require('./helpers/roslyn-compile.cjs');
const base=path.join(__dirname,'../native/unitytext');
const HARNESS=String.raw`using System;using System.Collections.Generic;using System.Text;using UnityEngine;
namespace UnityEngine {
 public struct Color { public float r,g,b,a; public Color(float r,float g,float b,float a){this.r=r;this.g=g;this.b=b;this.a=a;} }
 public struct Vector3 { public float x,y,z; public Vector3(float x,float y,float z){this.x=x;this.y=y;this.z=z;} }
 public struct Bounds { public Vector3 min,max; }
 public struct Rect { public float xMin,xMax,yMin,yMax; }
 public class Object {
  static int ids; readonly int id=++ids; public int GetInstanceID(){return id;}
  public static List<Component> All=new List<Component>();
  public static Object[] FindObjectsOfType(Type t){return All.FindAll(c=>c!=null&&t.IsInstanceOfType(c)&&c.gameObject.activeInHierarchy).ToArray();}
 }
 public class Component : Object { public GameObject gameObject; public Transform transform{get{return gameObject.transform;}} public Component GetComponent(Type t){return gameObject.GetComponent(t);} }
 public class Behaviour : Component { public bool enabled=true; }
 public class MonoBehaviour : Behaviour {}
 public class Transform : Component { public Transform parent; public List<Transform> kids=new List<Transform>(); }
 public class Material { public Color color=new Color(1,1,1,1); public bool HasProperty(string n){return true;} }
 public class Renderer : Component { public bool enabled=true; public Material sharedMaterial=new Material(); public Bounds bounds; }
 public enum FontStyle { Normal }
 public struct CharacterInfo { public int advance; }
 public class Font { public string missing=""; public void RequestCharactersInTexture(string s,int size,FontStyle f){} public bool GetCharacterInfo(char c,out CharacterInfo i,int size,FontStyle f){i=new CharacterInfo{advance=20};return missing.IndexOf(c)<0;} }
 public class TextMesh : Component { public string text=""; public Color color=new Color(1,1,1,1); public Font font=new Font(); public int fontSize=20; public FontStyle fontStyle; }
 public class GameObject : Object {
  public bool active=true; public int layer; public Transform transform; readonly List<Component> parts=new List<Component>();
  public GameObject(GameObject parent=null){transform=Add(new Transform());if(parent!=null){transform.parent=parent.transform;parent.transform.kids.Add(transform);}}
  public T Add<T>(T c) where T:Component {c.gameObject=this;parts.Add(c);All.Add(c);return c;}
  public bool activeInHierarchy{get{return active&&(transform.parent==null||transform.parent.gameObject.activeInHierarchy);}}
  public Component GetComponent(Type t){return parts.Find(c=>t.IsInstanceOfType(c));}
  public T GetComponent<T>() where T:Component {return GetComponent(typeof(T)) as T;}
  public T[] GetComponentsInChildren<T>(bool all) where T:Component {var l=new List<T>();foreach(var c in parts)if(c is T)l.Add((T)c);foreach(var k in transform.kids)l.AddRange(k.gameObject.GetComponentsInChildren<T>(all));return l.ToArray();}
 }
 public class Camera : Behaviour {
  public static List<Camera> list=new List<Camera>(); public static Camera[] allCameras{get{return list.ToArray();}}
  public object targetTexture; public int cullingMask=-1; public float nearClipPlane=-10000,farClipPlane=10000;
  public Rect pixelRect{get{return new Rect{xMin=0,xMax=Screen.width,yMin=0,yMax=Screen.height};}}
  public Vector3 WorldToScreenPoint(Vector3 p){return new Vector3(p.x,Screen.height-p.y,-520);}
 }
 public static class Screen { public static int width=1280,height=720; }
 public static class Time { public static float unscaledTime; }
}
// the game's classes, by the shape KemcoSchema asks for
public class Message : MonoBehaviour {
 public class Ruby { public List<TextMesh> fontSprite=new List<TextMesh>(); }
 public List<List<GameObject>> messageSprite=new List<List<GameObject>>(); public GameObject parentObject; public string LastMes; public List<Ruby> rubyArray=new List<Ruby>();
 public string Mes(string s,bool f){return s;}
}
public class Button : MonoBehaviour { public GameObject Text; public bool Enabled=true; }
public class MainScene : MonoBehaviour { public Message message,nameMessage; public List<GameObject> dialogList=new List<GameObject>(); }

internal sealed partial class UnityTextCore {
 readonly object gate=new object(); bool connected=true; bool want=true;
 void Send(string line){Console.WriteLine(line);}
 static bool Shown(Component c){var b=c as Behaviour;return c!=null&&c.gameObject.activeInHierarchy&&(b==null||b.enabled);}
 static TextMesh Mesh(GameObject parent,string s,float x,float y,float w,float h,Color c){
  var go=new GameObject(parent);var m=go.Add(new TextMesh{text=s,color=c});go.Add(new Renderer{bounds=new Bounds{min=new Vector3(x,y,0),max=new Vector3(x+w,y+h,0)}});return m;
 }
 static readonly Color White=new Color(1,1,1,1),Black=new Color(0,0,0,0.5f),Red=new Color(1,0,0,0.75f);
 MainScene main; readonly List<TextMesh> shadows=new List<TextMesh>();
 // a page as Message.Mes makes it: one glyph per character with a shadow child, 20 px apart; a space has no size
 void Page(Message m,string text,float y){
  if(m.parentObject!=null)m.parentObject.active=false; m.parentObject=new GameObject(m.gameObject); m.messageSprite=new List<List<GameObject>>(); m.LastMes=text+"\n"; m.rubyArray.Clear();
  foreach(string row in text.Split('\n')){var list=new List<GameObject>();m.messageSprite.Add(list);float x=100;
   foreach(char c in row){bool blank=c=='　';var g=Mesh(m.parentObject,c.ToString(),x,blank?y+12:y,blank?0:20,blank?0:24,White);if(!blank)shadows.Add(Mesh(g.gameObject,c.ToString(),x+2,y+2,20,24,Black));list.Add(g.gameObject);x+=20;}y+=40;}
 }
 TextMesh Glyph(Message m,int i){return m.messageSprite[0][i].GetComponent<TextMesh>();}
 static void Move(TextMesh m,float x){var r=m.gameObject.GetComponent<Renderer>();float w=r.bounds.max.x-r.bounds.min.x;r.bounds=new Bounds{min=new Vector3(x,r.bounds.min.y,0),max=new Vector3(x+w,r.bounds.max.y,0)};}
 TextMesh Choice(string s,float y){var go=new GameObject(main.gameObject);var b=go.Add(new Button());var t=Mesh(go,s,400,y,20*s.Length,24,Red);b.Text=t.gameObject;main.dialogList.Add(go);return t;}
 static string See(TextMesh t){return t.gameObject.activeInHierarchy&&t.color.a>0?t.text:"";}
 // one frame: the game's step is done; LateUpdate, then the picture the player gets, then EndOfFrame
 void Frame(){
  Console.WriteLine("STEP "+step);KemcoHideFrame(want);
  var body=new StringBuilder();foreach(var r in main.message.messageSprite)foreach(var g in r)body.Append(See(g.GetComponent<TextMesh>()));
  var name=new StringBuilder();foreach(var r in main.nameMessage.messageSprite)foreach(var g in r)name.Append(See(g.GetComponent<TextMesh>()));
  var ch=new List<string>();foreach(var d in main.dialogList)if(d.activeInHierarchy)ch.Add(See(d.GetComponent<Button>().Text.GetComponent<TextMesh>()));
  Console.WriteLine("FRAME "+body+"|"+name+"|"+string.Join("/",ch.ToArray()));
  Time.unscaledTime+=0.016f; KemcoTick();
 }
 string step=""; void Step(string s,int frames=1){step=s;for(int i=0;i<frames;i++)Frame();}
 static string C(Color c){return c.r+","+c.g+","+c.b+","+c.a.ToString(System.Globalization.CultureInfo.InvariantCulture);}
 void Colors(string what,params TextMesh[] ms){var l=new List<string>();foreach(var m in ms)l.Add(C(m.color));Console.WriteLine("COLOR "+what+"|"+string.Join(" ",l.ToArray()));}
 void Run(){
  KemcoOwner();
  var cam=new GameObject().Add(new Camera());Camera.list.Add(cam);
  var root=new GameObject();main=root.Add(new MainScene());main.message=new GameObject(root).Add(new Message());main.nameMessage=new GameObject(root).Add(new Message());
  KemcoControl(true);KemcoScope(new string('a',32));Step("scene",1);
  // the typewriter: the first character of a page that is new this frame, then all of it, with a ruby
  Page(main.message,"日本　語",500);Page(main.nameMessage,"人物",450);
  var ruby=new Message.Ruby();ruby.fontSprite.Add(Mesh(main.message.parentObject,"に",100,480,10,12,White));main.message.rubyArray.Add(ruby);
  for(int i=1;i<4;i++)main.message.messageSprite[0][i].active=false;
  Step("first");for(int i=1;i<4;i++){main.message.messageSprite[0][i].active=true;Step("typing",7);}
  var g0=Glyph(main.message,0);Colors("held",g0,shadows[0],ruby.fontSprite[0]);
  // the page moves half out of the window and comes back
  Move(g0,-10);Step("clipped");Move(g0,100);Step("whole again");
  // two cameras draw it
  var second=new GameObject().Add(new Camera());Camera.list.Add(second);Step("two cameras");Camera.list.Remove(second);Step("one camera");
  // a gap in the reveal
  main.message.messageSprite[0][1].active=false;Step("gap");main.message.messageSprite[0][1].active=true;Step("no gap");
  // the line the game holds is not what its glyphs say: the reader has no line to draw
  main.message.LastMes="別の行\n";Step("mismatch");main.message.LastMes="日本　語\n";Step("match");
  // the next page: the old glyphs get their colours back
  var old=new[]{g0,shadows[0],ruby.fontSprite[0]};Page(main.message,"次の頁",500);Step("next page",8);Colors("old page",old);
  // choices: offered together, one of them without a measurable character, and measurable again
  var yes=Choice("はい",200);var no=Choice("いいえ",240);Step("choices",8);
  no.font.missing="え";Step("one choice unreadable",8);no.font.missing="";Step("choices again",8);
  yes.text=new string('長',201);Step("a choice too long for the reader",8);yes.text="はい";Step("choices last",8);
  Move(no,-10);Step("a choice half outside",8);Move(no,400);Step("choices in",8);
  // colours the game sets while its text is held
  no.color=new Color(0,1,0,1);Step("hover");Colors("hover held",no);
  var tinted=Glyph(main.message,1);var c=tinted.color;c.r=0.25f;tinted.color=c;
  want=false;Step("hide off",8);Colors("given back",yes,no,tinted);
  want=true;Step("hide on",8);
  // a colour set after the last held frame is not overwritten
  var late=Glyph(main.message,0);late.color=new Color(0,0,1,0.5f);connected=false;Step("dropped");Colors("dropped",late,yes);
  connected=true;Step("reconnecting");Step("reconnected",8);
  main.gameObject.active=false;Step("left the scene");main.gameObject.active=true;Colors("left",yes);
 }
 static void Main(){Console.OutputEncoding=new UTF8Encoding(false);new UnityTextCore().Run();}
}`;

let cached=null;
/* per step: what the game drew in its worst (most visible) frame, and what the reader has to draw after its last one */
function replay(){
 if(cached)return cached;
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-hide-'));
 try{
  fs.writeFileSync(path.join(dir,'game.cs'),HARNESS);const exe=path.join(dir,'Assembly-CSharp.exe');
  compileRoslyn(['/nologo','/codepage:65001','/out:'+exe,path.join(base,'MeguLitUnityText.Kemco.cs'),path.join(base,'KemcoSpriteSnapshot.cs'),path.join(dir,'game.cs')]);
  const r=spawnSync(exe,[],{windowsHide:true,encoding:'utf8',timeout:30000});assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
  const {parseChars}=require('../core/text-paths.cjs'),W=require('../core/web-ui-text.cjs'),P=require('../core/profiles/index.cjs'),p=P.profileFor({});
  const h={profile:{...p,draw:{...p.draw,kemcoSprites:true}},state:{},emit(){},notify(){},newChoiceCapture:()=>({}),clearChoices(){}};
  const steps={},colors={};let body='',source='',cur=null,frames=0;
  const reader=()=>{const e=Object.values(h.state.hookGlyphExtras||{});return {body:source===body.replace(/\n/g,'')||source.startsWith(body.replace(/\n/g,''))?body:'',name:e.filter(v=>v.kind==='n').map(v=>v.text).join(''),choices:e.filter(v=>v.kind==='o').map(v=>v.text).join('/')};};
  for(const line of r.stdout.trim().split(/\r?\n/)){
   if(line.startsWith('STEP '))cur=steps[line.slice(5)]||={game:{body:'',name:'',choices:''},reader:null};
   else if(line.startsWith('FRAME ')){const [b,n,c]=line.slice(6).split('|');frames++;
    if(b.length>cur.game.body.length)cur.game.body=b;if(n.length>cur.game.name.length)cur.game.name=n;if(c.replace(/\//g,'').length>cur.game.choices.length)cur.game.choices=c;
   }else if(line.startsWith('COLOR ')){const [k,v]=line.slice(6).split('|');colors[k]=v.split(' ');}
   else if(line.startsWith('ToMe_UNITY kemco2 ')){const f=line.split('\t');source=f[3]==='full'?Buffer.from(f[7],'base64').toString().replace(/\n/g,''):'';}
   else if(line.startsWith('ToMe_CHARS ')){const m=parseChars(line);assert.ok(m,line);if(m.role)W.receive(h,m);else body=m.hidden?m.text:'';}
   if(cur)cur.reader=reader();
  }
  assert.ok(frames>50);return cached={steps,colors};
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const none={body:'',name:'',choices:''};

test('a page is hidden from its first character on, a space in it does not leave it to the game',{timeout:300000},()=>{
 const {steps:s,colors}=replay();
 assert.deepEqual(s.first.game,none,'no frame shows the original');assert.deepEqual(s.first.reader,{body:'日',name:'人物',choices:''},'the reader has it in the same frame');
 assert.deepEqual(s.typing.game,none);assert.equal(s.typing.reader.body,'日本　語');
 assert.deepEqual(colors.held,['1,1,1,0','0,0,0,0','1,1,1,0'],'glyph, shadow and ruby');
});
test('a page the reader cannot be given stays the game\'s, and goes back to the reader when it can',{timeout:300000},()=>{
 const {steps:s}=replay();
 for(const step of ['clipped','two cameras','mismatch']){assert.equal(s[step].game.body,'日本　語',step);assert.equal(s[step].reader.body,'',step);}
 assert.equal(s.gap.game.body,'日本　語'.replace('本',''),'gap');assert.equal(s.gap.reader.body,'');
 for(const step of ['whole again','one camera','no gap','match']){assert.equal(s[step].game.body,'',step);assert.equal(s[step].reader.body,'日本　語',step);}
 assert.equal(s['two cameras'].game.name,'人物');assert.equal(s['two cameras'].reader.name,'');assert.equal(s.clipped.game.name,'','the name plate can still be read');assert.equal(s.clipped.reader.name,'人物');
});
test('choices are the reader\'s only as a set it can draw',{timeout:300000},()=>{
 const {steps:s}=replay();
 for(const step of ['choices','choices again','choices last','choices in']){assert.equal(s[step].game.choices.replace('/',''),'',step);assert.equal(s[step].reader.choices,'はい/いいえ',step);}
 for(const step of ['one choice unreadable','a choice half outside']){assert.equal(s[step].game.choices,'はい/いいえ',step);assert.equal(s[step].reader.choices,'',step);}
 const long=s['a choice too long for the reader'];assert.equal(long.game.choices,'長'.repeat(201)+'/いいえ');assert.equal(long.reader.choices,'');
});
test('turning the page, hiding off, a dropped connection and leaving the scene give the colours back; a colour the game set since stays',{timeout:300000},()=>{
 const {steps:s,colors:c}=replay();
 assert.deepEqual(s['next page'].game,none);assert.equal(s['next page'].reader.body,'次の頁');assert.deepEqual(c['old page'],['1,1,1,1','0,0,0,0.5','1,1,1,1']);
 assert.deepEqual(c['hover held'],['0,1,0,0'],'a colour change does not uncover the text');assert.equal(s.hover.game.choices.replace('/',''),'');
 assert.equal(s['hide off'].game.body,'次の頁');assert.deepEqual(c['given back'],['1,0,0,0.75','0,1,0,1','0.25,1,1,1'],'the choice as it was, the hovered one green, the tinted glyph tinted');
 assert.equal(s['hide on'].game.body,'');assert.equal(s.dropped.game.body,'次の頁');assert.deepEqual(c.dropped,['0,0,1,0.5','1,0,0,0.75']);
 assert.equal(s.reconnected.game.body,'');assert.equal(s.reconnected.reader.body,'次の頁');assert.deepEqual(c.left,['1,0,0,0.75']);
});
