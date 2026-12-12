// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis,dpmx,ax}=require('./helpers/engine-fixtures-f3.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.hsp;
const file=path.join(__dirname,'../services/original-engines/hsp.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

const cat=(...xs)=>Buffer.concat(xs);
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;};
const i32=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b;};
const token=(kind,v,wide=false)=>cat(u16(kind|(wide?0x8000:0)),wide?i32(v):u16(v));
const cmd=(n,...args)=>cat(token(0x2009,n),...args);
const int=(n,comma=false)=>token(comma?0x5004:0x1004,n);
function axProgram(utf8=false){
 const pool=[];
 let at=0;
 const str=(s,big=false)=>{
  const t=token(0x1002,at,big),raw=utf8?Buffer.from(s):sjis(s);
  pool.push(raw,Buffer.from([0]));at+=raw.length+1;return t;
 };
 function build(items,labels=[]){
  const cs=cat(...items),ds=cat(...pool),ot=cat(...labels.map(v=>i32(v/2)));
  const head=Buffer.alloc(0x70);
  head.write('HSP3');head.writeUInt32LE(0x360,4);
  head.writeUInt32LE(head.length+cs.length+ds.length+ot.length,12);
  head.writeUInt32LE(head.length,16);head.writeUInt32LE(cs.length,20);
  head.writeUInt32LE(head.length+cs.length,24);head.writeUInt32LE(ds.length,28);
  head.writeUInt32LE(head.length+cs.length+ds.length,32);head.writeUInt32LE(ot.length,36);
  if(utf8)head.writeUInt32LE(0x20000,88);
  return cat(head,cs,ds,ot);
 }
 return {str,build};
}

test('HSP3 Win32 reads mes operands and cursor, color, font, clear and print flags independently from window bounds',t=>{
 const {str,build}=axProgram(true);
 const expression=cat(str('季節🌸\r\n',true),token(1,3),token(0,0),str('の声。'),token(0,0));
 const program=build([
  cmd(0x2a,int(2),...[640,480,0,10,25,540,340].map(v=>int(v,true))),
  cmd(0x13,int(0)),cmd(0x11,int(20),int(32,true)),cmd(0x14,str('明朝体'),int(18,true),int(3,true)),
  cmd(0x18,int(4),int(32,true),int(255,true)),cmd(0x0f,expression,int(6,true)),
  cmd(0x0f,str('続く。'),int(1,true)),token(0x200f,0x10),
 ]);
 const dir=game(t,{'start.ax':program}),[model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.map(r=>r.text),['季節🌸\nの声。','続く。']);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Game.exe');
 assert.equal(scripts.backend(exe,'hsp'),'hsp');
 assert.deepEqual(scripts.read(dir,exe,'hsp'),[model]);
 assert.deepEqual(scripts.read(dir,exe,'hsp'),[model]);
 const [a,b]=model.records.filter(isBody).map(r=>scriptFields(r));
 assert.deepEqual(a.window,{id:2,x:10,y:25,w:540,h:340});assert.equal(a.layout,'unknown');
 assert.deepEqual(a.refs,[{start:5,end:5,ref:'var:3'}]);
 assert.equal(a.size,18);assert.equal(a.speaker,'unknown');
 assert.deepEqual(a.effects.map(e=>[e.type,e.start,e.end]),[['bold',0,8],['italic',0,8],['shadow',0,8],['outline',0,8]]);
 assert.deepEqual(a.colors,[{start:0,end:8,color:'#0420ff'}]);
 assert.deepEqual(a.controls,[{at:0,type:'clear'},{at:0,type:'cursor',x:20,y:32},{at:4,type:'break'},{at:8,type:'break'}]);
 assert.equal(b.controls,'unknown');assert.equal(b.effects.length,2);
});

test('HSP3 button word offsets lead only to actual opcodes, while title, dialogs and assets remain outside the body stream',t=>{
 const {str,build}=axProgram();
 const before=[cmd(0x10,str('窓の題名')),cmd(3,str('確認しますか？'),int(2,true)),
  cmd(3,str('ファイル選択。'),int(16,true)),cmd(8,str('音楽の素材です。')),
  cmd(0,token(15,1),str('開く'),token(0x4007,0)),cmd(0,str('無効な行き先'),token(0x4007,1))];
 const target=cat(...before).length;
 const data=build([...before,cmd(0x0f,str('春の風だ。'))],[target,target+2]);
 const dir=game(t,{'data.dpm':dpmx({'start.ax':data,'menu.txt':sjis('無関係な設定画面です。'),'locked.ax':data},{'locked.ax':2})});
 const [model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.map(r=>[r.kind,r.text]),[
  ['title','窓の題名'],['system','確認しますか？'],['ui','開く'],['ui','無効な行き先'],['unknown','春の風だ。'],
 ]);
 assert.deepEqual(model.records.filter(isBody).map(r=>r.lineId),[target]);
 const [a,b]=model.records.slice(2,4).map(r=>scriptFields(r));
 assert.deepEqual([a.target,a.targetKind],[target,'byte']);assert.equal(b.target,'unknown');
 assert.deepEqual(legacy.sources(dir),[path.join(dir,'data.dpm')]);
 assert.ok(legacy.parse(data).lines.includes('音楽の素材です。'));
});

test('HSP3 consumes IF skip words, drops branch-dependent style and rejects offscreen buffers and computed text',t=>{
 const {str,build}=axProgram();
 const data=build([
  cmd(0x29,int(9)),cmd(0x0f,str('画面外の素材。')),cmd(0x2a,int(0)),
  cmd(0x18,int(255)),cat(token(0x200b,0),u16(6),int(1)),cmd(0x0f,str('条件内。')),
  cmd(0x0f,str('条件後。')),cmd(0x0f,str('不完全な式。'),token(13,44)),
  cmd(0x1d,int(9)),cmd(0x0f,str('別の画面外素材。')),
 ]);
 const dir=game(t,{'story.ax':data});
 const [model]=reader.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.map(r=>r.text),['条件内。','条件後。']);
 assert.ok(model.records.every(r=>scriptFields(r).colors==='unknown'));
});

test('HSP3 rejects a wrong instruction class, malformed data pointers, keyed entries and generic bundled text',t=>{
 const {str,build}=axProgram();
 const data=build([cmd(0x0f,str('表示される文字です。')),cmd(0x0f,token(2,0x7fff))]);
 const wrong=build([cat(token(0x200f,0x0f),str('表示ではない。'))]);
 const dir=game(t,{'broken.ax':data,'wrong.ax':wrong,'old.ax':ax(['旧式テスト文字列。'],sjis),
  'data.dpm':dpmx({'ui.json':Buffer.from('{"text":"設定画面です。"}')}),
  'locked.dpm':dpmx({'x.ax':build([cmd(0x0f,str('暗号化対象。'))])},{'x.ax':1})});
 assert.deepEqual(reader.semanticScenes?.(dir),[]);
});
