// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// E503 engine font readers for Unity / MAGES / Ren'Py (engines that draw without Windows, so the E498 probe sees nothing).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const root=path.join(__dirname,'..');
const scanner=require('../core/engine-font-scan.cjs'),ef=require('../core/engine-font.cjs'),{collectionFaces}=require('../core/game-fonts.cjs');
const JP=['C:/Windows/Fonts/msgothic.ttc','C:/Windows/Fonts/msmincho.ttc','C:/Windows/Fonts/YuGothR.ttc'].find(f=>fs.existsSync(f));
const jpFace=()=>collectionFaces(fs.readFileSync(JP))[0];
const tmp=n=>fs.mkdtempSync(path.join(os.tmpdir(),'efs-'+n+'-'));

test('Unity: a Font object (length-prefixed m_FontData) inside sharedassets is found, exported and named',{skip:!JP},()=>{
 const game=tmp('unity'),data=path.join(game,'Demo_Data');fs.mkdirSync(data);fs.writeFileSync(path.join(data,'globalgamemanagers'),'x');
 const font=jpFace(),len=Buffer.alloc(4);len.writeUInt32LE(font.length);
 fs.writeFileSync(path.join(data,'sharedassets0.assets'),Buffer.concat([Buffer.alloc(4099,7),len,font,Buffer.alloc(3,0),Buffer.from('tail')]));
 const r=scanner.scan(game,path.join(game,'cache'));
 assert.equal(r.engine,'unity');assert.ok(r.face,'face named');assert.equal(r.files.length,1);
 assert.deepEqual(fs.readFileSync(r.files[0]),font,'exported byte for byte');assert.match(path.basename(r.files[0]),/\.jp\.(ttf|otf)$/);
});

test('Unity: a font that calls itself Chinese is not the Japanese dialogue font, and an earlier reading that took it is read again',{skip:!JP},()=>{
 assert.equal(scanner.score(['Raging Loop Chinese'],{kana:89,kanji:3596}),null);
 assert.ok(scanner.score(['Mgen+ 1p regular'],{kana:163,kanji:2460})>0,'the Japanese font beside it has fewer kanji');
 const game=tmp('unity-zh'),data=path.join(game,'Demo_Data'),cache=path.join(game,'cache');fs.mkdirSync(data);fs.mkdirSync(cache);fs.writeFileSync(path.join(data,'globalgamemanagers'),'x');
 const font=jpFace(),len=Buffer.alloc(4);len.writeUInt32LE(font.length);fs.writeFileSync(path.join(data,'resources.assets'),Buffer.concat([len,font]));
 const kept=(face)=>{fs.writeFileSync(path.join(cache,'engine-font-scan.json'),JSON.stringify({[game.toLowerCase()]:{version:3,engine:'unity',face,files:[],reason:'embedded resources.assets'}}));return scanner.cached(game,cache);};
 assert.equal(kept('Kept Gothic').face,'Kept Gothic');
 const again=kept('Raging Loop Chinese');assert.notEqual(again.face,'Raging Loop Chinese');assert.equal(again.files.length,1);
});

/* a bundle with uncompressed blocks: what a player built with compression keeps its serialized files in */
function unityFs(files){
 const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;},u64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(n));return b;},z=s=>Buffer.from(s+'\0');
 const all=Buffer.concat(files.map(f=>f.data));let at=0;
 const info=Buffer.concat([Buffer.alloc(16),u32(1),u32(all.length),u32(all.length),Buffer.alloc(2),u32(files.length),...files.map(f=>{const b=Buffer.concat([u64(at),u64(f.data.length),u32(4),z(f.name)]);at+=f.data.length;return b;})]);
 const head=Buffer.concat([z('UnityFS'),u32(6),z('5.x.x'),z('2020.3.1f1')]);
 return Buffer.concat([head,u64(head.length+20+info.length+all.length),u32(info.length),u32(info.length),u32(0),info,all]);
}
test('Unity: the font of a compressed player (everything inside data.unity3d, no loose files) is found the same way',{skip:!JP},()=>{
 const game=tmp('unity3d'),data=path.join(game,'Demo_Data');fs.mkdirSync(data);
 const font=jpFace(),len=Buffer.alloc(4);len.writeUInt32LE(font.length);
 fs.writeFileSync(path.join(data,'data.unity3d'),unityFs([{name:'globalgamemanagers',data:Buffer.alloc(64)},{name:'sharedassets0.assets',data:Buffer.concat([Buffer.alloc(4100,7),len,font,Buffer.alloc(16)])}]));
 const r=scanner.scan(game,path.join(game,'cache'));
 assert.equal(r?.engine,'unity');assert.equal(r.files.length,1);assert.deepEqual(fs.readFileSync(r.files[0]),font);
});

test('Unity scoring: Japanese text font beats KR/SC localisation fonts and decorative faces',()=>{
 const big={kana:180,kanji:20000},s=n=>scanner.score([n],big);
 assert.equal(s('Source Han Sans K Medium'),null);assert.equal(s('Noto Sans CJK KR Regular'),null);assert.equal(s('方正仿宋简体'),null);
 assert.ok(s('Noto Sans CJK JP Regular')>s('syunka2'));assert.ok(s('FOT-筑紫明朝 Pr6N B')>s('PixelMplus10'));assert.ok(s('syunka2')>s('851手書き雑フォント'));
 assert.equal(scanner.score(['Latin Only'],{kana:0,kanji:0}),null);
 assert.deepEqual(scanner.sdfNames(Buffer.from('\x10\0\0\0NotoSansCJKjp-Regular SDF\0\0')),['NotoSansCJKjp-Regular']);
});

test('MAGES: atlas stroke ratio threshold, pick maps the family to the MS face, PNG decoder',()=>{
 /* the ratio is empirical (GDI renders, E503): mincho 1.15-1.84, gothic 0.58-0.77; STEINS;GATE FONT.PNG 0.78 */
 assert.equal(scanner.atlasFamily({ratio:1.3}),'mincho');assert.equal(scanner.atlasFamily({ratio:0.78}),'gothic');
 assert.equal(ef.pick({family:'gothic'}).key,'originalGothic');assert.equal(ef.pick({family:'mincho'}).key,'originalMincho');assert.equal(ef.pick({}),null);
 assert.ok(ef.rank({scanned:true})>ef.rank({probe:true})&&ef.rank({scanned:true})<ef.rank({}),'scan between probe and live engine report');
 /* PNG decoder: a 2x1 grey PNG */
 const raw=Buffer.from([0,0,255]),chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);return Buffer.concat([l,Buffer.from(t),d,Buffer.alloc(4)]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(2,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=0;
 const img=scanner.png(Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
 assert.equal(img.w,2);assert.equal(img.ink.length,2);
});

/* pickle protocol 2 of {name: [(offset, length, prefix)]} as Ren'Py writes the RPA-3.0 index */
function pickleIndex(entries){const parts=[Buffer.from([0x80,2,0x7d,0x28])];const u=s=>{const b=Buffer.from(s,'utf8'),l=Buffer.alloc(4);l.writeUInt32LE(b.length);return Buffer.concat([Buffer.from([0x58]),l,b]);};const i=n=>{const b=Buffer.alloc(5);b[0]=0x4a;b.writeInt32LE(n|0,1);return b;};
 for(const [name,off,len] of entries)parts.push(u(name),Buffer.from([0x5d]),i(off),i(len),Buffer.from([0x43,0,0x87,0x61]));/* value: EMPTY_LIST, (off, len, b'') TUPLE3, APPEND */
 return Buffer.concat([...parts,Buffer.from([0x75,0x2e])]);}

test('Ren\'Py: gui.text_font in a loose gui.rpy and in an .rpa archive picks the Japanese font file',{skip:!JP},()=>{
 const font=jpFace();
 const loose=tmp('renpy');fs.mkdirSync(path.join(loose,'game','fonts'),{recursive:true});fs.mkdirSync(path.join(loose,'renpy'));
 fs.writeFileSync(path.join(loose,'game','gui.rpy'),'define gui.text_font = "fonts/jp.ttf"\ndefine gui.name_text_font = "DejaVuSans.ttf"\n');fs.writeFileSync(path.join(loose,'game','fonts','jp.ttf'),font);
 const a=scanner.scan(loose,path.join(loose,'cache'));assert.equal(a.engine,'renpy');assert.match(a.reason,/text_font = fonts\/jp\.ttf/);assert.deepEqual(fs.readFileSync(a.files[0]),font);
 const arch=tmp('rpa');fs.mkdirSync(path.join(arch,'game'),{recursive:true});fs.mkdirSync(path.join(arch,'renpy'));
 const key=0x42424242,gui=Buffer.from('define gui.text_font = "SourceJP.ttf"\n'),head=Buffer.alloc(34,0x20),body=Buffer.concat([gui,font]);
 const idx=zlib.deflateSync(pickleIndex([['gui.rpy',(34^key)>>>0,(gui.length^key)>>>0],['SourceJP.ttf',((34+gui.length)^key)>>>0,(font.length^key)>>>0]]));
 const at=34+body.length;Buffer.from('RPA-3.0 '+at.toString(16).padStart(16,'0')+' '+key.toString(16)+'\n').copy(head);
 fs.writeFileSync(path.join(arch,'game','archive.rpa'),Buffer.concat([head,body,idx]));
 const b=scanner.scan(arch,path.join(arch,'cache'));assert.equal(b.engine,'renpy');assert.equal(b.files.length,1);assert.deepEqual(fs.readFileSync(b.files[0]),font);
 assert.deepEqual(scanner.fontsInScript('style.default.font = "a.otf"'),[{key:'default_font',file:'a.otf'}]);
});

test('reader wiring: scan after the folder font scan, scanned hookFont carries family to pick',()=>{
 const src=fs.readFileSync(path.join(root,'services','reader.cjs'),'utf8');
 /* 2026-11-19: one pass (confirmGameFont) runs the folder scan first, then the engine scan */const pass=src.slice(src.indexOf('async confirmGameFont('),src.indexOf(' probeFonts(){'));assert.ok(pass.indexOf('this.fonts.detect(pid,force)')>=0&&pass.indexOf('this.fonts.detect(pid,force)')<pass.indexOf('this.engineFontScan(pid,{force})'));assert.match(src,/scanned:true/);assert.match(src,/family:message\.family/);
 assert.match(fs.readFileSync(path.join(root,'core','engine-font-scan.cjs'),'utf8'),/new Worker\(__filename/);
});

/* A hidden game draws only blanks, so the probe names no font and the first lines stood in another one until the text was shown once */
test('CatSystem2: the first face of the game\'s own list that this PC has, and the probe may still correct it',()=>{
 const game=tmp('cs2'),dir=path.join(game,'cache');fs.mkdirSync(path.join(game,'config'));
 const write=(...faces)=>fs.writeFileSync(path.join(game,'config','startup.xml'),'<?xml version="1.0"?>\n<DOCUMENT>\n<FONT>\n<face>\n'+faces.map((f,i)=>'<f0'+i+'>'+f+'</f0'+i+'>').join('\n')+'\n</face>\n<faceruby><f00>Ruby</f00></faceruby></FONT></DOCUMENT>');
 write('Meiryo','MS Gothic');
 assert.equal(scanner.engineOf(game),'catsystem2');
 const scan=(...have)=>scanner.scan(game,dir,{installed:()=>new Set(have)});
 assert.equal(scan('msgothic').face,'MS Gothic');assert.equal(scan('meiryo','msgothic').face,'Meiryo');
 assert.equal(scan('arial').face,'ＭＳ ゴシック','none of them: the engine\'s own default');
 const r=scan('msgothic');assert.equal(r.listed,true);assert.deepEqual(r.files,[]);
 assert.ok(ef.rank({scanned:true,listed:r.listed})<=ef.rank({probe:true}),'a font the player picks in the game wins');
 /* a font file in the game's own folder is one this game has, installed or not */
 if(JP){const data=jpFace(),name=scanner.candidate(data,'').family;fs.mkdirSync(path.join(game,'font'));fs.writeFileSync(path.join(game,'font','own.ttf'),data);write(name,'Arial');
  const own=scan('arial');assert.equal(own.face,name);assert.equal(own.files.length,1);assert.deepEqual(fs.readFileSync(own.files[0]),data,'and the reader gets the file');fs.rmSync(path.join(game,'font'),{recursive:true});}
 write('MS Mincho','MS Mincho');assert.equal(scanner.scan(game,dir,{installed:()=>{throw new Error('asked');}}).face,'MS Mincho','one face: nothing to look up');
 // the real files are Shift-JIS
 fs.writeFileSync(path.join(game,'config','startup.xml'),Buffer.concat([Buffer.from('<FONT><face><f00>'),Buffer.from([0x82,0x6c,0x82,0x72,0x20,0x96,0xbe,0x92,0xa9]),Buffer.from('</f00></face></FONT>')]));
 assert.equal(scanner.scan(game,dir).face,'ＭＳ 明朝');
});
