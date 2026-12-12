// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const legacy=require('../services/original-engines/makers.cjs').ENGINES.gamemaker;
const file=path.join(__dirname,'../services/original-engines/gamemaker.cjs');
const reader=fs.existsSync(file)?require(file):legacy;
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'events-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}

function words(...list){
 const b=Buffer.alloc(4*list.length);
 list.forEach((v,i)=>b.writeUInt32LE(v>>>0,4*i));
 return b;
}
function chunk(tag,data){return Buffer.concat([Buffer.from(tag),words(data.length),data]);}
function win(program,{version=17,newRefs=true,corrupt=false}={}){
 const code=[],strings=['gml_Object_sample_Draw_0','これは未使用の文字列です。'],funcs=new Map();
 function id(s){
  if(!strings.includes(s))strings.push(s);
  return strings.indexOf(s);
 }
 function push(arg){
  if(typeof arg==='string')code.push(0xc0060000,id(arg),0x07560000);
  else if(arg<32768&&arg>=-32768)code.push(0x840f0000|(arg&65535),0x075f0000);
  else code.push(0xc0020000,arg,0x07520000);
 }
 function call(name,...args){
  for(const arg of args.reverse())push(arg);
  const refs=funcs.get(name)||[];
  refs.push(code.length);
  funcs.set(name,refs);
  code.push(0xd9020000|args.length,id(name),0x9e050000);
 }
 program({code,push,call,id});
 code.push(0x9d000000);
 const gen=chunk('GEN8',Buffer.concat([Buffer.of(0,version,0,0),Buffer.alloc(40),words(2,3,0,0)]));
 const start=8+gen.length+8+8,record=start+4*code.length;
 const ptr=record+20+8+4+4*strings.length;
 const pointers=[],pool=[];
 let pos=ptr;
 for(const s of strings){
  const bytes=Buffer.from(s);
  pointers.push(pos);
  const obj=Buffer.concat([words(bytes.length),bytes,Buffer.of(0)]);
  pool.push(obj);pos+=obj.length;
 }
 const names=chunk('STRG',Buffer.concat([words(strings.length,...pointers),...pool]));
 const entries=[];
 for(const [fn,places] of funcs){
  for(let i=0;i+1<places.length;i++)code[places[i]+1]=(places[i+1]-places[i])*4;
  entries.push(pointers[id(fn)]+4,places.length,start+4*places[0]+(newRefs?4:0)+(corrupt?1:0));
 }
 const scripts=chunk('CODE',words(1,record,...code,pointers[0]+4,4*code.length,0,start-record-12,0));
 const table=chunk('FUNC',words(funcs.size,...entries,0));
 return chunk('FORM',Buffer.concat([gen,scripts,names,table]));
}

test('GameMaker typed PUSH and linked CALL recover system dialogs in instruction order without enabling dialogue sync',t=>{
 const b=win(({call})=>{
  call('show_message','朝になりました。');
  call('show_question','準備はいいですか？');
  call('show_message','朝になりました。');
  call('get_string_async','名前を入力してください。','初期入力の値です。');
  call('show_debug_message','開発用ログです。');
 },{version:15,newRefs:false});
 const dir=game(t,{'data.win':b,'memo.txt':'外部ファイルです。'});
 const before=legacy.parse(b);
 assert.ok(before.lines.includes('これは未使用の文字列です。'));
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['朝になりました。','準備はいいですか？','朝になりました。','名前を入力してください。']);
 assert.ok(rows.every(r=>r.kind==='system'&&!isBody(r)));
 assert.notEqual(rows[0].id,rows[2].id);
 assert.equal(require('../services/script-model.cjs').read(dir,path.join(dir,'test.exe'),'gamemaker'),null);
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'demo.exe');
 assert.equal(scripts.backend(exe,'gamemaker'),'gamemaker');
 assert.deepEqual(legacy.parse(b),before);
 assert.deepEqual(reader.semanticSources(dir),legacy.sources(dir));
});

test('GameMaker 2.3 reference operands preserve draw positions and constant colours, not a speaker or a textbox',t=>{
 const b=win(({call})=>{
  call('draw_set_halign',1);
  call('draw_set_color',0xcc8844);
  call('draw_text_ext',25,70,'一行\n二行',12,360);
  call('draw_text_colour',30,44,'同じ色',0x55,0x55,0x55,0x55,1);
  call('draw_text_color',12,31,'色の変化',0x55,0x56,0x57,0x58,1);
  call('scr_unrelated','混ざらない。');
  call('draw_text',10,20,'表示だけ。');
 });
 const dir=game(t,{'game.unx':b});
 const rows=reader.semanticScenes?.(dir)?.flatMap(s=>s.records)??[];
 assert.deepEqual(rows.map(r=>r.text),['一行\n二行','同じ色','色の変化','表示だけ。']);
 assert.ok(rows.every(r=>r.role==='draw'&&r.kind==='unknown'&&!isBody(r)));
 assert.deepEqual(scriptFields(rows[0]).controls,[{at:0,type:'cursor',x:25,y:70},{at:2,type:'break'}]);
 assert.deepEqual(rows[0].window,{w:360});
 assert.equal(rows[0].align,'center');
 assert.deepEqual(rows[0].colors,[{start:0,end:5,color:'#4488cc'}]);
 assert.equal(rows[1].colors[0].color,'#550000');
 assert.equal(scriptFields(rows[2]).colors,'unknown');
 assert.equal(scriptFields(rows[3]).colors,'unknown');
 assert.equal(scriptFields(rows[3]).align,'unknown');
 assert.equal(require('../services/script-model.cjs').read(dir,path.join(dir,'test.exe'),'gamemaker'),null);
});

test('GameMaker excludes unlinked, non-string and interrupted calls, corrupt chains and unsupported versions',t=>{
 const valid=win(({code,push,call,id})=>{
  call('show_message','分岐をまたぐ。');
  // Replace conv.s.v with an unconditional jump directly to CALL.
  code[code.length-4]=0xb6000001;
  call('show_message',id('整数だけです。'));
  push('関数名は未解決。');
  code.push(0xd9020001,id('show_message'),0x9e050000);
  call('show_message','有効な呼び出し。');
 });
 const other=({call})=>call('show_message','対応していません。');
 const badTarget=win(({call,code})=>{
  // Destination in the middle of a PUSH operand, not an opcode.
  code.push(0xb7000002);
  call('show_message','指令の途中に入ってしまう。');
 });
 const dir=game(t,{'data.win':valid,'game.droid':win(other,{version:14}),'game.unx':win(other,{corrupt:true}),'game.ios':badTarget});
 assert.deepEqual(reader.semanticScenes?.(dir)?.flatMap(s=>s.records.map(r=>r.text)),['有効な呼び出し。']);
});
