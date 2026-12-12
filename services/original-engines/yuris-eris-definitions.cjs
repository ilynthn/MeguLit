// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {lines,call,literal,integer,rgb}=require('./yuris-eris-syntax.cjs');

// Only literal declarations in the corresponding ERIS definition routine.
// A second routine of the same name, a branch, or a missing return leaves
// the table unresolved. A commented-out declaration is never a default.
function routine(source,id){
 if(!source)return [];
 const label='#=ES.'+id,body=[];
 let found=false,done=false;
 for(const {text} of lines(source)){
  if(text===label){
   if(found)return [];
   found=true;
  }else if(found&&!done){
   if(text==='RETURN[]')done=true;
   else if(/^#|^(?:IF|ELSE|LOOP|GOTO|GOSUB|RETURN)\[/.test(text))return [];
   else body.push(text);
  }
 }
 return done?body:[];
}
function characters(source,config){
 for(const text of routine(source,'CHARNAME.DEFINE')){
  const {op,args}=call(text)||{};
  if(op==='CHAR.NAME.MARK'){
   const mark=literal(args[0]);
   if(mark?.length===1)config.marks.add(mark);
  }
  if(op!=='CHAR.NAME'||args.length<2)continue;
  const [id,display,image]=args.map(literal);
  if(!id||config.actors.has(id))continue;
  const actor={speakerId:id};
  // The first declaration wins. Scripts document a global (fourth)
  // or local (fifth) slot. When both are set the display is unknown.
  if(args[4]&&args[4]!=='-1'){
   const n=(!args[3]||args[3]==='-1')?integer(args[4]):null;
   if(n!=null)actor.speakerRef='TXSL('+n+')';
  }else if(args[3]&&args[3]!=='-1'){
   const n=integer(args[3]);
   if(n!=null)actor.speakerRef='TXSG('+n+')';
  }else if(display&&!image&&(args[2]==null||image!=null))actor.speaker=display;
  config.actors.set(id,actor);
 }
}
function voices(source){
 const rules=[];
 let prefixes,folder;
 for(const text of routine(source,'VOICE.DEFINE')){
  const {op,args}=call(text)||{};
  if(op==='VO.PATH.STR'){
   prefixes=args.slice(0,4).map(literal).filter(Boolean).map(p=>p.toLowerCase());
   folder=undefined;
  }
  if(op==='VO.PATH.FOLDER')folder=literal(args[0]);
  if(op!=='VO.PATHDEF')continue;
  if(prefixes&&folder!=null&&integer(args[0])!=null)rules.push({prefixes,folder});
  prefixes=folder=undefined;
 }
 // PATHDEF selects a volume group. Multiple people can use the same
 // setting, and a directory is not proof of the speaker's identity.
 return rules;
}
const normalized=name=>name.replace(/\\/g,'/').toLowerCase();
function filesFor(assets,source,root){
 const paths=new Map(),rules=voices(source);
 for(const entry of assets){
  if(!/\.(ogg|wav)$/i.test(entry.name))continue;
  const key=normalized(entry.name).replace(/\.(ogg|wav)$/,'');
  paths.set(key,paths.has(key)?null:entry.name);
 }
 return (voice,channel)=>{
  const id=normalized(voice),rule=rules.find(r=>r.prefixes.some(p=>id.startsWith(p)));
  const key=normalized(root)+normalized(rule?.folder||'')+id.replace(/\.(ogg|wav)$/,'');
  const file=paths.get(key);
  return {voice,channel,...(file&&{file})};
 };
}
function aliases(system,user){
 const controls=new Map([['C','wait'],['R','break'],['P','page']]);
 for(const text of routine(system,'REPLACEMACRO.DEFINE2')){
  const {op,args}=call(text)||{};
  if(op!=='REPMACRO.DEF')continue;
  const key=literal(args[0]),code=/^\$_CHR\(0xEF\)\s*\+\s*\$_CHR\(0x(F0|F2|F3)\)$/i.exec(args[1])?.[1];
  if(!key)continue;
  if(code)controls.set(key,({F0:'break',F2:'page',F3:'wait'})[code.toUpperCase()]);
  else controls.delete(key);
 }
 for(const text of routine(user,'REPLACEMACRO.DEFINE')){
  const {op,args}=call(text)||{};
  if(op==='REPMACRO.DEF')controls.delete(literal(args[0]));
 }
 return controls;
}

function settings(source){
 const values=new Map();
 for(const line of routine(source,'GAMEMAIN.DEFINE')){
  const pair=/^([@$])T\(36,\s*(\d+)\)\s*=\s*(.+)$/.exec(line);
  if(!pair)continue;
  const value=pair[1]==='$'?literal(pair[3]):integer(pair[3]);
  values.set(+pair[2],value);
 }
 return n=>values.get(n);
}
function typography(main,source,config){
 const get=settings(main);
 const [open,split,close]=[25,26,27].map(get);
 if(get(21)===1&&[open,split,close].every(s=>typeof s==='string'&&s.length===1)&&
    new Set([open,split,close]).size===3)config.ruby={open,split,close};
 // The default definition is referenced by name. A different TDDEF,
 // a player's preferences and the read-text palette are separate facts.
 const style={};
 let size,color;
 for(const line of routine(source,'FONT.DEFINE')){
  const {op,args}=call(line)||{};
  if(op==='TD.SIZE')size=args.map(integer);
  if(op==='TD.COLOR')color=args.map(rgb);
  if(op!=='TDDEF')continue;
  if(get(18)&&literal(args[0])===get(18)){
   if(size?.length===2&&size.every(x=>x>0)){
    if(size[0]===size[1])style.size=size[0];
    else [style.sizeX,style.sizeY]=size;
   }
   if(color?.[0]){
    style.color=color[0];
    if(color[1]&&color[1]!==color[0])style.gradientEnd=color[1];
   }
   break;
  }
  size=color=undefined;
 }
 for(const [n,key] of [[12,'bold'],[13,'shadow'],[14,'outline'],[15,'gradient'],[44,'changeReadColor']]){
  if([0,1].includes(get(n)))style[key]=!!get(n);
 }
 if(typeof get(11)==='string'&&get(11))style.font=get(11);
 if(rgb(get(16)))style.readColor=rgb(get(16));
 if(rgb(get(17)))style.readGradientEnd=rgb(get(17));
 if(Object.keys(style).length)config.styleDefaults=style;
}

// Only the textbox layer (TIP.MESW.TX) has text geometry. The outer
// decoration, alternate layer TX2, and glyph padding are separate.
// Follow one direct, unconditional GOSUB. Never choose a run-time arm.
function windowDefinition(source,folder,sizeOf){
 if(!source)return;
 const targets=[];
 let inside=false,called=false,seen=false,complete=false;
 const stack=[];
 let image,x,y;
 for(const {text} of lines(source)){
  if(text.startsWith('#=')){
   if(text==='#=ES.GAMEMAIN.BTDEF')inside='main';
   else if(text==='#=ES.GAMEMAIN2.BTDEF'){
    if(seen)return;
    seen=true;
    inside='sub';
   }else inside=false;
   stack.length=0;
   image=x=y=undefined;
   continue;
  }
  if(!inside)continue;
  if(text==='RETURN[]'){
   if(inside==='sub')complete=stack.length===0;
   inside=false;
   continue;
  }
  if(text.startsWith('IF['))stack.push(text==='IF[1]');
  else if(text.startsWith('ELSE[')){if(!stack.length)return;stack[stack.length-1]=false;}
  else if(text==='IFEND[]'){if(!stack.length)return;stack.pop();}
  if(/^(?:IF|ELSE|IFEND)\[/.test(text)){image=x=y=undefined;continue;}
  const certain=!stack.includes(false);
  if(inside==='main'&&certain&&text==='GOSUB[#=ES.GAMEMAIN2.BTDEF]')called=true;
  const {op,args}=call(text)||{};
  if(op==='BT.CGSYS'){
   image=literal(args[0]);
   x=y=undefined;
  }
  if(op==='BT.XY'){
   [x,y]=args.map(a=>/^-?\d+$/.test(a)&&Number.isSafeInteger(+a)?+a:undefined);
  }
  if(op!=='BT.SET.DX'&&op!=='BT.SET')continue;
  if(args[0]==='TIP.MESW.TX'){
   if(!certain||op!=='BT.SET.DX'||inside!=='sub'||!image||x==null||y==null)return;
   const dimensions=folder&&sizeOf?.(normalized(folder+image));
   targets.push({id:'ES.GAMEMAIN.TIP.MESW.TX',x,y,...dimensions});
  }
  image=x=y=undefined;
 }
 if(called&&complete&&targets.length===1)return targets[0];
}
function folders(source){
 const values=new Map();
 for(const text of routine(source,'FOLDER.DEFINE')){
  const m=/^\$T\(38,\s*(\d+)\)\s*=\s*(.+)$/.exec(text);
  if(m)values.set(+m[1],literal(m[2]));
 }
 return values;
}

function definitions(files,assets,sizeOf){
 const folder=folders(files.get('フォルダ定義'));
 const config={actors:new Map(),marks:new Set(),portraits:new Set(),
  track:filesFor(assets,files.get('キャラ番号・音声定義'),folder.has(13)?folder.get(13)||'':'voice/'),
  controls:aliases(files.get('システム用置換マクロ定義'),files.get('置換マクロ定義'))};
 characters(files.get('キャラ名定義'),config);
 for(const text of routine(files.get('立ち絵マクロ命令定義'),'ST.MACRO.DEFINE')){
  const {op,args}=call(text)||{};
  if(op==='ST.MACRO'&&literal(args[0])&&literal(args[1]))config.portraits.add(literal(args[0]));
 }
 typography(files.get('メイン定義'),files.get('文字定義'),config);
 config.window=windowDefinition(files.get('メイン画面設計'),folder.get(31),sizeOf);
 return config;
}
module.exports={definitions};
