// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {ENGINES}=require('./makers.cjs');
const {add,addGroup}=require('./semantic-rows.cjs');
const kit=require('./kit.cjs');

// Fusion desktop CCN chunks and object data. Format references: CTFAK2.0
// CCN/Chunks and ctfak-cpp docs/FORMAT_NOTES.md sections 5 and 6.
// Keep boundaries: the default makers.cjs text-run index flattens them.
function stream(b,cursor,visit,frame=false){
 while(cursor.at+8<=b.length){
  const p=cursor.at,id=b.readUInt16LE(p),flags=b.readUInt16LE(p+2),size=b.readUInt32LE(p+4);
  cursor.at=p+8+size;
  if(cursor.at>b.length)throw Error('CCN chunk size');
  if(id===0x7f7f)return;
  if(flags>1)continue; // encrypted or unsupported
  visit(id,()=>{
   const raw=b.subarray(p+8,p+8+size);
   if(!flags)return raw;
   const len=raw.readUInt32LE(0),packed=raw.readUInt32LE(4);
   if(len>(64<<20)||packed+8!==raw.length)throw Error('CCN compressed size');
   const data=kit.inflate(raw.subarray(8));
   if(data.length!==len)throw Error('CCN compressed chunk');
   return data;
  });
 }
 if(!frame||cursor.at!==b.length)throw Error('CCN missing terminator');
}

function textValue(b,start,end,unicode){
 let p=start;
 if(unicode){
  while(p+2<=end&&b.readUInt16LE(p))p+=2;
  if(p+2>end)return;
  return b.toString('utf16le',start,p).replace(/\r\n?/g,'\n');
 }
 p=b.subarray(start,end).indexOf(0);
 if(p<0)return;
 const bytes=b.subarray(start,start+p);
 return new TextDecoder(kit.codepage(bytes)).decode(bytes).replace(/\r\n?/g,'\n');
}
const rgb=(b,p)=>'#'+b.toString('hex',p,p+3);
function paragraphs(b,unicode){
 if(b.length<60)return;
 const tag=b.toString('latin1',46,50);
 const modern=tag==='TEXT'||tag==='XTÿÿ';
 if(!modern&&!tag.startsWith('TE'))return;
 const base=b.readInt16LE(modern?36:12);
 if(base<(modern?62:60)||base+16>b.length)return;
 const end=base+b.readUInt32LE(base),w=b.readInt32LE(base+4),h=b.readInt32LE(base+8),count=b.readUInt32LE(base+12);
 const begin=base+16+4*count;
 if(end>b.length||begin>end||count>65535)return;
 const lines=[];
 for(let i=0;i<count;i++){
  const p=base+b.readUInt32LE(base+16+4*i);
  const limit=i+1<count?base+b.readUInt32LE(base+20+4*i):end;
  if(p<begin||p+8>=limit||limit>end)return;
  const text=textValue(b,p+8,limit,unicode);
  if(text==null)return;
  const flags=b.readUInt16LE(p+2);
  lines.push({text,color:rgb(b,p+4),align:flags&1?'center':flags&2?'right':'left'});
 }
 return {w,h,lines};
}
function objects(b,unicode,bank){
 const count=b.readUInt32LE(0),cursor={at:4};
 if(count>65535)throw Error('CCN object count');
 for(let i=0;i<count;i++){
  let id,type,props;
  stream(b,cursor,(tag,read)=>{
   if(tag===0x4444){
    const header=read();
    id=header.readUInt16LE(0);type=header.readUInt16LE(2);
   }else if(tag===0x4446)props=read;
  });
  if((type===3||type===4)&&props&&id<0x8000){
   const resource=paragraphs(props(),unicode);
   if(resource)bank.set(id,bank.has(id)?null:{...resource,type});
  }
 }
}

// Accept only a single literal followed by the expression terminator.
// Resolved runtime expressions can change across frames.
function parameter(b,unicode){
 const code=b.readUInt16LE(2);
 if(code===24&&b.length===8)return {code,color:rgb(b,4)};
 if(code===31&&b.length===6)return {code,index:b.readInt16LE(4)};
 if((code===16&&b.length===26)||((code===9||code===21)&&b.length===30)){
  const value={code};
  if(b.readUInt16LE(4)===0xffff){
   value.x=b.readInt16LE(8);
   value.y=b.readInt16LE(10);
  }
  return value;
 }
 if((code===15||code===22||code===45)&&b.length>=16&&b.readInt16LE(6)===-1&&
     b.readUInt16LE(10)+10===b.length&&b.readInt32LE(b.length-4)===0){
  const num=b.readInt16LE(8);
  if(code===45&&num===3)return {code,text:textValue(b,12,b.length-4,unicode)};
  if(code!==45&&num===0&&b.length===20)return {code,value:b.readInt32LE(12)};
 }
 return {code};
}
function action(b,at,end,condition,unicode){
 const header=condition?16:14,next=at+b.readUInt16LE(at);
 if(next<at+header||next>end)throw Error('CCN action size');
 let p=at+header;
 const args=[];
 for(let i=0;i<b[at+12];i++){
  const z=p+b.readUInt16LE(p);
  if(z<p+4||z>next)throw Error('CCN argument');
  args.push(parameter(b.subarray(p,z),unicode));
  p=z;
 }
 if(p!==next)throw Error('CCN action boundary');
 return {at,next,type:b.readInt16LE(at+2),code:b.readInt16LE(at+4),id:b.readUInt16LE(at+6),
  flags:b.readUInt16LE(at+10),args};
}
function groups(b,build,unicode){
 if(b.toString('latin1',0,4)!=='ER>>')return;
 const list=[];
 let p=46+4*b.readUInt16LE(44); // 20 shorts + qualifier count and pairs
 while(p+4<=b.length){
  const key=b.toString('latin1',p,p+4);
  p+=4;
  if(key==='<<ER')return list;
  if(key==='ERes'||key==='ERop'){p+=4;continue;}
  if(key!=='ERev')return;
  const end=p+4+b.readUInt32LE(p);
  if(end>b.length)return;
  p+=4;
  while(p<end){
   const at=p,next=p-b.readInt16LE(p),nc=b[p+2],na=b[p+3];
   p+=build>=284?16:14;
   if(next<p||next>end)return;
   const conditions=[],actions=[];
   for(let i=0;i<nc+na;i++){
    const record=action(b,p,next,i<nc,unicode);
    (i<nc?conditions:actions).push(record);
    p=record.next;
   }
   if(p!==next)return;
   list.push({at,conditions,actions});
  }
 }
}

// Anaconda mmfparser action and condition tables. A String object may
// contain HUD text, so neither its name nor its contents identify a speaker.
const formats=['bold','italic','underline','strike'];
function fields(item,object,state={}){
 const {text}=item,window={},effects=[];
 for(const k of ['x','y'])if(state[k]!=null)window[k]=state[k];
 for(const k of ['w','h'])if(object?.[k]>0)window[k]=object[k];
 for(const type of formats)if(state[type])effects.push({type,value:'true',start:0,end:text.length});
 const color=state.color??item.color;
 return {text,...(item.align&&{align:item.align}),...(state.size>0&&{size:state.size}),
  ...(color&&{colors:[{start:0,end:text.length,color}]}),...(effects.length&&{effects}),
  ...(Object.keys(window).length&&{window})};
}
function events(b,build,unicode,name,bank){
 const parsed=groups(b,build,unicode);
 if(!parsed)return;
 const model={name,records:[],choices:[]};
 for(const {conditions,actions} of parsed){
  // A frame can repeatedly evaluate the same events. Static styling is
  // scoped to the current action list and a single object handle.
  const state=new Map(),guard=conditions.length?{conditional:true}:{};
  const match=conditions.length===1?conditions[0]:null;
  if(match?.type===4&&match.code===-83&&!match.flags&&match.args.length===1&&
     match.args[0].value>=1&&bank.get(match.id)?.type===4&&match.args[0].value<bank.get(match.id).lines.length){
   guard.condition={at:match.at,code:-83,object:match.id,selection:match.args[0].value};
  }
  for(const {at,type,code,id,args} of actions){
   if((type!==3&&type!==4)||id>=0x8000)continue;
   const object=bank.get(id),a=args[0],n=a?.value;
   if(bank.has(id)&&object?.type!==type)continue;
   if(type===4){
    if(code!==80||!object||args.length!==1||![9,16,21].includes(a.code))continue;
    const [prompt,...answers]=object.lines;
    if(!prompt?.text.trim()||!answers.length||answers.some(item=>!item.text.trim()))continue;
    const row=add(model,at,'system','',{...fields(prompt,null,a),...guard});
    // AnswerMatches receives the 1-based index. Correct/incorrect handlers
    // may also run. This number is not a unique branch destination.
    const choices=answers.map((item,i)=>add(model,at+'.'+i,'choice','',{
     ...fields(item),...guard,selection:i+1
    }));
    addGroup(model,row.index,choices);
    continue;
   }
   if(!state.has(id))state.set(id,{});
   const s=state.get(id);
   if(code===2||code===3){
    s[code===2?'x':'y']=n;
    if(code===2&&args.length===2)s.y=args[1].value;
   }else if(code===1){s.x=a?.x;s.y=a?.y;}
   else if(code===83)s.color=a?.color;
   else if(code===51)s.size=n;
   else if(code>=52&&code<=55)s[formats[code-52]]=!!n;
   else if(code===88&&args.length===1&&a.text?.trim()){
    add(model,at,'unknown','',{...fields(a,object,s),...guard,role:'draw'});
   }else if(object&&(code===81||code===82||code===84)){
    const create=code!==84,param=args[create?1:0];
    if(create&&![9,21].includes(a?.code))continue;
    const index=param?.index??(param?.value-1);
    const item=object.lines[index];
    // A newly selected paragraph has its own font, color and alignment.
    const position=create?a:{x:s.x,y:s.y};
    if(!create)state.set(id,position);
    if(item?.text.trim()){
     add(model,at,'unknown','',{...fields(item,object,position),...guard,role:'draw'});
    }
   }else state.delete(id);
  }
 }
 if(model.records.length)return model;
}

function semanticScenes(dir){
 const list=[];
 for(const file of ENGINES.clickteam.scenes(dir)){
  if(kit.size(file.file)>(256<<20))continue;
  const b=file.read();
  for(const magic of ['PAMU','PAME']){
   const at=b.indexOf(magic,0,'latin1');
   if(at<0||at>(4<<20)||at+16>b.length)continue;
   const unicode=magic==='PAMU',build=b.readUInt32LE(at+12);
   const bank=new Map(),frames=[];
   try{
    stream(b,{at:at+16},(tag,read)=>{
     if(tag===0x2229||tag===0x223f)objects(read(),unicode,bank);
     if(tag===0x3333)frames.push(read);
    });
   }catch{continue;}
   for(let i=0;i<frames.length;i++){
    const scenes=[];
    try{
     stream(frames[i](),{at:0},(tag,read)=>{
      if(tag!==0x333d)return;
      const scene=events(read(),build,unicode,file.name+'/'+i+'/'+scenes.length,bank);
      if(scene)scenes.push(scene);
     },true);
     for(const scene of scenes)list.push(scene);
    }catch{} // invalid frame or compression, no text-run fallback
   }
  }
 }
 return list;
}
module.exports={semanticSources:ENGINES.clickteam.sources,semanticScenes};
