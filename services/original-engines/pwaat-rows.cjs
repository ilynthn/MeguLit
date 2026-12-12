// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// PWAAT .mdt message instructions. The original reader owns the argument
// counts (including 0x69) and page boundaries. Keep raw IDs separate from a
// visible name or RGB colour, neither of which is stored in this stream.
const fs=require('node:fs');
const {add}=require('./semantic-rows.cjs');
const click=new Set([0x02,0x07,0x0a,0x2d]);
const branch=new Map([[0x20,'SetNextNumber'],[0x2a,'ConditionalSetNext'],[0x2c,'SetNextAndClear'],
  [0x35,'ConditionalGoto'],[0x36,'Goto'],[0x78,'Goto'],[0x7a,'GotoIfGameOver']]);

function branches(scene,ops,index,slots,base,operands) {
  for(const {code,args,word} of ops){
    const command=branch.get(code);
    if(!command)continue;
    const position=index+'.op'+word;
    const emit=(suffix,fields)=>add(scene,position+suffix,'system','',{command,role:'branch',...fields});
    const message=id=>slots[id]?.length?{target:id,targetKind:'index'}:{};
    const [a,b,c]=args;
    if(code===0x2a){
      // These are two flag outcomes, not menu labels.
      const condition=String(a);
      emit('.yes',{conditional:true,condition,selection:true,...message(b)});
      emit('.no',{conditional:true,condition,selection:false,...message(c)});
    }else if(code===0x35){
      // Only the local form (bit 7 clear) addresses bytes in this message.
      // Reject unaligned, out-of-range and in-operand destinations.
      const local=!(a&0x80)&&!(b&1)&&b/2<operands.length&&!operands[b/2];
      emit('',{conditional:true,condition:String(a),...(local&&{target:base+b,targetKind:'byte'})});
    }else if(code===0x20||code===0x2c)emit('',message(a));
    else emit('',{target:String(a),targetKind:'label',...(code===0x7a&&{conditional:true})});
  }
}

function pageFields(page,boundaries) {
  const {text,trim,ops}=page, effects=[], controls=[],fields={};
  const styles=new Map();
  let initialSpeakerAt;
  function close(type,end){
    const style=styles.get(type);
    if(style&&style.start<end)effects.push({...style,end});
    styles.delete(type);
  }
  for(const {code,args:[a,b],at:raw} of ops){
    const at=Math.min(text.length,Math.max(0,raw-trim));
    if(code===0x03||code===0x0b){
      const type=code===3?'palette':'speed';
      close(type,at);
      styles.set(type,{type,value:String(a),start:at,...(code===0x0b&&{unit:'framesPerChar'})});
    }else if(code===0x0c)controls.push({type:'pause',at,frames:a});
    else if(code===0x0e){
      if(!at){
        initialSpeakerAt=controls.length;
        fields.speakerId=String(a);
      }else{
        // Only a mid-line change invalidates a whole-line speaker. An
        // instruction at the end is retained without naming the next page.
        if(at<text.length&&fields.speakerId!=null){
          controls.splice(initialSpeakerAt,0,{type:'speaker',at:0,speakerId:fields.speakerId});
          delete fields.speakerId;
        }
        controls.push({type:'speaker',at,speakerId:String(a)});
      }
    }else if(code===0x1c){
      if(!at)fields.window={state:a};
      else controls.push({type:'window',at,state:a});
    }else if(code===0x27)controls.push({type:'quake',at,intensity:a,mode:b});
    else if(code===0x2e)controls.push({type:'clear',at});
    else if(boundaries.has(code)){
      if(click.has(code))controls.push({type:'wait',at});
      controls.push({type:'page',at});
    }
  }
  for(const type of styles.keys())close(type,text.length);
  if(effects.length)fields.effects=effects;
  if(controls.length)fields.controls=controls;
  return fields;
}

module.exports=(reader,decode)=>{
  const {messages,boxes,files,PAGE}=reader._internal;
  function read(file){
    if(!file)return;
    try{
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.size>8*1024*1024)return;
      const bytes=decode(file);
      return {bytes,slots:messages(bytes,true)};
    }catch{return;}
  }
  function interpret(file){
    const ja=read(file.ja);
    if(!ja?.slots.length)return;
    const zh=read(file.zh), lang=/_t\.mdt$/i.test(file.zh)?'zh-Hant':'zh-Hans';
    const scene={name:file.name,records:[],choices:[]},valid=new Set();
    ja.slots.forEach((words,index)=>{
      if(!words?.length)return;
      const pages=[],lines=boxes(words,pages);
      if(!pages.length)return;
      valid.add(index);
      const translations=zh?.slots.length===ja.slots.length&&zh.slots[index]?boxes(zh.slots[index],[]):[];
      const operands=new Uint8Array(words.length);
      for(const page of pages)for(const op of page.ops)operands.fill(1,op.word+1,op.word+1+op.args.length);
      let next=0;
      for(const [part,page] of pages.entries()){
        const position=index+'.'+part, fields=pageFields(page,PAGE);
        if(page.text){
          // A length-based split/join in the default translation index isn't
          // evidence for a one-to-one script translation.
          const translated=lines.length===translations.length&&translations[next++];
          add(scene,position,'unknown','',{text:page.text,lineId:index,role:'body',...fields,
            ...(translated&&{langs:{[lang]:translated},official:true})});
        }else if(fields.controls||fields.window||fields.speakerId){
          add(scene,position,'system','',{command:'MessageControl',...fields});
        }
        branches(scene,page.ops,index,ja.slots,ja.bytes.readUInt32LE(4+index*4),operands);
      }
    });
    // A message referenced by an earlier branch may itself be truncated.
    for(const row of scene.records)if(row.targetKind==='index'&&!valid.has(row.target)){
      delete row.target;delete row.targetKind;
    }
    return scene.records.length?scene:undefined;
  }
  return {semanticVersion:'pwaat-mdt-v1',semanticSources:reader.sources,
    semanticScenes:dir=>files(dir).map(interpret).filter(Boolean)};
};
