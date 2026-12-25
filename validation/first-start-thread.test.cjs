// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆），全新装好后的第一次启动：扫字体约 8.6 秒、装词典约 6.3 秒都在后台主线程上，
   期间来的台词要等它们做完才处理。这里断言：这两件事做着的时候，到了的台词照样马上处理；结果和顺序与原来一样。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-first-start-')),previous=process.env.MEGULIT_ROOT;process.env.MEGULIT_ROOT=root;
test.after(()=>{if(previous===undefined)delete process.env.MEGULIT_ROOT;else process.env.MEGULIT_ROOT=previous;fs.rmSync(root,{recursive:true,force:true,maxRetries:5});});
const {GameFonts}=require('../core/game-fonts.cjs');

/* a font whose character table lists the same letters many times over: reading it takes a while */
function font(name,repeats){
 const label=Buffer.from(name,'utf16le').swap16(),names=Buffer.alloc(18+label.length);
 names.writeUInt16BE(1,2);names.writeUInt16BE(18,4);[3,1,0x411,1,label.length,0].forEach((v,i)=>names.writeUInt16BE(v,6+i*2));label.copy(names,18);
 const map=Buffer.alloc(28+repeats*12);map.writeUInt16BE(1,2);map.writeUInt16BE(3,4);map.writeUInt16BE(10,6);map.writeUInt32BE(12,8);map.writeUInt16BE(12,12);map.writeUInt32BE(16+repeats*12,16);map.writeUInt32BE(repeats,24);
 for(let i=0;i<repeats;i++){map.writeUInt32BE(0x3000,28+i*12);map.writeUInt32BE(0x9fff,32+i*12);map.writeUInt32BE(1,36+i*12);}
 const head=Buffer.alloc(44),out=[head];head.writeUInt32BE(0x10000);head.writeUInt16BE(2,4);let at=44;
 [['cmap',map],['name',names]].forEach(([tag,data],i)=>{const r=12+i*16;head.write(tag,r,4,'latin1');head.writeUInt32BE(at,r+8);head.writeUInt32BE(data.length,r+12);out.push(data);at+=data.length;});
 return Buffer.concat([...out,Buffer.alloc(16384)]);
}
function game(name,files){const dir=path.join(root,name);fs.mkdirSync(path.join(dir,'fonts'),{recursive:true});fs.writeFileSync(path.join(dir,'game.exe'),'MZ');for(const [file,data] of files)fs.writeFileSync(path.join(dir,'fonts',file),data);return path.join(dir,'game.exe');}
function fonts(name,exe){const at=path.join(root,name);fs.mkdirSync(at,{recursive:true});return new GameFonts({config:at,cache:at},()=>{},typeof exe==='function'?exe:async()=>exe);}
const FILES=[['a.ttf',font('甲',40)],['b.ttf',font('乙',41)],['c.otf',Buffer.alloc(20000)]];

test('a line that comes while the game folder\'s fonts are read is handled at once; the fonts found and their order stay',async()=>{
 const exe=game('one',FILES),order=[];let during;
 const g=fonts('set-one',async()=>{setImmediate(()=>{order.push('line');during=g.payload();g.note('engine',{face:'甲'});});return exe;});
 const found=await g.detect(1);order.push('fonts');
 assert.deepEqual(order,['line','fonts']);
 assert.equal(during,null,'no font of the game yet: the page keeps its default');
 assert.deepEqual(found.fonts.map(f=>[f.family,f.lang,f.legacy,f.source]),[['甲','zh',false,path.join('fonts','a.ttf')],['乙','zh',false,path.join('fonts','b.ttf')]]);
 found.fonts.forEach((f,i)=>assert.ok(fs.readFileSync(f.file).equals(FILES[i][1])));
 assert.deepEqual(g.current.sources,{folder:{found:2},engine:{face:'甲'}},'what the engine named meanwhile is kept');
});

test('a game started while the fonts of the one before are still read gets its own',async()=>{
 const first=game('two',FILES),second=game('three',[['d.ttf',font('丙',1)]]);
 const g=fonts('set-two',async pid=>pid===1?first:second);
 const a=g.detect(1),b=g.detect(2);
 assert.deepEqual((await a).fonts.map(f=>f.family),['甲','乙']);
 assert.deepEqual((await b).fonts.map(f=>f.family),['丙']);
 assert.equal(g.current.root,path.dirname(second));
});

test('a line that comes while the dictionary is loaded is handled at once; the dictionary answers as before',async()=>{
 const dir=path.join(root,'runtime','dictionaries');fs.mkdirSync(dir,{recursive:true});
 const list=Array.from({length:24000},(_,i)=>({id:i+1,spellings:['語'+i,'共'],readings:['ご'+'},{"id":'.repeat(i%3)+i%50],definitions:['释义，凑够大小用的一句话 '+i],pos:['noun'],priority:[],re_restr:[[]],re_nokanji:[false]}));
 fs.writeFileSync(path.join(dir,'jmdict.json'),JSON.stringify(list));assert.ok(fs.statSync(path.join(dir,'jmdict.json')).size>4<<20);
 const {LocalLearning}=require('../core/learning-native.cjs'),L=new LocalLearning(root,()=>{});
 L.installed=()=>true;L.spawnWorker=function(){this.worker={};return this.starting=Promise.resolve();};
 const seen=[];setImmediate(()=>seen.push(!!L.index));
 await Promise.all([L.ready(),L.ready()]);
 assert.deepEqual(seen,[false],'the line came first, the dictionary after it');
 assert.equal(L.byId.size,list.length);assert.deepEqual([...L.byId.values()],list);
 assert.deepEqual(L.index.get('共'),list.map(e=>e.id));assert.deepEqual(L.index.get('語7'),[8]);
 const {readingIndex}=require('../core/reading.cjs');
 assert.deepEqual(L.readings.lookup('共'),readingIndex(list).get('共'));assert.deepEqual([...L.readings.lookup('語7')],['ご},{"id":7']);
});
