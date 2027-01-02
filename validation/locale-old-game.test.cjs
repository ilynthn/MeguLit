// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (task 1225, row 29): an old game outside the engine list came up garbled on Chinese Windows at its first start, since
   core/locale-emulator.cjs recommended() only knew the listed engines. Outside the list the program's own file now decides: 32-bit,
   not Steam, ANSI window and text functions, Japanese evidence, no Chinese text. Everything here is a minimal PE made on the spot. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const LE=require('../core/locale-emulator.cjs'),EV=new Proxy({},{get:(_,k)=>require('../core/locale-evidence.cjs')[k]});

const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16LE(n);return b;},u32=n=>{const b=Buffer.alloc(4);b.writeUInt32LE(n>>>0);return b;};
const cstr=s=>Buffer.concat([Buffer.from(s,'latin1'),Buffer.alloc(1)]);
/* imports/delay: {dll:[name or ordinal number]}; languages: version resource languages; data: bytes in the file */
function pe({machine=0x14c,imports={},delay={},languages=[],data=Buffer.alloc(0),packer='',cut=0}={}){
 const parts=[];let size=0;const at=()=>0x1000+size;
 const put=b=>{const rva=at();parts.push(b);size+=b.length;const pad=(4-size%4)%4;if(pad){parts.push(Buffer.alloc(pad));size+=pad;}return rva;};
 put(data);
 const thunks=list=>put(Buffer.concat([...list.map(f=>typeof f==='number'?u32(0x80000000|f):u32(put(Buffer.concat([u16(0),cstr(f)])))),u32(0)]));
 const desc=[];for(const [dll,list] of Object.entries(imports)){const name=put(cstr(dll)),t=thunks(list);desc.push(u32(t),u32(0),u32(0),u32(name),u32(t));}
 const importRva=Object.keys(imports).length?put(Buffer.concat([...desc,Buffer.alloc(20)])):0;
 const dd=[];for(const [dll,list] of Object.entries(delay)){const name=put(cstr(dll)),t=thunks(list);dd.push(u32(1),u32(name),u32(0),u32(t),u32(t),u32(0),u32(0),u32(0));}
 const delayRva=Object.keys(delay).length?put(Buffer.concat([...dd,Buffer.alloc(32)])):0;
 let resRva=0,resSize=0;
 if(languages.length){const dir=(n,entries)=>Buffer.concat([Buffer.alloc(12),u16(0),u16(n),...entries]);
  const nameAt=48,dataAt=nameAt+16+8*languages.length,blobAt=dataAt+16*languages.length,base=at();
  const res=Buffer.concat([dir(1,[u32(16),u32(0x80000000|24)]),dir(1,[u32(1),u32(0x80000000|nameAt)]),dir(languages.length,languages.map((l,i)=>Buffer.concat([u32(l),u32(dataAt+16*i)]))),
   ...languages.map(()=>Buffer.concat([u32(base+blobAt),u32(4),u32(0),u32(0)])),Buffer.from('VSVI')]);resRva=put(res);resSize=res.length;}
 const body=Buffer.concat(parts),raw=Math.ceil(body.length/0x200)*0x200||0x200;
 const sections=[['.rdata',0x1000,body.length,raw,0x400,0x40000040]];if(packer)sections.unshift([packer,0x100000,0x10000,0,0,0xe0000080]);
 const head=Buffer.alloc(0x400);head.write('MZ',0,'latin1');head.writeUInt32LE(0x80,0x3c);head.write('PE\0\0',0x80,'latin1');
 head.writeUInt16LE(machine,0x84);head.writeUInt16LE(sections.length,0x86);head.writeUInt16LE(224,0x94);head.writeUInt16LE(0x102,0x96);
 const opt=0x98;head.writeUInt16LE(machine===0x8664?0x20b:0x10b,opt);head.writeUInt32LE(0x400000,opt+28);head.writeUInt32LE(0x1000,opt+32);head.writeUInt32LE(0x200,opt+36);head.writeUInt32LE(16,opt+92);
 head.writeUInt32LE(importRva,opt+104);head.writeUInt32LE(importRva?40:0,opt+108);head.writeUInt32LE(resRva,opt+112);head.writeUInt32LE(resSize,opt+116);head.writeUInt32LE(delayRva,opt+200);head.writeUInt32LE(delayRva?64:0,opt+204);
 sections.forEach(([name,va,vsize,rawSize,rawPtr,flags],i)=>{const s=opt+224+i*40;head.write(name,s,'latin1');head.writeUInt32LE(vsize,s+8);head.writeUInt32LE(va,s+12);head.writeUInt32LE(rawSize,s+16);head.writeUInt32LE(rawPtr,s+20);head.writeUInt32LE(flags,s+36);});
 const file=Buffer.concat([head,body,Buffer.alloc(raw-body.length)]);return cut?file.subarray(0,cut):file;
}
const ANSI={'USER32.dll':['CreateWindowExA','RegisterClassExA','DefWindowProcA','MessageBoxA'],'GDI32.dll':['TextOutA','CreateFontA'],'KERNEL32.dll':['GetProcAddress','LoadLibraryA','ExitProcess']};
const UNICODE={'USER32.dll':['CreateWindowExW','RegisterClassExW','DefWindowProcW'],'GDI32.dll':['TextOutW'],'KERNEL32.dll':['ExitProcess']};
// Node has no Shift-JIS or GBK encoder: the few strings below are written as bytes.
const JA=Buffer.from('8351815b838082f08e6e82df82dc82b78142835a815b837582b582dc82b782a9814800','hex');      // ゲームを始めます。セーブしますか？
const ZH=Buffer.from('d5e2cac7d3cecfb7c9e8d6c3a3acc7ebd1a1d4f1b4e6b5b500','hex');                    // 这是游戏设置，请选择存档
const ZH_KANA=Buffer.from('00000082a0d5e2b8f6c9e8d6c3b4e6b5b5c7ebd1a1d4f100','hex');                            // 偁这个设置存档请选择 in GBK; read as Shift-JIS it starts with あ and goes on in half-width katakana
let dir;test.before(()=>{dir=fs.mkdtempSync(path.join(os.tmpdir(),'megu-locale-old-'));});test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
let n=0;const exe=(options,name)=>{const d=path.join(dir,'g'+(n++));fs.mkdirSync(d);const f=path.join(d,name||'Game.exe');fs.writeFileSync(f,pe(options));return f;};
const old=(game,file)=>game.source!=='steam'&&!LE.steamApi(file)&&/YU-RIS|BGI|KiriKiri|RealLive|CatSystem|AdvHD|WillPlus|Majiro|QLIE|SoftPal|NeXAS|System4|ShiinaRio|Entis|Cotopha|NScripter|LiveMaker/i.test(game.engine||'')&&LE.x86(file);

test('an old ANSI game outside the list with Japanese evidence gets the Japanese locale',()=>{
 for(const [why,file] of [['version 0x0411',exe({imports:ANSI,languages:[0x0411]})],['Shift-JIS kana text',exe({imports:ANSI,data:JA})],['kana in the file name',exe({imports:ANSI},'ゲーム起動.exe')],
  ['delay-loaded ANSI imports',exe({imports:{'KERNEL32.dll':['ExitProcess']},delay:{'USER32.dll':['CreateWindowExA','DefWindowProcA'],'GDI32.dll':['TextOutA']},languages:[0x0411]})]])
  for(const engine of ['','Unknown','RPG Maker 2000','AGE']){assert.equal(LE.recommended({engine},file),true,why+' / '+JSON.stringify(engine));assert.equal(old({engine},file),false,'was not recommended before: '+why);}
});

test('a Chinese build, a Unicode program or an unclear one is not recommended',()=>{
 const cases={
  'Chinese patch: GBK text with the Japanese version resource kept':exe({imports:ANSI,languages:[0x0411],data:ZH}),
  'GBK text that partly reads as Shift-JIS kana':exe({imports:ANSI,languages:[0x0411],data:ZH_KANA}),
  'version resource in Chinese':exe({imports:ANSI,languages:[0x0804]}),
  'Unicode window functions':exe({imports:UNICODE,languages:[0x0411],data:JA}),
  'A and W both':exe({imports:{...ANSI,'GDI32.dll':['TextOutA','TextOutW']},languages:[0x0411]}),
  'W only in delay-loaded imports':exe({imports:ANSI,delay:{'USER32.dll':['MessageBoxW']},languages:[0x0411]}),
  'user32 imported by number':exe({imports:{...ANSI,'USER32.dll':['CreateWindowExA',42]},languages:[0x0411]}),
  'packed (UPX)':exe({imports:{'KERNEL32.dll':['LoadLibraryA','GetProcAddress'],'USER32.dll':['MessageBoxA']},languages:[0x0411],packer:'UPX0'}),
  'no Japanese evidence':exe({imports:ANSI}),
  '64-bit':exe({machine:0x8664,imports:ANSI,languages:[0x0411]}),
  'header cut inside the section table':exe({imports:ANSI,languages:[0x0411],cut:0x190}),
  'file cut before the import table':exe({imports:ANSI,languages:[0x0411],data:Buffer.alloc(0x800),cut:0x600}),
 };
 const pointer=exe({imports:ANSI,languages:[0x0411]});const bad=Buffer.from(fs.readFileSync(pointer));bad.writeUInt32LE(0x7ffffff0,0x3c);fs.writeFileSync(pointer,bad);cases['PE header pointer past the end']=pointer;
 for(const [why,file] of Object.entries(cases))assert.equal(LE.recommended({engine:''},file),false,why);
 assert.equal(EV.evidence(cases['Chinese patch: GBK text with the Japanese version resource kept']).chinese,true);
 assert.equal(EV.evidence(cases['GBK text that partly reads as Shift-JIS kana']).chinese,true);
 // the same program in a Steam folder, or a Steam game, keeps the old no
 const steam=exe({imports:ANSI,languages:[0x0411]});fs.writeFileSync(path.join(path.dirname(steam),'steam_api.dll'),'x');
 assert.equal(LE.recommended({engine:''},steam),false);assert.equal(LE.recommended({engine:'',source:'steam'},exe({imports:ANSI,languages:[0x0411]})),false);
});

test('every engine on the list, and Siglus, gives what it gave before',()=>{
 const files=[exe({imports:ANSI,languages:[0x0411]}),exe({imports:UNICODE}),exe({imports:ANSI,languages:[0x0411],data:ZH}),exe({machine:0x8664,imports:ANSI}),exe({imports:ANSI,cut:0x100})];
 const steam=exe({imports:ANSI,languages:[0x0411]});fs.writeFileSync(path.join(path.dirname(steam),'steam_api.dll'),'x');files.push(steam);
 for(const engine of ['YU-RIS','BGI','KiriKiri','KiriKiri Z','RealLive','CatSystem2','AdvHD','WillPlus','Majiro','QLIE','SoftPal','NeXAS','System4','ShiinaRio','Entis','Cotopha','NScripter','LiveMaker','Siglus','SiglusEngine'])
  for(const file of files)for(const source of ['folder','steam'])assert.equal(LE.recommended({engine,source},file),old({engine,source},file),engine+' '+path.basename(path.dirname(file))+' '+source);
});

test('the file is read up to a size limit, once per size and modification time',()=>{
 const big=path.join(dir,'big');fs.mkdirSync(big);const file=path.join(big,'Game.exe');const fd=fs.openSync(file,'w');fs.writeSync(fd,pe({imports:ANSI,languages:[0x0411]}));fs.ftruncateSync(fd,EV.LIMIT+1);fs.closeSync(fd);
 const t0=process.hrtime.bigint();assert.equal(LE.recommended({engine:''},file),false);assert.ok(Number(process.hrtime.bigint()-t0)/1e6<100,'not read past the limit');
 assert.equal(EV.evidence(file).reason,'size');
 const f=exe({imports:ANSI,languages:[0x0411]}),T=1700000000;fs.utimesSync(f,T,T);assert.equal(LE.recommended({engine:''},f),true);
 const same=pe({imports:ANSI,languages:[0x0804]});assert.equal(same.length,fs.statSync(f).size);
 fs.writeFileSync(f,same);fs.utimesSync(f,T,T);assert.equal(LE.recommended({engine:''},f),true,'same size and time: the kept result');
 fs.utimesSync(f,T,T+5);assert.equal(LE.recommended({engine:''},f),false,'new time: read again');
 fs.writeFileSync(f,pe({imports:ANSI,languages:[0x0411],data:Buffer.alloc(0x400)}));fs.utimesSync(f,T,T+5);assert.equal(LE.recommended({engine:''},f),true,'new size: read again');
 assert.equal([...EV._cache.keys()].filter(k=>k.startsWith(path.resolve(f)+'|')).length,1,'one kept result per program');
});

test('a library scan over many large programs keeps yielding',async t=>{
 const {Library}=require('../core/library.cjs');const games=[];
 for(let i=0;i<16;i++){const d=path.join(dir,'large'+i);fs.mkdirSync(d);const f=path.join(d,'Game.exe');const code=Buffer.alloc(24<<20);for(let j=0;j<code.length;j+=4)code.writeUInt32LE((j*2654435761)>>>0,j);
  fs.writeFileSync(f,Buffer.concat([pe({imports:ANSI,languages:[0x0411]}),code]));games.push({key:'k'+i,title:'g'+i,dir:d,exe:f,engine:'',variants:[]});}
 const library=Object.create(Library.prototype);let gap=0,last=Date.now();const tick=setInterval(()=>{const now=Date.now();gap=Math.max(gap,now-last);last=now;},5);
 const t0=Date.now(),out=await library.scanGames(games);clearInterval(tick);const took=Date.now()-t0;
 t.diagnostic(`16 programs of 24 MB: ${took} ms, longest stretch without a turn ${gap} ms`);
 assert.equal(out.filter(g=>g.localeJapanese).length,16);
 assert.ok(gap<1000,`no stretch of a second without a turn (${gap} ms)`);
 const t1=Date.now();await library.scanGames(games);assert.ok(Date.now()-t1<took/4,'kept results the second time');
});

test('a choice the user made stays the user\'s',()=>{
 const {mode}=require('../services/locale-launch.cjs');
 assert.equal(mode({localeMode:'off',localeJapanese:true}),'off');assert.equal(mode({localeMode:'japanese',localeJapanese:false}),'japanese');assert.equal(mode({localeJapanese:true}),'japanese');
});

/* 2027-01-02 (ほたるゆき): the scan gave it the Japanese locale; added by hand its start had none, and the buttons of its launcher were garbled */
test('a game added by hand starts in the Japanese locale when a scan would have said so',async t=>{
 const root=path.join(dir,'root');fs.mkdirSync(root);const saved=['MEGULIT_ROOT','MEGULIT_RELAY_BASE'].map(k=>[k,process.env[k]]);let db;
 process.env.MEGULIT_ROOT=root;process.env.MEGULIT_RELAY_BASE='off';
 t.after(()=>{for(const [k,v] of saved)if(v===undefined)delete process.env[k];else process.env[k]=v;db?.close();});
 const {dispatch}=require('../services/bridge.cjs'),{mode}=require('../services/locale-launch.cjs'),{playableGame}=require('../core/library.cjs');db=require('../services/store.cjs').openStore(root);
 const library=id=>JSON.parse(db.prepare('SELECT original FROM games WHERE id=?').get(id).original).library;
 const japanese=exe({imports:ANSI,data:JA}),unicode=exe({imports:UNICODE}),chinese=exe({imports:ANSI,data:ZH}),named=exe({imports:ANSI,data:JA},'Game_chs.exe');
 const steam=exe({imports:ANSI,data:JA});fs.writeFileSync(path.join(path.dirname(steam),'steam_api.dll'),'x');
 const ids={};for(const [why,file,want] of [['Japanese',japanese,'japanese'],['Unicode',unicode,'auto'],['Chinese patch',chinese,'auto'],['the Chinese version by name',named,'auto'],['Steam',steam,'auto']]){
  ({id:ids[why]}=await dispatch({action:'save_game',title:why,executable:file}));assert.equal(mode(library(ids[why])),want,why);
  if(file!==named)assert.equal(playableGame({source:'folder',dir:path.dirname(file),exe:file,engine:''}).localeJapanese,want==='japanese','the scan says the same: '+why);}
 // another program picked for the same game: its own answer
 await dispatch({action:'save_game',id:ids.Unicode,title:'Unicode',executable:exe({imports:ANSI,data:JA})});assert.equal(mode(library(ids.Unicode)),'japanese');
 // what the user switched stays, whatever is saved afterwards
 await dispatch({action:'game_locale_mode',id:ids.Japanese,japanese:false});await dispatch({action:'save_game',id:ids.Japanese,title:'Renamed',executable:japanese});
 assert.equal(mode(library(ids.Japanese)),'off');
 // a script sets its own locale
 const other=exe({imports:ANSI,data:JA}),bat=path.join(path.dirname(other),'play.bat');fs.writeFileSync(bat,'@echo off\r\nstart "" "Game.exe"\r\n');
 const {id}=await dispatch({action:'save_game',title:'Script',executable:bat});assert.equal(mode(library(id)),'auto');
});
