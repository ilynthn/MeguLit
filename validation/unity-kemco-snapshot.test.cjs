'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
// This harness only needs C# 5, so use the Windows .NET Framework compiler rather than Visual Studio Roslyn.
const compiler=path.join(process.env.SystemRoot||'C:/Windows','Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const base=path.join(__dirname,'../native/unitytext'),source=fs.readFileSync(path.join(base,'MeguLitUnityText.Kemco.cs'),'utf8');
function method(name){const start=source.indexOf(name);assert.ok(start>=0,name);let p=source.indexOf('{',start),n=0,end=p;for(;end<source.length;end++){if(source[end]==='{')n++;else if(source[end]==='}'&&--n===0)break;}return source.slice(start,end+1);}
const {parseChars}=require('../core/text-paths.cjs');

/* the actual KemcoSpriteSnapshot and control helpers compiled into a console; its records go through the real parser and reader
   channel. CI: the compile alone took over 60 s on a loaded runner (spawnSync csc.exe ETIMEDOUT); the limits only end a hung compiler */
let records=null;
function run(){
 if(records)return records;
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'megulit-kemco-'));
 try{
  fs.writeFileSync(path.join(dir,'check.cs'),`using System;using System.Collections.Generic;using System.Reflection;
class StringMes { public string Mes(string text,bool flag){return text;} }
class VoidMes { public void Mes(string text,bool flag){} }
class StaticMes { public static string Mes(string text,bool flag){return text;} }
class WrongMes { public string Mes(string text,int flag){return text;} }
class Check {
 static int checks; static void Is(bool ok,string why){checks++;if(!ok)throw new Exception(why);}
 readonly object gate=new object();bool connected=true,kemcoAsked;string kemcoScope="";int kemcoEpoch,kemcoObservedEpoch=-1;List<string> sent=new List<string>();void Send(string s){sent.Add(s);}
 ${method('internal static bool KemcoFlag(')}
 ${method('internal static bool KemcoMethod(')}
 ${method('internal static bool KemcoDepth(')}
 ${method('void KemcoControl(')}
 ${method('void KemcoSend(')}
 static KemcoSpriteSnapshot.Glyph G(int id,string s="日",bool shown=true,float x=2){return new KemcoSpriteSnapshot.Glyph{id=id,text=s,shown=shown,box=new float[]{x,4,10,20}};}
 static List<IList<KemcoSpriteSnapshot.Glyph>> R(params KemcoSpriteSnapshot.Glyph[] gs){return new List<IList<KemcoSpriteSnapshot.Glyph>>{new List<KemcoSpriteSnapshot.Glyph>(gs)};}
 static KemcoSpriteSnapshot.Glyph Z(int id,float x){return new KemcoSpriteSnapshot.Glyph{id=id,text="　",shown=true,box=new float[]{x,14,0,0}};}
 static KemcoSpriteSnapshot.Page Read(IList<IList<KemcoSpriteSnapshot.Glyph>> r){return KemcoSpriteSnapshot.Read(r,4096,4096);}
 static KemcoSpriteSnapshot.Item I(string text,params float[] xs){var rects=new List<float[]>();foreach(var x in xs)rects.Add(new float[]{x,300,20,24});return new KemcoSpriteSnapshot.Item{text=text,rects=xs.Length==0?null:rects,box=new float[]{xs.Length==0?100:xs[0],300,20*Math.Max(1,xs.Length),24}};}
 void Run(){
  // Raging Loop's orthographic MainCamera clips -10000..10000 and its text sits at depth -520: drawn, so it has a box
  Is(KemcoDepth(-520,-10000,10000)&&KemcoDepth(5,0.3f,1000),"text the camera draws");
  Is(!KemcoDepth(-1,0.3f,1000)&&!KemcoDepth(20000,-10000,10000)&&!KemcoDepth(float.NaN,-10000,10000)&&!KemcoDepth(float.PositiveInfinity,-10000,10000),"behind or past the camera");
  Is(KemcoMethod(typeof(StringMes)),"Mes returns string");Is(!KemcoMethod(typeof(VoidMes))&&!KemcoMethod(typeof(StaticMes))&&!KemcoMethod(typeof(WrongMes))&&!KemcoMethod(null),"wrong Mes rejected");
  var rows=R(G(1),G(2,"本"));rows.Add(new List<KemcoSpriteSnapshot.Glyph>{G(3,"語")});var p=Read(rows);Is(p!=null&&p.text=="日本\\n語"&&p.whole=="日本\\n語"&&p.rects.Count==3&&p.complete,"ordered rows");
  var prefix=Read(R(G(1),G(2,"本",false)));Is(prefix!=null&&prefix.text=="日"&&prefix.whole=="日本"&&!prefix.complete,"typewriter: shown prefix, whole page");
  Is(Read(R(G(1,"日",false),G(2)))==null,"typewriter gap");Is(Read(R(G(1,"日",false)))==null,"nothing shown yet");
  Is(Read(R(G(1),G(1)))==null,"duplicate root");Is(Read(R(G(0)))==null,"zero identity");
  foreach(var s in new[]{"","日本","\\n","\\ud800"})Is(Read(R(G(1,s)))==null,"not one scalar");
  var state=new KemcoSpriteSnapshot();Action<string> sink=s=>Console.WriteLine(s);
  // 0: body hidden, typewriter prefix; 1: same page grown; 2-3: next page (old one cleared first)
  state.Body(11,prefix,true,1280,720,sink);state.Body(11,prefix,true,1280,720,sink);state.Body(11,Read(R(G(1),G(2,"本",true,12))),true,1280,720,sink);
  state.Body(12,Read(R(G(5,"次"))),true,1280,720,sink);
  // 4: name; 5-6: two choices, one snapshot; 7-8: another set; 9: no choices
  state.Role("name",20,new[]{I("人物",40,60)},true,1280,720,sink);
  state.Role("choice",30,new[]{I("はい",100,120),I("いいえ",100,120,140)},true,1280,720,sink);
  state.Role("choice",31,new[]{I("逃げる",200,220,240)},true,1280,720,sink);
  state.Role("choice",0,new KemcoSpriteSnapshot.Item[0],true,1280,720,sink);
  // 10: a name whose boxes do not match its characters is taken back
  state.Role("name",20,new[]{I("人物",40)},true,1280,720,sink);
  // a set the reader cannot draw as a whole is not one to hide (unity-kemco-hide.test.cjs hides by this)
  Is(KemcoSpriteSnapshot.Drawable(new[]{I("はい",100,120)},1280,720)&&!KemcoSpriteSnapshot.Drawable(new[]{I("はい",100,120),I("はい")},1280,720)&&!KemcoSpriteSnapshot.Drawable(new KemcoSpriteSnapshot.Item[0],1280,720),"drawable set");
  var spaced=Read(R(G(1),Z(2,12),G(3,"本",true,30),Z(4,1290)));Is(spaced!=null&&spaced.text=="日本"&&spaced.rects.Count==2&&spaced.rects[1][0]==30&&spaced.whole=="日　本　"&&spaced.complete,"a space has no box and spoils nothing; the source keeps it");
  Is(Read(R(G(1),G(2,"本",true,-3)))==null&&Read(R(new KemcoSpriteSnapshot.Glyph{id=1,text="日",shown=true,box=new float[]{2,4,0,0}}))==null,"only a space may have no size");
  // the reader is told the room round a choice: its button, cut to the window; no button round the text, then the text
  var label=new float[]{100,40,200,30};Func<float[],string> own=b=>string.Join(",",KemcoSpriteSnapshot.Own(b,label,1280,720));
  Is(own(new float[]{60,20,400,80})=="60,20,400,80"&&own(new float[]{-10,-5,2000,100})=="0,0,1280,95","a choice comes with its button");
  Is(own(null)=="100,40,200,30"&&own(new float[]{120,20,400,80})=="100,40,200,30"&&KemcoSpriteSnapshot.Own(label,null,1280,720)==null,"no button round the text");
  bool rejected=false;try{state.Role("menu",1,null,false,1280,720,sink);}catch(ArgumentException){rejected=true;}Is(rejected,"roles bound");
  Is(!KemcoFlag("DRAW roles=1 embed=1 zh=1"),"no optin");Is(KemcoFlag("DRAW roles=0 embed=0 kemcoSprites=1"),"explicit optin");
  foreach(var token in new[]{"kemcoSprites=0","kemcoSprites=true","xkemcoSprites=1","kemcoSprites=1 kemcoSprites=1"})Is(!KemcoFlag("DRAW "+token),"strict flag");
  KemcoControl(true);kemcoObservedEpoch=kemcoEpoch;KemcoSend("old");Is(sent.Count==1,"current permission");KemcoControl(false);KemcoSend("off");KemcoControl(true);KemcoSend("old snapshot");Is(sent.Count==1,"off-on cannot revive old capture");
  Console.WriteLine("PASS "+checks);
 }
 static void Main(){Console.OutputEncoding=new System.Text.UTF8Encoding(false);new Check().Run();}
}`);
  const c=spawnSync(compiler,['/nologo','/codepage:65001','/out:'+path.join(dir,'check.exe'),path.join(base,'KemcoSpriteSnapshot.cs'),path.join(dir,'check.cs')],{windowsHide:true,encoding:'utf8',timeout:240000});assert.ifError(c.error);assert.equal(c.status,0,c.stdout+c.stderr);
  const r=spawnSync(path.join(dir,'check.exe'),[],{windowsHide:true,encoding:'utf8',timeout:30000});assert.ifError(r.error);assert.equal(r.status,0,r.stdout+r.stderr);
  const lines=r.stdout.trim().split(/\r?\n/);assert.match(lines.pop(),/^PASS \d+$/);
  records=lines.map(l=>{const x=parseChars(l);assert.ok(x,l);return x;});return records;
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('the page is followed as the game reveals it, hidden while MeguLit hides, and a new page retires the old one',{timeout:300000},()=>{
 const r=run();
 assert.equal(r[0].text,'日');assert.equal(r[0].hidden,true);assert.equal(r[0].rects.length,1);
 assert.equal(r[1].text,'日本');assert.equal(r[1].line,r[0].line,'the same page grows on its line');assert.deepEqual(r[1].rects[1],[12,4,10,20]);
 assert.equal(r[2].text,'');assert.equal(r[2].hidden,false);assert.equal(r[2].line,r[0].line,'the old page is cleared');
 assert.equal(r[3].text,'次');assert.notEqual(r[3].line,r[0].line);
});

test('the name plate and the choices come as hidden snapshots with one box per character',{timeout:300000},()=>{
 const r=run();
 assert.equal(r[4].role,'name');assert.equal(r[4].hidden,true);assert.equal(r[4].rects.length,2);assert.equal(r[4].id,'Kname:0');
 assert.equal(r[5].role,'choice');assert.equal(r[6].role,'choice');assert.equal(r[5].line,r[6].line,'one set is one line');
 assert.deepEqual([r[5].id,r[6].id],['Kchoice:0','Kchoice:1']);assert.equal(r[6].rects.length,3);assert.equal(r[6].text,'いいえ');
 assert.equal(r[7].text,'','a new set clears the old one');assert.equal(r[8].text,'逃げる');assert.notEqual(r[8].line,r[5].line);
 assert.equal(r[9].text,'');assert.equal(r[9].role,'choice');
 assert.equal(r[10].text,'');assert.equal(r[10].role,'name','boxes that do not fit the characters are not drawn');
});

/* the reader channel the web engines use (core/web-ui-text.cjs): with draw.kemcoSprites a Unity name / choice record is drawn in
   place; without it (every other Unity game) the record goes on as before */
function hook(kemco){
 const P=require('../core/profiles/index.cjs'),base=P.profileFor({});
 const events=[],notes=[];
 return {profile:{...base,draw:{...base.draw,kemcoSprites:kemco}},state:{},emit:e=>events.push(e),notify:v=>notes.push(v),newChoiceCapture:()=>({}),clearChoices(){},events,notes};
}
test('with draw.kemcoSprites the reader draws the KEMCO name and choices in place, offering the choices',{timeout:300000},()=>{
 const r=run(),W=require('../core/web-ui-text.cjs'),h=hook(true);
 for(const i of [4,5,6])assert.equal(W.receive(h,r[i]),true);
 const items=Object.values(h.state.hookGlyphExtras);
 assert.deepEqual(items.map(v=>v.kind).sort(),['n','o','o']);
 const name=items.find(v=>v.kind==='n');assert.equal(name.text,'人物');assert.deepEqual(name.dots.map(d=>d.at.x),[40,60]);assert.equal(name.dots[0].at.space,'m1280x720');
 assert.deepEqual(h.choiceOptions,['はい','いいえ']);assert.equal(h.state.hookPlacedChoices,undefined);assert.ok(h.notes.some(n=>n.hookPlacedChoices===true));
 assert.equal(W.receive(h,r[9]),true);assert.equal(Object.values(h.state.hookGlyphExtras).filter(v=>v.kind==='o').length,0,'choices gone');
});
test('other Unity games keep their name and choice records as before',{timeout:300000},()=>{
 const r=run(),W=require('../core/web-ui-text.cjs'),h=hook(false);
 for(const i of [4,5,6])assert.equal(W.receive(h,r[i]),false);
 assert.equal(h.state.hookGlyphExtras,undefined);assert.equal(h.notes.length,0);
});

test('the control bytes: an exact opt-in, unchanged without it',()=>{
 const {UnityTextPath}=require('../core/text-paths-unity.cjs'),p=new UnityTextPath(),writes=[];p.sock={write:s=>writes.push(s)};
 p.drawConfig({roles:true,embed:false,zh:false});assert.equal(writes.pop(),'DRAW roles=1 embed=0 zh=1\n');
 p.drawConfig({roles:false,embed:false,kemcoSprites:'true'});assert.equal(writes.pop(),'DRAW roles=0 embed=0 zh=1\n');
 p.drawConfig({kemcoSprites:true});assert.match(writes.pop(),/^KEMCO [a-f0-9]{32}\n$/);assert.equal(writes.pop(),'DRAW roles=0 embed=0 zh=1 kemcoSprites=1\n');
 p.drawConfig({});assert.equal(writes.pop(),'DRAW roles=0 embed=0 zh=1\n');
});
