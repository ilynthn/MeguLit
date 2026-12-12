// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis}=require('./helpers/engine-fixtures.cjs');
const {szs,slgEncrypt}=require('./helpers/engine-fixtures-f4a.cjs');
const scan=require('../services/original-engines/archive-scan.cjs');
function reader(id){
 const file=path.join(__dirname,'../services/original-engines',id+'.cjs');
 return fs.existsSync(file)?require(file):scan.ENGINES[id];
}
function game(t,files){
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),'s2-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,bytes] of Object.entries(files))fs.writeFileSync(path.join(dir,name),bytes);
 return dir;
}
function checkModel(dir,id){
 const scripts=require('../services/script-model.cjs'),exe=path.join(dir,'Story.exe');
 const scenes=reader(id).semanticScenes?.(dir)||[];
 assert.ok(scenes.length,id+' missing script events');
 assert.equal(scripts.backend(exe,id),id);
 assert.deepEqual(scripts.read(dir,exe,id),scenes);
 return scenes;
}
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;};
const str=s=>Buffer.concat([sjis(s),Buffer.from([0])]);
const bytes=(...xs)=>Buffer.concat(xs.map(x=>typeof x==='number'?Buffer.from([x]):x));

function sd(version,{gap=false}={}){
 const op=(code,...args)=>bytes(code,Buffer.alloc(version===1?3:4),...args);
 const part=s=>bytes(str(s),version>=3?Buffer.alloc(11):Buffer.alloc(0));
 const start=op(2,u32(0));
 const first=op(0x0f,u32(0),u32(0),str(''),1,part('静かな空。'));
 const wait=op(version<3?0x10:0x11);
 const between=gap?bytes(0xee,str('内容不明')):version>=3?op(0x1f):bytes(
  op(0x53,str('朝焼けの背景.png')),op(0x49,str('夜の曲'),0,u32(0)),
  op(0x22,1,u32(2),str('足音.wav'),0,u32(0)),op(0x1f,u32(7),str('voice/v07.ogg'),0,u32(0)));
 const second=op(0x0f,u32(1),u32(1),str('？？？'),2,part('おはよう。'),part('晴れだね。'));
 const choice=op(version<3?0x13:0x14,u32(2),2,u32(9),u32(4),str('北へ'),str('南へ'));
 const a=start.length,b=a+first.length+wait.length+between.length,c=b+second.length;
 return {data:bytes(start,first,wait,between,second,choice),index:bytes(u32(a),u32(b),u32(c),u32(0)),a,b,c};
}

test('SLG v1/v2 reads message groups and immediate PLAY_VOICE, not image, music or SE arguments',t=>{
 const slg=reader('slg');
 for(const v of [1,2]){
  const {data,a,b}=sd(v);
  const dir=game(t,{'scripts.szs':szs({'story;main.sd':slgEncrypt(data,scan.SLG_KEYS[0])})});
  const [model]=checkModel(dir,'slg');
  assert.deepEqual(model?.records.map(r=>r.text),['静かな空。','？？？','おはよう。'+'\n'+'晴れだね。','北へ','南へ']);
  const [one,,two,left,right]=model.records;
  assert.deepEqual([one.lineId,one.kind,one.voice],[a,'narration',undefined]);
  assert.deepEqual(one.controls,[{at:5,type:'wait'}]);
  const f=scriptFields(two);
  assert.deepEqual([two.lineId,f.kind,f.speaker,f.hiddenName,f.voice],[b,'dialogue','？？？',true,'voice/v07.ogg']);
  assert.deepEqual(f.controls,[{at:5,type:'break'}]);
  assert.deepEqual([model.choices[0].after,left.selection,right.selection,left.target,right.target],[2,9,4,undefined,undefined]);
 }
});

test('SLG v3/v4 uses extended message components and its own wait/choice opcodes',t=>{
 const {data,index}=sd(3);
 const dir=game(t,{'main.sd':data,'main.tko':index});
 const slg=reader('slg'),[model]=slg.semanticScenes?.(dir)||[];
 assert.deepEqual(model?.records.filter(isBody).map(r=>r.text),['静かな空。','おはよう。\n晴れだね。']);
 assert.equal(model.records[0].controls[0].type,'wait');
 assert.equal(model.records[2].voice,undefined);
 assert.deepEqual(model.choices[0].options.map(o=>o.text),['北へ','南へ']);
 assert.ok(slg.semanticSources(dir).includes(path.join(dir,'main.tko')));
 assert.deepEqual(scan.ENGINES.slg.sources(dir),[path.join(dir,'main.sd')]);
});

test('SLG uses .tko offsets across opaque commands and refuses stale indices or truncated operands',t=>{
 const slg=reader('slg');
 const {data,index,a,b}=sd(2,{gap:true});
 function read(dest,ix){
  const files={'script;s.sd':dest};
  if(ix)files['script;s.tko']=ix;
  return slg.semanticScenes?.(game(t,{'pack.szs':szs(files)}))||[];
 }
 const [model]=read(data,index);
 assert.deepEqual(model?.records.filter(isBody).map(r=>r.lineId),[a,b]);
 assert.deepEqual(read(data),[]);
 const stale=Buffer.from(index);stale.writeUInt32LE(b+1,4);
 assert.deepEqual(read(data,stale),[]);
 assert.deepEqual(read(data,index.subarray(0,-1)),[]);
 assert.deepEqual(read(data.subarray(0,-1),index),[]);
 const wrongId=Buffer.from(data);wrongId.writeUInt32LE(8,b+5);
 assert.deepEqual(read(wrongId,index),[]);
});

const {tac,glib2,lzLit}=require('./helpers/engine-fixtures-f4a.cjs');
function bcs(rows,modern){
 const pool=[],cells=[],desc=[];
 let offset=0;
 for(const row of rows){
  desc.push(u32(row.length),u32(cells.length/2));
  for(const cell of row){
   if(typeof cell==='number')cells.push(u32(1),u32(cell));
   else if(cell==null)cells.push(u32(0),u32(0));
   else{
    const s=str(cell);
    cells.push(u32(3),u32(offset));
    pool.push(s);
    offset+=s.length;
   }
  }
 }
 const strings=Buffer.concat(pool);
 let body;
 if(modern){
  const {Blowfish}=require('../services/original-engines/blowfish.cjs');
  const bf=new Blowfish('TLibDefKey');
  for(let i=0;i+8<=strings.length;i+=8){
   const [a,b]=bf.encrypt(strings.readUInt32LE(i),strings.readUInt32LE(i+4));
   strings.writeUInt32LE(a,i);
   strings.writeUInt32LE(b,i+4);
  }
  body=bytes(Buffer.from('TNK'),Buffer.alloc(9),strings);
 }else{
  const invert=Buffer.from(strings.map(n=>n^255));
  body=bytes(Buffer.from('GMS'),Buffer.alloc(7),u32(strings.length),0,0,lzLit(invert));
 }
 const data=Buffer.concat([...desc,...cells,body]);
 // The first column count fits one byte. Its three high bytes are
 // represented with a length-3 backreference into the zeroed window.
 const compressed=bytes(0xfd,data[0],0,0x0f,data.subarray(4,10),lzLit(data.subarray(10)));
 return bytes(Buffer.from(modern?'TSV\0':'BCS\0'),u32(data.length),u32(rows.length),u32(0),u32(cells.length/2),u32(body.length),compressed);
}
const rows=[['%no%','%text%','background'],[11,'朝になった。','夜の公園'],[13,null,'古い写真'],[10,'夕日\\n沈む。','誰かの画像']];
test('Tanuki TArc honors only the scenario text column, not the pool, media or unrelated tables',t=>{
 const body=bcs(rows,true),other=bcs([['title','sound'],['設定画面','通知音']],true);
 const duplicate=bcs([['%text','%text%'],['未確認','別の値']],true);
 const dir=game(t,{'datascn.tac':tac({'1':body,'2':other,'3':body.subarray(0,-3),'4':duplicate})});
 const scenes=checkModel(dir,'tanuki');
 assert.deepEqual(scenes.map(m=>m.records.map(r=>r.text)),[['朝になった。','夕日\n沈む。']]);
 assert.ok(scenes[0].records.every(r=>r.kind==='unknown'&&isBody(r)));
 assert.deepEqual(scriptFields(scenes[0].records[1]).controls,[{type:'break',at:2}]);
});

test('GLib2 scenario BCS uses the older GMS text variant and the alternate %text heading',t=>{
 const old=bcs([['scene','%text'],['未使用','大丈夫？'],['背景','大丈夫？']],false);
 const dir=game(t,{'scenario.g2':glib2({'story.bcs':old,'sound.bin':sjis('関係ない曲です')} )});
 const [scene]=checkModel(dir,'glib2');
 assert.deepEqual(scene?.records.map(r=>r.text),['大丈夫？','大丈夫？']);
 assert.ok(scene.records.every(r=>scriptFields(r).speaker==='unknown'));
});
