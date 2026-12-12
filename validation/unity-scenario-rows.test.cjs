// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const engine=id=>require('../services/original-engines/'+id+'.cjs');
const {scriptFields,isBody}=require('../core/script-line-sync.cjs');
const assets=engine('unity-assets'),slots=engine('unity-text');

function game(t,files={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'unity-rows-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const [name,data] of Object.entries(files)){
  const file=path.join(dir,'Demo_Data',name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
 }
 return dir;
}
const field=value=>{
 const b=Buffer.from(value),n=Buffer.alloc(4);
 n.writeUInt32LE(b.length);
 return Buffer.concat([n,b,Buffer.alloc((4-b.length%4)%4)]);
};

test('Unity language slots pair a name with one body, keep the second ruby occurrence and ignore save labels',t=>{
 const source=['^savescene,"秘密の話"※秘密','//注釈※注释','【？？？】※【？？？】',
  '「水[rb,水,みず]だ。」[n]※“是水。”','　朝になった。※天亮了。'].join('\r\n');
 const buf=Buffer.concat([field('Scene01'),field(source)]);
 const dir=game(t,{'resources.assets':buf});
 for(const reader of [slots,assets]){
  const [s]=reader.semanticScenes?.(dir)||[];
  assert.deepEqual(s?.records.map(r=>r.kind),['speaker-name','dialogue','unknown']);
  const f=scriptFields(s.records[1]);
  assert.equal(f.text,'「水水だ。」\n');
  assert.equal(f.hiddenName,true);
  assert.deepEqual(f.readings,[{start:2,end:3,reading:'みず'}]);
  assert.deepEqual(f.controls,[{type:'break',at:6}]);
  assert.equal(s.records[1].langs.zh,'“是水。”');
  assert.equal(s.records[2].speaker,undefined);
  assert.ok(isBody(s.records[2]));
 }
 assert.deepEqual(slots.parse(Buffer.from(source)).lines,['【？？？】','「水水だ。」','朝になった。']);
});

test('Unity MesSta blocks keep precise dot, palette, ruby and newline spans without turning sound effects into voice',t=>{
 const source=['#L(準備)','未表示の文。','#MesName(%rbs旅{たび}%rbe@s人)','#MesSta(00001_01,1)',
  '雪%co2雪%coe。','#SoundEffect(鐘)','%dot(%rbs雪(ゆき)%rbe空)だ。','#MesEnd()',
  '#MesName()','#MesSta()','夜が明けた。','#MesEnd()'].join('\n');
 const dir=game(t,{'StreamingAssets/scenario.txt':source});
 const [m]=assets.semanticScenes?.(dir)||[];
 assert.deepEqual(m?.records.map(r=>r.text),['準備','旅 人','雪雪。\n雪空だ。','夜が明けた。']);
 assert.equal(m.records[0].kind,'ui');
 assert.deepEqual(m.records.slice(1).map(r=>r.text),['旅 人','雪雪。\n雪空だ。','夜が明けた。']);
 assert.equal(m.records[2].kind,'dialogue');
 const f=scriptFields(m.records[2]);
 assert.equal(f.voice,'unknown');
 assert.deepEqual(f.readings,[{start:4,end:5,reading:'ゆき'}]);
 assert.deepEqual(f.effects,[{type:'palette',value:'2',start:1,end:2},{type:'dot',value:'true',start:4,end:6}]);
 assert.deepEqual(f.controls,[{at:3,type:'break'}]);
 assert.equal(m.records[3].kind,'narration');
 assert.deepEqual(assets.parse(Buffer.from(source)).lines,['雪雪。\n雪空だ。','夜が明けた。']);
});

test('Unity command JSON separates Say, consecutive Menu options and the next block from resource descriptions',t=>{
 const rows=[{Command:'Block',arg0:'導入'},{Command:'Say',arg0:'',arg1:'夜が明けた。'},
  {Command:'Say',arg0:'01_春子',arg1:'<b>おはよう</b>。'},{Command:'Menu',arg0:'東へ',arg1:'東へ'},{Command:'Menu',arg0:'西へ',arg1:'西へ'},
  {Command:'Block',arg0:'次'},{Command:'PlaySound',arg1:'朝の音'},{Command:'Say',arg0:'',arg1:'風の音。'}];
 const dir=game(t,{'StreamingAssets/story.json':JSON.stringify(rows)});
 const [a,b]=assets.semanticScenes?.(dir)||[];
 assert.deepEqual(a?.records.map(r=>r.text),['夜が明けた。','春子','おはよう。','東へ','西へ']);
 assert.equal(a.records[2].speakerId,'01_春子');
 assert.deepEqual(a.records[2].effects,[{type:'bold',value:'true',start:0,end:4}]);
 assert.equal(a.choices[0].after,2);
 assert.deepEqual(a.choices[0].options.map(o=>[o.text,o.target]),[['東へ',undefined],['西へ',undefined]]);
 assert.deepEqual(b.records.map(r=>r.text),['風の音。']);
 assert.deepEqual(assets.parse(Buffer.from(JSON.stringify(rows))).lines,['夜が明けた。','春子：おはよう。','東へ','西へ','風の音。']);
});

test('Unity semantic scan rejects dictionaries, resource lists, malformed blocks, generic CSV and untyped bytes',t=>{
 for(const files of [{},{
  'StreamingAssets/strings.json':'[{"message":"これは辞書の項目です。"}]',
  'StreamingAssets/config.json':'[{"Command":"PlaySound","arg1":"駅の音"}]',
  'StreamingAssets/menu.csv':'Name,Text\n再開,ゲームを続けます\n終了,ゲームを終了します',
  'StreamingAssets/broken.txt':'#MesSta()\n閉じていないメッセージ',
  'StreamingAssets/notice.txt':'注釈※この文章は読まないでください',
  'sharedassets0.assets':Buffer.concat([field('Asset'),field('これはメニューの表示です。')])
 }]){
  const dir=game(t,files);
  assert.deepEqual(assets.semanticScenes?.(dir),[]);
  assert.deepEqual(slots.semanticScenes?.(dir),[]);
 }
});

test('Unity script-model binding respects opt-in and leaves an empty player or untyped UI unbound',async t=>{
 const scripts=require('../services/script-model.cjs');
 const trace=[],hooks={setScriptModel(model){this.model=model;},trace(s){trace.push(s);}};
 const root=game(t),positive=game(t,{'StreamingAssets/story.txt':'#MesSta()\n朝になりました。\n#MesEnd()'});
 const bind=(dir,source)=>scripts.bind(hooks,root,path.join(dir,'Demo.exe'),{engine:'unity',source});
 await bind(positive,{});
 assert.equal(hooks.semanticBinding.id,null);
 assert.equal(hooks.model,null);
 await bind(positive,{scriptSemantics:true});
 assert.equal(hooks.semanticBinding.id,'unity-assets');
 assert.equal(hooks.model[0].records[0].text,'朝になりました。');
 await bind(game(t),{scriptSemantics:true});
 assert.equal(hooks.model,null);
 await bind(game(t,{'StreamingAssets/labels.json':'["メニュー","再開する"]'}),{scriptSemantics:true});
 assert.equal(hooks.model,null);
 assert.equal(hooks.semanticPending,false);
 assert.ok(!trace.some(s=>s.startsWith('script model: ')),trace.join('\n'));
});

test('Unity semantic MesSta commits only completed message blocks and ignores text after MesEnd',t=>{
 const source=['#MesSta()','この行を読む。','#MesEnd()','素材一覧の説明。','#MesName(春)',
  '#MesSta()','途切れた文。','#MesSta()','次の行を読む。','#MesEnd()','末尾の説明。'].join('\n');
 const dir=game(t,{'StreamingAssets/story.txt':source});
 const [scene]=assets.semanticScenes?.(dir)||[];
 assert.deepEqual(scene?.records.map(r=>r.text),['この行を読む。','春','次の行を読む。']);
 assert.deepEqual(assets.parse(Buffer.from(source)).lines,
  ['この行を読む。','素材一覧の説明。','途切れた文。','次の行を読む。','末尾の説明。']);
});

test('an incomplete Yarn project cannot hide an explicit message block or import a sibling player',async t=>{
 const scripts=require('../services/script-model.cjs');
 const root=game(t),dir=game(t,{'StreamingAssets/old.yarn':'title: Unused\n===',
  'StreamingAssets/main.txt':'#MesSta()\n自分の物語だ。\n#MesEnd()'});
 const other=path.join(dir,'Extra_Data','StreamingAssets');
 fs.mkdirSync(other,{recursive:true});
 fs.writeFileSync(path.join(other,'other.txt'),'#MesSta()\n別の作品だ。\n#MesEnd()');
 const hooks={setScriptModel(model){this.model=model;}};
 await scripts.bind(hooks,root,path.join(dir,'Demo.exe'),{engine:'unity',source:{scriptSemantics:true}});
 assert.deepEqual(hooks.model?.flatMap(m=>m.records.map(r=>r.text)),['自分の物語だ。']);
 await scripts.bind(hooks,root,path.join(dir,'Extra.exe'),{engine:'unity',source:{scriptSemantics:true}});
 assert.deepEqual(hooks.model?.flatMap(m=>m.records.map(r=>r.text)),['別の作品だ。']);
});
