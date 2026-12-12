// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const F=require('./helpers/engine-fixtures-bundled.cjs');
const {engines,entries}=require('../services/original-engines/webbundle.cjs');
const scripts=require('../services/script-model.cjs');
const {scriptFields}=require('../core/script-line-sync.cjs');

const story=JSON.stringify({name:'散歩',creator:'Twine',startnode:'1',passages:[
 {name:'橋',pid:'1',tags:['春','喜'],text:'<color=red>風</color><br/><shout>だ！</shout>\n[[川へ->川]]',
  links:[{name:'川へ',link:'川',pid:'2'}],position:{x:120,y:10}},
 {name:'川',pid:'2',tags:['冬','驚'],text:'<size=2>雪</size>だ。\n[[橋に戻る->橋]]',
  links:[{name:'橋に戻る',link:'橋',pid:'1'}]},
 {name:'未使用',pid:'3',text:'未使用の欄。'},
]});
const header='local D=require "defork.defork"\nD.load("/data/story.json")\n';
function game(t,script,resource=story,custom='data/story.json'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'defork-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'game'),exe=path.join(dir,'demo.exe');
 F.writeTree(dir,{'game.project':'[project]\ncustom_resources = '+custom+'\n[display]\nwidth = 1980',
  'main/demo.gui_script':script,'data/story.json':resource,'ui/menu.json':story});
 const id=scripts.backend(exe,'defold');
 return {dir,read:()=>id?scripts.read(root,exe,id):null};
}
test('Defork binds Twison by script load, distinguishes first and repeated entry, and follows one-based option pids',t=>{
 const script=header+[
  'function init(self)',
  ' local settings={}',' settings.width=250',' D.setRichtextSettings(settings)',
  ' self.text=D.getText(D.getStartNodeID())',
  ' self.text=D.createOnePanelText(self.text,D.getOptions(1),"？？？","orange")',
  ' D.showRichtext(self.text)',
  'end',
  'function on_message(self)',
  ' self.text=D.getText()',' local who=D.getTags()[1]',
  ' self.text=D.createOnePanelText(self.text,D.getOptions(),who,"blue")',
  ' D.showRichtext(self.text)',
  'end',
 ].join('\n');
 const {dir,read}=game(t,script);
 const before=entries(dir,true).map(e=>e.name);
 assert.deepEqual(before.sort(),['data/story.json','ui/menu.json']);
 const model=read();
 assert.equal(model?.length,1);
 const [{records,choices}]=model;
 const rows=records.filter(r=>r.kind==='dialogue');
 assert.deepEqual(rows.map(r=>[r.lineId,r.text,r.speaker]),[['start','風\nだ！','？？？'],[2,'雪だ。','冬'],[1,'風\nだ！','春']]);
 assert.equal(scriptFields(rows[0]).hiddenName,true);
 assert.deepEqual(rows[0].window,{id:'RichText',w:250});
 assert.deepEqual(rows[0].colors,[{start:0,end:1,color:'red'}]);
 assert.deepEqual(rows[0].effects,[{start:2,end:4,type:'shout',value:'true'}]);
 assert.deepEqual(rows[1].effects,[{start:0,end:1,type:'scale',value:'2'}]);
 assert.equal(rows[1].size,undefined);
 assert.deepEqual(choices.map(g=>g.options.map(o=>[o.text,o.target,o.targetKind])),[
  [['川へ',2,'index']],[['橋に戻る',1,'index']],[['川へ',2,'index']]]);
 assert.deepEqual(choices.map(g=>g.after),rows.map(r=>r.index));
 assert.deepEqual(engines.defold.sources(dir),[]);
 assert.deepEqual(entries(dir,true).map(e=>e.name).sort(),before);
});
test('Defork rejects unbound stories and invalid pids, and does not infer speaker, formatting or position from passage metadata',t=>{
 for(const raw of [
  '-- '+header+'D.getText()',header.replace('defork.defork','other')+'D.getText()',
  header.replace('"/data/story.json"','resource')+'D.getText()',header+'print("本文")',
  header.replace('D.load','-- D.load')+'D.getText()',
 ])assert.equal(game(t,raw).read(),null);
 const script=header+'D.getText()';
 assert.equal(game(t,script,story,'images').read(),null);
 assert.equal(game(t,script,story.replace('"startnode":"1"','"startnode":"12"')).read(),null);
 assert.equal(game(t,script,story.replace('[[川へ->川]]','')).read(),null);
 const model=game(t,script,story.replace('"pid":"2"','"pid":"70"')).read();
 const row=model?.[0].records[0];
 assert.equal(row?.role,'body');
 const fields=scriptFields(row);
 assert.equal(fields.text,'<color=red>風</color><br/><shout>だ！</shout>');
 assert.deepEqual([fields.speaker,fields.voice,fields.window,fields.effects],['unknown','unknown','unknown','unknown']);
 assert.equal(model[0].choices[0].options[0].target,undefined);
});

test('Defork refreshes edited and added loose resources without widening the ordinary index',t=>{
 const {dir,read}=game(t,header+'local line=D.getText()',story,'data');
 const first=read();
 assert.ok(first?.[0].records.some(r=>r.text.includes('風')));
 const next=story.replace('風','新しい風が吹いた');
 fs.writeFileSync(path.join(dir,'data','story.json'),next);
 assert.ok(read()?.[0].records.some(r=>r.text.includes('新しい風が吹いた')));
 fs.writeFileSync(path.join(dir,'data','other.json'),story.replace('風','春の雲'));
 fs.writeFileSync(path.join(dir,'main','demo.gui_script'),header.replace('story','other')+'local line=D.getText()');
 assert.ok(read()?.[0].records.some(r=>r.text.includes('春の雲')));
 assert.deepEqual(engines.defold.sources(dir),[]);
});
