// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Reader}=require('../services/reader.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {profileFor}=require('../core/profiles/index.cjs');
const models=require('../services/script-model.cjs');
const {bundles,textBundle,catalogBundle}=require('./helpers/naninovel-bundle.cjs');
const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
const {trial}=require('./helpers/naninovel-model.cjs');

const ja=['【監房滞在】\nここで待つこと。','【監視体制】\n看守が巡回する。'];
const zh=['【牢房滞留】\n须在此等候。','【监视体制】\n看守会巡逻。'];
const note=['国に災厄をもたらす不死の存在。','物語では【魔法少女】と呼ばれる。'];
const noteZh=['给国家带来灾难的不死造物。','故事里称之为【魔法少女】。'];
function install(dir){
 const exe=path.join(dir,'manosaba.exe'),root=path.join(dir,'manosaba_Data','StreamingAssets','aa','StandaloneWindows64');
 fs.mkdirSync(root,{recursive:true});
 const [script,locale]=bundles();
 const write=(name,bytes)=>fs.writeFileSync(path.join(root,name),bytes);
 write('naninovel-scripts_assets_trial.bundle',script);
 write('general-localization-zhhans-scripts-trial.bundle',locale);
 write('general-managedtext_assets_all.bundle',textBundle([['CustomUI','Map.Cell: 監房\nMap.Hall: 玄関ホール\nMap.WC: WC\nMap.Unknown: ？？？\nPerson.Unknown: ？？？\nNoZH: 保留']]));
 write('general-localization-zhhans-text_assets_all.bundle',textBundle([['CustomUI',
  "; Japanese <ja> to Chinese <zh-Hans> localization document for 'CustomUI' managed text document\n\nMap.Hall: 玄关大厅\n; a stale comment\nMap.Cell: 牢房\nMap.WC: 洗手间\nPerson.Unknown: 未知人物\nMap.Unknown: 未知区域\nNoZH: "]]));
 write('general-localization-other-text_assets_extra.bundle',Buffer.from('unsupported optional bundle'));
 // Deliberately shuffled locale columns and two versions of the same entry.
 const entry=(id,version,j,c)=>[id,version,[[1,'English'],[2,c],[0,j]]];
 write('general-data_assets_all.bundle',catalogBundle([
  ['RuleData',[entry('1',1,'生活規則','生活规定'),entry('2',1,ja.join('\n').replaceAll('\n','<br>'),zh.join('<br>').replaceAll('\n','<br>'))]],
  ['NoteData',[entry('1',1,'魔女','魔女'),entry('1',2,note.join('<br><br>'),noteZh.join('<br><br>'))]],
  ['ProfileData',[entry('1',1,'囚人番号666番。','囚犯编号666。')]],
  ['ClueData',[entry('1-1',1,'分解されたパーツ','被拆解的零件')]],
  ['MapData',[entry('F1',1,'1階','1F')]]
 ]));
 return exe;
}
function makeReader(hooks){
 const output=[],requests=[];
 const reader=Object.assign(Object.create(Reader.prototype),{
  gal:{hooks},targetLanguage:()=> 'zh',baseOptions:()=>({}),requestOptions:()=>({}),prefs:()=>({scriptTranslation:true}),
  active:()=>true,embedCached(){},emit:(_,e)=>output.push(e),chainTranslate:async text=>{
   requests.push(text);return {text:'机器译文',source:'machine'};
  }
 });
 return {reader,output,requests};
}
test('从同一 Steam 安装按条目、版本及本地化键取得图鉴与剧本官方中文',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-pairs-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=install(dir),hooks=new HookNative({native:dir,hook:dir},()=>{});
 clearInterval(hooks.timer);hooks.trace=()=>{};
 const profile=profileFor({exe,engine:'Unity (Naninovel)',exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 await models.bind(hooks,dir,exe,profile);
 const {reader,output,requests}=makeReader(hooks);
 const cases=[['生活規則','生活规定'],['魔女','魔女'],['分解されたパーツ','被拆解的零件'],['囚人番号666番。','囚犯编号666。'],
  ['1階','1F'],['監房','牢房'],['玄関ホール','玄关大厅']];
 for(const [text] of cases)await reader.artText({source:'engine',role:'menu',id:'title',visible:true,text});
 for(const [source,target] of [[ja,zh],[note,noteZh]]){
  for(const [i,text] of source.entries()){
   await reader.artText({source:'engine',role:'menu',paragraph:true,paragraphEnd:true,entryText:source.join(source===note?'\n\n':'\n'),
    paragraphIndex:i,paragraphCount:source.length,id:'part'+i,visible:true,text});
   assert.equal(output.at(-1).translation,target[i]);
  }
 }
 for(const [text,expected] of cases)assert.equal(output.findLast(m=>m.text===text)?.translation,expected,text);
 await reader.artText({source:'ocr',id:'map',visible:true,text:'監房 玄関ホール',sh:600,rows:[
  {text:'監房',x:12,y:32,w:28,h:14},{text:'玄関ホール',x:110,y:32,w:60,h:14}]});
 assert.deepEqual(output.at(-1).rowTranslations,['牢房','玄关大厅']);
 const tracker=new(require('../core/engine-draw.cjs').UiTracker)();
 for(const [key,expected] of [['Map.Unknown','未知区域'],['Person.Unknown','未知人物']]){
  const [message]=tracker.feed({role:'system',id:'unknown',text:'？？？',box:[20,30,80,50],sw:800,sh:600,localizationKey:'ManagedText#CustomUI/'+key});
  await reader.artText(message);
  assert.equal(output.at(-1).translation,expected);
 }
 const returned={};
 assert.equal(await reader.translate({id:1,text:'【エマを疑え】！'},returned),'怀疑艾玛！');
 assert.equal(returned.source,'official');
 assert.deepEqual(requests,[]);
 await reader.artText({source:'engine',role:'menu',id:'missing',visible:true,text:'保留'});
 assert.equal(output.at(-1).translation,'机器译文');
 assert.deepEqual(requests,['保留']);
 hooks.trackPairs=new Map([['？？？','一条台词的中文']]);
 await reader.artText({source:'engine',role:'menu',id:'unkeyed',visible:true,text:'？？？'});
 assert.equal(output.at(-1).translation,'机器译文');
 assert.deepEqual(requests,['保留','？？？']);
 reader.chainTranslate=async text=>({text,source:'machine'});
 await reader.artText({source:'ocr',id:'mixed',visible:true,text:'魔女\n未登録',sh:600,rows:[
  {text:'魔女',x:20,y:20,w:40,h:15},{text:'未登録',x:20,y:60,w:60,h:15}]});
 assert.deepEqual(output.at(-1).rowTranslations,['魔女','']);
});

test('两行 OCR 菜单未命中官中时，逐行隐藏原样返回及拒绝回复',async()=>{
 const {reader,output}=makeReader({});
 const rows=['ゲームを保存','読み込み'].map((text,i)=>({text,x:20,y:20+i*40,w:80,h:15}));
 const render=()=>reader.artText({source:'ocr',id:'menu',visible:true,text:rows.map(r=>r.text).join('\n'),rows,sh:600});
 for(const response of [source=>source,()=>'抱歉，我无法翻译这段文字']){
  reader.chainTranslate=async source=>({text:response(source),source:'machine'});
  await render();
  assert.deepEqual(output.at(-1).rowTranslations,['','']);
  assert.equal(output.at(-1).translation,'');
 }
});

test('首次打开菜单时等待本地文档，翻页后旧译文不会覆盖新页',async()=>{
 const hooks=new HookNative('.',()=>{});clearInterval(hooks.timer);
 let ready;hooks.semanticPending=true;hooks.semanticBinding={work:new Promise(resolve=>{ready=resolve;})};
 const {reader,output,requests}=makeReader(hooks);
 const message={source:'engine',role:'menu',id:'menu:title',visible:true};
 const first=reader.artText({...message,text:'古い項目'}),second=reader.artText({...message,text:'新しい項目'});
 const map=reader.artText({source:'ocr',id:'map',visible:true,text:'新しい項目',rows:[{text:'新しい項目',x:20,y:20,w:100,h:20}],sh:600});
 hooks.setScriptModel([{name:'UI',records:[{id:'new',index:0,kind:'ui',text:'新しい項目',official:true,langs:{'zh-Hans':'新条目'}}]}]);
 hooks.semanticPending=false;ready();await Promise.all([first,second,map]);
 assert.deepEqual(output.filter(m=>m.translation).map(m=>[m.id,m.translation]),[['menu:title','新条目'],['map','新条目']]);
 assert.deepEqual(requests,[]);
});

test('等待官中时立即隐藏乱码条目，同一位置的旧译文不会重新显示',async()=>{
 let ready;
 const hooks={semanticPending:true,semanticBinding:{work:new Promise(resolve=>{ready=resolve;})},
  officialTranslation:text=>text==='生活規則'?'生活规定':''};
 const {reader,output,requests}=makeReader(hooks);
 const show=text=>reader.artText({source:'engine',role:'menu',id:'menu:title',visible:true,text,
  rows:[{text,x:20,y:30,w:80,h:20}]});
 const noise='\ufffd\ufffd',first=show('生活規則'),next=show(noise);
 const beforeReady=output.slice();
 hooks.semanticPending=false;ready();
 await Promise.all([first,next]);
 assert.deepEqual(beforeReady.map(m=>[m.text,m.visible,m.translation]),[['生活規則',true,''],[noise,false,'']]);
 assert.deepEqual(output,beforeReady,'同一位置上迟到的译文应丢弃');
 assert.deepEqual(requests,[]);
});

test('只有菜单表的安装仍可显示官方菜单，未收录的台词仍交给阅读层',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ui-only-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=install(dir),bundleDir=path.join(dir,'manosaba_Data','StreamingAssets','aa','StandaloneWindows64');
 for(const name of ['naninovel-scripts_assets_trial.bundle','general-localization-zhhans-scripts-trial.bundle'])fs.unlinkSync(path.join(bundleDir,name));
 const hooks=new HookNative({native:dir,hook:dir},()=>{});clearInterval(hooks.timer);
 const {reader,output}=makeReader(hooks);
 hooks.profile=profileFor({exe,engine:'Unity (Naninovel)',exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 await models.bind(hooks,dir,exe,hooks.profile);
 hooks.windowState={bound:true};const visible=[];
 hooks.locateMenu=(slot,text)=>visible.push(reader.artText({source:'engine',role:'menu',id:'menu:'+slot,visible:true,text}));
 require('../core/profiles/engines/naninovel.cjs').receive(hooks,{code:'HMF2@Unity.TextMeshPro:TMPro:TMP_Text:SetText:1:JIT:UNITY',ctx:'379f1f',text:'WC'});
 await Promise.all(visible);
 assert.equal(output.at(-1)?.translation,'洗手间');
 assert.equal(hooks.semanticTranslation('脚本にない会話。',false),true);
});

test('同一安装稍后识别出发行版本时，当次打开图鉴即可读到版本表',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ui-profile-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=install(dir),hooks=new HookNative({native:dir,hook:dir},()=>{});clearInterval(hooks.timer);
 hooks.profileInput={exe};const {reader,output}=makeReader(hooks);reader.root=dir;
 reader.runtime={config:()=>({}),services:()=>({gameEvent:async()=>{}})};
 await models.bind(hooks,dir,exe,profileFor({exe,engine:'Unity (Naninovel)'}));
 const identified=profileFor({exe,engine:'Unity (Naninovel)',exeSha256:'8bccd5415151accc86f2f6e093b45fac29da2a7bfdf06df953e62edf5b17c5be'});
 reader.event({gameProfile:identified});
 await reader.artText({source:'engine',role:'menu',id:'rule',visible:true,text:'生活規則'});
 assert.equal(output.at(-1).translation,'生活规定');
});

test('选项从同一剧本 ID 读取中文，日文相同的官方标题也能显示',async()=>{
 const hooks=new HookNative('.',()=>{});clearInterval(hooks.timer);
 const blocks=new Map([['0101Trial04_Choice002',{dst:['箭没有射中']}],['Common_Return',{dst:['返回']}]]);
 hooks.setScriptModel([playlist(trial(),[{lang:'zh-hans',blocks}])]);
 const {reader,requests}=makeReader(hooks);
 const reply=await reader.choiceTranslations({items:['戻る','矢は刺さらなかった']});
 assert.deepEqual(reply.rows.map(r=>[r.text,r.source]),[['返回','official'],['箭没有射中','official']]);
 assert.deepEqual(requests,[]);
});
