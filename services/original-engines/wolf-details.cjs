// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// Offline only. The index tolerates incomplete maps, but associating a prior
// assignment with a display requires a complete, length-delimited event page.
// TitleMap.mps (3.739) writes [9000004,150,0,0], comments, displays the menu,
// then resets Sys4 to -1. An expression, a call or another arm is a barrier.
const legacyHeader=Buffer.from('00000000000000000000574f4c464d00','hex');
function mapCommands({buf,unicode,common}){
 if(common||buf.length<25)return;
 if(!unicode&&(!buf.subarray(0,legacyHeader.length).equals(legacyHeader)||buf.readInt32LE(16)!==0))return;
 const invalid=Symbol(),rows=[];
 let p=unicode?0:25;
 function check(ok){if(!ok)throw invalid;}
 function skip(n){p+=n;check(p<=buf.length);}
 function byte(){check(p<buf.length);return buf[p++];}
 function int(){skip(4);return buf.readInt32LE(p-4);}
 function count(min){const n=int();check(n>=0&&n<=(buf.length-p)/min);return n;}
 function string(){
  const n=int(),start=p;
  check(n>0);skip(n-1);check(byte()===0);
  return buf.subarray(start,p-1);
 }
 function route(){
  for(let n=count(4);n--;){
   skip(1);skip(byte()*4);check(byte()===1&&byte()===0);
  }
 }
 function page(event){
  check(byte()===0x79);skip(4);string();
  skip(4+37+4+2); // graphic, conditions, movement, flags
  route();
  const open=[];
  let sys=new Map(),level;
  for(let n=count(8);n--;){
   const pos=p,argc=byte()-1,code=int(),args=p;
   check(argc>=0);skip(argc*4);
   const depth=byte(),strings=byte();
   const texts=(code===101||code===102)&&strings?[]:null;
   for(let i=0;i<strings;i++){
    const bytes=string();
    if(texts)texts.push(bytes);
   }
   const end=byte();
   if(code===201){check(end===1);skip(6);route();}
   else check(end===0);
   if(unicode)check(byte()===0);
   // 3.739: the 401 arms are contiguous, numbered from 2, with an
   // optional separate 421 cancel arm before the matching 499. A child
   // can have its own menu. Publish targets only after a complete close.
   if(open.length>depth+1)open.length=depth+1;
   const branch=open[depth];
   if(branch){
    const {row,arms}=branch,done=arms.length===row.strings.length;
    if(code===401&&!done&&argc===1&&!strings&&buf.readInt32LE(args)===arms.length+2){
     arms.push(pos);
    }else if(code===421&&done&&argc===1&&!strings&&buf.readInt32LE(args)===0&&branch.cancel==null){
     branch.cancel=pos;
    }else{
     if(code===499&&done&&!argc&&!strings){
      row.targets=arms;
      if(branch.cancel!=null)row.cancel=branch.cancel;
     }
     open[depth]=null;
    }
   }
   if(depth!==level){sys.clear();level=depth;}
   if(code===103&&!argc&&strings===1)continue;
   if(code===121&&argc===4&&!strings){
    const key=buf.readInt32LE(args)-9000000,value=buf.readInt32LE(args+4);
    // Sys23 has several version-dependent behaviours. Only the
    // confirmed 3.739 layout supplies the current per-message ruby size.
    if((key>=0&&key<=10||key===21||unicode&&key===23)&&Math.abs(value)<1000000&&
       buf.readInt32LE(args+8)===0&&buf.readInt32LE(args+12)===0){
     if(value===-1)sys.delete(key);
     else sys.set(key,value);
     continue;
    }
   }
   if(texts){
    const row={pos,code,event,strings:texts,targets:[]};
    const menu=code===102&&argc===1&&strings<=10;
    if(sys.size&&(menu||code===101&&!argc&&strings===1)){
     row.sys=sys;
     sys=new Map();
    }
    if(unicode&&menu)open[depth]={row,arms:[]};
    rows.push(row);
   }
   sys.clear();
  }
  const version=int();skip(version>3?4:3);
  check(byte()===0x7a);
 }
 try{
  string();skip(4); // map name and tileset
  const width=int(),height=int(),events=count(30);
  check(width>0&&height>0);
  // 3.739 SampleData includes two additional words ahead of the tiles.
  if(unicode)check(int()===3&&int()===3);
  skip(width*height*12);
  for(let i=0;i<events;i++){
   check(byte()===0x6f&&int()===12345);
   const event=int();string();skip(8);
   const pages=count(70);check(int()===0);
   for(let j=0;j<pages;j++)page(event);
   check(byte()===0x70);
  }
  check(byte()===0x66&&p===buf.length);
  return rows;
 }catch(error){if(error!==invalid)throw error;}
}

function applySettings(fields,sys,menu){
 const x=sys.get(menu?3:1),y=sys.get(menu?4:2);
 if(x!=null||y!=null)fields.window={type:'custom',anchor:menu?'top-center':'top-left',
  ...(x!=null&&{x}),...(y!=null&&{y})};
 if(menu)return;
 if(sys.get(0)>=0)fields.face=sys.get(0);
 if(sys.get(8)>0)fields.size??=sys.get(8);
}
module.exports={mapCommands,applySettings};
