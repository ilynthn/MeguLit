// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'), path=require('node:path');
const {read}=require('./unityfs.cjs');
const {add}=require('./semantic-rows.cjs');

// GKJ1_Font.GetLineNum: extra argument counts in the first game's 32-bit
// script. GK2's other, 16-bit E*** instruction stream is a different format.
const gk1Extra={6:2,0x0c:5,0x0d:0,0x13:5,0x1a:1,0x1c:1,0x1d:1,0x1e:0,
  0x21:2,0x22:2,0x23:2,0x24:2,0x28:1,0x29:1};
function decoder(arity,gk1) {
  return function pages(buf,at,count) {
    if(count>256*1024)return [];
    const words=i=>buf.readUInt32LE(at+i*4);
    const out=[];
    let text='',controls=[];
    function end(page) {
      const body=text.replace(/^\n+|\n+$/g,''), trim=text.match(/^\n*/)[0].length;
      if(body||controls.length){
        for(const c of controls)c.at=Math.min(body.length,Math.max(0,c.at-trim));
        if(page)controls.push({type:'page',at:body.length});
        out.push({text:body,...(controls.length&&{controls})});
      }
      text='';controls=[];
    }
    for(let i=0;i<count;i++){
      const v=words(i);
      if(v===0xffffff){
        if(++i>=count)return [];
        const op=words(i), n=arity[op];
        // The indexer can skip low-value arguments heuristically. Here an
        // unverified width only invalidates this one bounded message.
        if(n==null||i+n>=count)return [];
        if(gk1&&(op===3||op===4))end(true);
        else if(gk1&&op===0x29)controls.push({type:'icon',at:text.length,value:words(i+1)});
        i+=n;
      }else if(v===10)text+='\n';
      else if(v>=0x20&&v<0x110000&&!(v>=0xd800&&v<0xe000)){
        if(!gk1&&v>=0xe000&&v<=0xefff)return [];
        text+=String.fromCodePoint(v);
      }
    }
    end(false);
    return out;
  };
}

module.exports=(engine,bundles,args)=>{
  const {messages,textAssets}=engine._internal;
  const first=decoder({...args,...gk1Extra},true),second=decoder(args,false);
  function assets(file){
    const result=new Map();
    if(!file)return result;
    try{
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.size>256*1024*1024)return result;
      for(const node of read(file,{maxUnpacked:256*1024*1024})){
        if(!/\.(?:resS|resource)$/i.test(node.name))textAssets(node.data,result);
      }
    }catch{result.clear();}
    return result;
  }
  function semanticScenes(dir){
    const scenes=[];
    for(const [prefix,files] of bundles(dir)){
      if(prefix!=='gk1'&&prefix!=='gk2')continue;
      const decode=prefix==='gk1'?first:second;
      const ja=assets(files.jpn), partner=files.sim||files.tra;
      const zh=assets(partner&&path.dirname(partner)===path.dirname(files.jpn)?partner:null);
      const lang=files.sim?'zh-Hans':'zh-Hant';
      for(const [name,buf] of ja){
        const own=messages(buf,decode), other=zh.has(name)?messages(zh.get(name),decode):[];
        const scene={name:prefix+'/'+name,records:[],choices:[]};
        for(const [slot,pages] of own.entries()){
          const localized=other.length===own.length&&other[slot].length===pages.length?other[slot]:null;
          for(const [page,content] of pages.entries()){
            const translation=localized?.[page]?.text;
            const body=!!content.text.trim();
            add(scene,slot+'.'+page,body?'unknown':'system','',{...content,...(body&&{role:'body'}),
              ...(body&&translation&&{langs:{[lang]:translation},official:true})});
          }
        }
        if(scene.records.length)scenes.push(scene);
      }
    }
    return scenes.sort((a,b)=>a.name.localeCompare(b.name));
  }
  return {semanticVersion:'capcom-msg-v1',semanticSources:engine.sources,semanticScenes};
};
