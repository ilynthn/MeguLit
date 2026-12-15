// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto');
const {engineMarkup,japaneseTrack}=require('../core/language-tracks.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {ahead}=require('../services/script-prefetch.cjs');
const ot=require('../services/original-text.cjs');
test('2026-11-16: engine markup with arguments is stripped before text is shown or translated (all engines)',()=>{
 assert.strictEqual(engineMarkup('然后%p-1;%fMS 哥特;——%p;%fuser;杀人%p-1;%fMS 哥特;————%p;%fuser;。'),'然后——杀人————。');
 assert.strictEqual(japaneseTrack('そして%p-1;%fMS ゴシック;──%p;%fuser;殺人。'),'そして──殺人。');
 assert.strictEqual(engineMarkup(String.raw`\C[2]こんにちは\C[0]`),'こんにちは','RPG Maker escapes');
 assert.strictEqual(engineMarkup('<color=#ff0>赤</color><b>太</b>'),'赤太','rich text tags');
 assert.strictEqual(engineMarkup('行く[r]次[font size=30]だ[l]'),'行く次だ','KAG inline tags');
 assert.strictEqual(engineMarkup('[ルビ]と[1]は 50%です;'),'[ルビ]と[1]は 50%です;','text in brackets and percent signs stay');
});

const original='「もう少し歩こうか？」';
const marked='%p-1;%fMS 哥特;<color=#ff0>再</color><space=2>走一会<sprite name="smile"><br/><#001122>好吗？</color>';
const visible='再走一会\n好吗？';
function hook(lookup,fill){
 const sent=[];
 const hooks=Object.assign(Object.create(HookNative.prototype),{
  originalText:{kind:'patch',resolve:lookup,fill},
  scriptAllowed:()=>true,trace(){},emit:m=>sent.push(m)
 });
 return {hooks,sent};
}
const exact=translation=>({status:'exact',indices:[7],translation});

test('the patch event and a later history lookup show the same plain text and real line breaks',()=>{
 const {hooks,sent}=hook(()=>exact(marked));
 assert.equal(hooks.originalTextFor(original),original);
 assert.deepEqual(sent,[{type:'hookPatchTranslation',japanese:original,chinese:visible,machine:false}]);
 const origin={};
 assert.equal(hooks.scriptTranslation(original,origin),visible);
 assert.equal(origin.source,'patch');
});
test('markup in a font name does not cause a translated line to be rejected as Japanese',()=>{
 const {hooks,sent}=hook(()=>exact('<font="ゴシック">再往前走吧</font>'));
 hooks.originalTextFor(original);
 assert.equal(sent[0]?.chinese,'再往前走吧');
 assert.equal(hooks.scriptTranslation(original),'再往前走吧');
});
test('pieced patch lines keep noparse, unknown tags, comparisons and literal angle brackets',()=>{
 const a='もう少し',b='歩こうか？';
 const {hooks,sent}=hook(s=>s===a?exact('走<space=10><noparse><b>一会</b></noparse>'):s===b?exact('<br>1 < 2 与 <xyz>、<3 和 <<下一页>>'):{status:'none'});
 hooks.sentencePieces={piecesOf:()=>[a,b]};
 hooks.originalTextFor(original);
 assert.equal(sent[0]?.chinese,'走<b>一会</b>\n1 < 2 与 <xyz>、<3 和 <<下一页>>');
});
test('a formatting-only match never sends a blank translation or an inline sprite to the reader',()=>{
 const {hooks,sent}=hook(()=>exact('<space=1><sprite name="heart"><br>'));
 hooks.originalTextFor(original);
 assert.deepEqual(sent,[]);
 assert.equal(hooks.scriptTranslation(original),'');
});
test('prefetch translates the same visible line and context, preserving positions and the original cache key',async()=>{
 const observed=[],translated=[],saved=[];
 const row='%p-1;%fMS ゴシック;<b>朝</b><space=15>ですよ<sprite name="sun">。';
 const provider={upcoming:()=>[
  {at:6,text:'<sprite name="star">',context:[]},
  {at:7,text:row,context:['<style="a">昨日</style><br>の話。','<sprite=2>','<noparse><i>特別</i></noparse>'],contextAt:[1,3,4]},
 ],fill:{has:()=>false,set:(key,value)=>saved.push([key,value])}};
 const service={observeSource:(text,at)=>observed.push([text,at]),translate:async text=>{translated.push(text);return '早上了。';}};
 const reader={gal:{hooks:{originalText:provider}},prefs:()=>({provider:'gpt'}),scriptPrefetch:{service,keysAt:Date.now()}};
 assert.equal(await ahead(reader),1);
 assert.deepEqual(observed,[['昨日\nの話。',1],['<i>特別</i>',4],['朝ですよ。',7]]);
 assert.deepEqual(translated,['朝ですよ。']);
 assert.deepEqual(saved,[[row,'早上了。']]);
});
test('prefetch and later replay use the same translation and never cache a sprite as a sentence',async t=>{
 const fill=file(t).open(),sent=[];
 const rows=[{text:'おはよう。',context:[],at:2},{text:'次です。',context:[],at:3}];
 const provider={upcoming:()=>rows,fill};
 const service={translate:async text=>text===rows[0].text?'早<space=2>上好。<noparse><i>字样</i></noparse>':'<sprite name="sun">'};
 const reader={gal:{hooks:{originalText:provider}},prefs:()=>({provider:'gpt'}),scriptPrefetch:{service,keysAt:Date.now()},
  embedCached:(key,value)=>sent.push([key,value])};
 const count=await ahead(reader);
 fill.flush();
 assert.equal(count,1);
 assert.deepEqual(sent,[['おはよう。','早上好。<i>字样</i>']]);
 assert.equal(fill.get(rows[0].text),sent[0][1]);
 assert.equal(fill.has(rows[1].text),false);
});
function file(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'patch-markup-')),id='test',sha='0123456789abcdef';
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const dir=path.join(root,'data','original-text',createHash('sha256').update(id).digest('hex').slice(0,16));
 fs.mkdirSync(dir,{recursive:true});
 const filename=path.join(dir,'fill-'+sha+'.json');
 return {filename,open:()=>ot._fillStore(root,id,sha)};
}
test('an actual legacy fill file is read without lossy re-parsing or rewriting it',t=>{
 const {open,filename}=file(t);
 const json=JSON.stringify({schema:1,lines:{[ot.norm(original)]:marked+'<noparse><b>原样</b></noparse>',[ot.norm('次の話。')]:'<sprite name="face">'}});
 fs.writeFileSync(filename,json);
 const fill=open();
 assert.equal(fill.size(),1);
 const expected=visible+'<b>原样</b>';
 assert.equal(fill.get(original),expected);
 const {hooks,sent}=hook(()=>({...exact(fill.get(original)),machine:true}),fill);
 hooks.originalTextFor(original);
 assert.equal(sent[0]?.chinese,expected);
 assert.equal(hooks.scriptTranslation(original),expected);
 assert.equal(fs.readFileSync(filename,'utf8'),json);
});
test('saving and reopening a new cached translation keeps literal tags',t=>{
 const a=file(t),b=file(t);
 const fill=a.open();
 fill.set(original,'<b>普通</b><noparse><b>字面量</b></noparse>');
 fill.flush();
 fs.copyFileSync(a.filename,b.filename);
 assert.equal(fill.get(original),'普通<b>字面量</b>');
 assert.equal(b.open().get(original),'普通<b>字面量</b>');
});
