// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const engine=require('../services/original-engines/livemaker-reader.cjs');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const {sjis,u32}=require('./helpers/engine-fixtures-f4a.cjs');
const fixture=()=>fs.readFileSync(path.join(__dirname,'fixtures','livemaker','00000001.lsb'));
const b=Buffer.of,cat=(...args)=>Buffer.concat(args);
function string(s){const raw=sjis(s);return cat(u32(raw.length),raw);}
function setup(t,bytes){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'text-ins-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const story=path.join(dir,'dialog.lsb');
 fs.writeFileSync(story,bytes);
 const defaults=()=>engine.scenes(dir).map(s=>s.parse());
 const before=defaults();
 const model=engine.semanticScenes?.(dir)?.[0];
 assert.ok(model?.records?.length,'TextIns must emit typed, ordered records from the active LSB');
 const root=path.join(dir,'temporary');
 const [cached]=require('../services/script-model.cjs').read(root,path.join(dir,'Game.exe'),'livemaker');
 assert.deepEqual(cached,model);
 assert.deepEqual(engine.semanticSources(dir),[story]);
 assert.deepEqual(defaults(),before);
 return {dir,before:before[0],rows:model.records.filter(isBody),records:model.records};
}

test('LiveMaker TextIns reads the upstream LSB117 window and Hist arguments without leaking commands into dialogue',t=>{
 const {rows,before,records}=setup(t,fixture());
 assert.deepEqual(rows.map(r=>r.text),before.lines);
 assert.equal(rows.length,6);
 assert.ok(records.filter(r=>r.role==='branch').slice(0,2).every(r=>r.enabledWhen===true&&!r.conditional));
 assert.deepEqual(rows.slice(-3).map(r=>r.controls[0].value),['0','300','50']);
 const fields=scriptFields(rows[0]);
 assert.deepEqual([fields.kind,fields.role,fields.speaker,fields.window.id,fields.backlog,fields.read,fields.voice],
  ['unknown','body','unknown','メッセージボックス',true,'unknown','unknown']);
 assert.equal(rows[0].text,'Hello world!\nPage break');
 assert.deepEqual(fields.controls.filter(c=>['break','page'].includes(c.type)),[{type:'break',at:12},{type:'page',at:23}]);
 assert.ok(rows[1].controls.some(c=>c.type==='wait'&&c.at===14));
 assert.ok(!rows.some(r=>/MESON|CREATECG|MENUENABLED/.test(r.text)));
 assert.deepEqual(records.filter(r=>r.role==='branch').map(r=>[r.command,r.target,r.targetKind]),
  [['Jump','00000001.lsb:3','label'],['Jump','00000001.lsb:6','label'],
   ['Call','ノベルシステム\\メッセージボックス\\終了待ち.lsb:0','label']]);
});

const param=(name,type,value)=>cat(b(1),string(name),u32(1),b(type),type===3?b(value):string(value));
const expr=(...params)=>cat(u32(params.length),...params);
const options=(target=expr(param('____arg',4,'本文窓')))=>cat(target,expr(param('____arg',3,0)),
 expr(param('____arg',3,1)),expr(param('____arg',3,1)));
function script(tp,settings=options()){
 return cat(u32(117),b(4),u32(64),u32(22),Buffer.alloc(64*22),u32(1),b(20),Buffer.alloc(10),
  u32(tp.length),tp,settings);
}

function glyph(ch,style=-1,condition=-1){
 const bytes=sjis(ch);
 return cat(b(1),u32(condition),u32(-1),u32(50),b(bytes.at(-1),bytes.length===2?bytes[0]:0),u32(style));
}
const event=s=>cat(b(6),u32(-1),string(s));
const br=n=>cat(b(3),u32(-1),b(n));
function styled({split=false}={}){
 const body=[event('NAMELABEL\r\n？？？'),cat(b(2),u32(-1),b(3),u32(4),u32(8),b(0)),
  glyph('星',0),...(split?[glyph('の')]:[]),glyph('空',0),br(0),glyph('だ'),br(2),
  event('\x01NAMELABEL'),glyph('雨'),br(3),glyph('旧',-1,0),br(1),glyph('夜')];
 return cat(Buffer.from('TpWord105'),u32(1),u32(2),Buffer.alloc(18),string('font'),string('ほしぞら'),Buffer.alloc(8),
  u32(1),u32(1),string('別窓'),u32(0),u32(body.length),...body);
}

test('TpWord105 resolves each ruby span, nameplate, alignment and explicit control on the intended message',t=>{
 const {rows,records}=setup(t,script(styled()));
 assert.deepEqual(rows.map(r=>r.text),['星空\nだ','雨','夜']);
 const first=scriptFields(rows[0]);
 assert.deepEqual([first.speaker,first.hiddenName,first.kind,first.align,first.backlog],['？？？',true,'dialogue','center',false]);
 assert.deepEqual(first.window,{id:'本文窓',paddingLeft:4,paddingRight:8,noHeight:false});
 assert.deepEqual(first.readings,[{start:0,end:2,reading:'ほしぞら'}]);
 assert.deepEqual(first.ruby,[['星空','ほしぞら']]);
 assert.ok(first.controls.some(c=>c.at===4&&c.type==='wait'));
 assert.equal(scriptFields(rows[1]).speaker,'unknown');
 assert.ok(rows[1].controls.some(c=>c.at===1&&c.type==='clear'));
 const alternate=records.find(r=>r.text==='旧');
 assert.ok(alternate&&!isBody(alternate)&&alternate.window.id==='別窓'&&alternate.conditional);
 assert.ok(rows[2].controls.some(c=>c.type==='waitWindow'));
});

test('LiveMaker does not spread a decorator across disjoint runs or resolve runtime expression names',t=>{
 const variable=expr(param('____arg',0,'CurrentBox'));
 const {rows}=setup(t,script(styled({split:true}),options(variable)));
 assert.equal(rows[0].text,'星の空\nだ');
 assert.equal(scriptFields(rows[0]).readings,'unknown');
 assert.equal(rows[0].window?.id,undefined);
 const muted=fixture();muted[1760]=1;
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'text-mute-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 fs.writeFileSync(path.join(folder,'muted.lsb'),muted);
 assert.ok(!engine.semanticScenes(folder).some(s=>s.records.some(isBody)));
 fs.writeFileSync(path.join(folder,'broken.lsb'),muted.subarray(0,-1));
 assert.throws(()=>engine.semanticScenes(folder),/LIVEMAKER_/);
});

test('TpWord102 keeps a variable reference within a single displayed message and does not change the original segments',t=>{
 const chr=code=>cat(b(1),string(''),u32(50),b(code,0x82),u32(-1));
 const variable=cat(b(7),u32(-1),u32(50),string(''),string('hero'));
 const body=[b(2,1),chr(0xa0),variable,chr(0xa2),b(3,1)];
 const {rows,before}=setup(t,script(cat(Buffer.from('TpWord102'),u32(0),u32(body.length),...body)));
 assert.deepEqual(before.lines,['あ','い']);
 assert.deepEqual(rows.map(r=>r.text),['あい']);
 assert.deepEqual(rows[0].refs,[{start:1,end:1,ref:'hero'}]);
 assert.equal(rows[0].align,'left');
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const hit=new ScriptLineSync([{name:'sample',records:rows,choices:[]}]).observe('あ小春い');
 assert.equal(scriptFields(hit).refs[0].value,'小春');
});

test('TpWord105 reads a variable and a picture inside a sentence and still delivers the text around them',t=>{
 const variable=cat(b(7),u32(-1),u32(-1),u32(50),u32(-1),string('hero'));
 const picture=cat(b(9),u32(-1),u32(-1),u32(50),string('icon.gal'),b(4),string(''),Buffer.alloc(20));
 const body=[glyph('あ'),variable,glyph('い'),picture,glyph('う'),br(1)];
 const {rows,before}=setup(t,script(cat(Buffer.from('TpWord105'),u32(0),u32(0),u32(0),u32(body.length),...body)));
 assert.deepEqual(before.lines,['あ','いう']);
 assert.deepEqual(rows.map(r=>r.text),['あいう']);
 assert.deepEqual(rows[0].refs,[{start:1,end:1,ref:'hero'}]);
});

test('TextIns keeps leading instructions separate and never turns an overwritten local into a window',t=>{
 const sheet=cat(Buffer.from('TpWord105'),u32(0),u32(0),u32(0),u32(4),br(3),br(2),glyph('春'),br(1));
 const box=expr(param('____0',4,'old'),param('____0',0,'runtime'),param('____arg',0,'____0'));
 const {records,rows}=setup(t,script(sheet,cat(box,expr(param('____arg',3,2)),expr(param('____arg',3,1)),expr(param('____arg',3,0)))));
 assert.deepEqual(records.map(r=>r.kind),['system','system','unknown']);
 assert.deepEqual(records.slice(0,2).map(r=>r.controls[0].type),['clear','wait']);
 assert.equal(rows.length,1);
 const row=scriptFields(rows[0]);
 assert.equal(row.backlog,'unknown');
 assert.equal(row.window,'unknown');
 assert.ok(!row.controls.some(c=>c.type==='waitWindow'));
});
