// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). Artemis: the speaker's name plate and the
   choice buttons are text layers of their own; the dialogue stream's write-back never reached them, so with the line hidden
   the game still drew the name and every option. Now the hook hands the engine blanks for the layers a game's diff gives a
   role (draw.layerRoles) and says where each stands; this replay follows what it says through the real HookNative reader,
   the engine-independent row module (core/engine-text-rows.cjs, with the Artemis canvas reader the engine profile registers)
   and the real placement to what the reader is told to draw.

   The lines are the hook's own wire (native/megulithook/ArtemisTags.h; its side is checked by selftest/artemistags.cpp). */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const {seededFor,asSeeded}=require('./helpers/kirikiri-seeded.cjs');
const Profiles=require('../core/profiles/index.cjs'),D=require('../core/profiles/domains.cjs'),ED=require('../core/engine-draw.cjs');

const T='ToMe_ENGINE_TEXT engine=artemis ';
const NAME=T+'ev=text role=name id=900.3 x=152 y=516 size=26 hidden=1 text=ロベルト';
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
/* a game folder whose system.ini says the canvas, as an Artemis game's does */
function game(t,ini='[WINDOWS]\r\nWIDTH = 1280\r\nHEIGHT = 720\r\n'){const dir=tmp('artemis-game-');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));if(ini)fs.writeFileSync(path.join(dir,'system.ini'),ini);return dir;}
async function rig(t,{client=[1280,720],folder=game(t)}={}){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-');t.after(()=>{for(const d of [native,hook,logs])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[];let placement;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'game.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.setProfile(Profiles.profileFor({engine:'artemis'}),{folder});
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const choices=()=>sent.filter(m=>m.type==='placeChoiceBoxes').at(-1)?.items||[];
 return {h,say,drawn,choices,sent};
}
const round=r=>r.map(v=>Math.round(v));

test('Ricordo backlog rows are enabled independently from dialogue names and choices',async t=>{
 const folder=game(t),r=await rig(t,{folder}),profile=Profiles.profileFor({engine:'artemis',exeSha256:'7a33f61c0c102d4c1b934dd0867e5a61199032f29aa32cf8646e89d19c28fd51'});
 r.h.enabled=true;
 const wire=p=>ED.krkrControlText(ED.settings(r.h.layerRoleProfile(p)));
 assert.equal(profile.draw.artemisBacklog,false);
 assert.ok(!wire(profile).includes('=log'));
 const on=Profiles.apply(profile,{draw:{artemisBacklog:true}},'user');
 fs.mkdirSync(path.join(folder,'system'));
 fs.writeFileSync(path.join(folder,'system/adv_gptran.lua'),'POSZ_BACKLOG = 2500\n');
 fs.writeFileSync(path.join(folder,'system/mode_backlog.lua'),`
function Mode_BacklogStart(e)
 root_id=(POSZ_BACKLOG+1)
 id=root_id..".0"
 Mode_BacklogWinProcAll(e,id)
end
function Mode_BacklogWinProcAll(e,root_id)
 for i=1,3 do Mode_BacklogWinProc(e,root_id,i) end
end
function Mode_BacklogWinProc(e,root_id,i)
 local id=root_id.."."..i
 Mode_BacklogWinCreate(e,id,y,i)
end
function Mode_BacklogWinCreate(e,root_id,y,index)
 base_id=root_id..".0"
 id=base_id..".1"
 dest.w,dest.h=_Mode_BacklogWinCreate(e,id,index)
end
function _Mode_BacklogWinCreate(e,root_id,index)
 ${[['.1.1','Speaker','speaker'],['.1.2','Text','text']].map(([suffix,font,field])=>`id=root_id.."${suffix}"
 e:tag{"chgmsg",id=id,layered=1,stack=1}
 e:tag{"rp"}
 Mode_Backlog${font}FontInit(e)
 utility.print_tagged_text(e,{text=${field}})
 e:tag{"/chgmsg"}`).join('\n')}
end`);
 assert.deepEqual(wire(on).split('\r\n').filter(s=>s.startsWith('#layer')),['#layer 2501.0.*.0.1.1.1=log','#layer 2501.0.*.0.1.1.2=log']);
 r.h.enabled=false;assert.ok(!wire(on).includes('=log'));
 r.h.enabled=true;assert.ok(!wire(profile).includes('=log'));
 r.h.profileInput={folder:game(t)};assert.ok(!wire(on).includes('=log'),'a different layout keeps its original');
 await r.say(T+'ev=text role=log id=2501.0.1.0.1.1.2 x=50 y=53 size=26 hidden=1 text=あの日');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text,round(i.rects[0])]),[['b','あの日',[50,53,26,26]]]);
 await r.say(T+'ev=gone id=2501.0.1.0.1.1.2');assert.deepEqual(r.drawn(),[]);
});

test('the diff key: layer roles are data in the engine side\'s grammar, and reach the hook as control-file lines',()=>{
 assert.deepEqual(Profiles.profileFor({}).draw.layerRoles,[],'the kernel: no layer has a role');
 assert.deepEqual(D.clean({draw:{layerRoles:['900.3=name','sel.*.2=choice','**=probe']}}),{value:{draw:{layerRoles:['900.3=name','sel.*.2=choice','**=probe']}},rejected:[]});
 assert.deepEqual(D.clean({draw:{layerRoles:['auto']}}).rejected,[],'"auto": the layers the engine layer reads out of the game');
 for(const bad of [['900.3=line'],['900.3'],['a b=name'],['0123456789012345678901234=name'],['x=name\r\n#cfg roles=1'],'900.3=name',Array(17).fill('a=name')])
  assert.deepEqual(D.clean({draw:{layerRoles:bad}}).rejected,['draw.layerRoles'],JSON.stringify(bad));
 assert.equal(D.layerOf('draw.layerRoles'),'game','the scripts name the layers: the same for every build of the game');
 const base=Profiles.profileFor({}),on=ED.settings({...base,draw:{...base.draw,layerRoles:['900.3=name','sel.*.2=choice','evil=line']}});
 assert.deepEqual(on.layerRoles,['900.3=name','sel.*.2=choice']);
 assert.equal('layerRoles' in ED.settings({...base,draw:{...base.draw,layerRoles:['auto']}}),false,'an unresolved "auto" never reaches the hook');
 const text=ED.krkrControlText(on,new Map());
 assert.match(text,/^#cfg roles=0 embed=0 zh=1\r\n/,'the first line grants nothing else');
 assert.ok(text.includes('\r\n#layer 900.3=name\r\n#layer sel.*.2=choice\r\n'));
 assert.equal('layerRoles' in ED.settings(base),false,'no entries: the settings as before');
 assert.equal(ED.krkrControlText(ED.settings(base),new Map()).includes('#layer'),false);
 const written=[];const d=new ED.EngineDraw({profile:{...base,draw:{...base.draw,layerRoles:['900.3=name']}},transport:{write:(c)=>written.push(c),stop:()=>written.push('stop')}});
 assert.equal(d.active,true,'layer roles alone keep the control file');assert.deepEqual(written[0].layerRoles,['900.3=name']);
});

test('a name the engine was handed blanks for is drawn by the reader on the name plate, at the game\'s scale',async t=>{
 const r=await rig(t,{client:[1920,1080]});
 await r.say(NAME);
 const items=r.drawn();
 assert.equal(items.length,1);assert.equal(items[0].kind,'n');assert.equal(items[0].text,'ロベルト');
 assert.deepEqual(items[0].rects.map(round),[[228,774,39,39],[267,774,39,39],[306,774,39,39],[345,774,39,39]],'one box per character from the layer\'s place, ×1.5');
 assert.deepEqual(r.choices(),[],'a name is no option');
});

test('the window moves to the other speaker: the name follows; a new name takes the old one\'s place',async t=>{
 const r=await rig(t);
 await r.say(NAME,T+'ev=text role=name id=900.3 x=392 y=516 size=26 hidden=1 text=ロベルト');
 assert.deepEqual(round(r.drawn()[0].rects[0]),[392,516,26,26]);
 await r.say(T+'ev=text role=name id=900.3 x=392 y=516 size=26 hidden=1 text=マ',T+'ev=text role=name id=900.3 x=392 y=516 size=26 hidden=1 text=マルコ');
 assert.deepEqual(r.drawn().map(i=>i.text),['マルコ'],'the layer\'s text as it grows, never two names');
});

test('the options of a choice are drawn on their buttons and given to the choice overlay with their boxes',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=choice id=sel.1.2 x=400 y=220 size=24 hidden=1 text=はい、行きます',T+'ev=text role=choice id=sel.2.2 x=400 y=300 size=24 hidden=1 text=No, 行かない');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['o','はい、行きます'],['o','No, 行かない']]);
 assert.deepEqual(r.choices().map(c=>[c.text,c.x0,c.y0,c.x1,c.y1]),[['はい、行きます',400,220,568,244],['No, 行かない',400,300,544,324]],'a half-width character is half as wide');
 await r.say(T+'ev=gone id=sel.1.2',T+'ev=gone id=sel.2.2');
 assert.deepEqual(r.drawn(),[],'the buttons are removed: nothing is left drawn');
 assert.deepEqual(r.choices(),[]);
});

test('what the game draws itself is never drawn a second time',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=name id=900.3 x=152 y=516 size=26 hidden=0 text=ロベルト');
 assert.deepEqual(r.drawn(),[],'hidden=0: the hide is off or a skip is running, the engine got the original');
 await r.say(NAME);assert.equal(r.drawn().length,1);
 await r.say(T+'ev=text role=name id=900.3 x=152 y=516 size=26 hidden=0 text=ロベルト');
 assert.deepEqual(r.drawn(),[],'the player switched the hide off: the reader\'s copy leaves with it');
});

test('the menu switches the window off and on; a removed window and a reset take the name away',async t=>{
 const r=await rig(t);
 await r.say(NAME,T+'ev=show id=900.3 value=0');assert.deepEqual(r.drawn(),[],'under the menu');
 await r.say(T+'ev=show id=900.3 value=1');assert.equal(r.drawn().length,1,'back with the window');
 await r.say(T+'ev=gone id=900.3');assert.deepEqual(r.drawn(),[]);
 await r.say(NAME);assert.equal(r.drawn().length,1);
 require('../core/engine-text-rows.cjs').reset(r.h);assert.deepEqual(r.drawn(),[],'the engine\'s boot script started over, or another game is bound');
});

test('a client of another shape: the canvas is centred between its bars',async t=>{
 const r=await rig(t,{client:[1920,1200]});
 await r.say(NAME);
 assert.deepEqual(round(r.drawn()[0].rects[0]),[228,834,39,39],'60 px of bar above the picture');
});

test('nothing is placed without the game\'s canvas, for a probed layer, or from a line that is not the hook\'s wire',async t=>{
 const blind=await rig(t,{folder:game(t,'')});
 await blind.say(NAME);assert.deepEqual(blind.drawn(),[],'no system.ini: the place cannot be scaled');
 const r=await rig(t);
 await r.say(T+'ev=text role=probe id=900.3 x=152 y=516 size=26 hidden=0 text=ロベルト',T+'ev=text role=line id=900.1 x=1 y=1 size=26 hidden=1 text=あ',T+'ev=text role=name id=900.3 x=152 y=516 size=26 hidden=1 text=a\u0001b',T+'ev=text role=name id=bad id x=1 y=1 size=26 hidden=1 text=あ','ToMe_ARTEMIS_LAYER ev=boot');
 assert.deepEqual(r.drawn(),[]);
 assert.equal(r.sent.filter(m=>m.type==='textPlaceExtra'&&m.items.length).length,0);
});

/* the IET ADV library's own shapes, written for this test (no game file): window numbers, the name printed into the root's
   child 1, one button per option at "%d.%d" with its text layers at "%s.1.%d" */
const IET={
 'adv_gptran.lua':['POSZ_MAIN_WIN\t\t= 900\t','POSZ_NAME_WIN\t\t= 910\t','POSZ_SELECT_WIN\t\t= 950\t',''].join('\n'),
 'adv_talk_name.lua':['function AD_AdvSpeakerApp(e, name, count)','\tlocal root_id = POSZ_NAME_WIN','\tAD_AdvSpeakerApp00(e, root_id, name)','end','',
  'function AD_AdvSpeakerApp00(e, root_id, text)','\tlocal id','\tid = root_id..".1"','\te:tag{ "chgmsg", id = id, layered = 1, stack = 1 }','\te:tag{ "rp" }','end',''].join('\n'),
 'adv_select_win.lua':['function AD_SelectWinMake(e, index, item_index)','\tlocal root_id = POSZ_SELECT_WIN','\tAD_SelectWinMake00(e, root_id, index, item_index)','end','',
  'function AD_SelectWinMake00(e, root_id, index, item_index)','\tlocal base_id = string.format("%d.%d", root_id, index)','\tlocal id','\tfor i = 0, 1 do',
  '\t\tid = string.format("%s.1.%d", base_id, i)','\t\tAD_SelectWinFontFrame00(e, 0, "text", false, id, i == 1)','\tend','end','',
  'function AD_SelectWinFontFrame00(e, no, text, is_sys_text, root_id, selected)','\tlocal id = root_id','\te:tag{ "chgmsg", id = id, layered = 1, stack = 1 }','\te:tag{ "/chgmsg" }','end',''].join('\n'),
};
function ietGame(t,change={}){const dir=game(t);fs.mkdirSync(path.join(dir,'system'));for(const [name,text] of Object.entries({...IET,...change}))if(text!==null)fs.writeFileSync(path.join(dir,'system',name),text);return dir;}

test('"auto": the name and choice layers are read out of the game\'s own scripts, and nothing is guessed',t=>{
 const read=require('../core/artemis-layer-roles.cjs');
 assert.deepEqual(read(ietGame(t)),['910.1=name','950.*.1.*=choice']);
 assert.equal(read(ietGame(t,{'adv_gptran.lua':'POSZ_NAME_WIN = 910\n'})),null,'no select window number');
 assert.equal(read(ietGame(t,{'adv_gptran.lua':'POSZ_NAME_WIN = NAME\nPOSZ_SELECT_WIN = 950\n'})),null,'a window number that is no literal');
 assert.equal(read(ietGame(t,{'adv_select_win.lua':IET['adv_select_win.lua'].replace('"%s.1.%d"','"%s.2.%d"')})),null,'option text layers built another way');
 assert.equal(read(ietGame(t,{'adv_talk_name.lua':IET['adv_talk_name.lua'].replace('root_id..".1"','root_id..".name"')})),null,'the name printed into another layer');
 assert.equal(read(ietGame(t,{'adv_talk_name.lua':null})),null,'a script is missing');
 assert.equal(read(game(t)),null,'another kind of Artemis game');
 assert.equal(typeof require('../core/profiles/index.cjs').loadEngine('artemis').layerRoles,'function','the Artemis engine layer owns the reading');
});

test('Artemis Lua: follow the Windows table, printed labels and history cache independently',async t=>{
 asSeeded(t,'artemis');const dir=game(t),read=require('../core/artemis-layer-roles.cjs');
 function write(name,text){const f=path.join(dir,'system',name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,text);}
 write('init.lua','game.mwid = init.mwid');
 const constants='init={\nmwid="2.70",\n},\nmw={\nselect={ id="135", file="button" },\n},';
 write('table/list_windows.tbl',constants);
 write('msg/message.lua',`function mw_getmsgid(name)
 local nm = "adv_"..name
 return game.mwid..".mw."..nm
end
function message_name(text)
 tag{"chgmsg", id=(mw_getmsgid("name"))}
 textdraw(text)
 tag{"/chgmsg"}
end`);
 write('extend/adv_mw.lua','function getMWID(name)\n local t=csv.mw[name]\n return t and game.mwid.."."..t.id\nend');
 write('msg/ui.lua','function ui_message(id,p)\n e:tag{"chgmsg",id=(id),layered="1"}\n e:tag{"print",data=(tx)}\nend');
 const select=`function select_message()
 local id = getMWID("select")
 local ids = id.."."..(c+1)..".0"
 local idx = ids..".0"
 ui_message((idx..'.2'), { slnm, text=(tn)})
 local ia = idx..'.3'
 ui_message((ia), { "select_active", text=(tn)})
end`;
 write('adv/select.lua',select);
 const history=`function view_backlog()
 local t = bx.cache[no]
 local id = "400.a.lines."..i
 local nm = t.name
 e:tag{"chgmsg",id=(id..".0"),layered=(1)}
 e:tag{"print",data=(nm)}
 e:tag{"chgmsg",id=(id..".1"),layered=(1)}
 textloop(t.text)
end`;
 write('ui/backlog.lua',history);
 const choices=['2.70.135.*.0.0.2=choice','2.70.135.*.0.0.3=choice'];
 assert.deepEqual(read(dir),['2.70.mw.adv_name=name',...choices]);
 assert.deepEqual(read.backlog(dir),['400.a.lines.*.0=log','400.a.lines.*.1=log']);
 const r=await rig(t,{folder:dir});
 r.h.enabled=true;r.h.preferences={hookHide:true,hookHideNames:true};
 const settings=roles=>{r.h.profile=seededFor('artemis',{user:{draw:{layerRoles:roles}}});return ED.settings(r.h.hookDrawProfile()).layerRoles;};
 assert.deepEqual(settings(['auto-choice']),choices);
 assert.equal(settings(['auto']),undefined,'旧组合开关只授权 IET，不沿用刚才缓存的标准 Lua 层');
 assert.deepEqual(settings(['auto-name']),['2.70.mw.adv_name=name']);
 const options=require('../services/engine-options.cjs'),auto=require('../core/auto-profile.cjs');
 const entry={engine:'artemis',executable:path.join(dir,'entry.exe')};
 fs.writeFileSync(entry.executable,'test');
 const key=await auto.exeKey(dir,entry.executable);
 fs.mkdirSync(options.dir(dir),{recursive:true});
 const legacy={layerRoles:['auto'],artemisBacklog:true};
 fs.writeFileSync(path.join(options.dir(dir),key+'.json'),JSON.stringify({schema:1,engine:'artemis',settings:{draw:legacy}}));
 const current=()=>ED.settings(r.h.layerRoleProfile(seededFor('artemis',{user:options.layer(dir,key)}))).layerRoles;
 assert.equal(current(),undefined);
 assert.deepEqual((await options.read(dir,entry)).options.map(x=>x.on),[false,false,false]);
 await options.save(dir,entry,{name:true});
 assert.deepEqual(current(),['2.70.mw.adv_name=name']);
 await options.save(dir,entry,{log:true});
 assert.deepEqual(current(),['2.70.mw.adv_name=name',...read.backlog(dir)]);
 await options.save(dir,entry,{log:false,name:false,choice:true});
 assert.deepEqual(current(),choices);
 write('adv/select.lua',select.replace("idx..'.2'","idx..'.4'"));
 assert.deepEqual(read(dir),['2.70.mw.adv_name=name']);
 write('ui/backlog.lua',history.replace('textloop(t.text)','-- textloop(t.text)'));
 assert.deepEqual(read.backlog(dir),[]);
 write('table/list_windows.tbl',constants.replace('"2.70"','variable'));
 assert.equal(read(dir),null);
});

test('the hook gets name and choice roles only while the reader hides the game\'s text; "auto" is resolved for it',async t=>{
 const r=await rig(t,{folder:ietGame(t)});
 const base=seededFor('artemis');
 r.h.profile={...base,draw:{...base.draw,layerRoles:['auto','2500.*=probe']}};
 const lines=()=>ED.settings(r.h.hookDrawProfile()).layerRoles||[];
 r.h.enabled=true;r.h.preferences={hookHide:true,hookHideNames:true};
 assert.deepEqual(lines(),['910.1=name','950.*.1.*=choice','2500.*=probe'],'名字牌也换成 MeguLit 的字 on: the name layer the scripts give goes out');
 assert.ok(ED.krkrControlText(ED.settings(r.h.hookDrawProfile()),new Map()).endsWith('#layer 910.1=name\r\n#layer 950.*.1.*=choice\r\n#layer 2500.*=probe\r\n#names\r\n'),'and the #names line the hook gates the name layer on');
 r.h.preferences={hookHide:true};
 assert.deepEqual(lines(),['910.1=name','950.*.1.*=choice','2500.*=probe'],'名字牌也换成 MeguLit 的字 off (the default): "auto" still lists the layers the scripts give (the kernel cannot split it) ...');
 assert.equal(ED.krkrControlText(ED.settings(r.h.hookDrawProfile()),new Map()).includes('#names'),false,'... but without the #names line, so the hook leaves the name layer to the game (native/megulithook/selftest/artemistags.cpp: no #names line, the name layer has no role)');
 r.h.preferences={hookHide:false,hookHideNames:true};
 assert.deepEqual(lines(),['2500.*=probe'],'「隐藏游戏原文」 off: the engine draws its names and choices, a probe still reports');
 r.h.preferences={hookHide:true,hookHideNames:true};r.h.enabled=false;
 assert.deepEqual(lines(),['2500.*=probe'],'the reader is away (collapsed, unbound, read profile): the same');
 r.h.enabled=true;
 assert.deepEqual(lines(),['910.1=name','950.*.1.*=choice','2500.*=probe'],'back on');
 const other=await rig(t);other.h.profile={...base,draw:{...base.draw,layerRoles:['auto']}};other.h.enabled=true;other.h.preferences={hookHide:true};
 assert.equal('layerRoles' in ED.settings(other.h.hookDrawProfile()),false,'a game whose scripts give no layers: "auto" is nothing, the game draws as before');
 const plain=await rig(t);plain.h.setProfile(seededFor('artemis'),plain.h.profileInput);plain.h.enabled=true;plain.h.preferences={hookHide:true};
 assert.equal(plain.h.hookDrawProfile(),plain.h.profile,'no role in the diff: the profile goes to the hook untouched');
});
