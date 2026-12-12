// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// WOLF's special characters are case-sensitive. Prefixes overlap: e.g.
// \c changes the text palette, \cR the ruby palette, \cdb reads a database.
const variable=/^(?:v\d?|s|self|cself|cstr|udb|cdb|sdb|sys|sysS|xy|xyN)$/;
const styles={c:'palette',f:'size','f+':'sizeDelta',fR:'rubySize',cR:'rubyPalette',
 cE:'outlinePalette',cS:'shadowPalette',wE:'outlineWidth',font:'fontIndex','-':'tracking'};
const directives={sp:'speed',space:'lineSpacing',m:'lineSize',mx:'offsetX',my:'offsetY',bx:'nextLineOffsetX',ax:'textX',ay:'textY'};
const controls={'!':'wait','.':'shortPause','^':'noWait','>':'instant','<':'normal'};
const alignment={L:'left',C:'center',R:'right'};

// Resolve the outer operand as a single reference. The contents can include
// another substitution, e.g. \udb[3:\v[4]:\self[1]], not a literal suffix.
function endOfOperand(s,start){
 let depth=1;
 for(let i=start;i<s.length;i++){
  if(s[i]==='['&&++depth>100)return -1;
  if(s[i]===']'&&!--depth)return i;
 }
 return -1;
}

function sound(value){
 const mix=/^<VOL=(\d+)\/FREQ=(\d+)>(.+)$/.exec(value);
 if(!mix||!Number.isSafeInteger(+mix[1])||!Number.isSafeInteger(+mix[2]))return {value};
 return {value:mix[3],volumePercent:+mix[1],frequencyPercent:+mix[2]};
}

function message(source,{fields=false,carry,sys}={}){
 const body=source.replace(/\r/g,'').replace(/[ \t]+\n/g,'\n').trim();
 const tokens=[],active=new Map(),spans=[],cues=[],refs=[],readings=[],ruby=[];
 // Feed the initial state into the same stream as inline codes. In
 // particular, a delay precedes the first expanded variable at offset 0.
 if(fields&&sys){
  if(sys.get(10)>0)tokens.push({type:'pause',at:0,value:String(sys.get(10)),unit:'frames'});
  if(sys.get(9)>0)tokens.push({type:'speed',at:0,value:String(sys.get(9)),unit:'chars/s'});
  if(sys.get(21)>0)tokens.push({at:0,style:'shadowOffset',value:sys.get(21)+'px'});
  if(sys.get(23)>0)tokens.push({at:0,style:'rubySize',value:String(sys.get(23))});
 }
 // In a 102 command the options form one formatted string. Only actual
 // style state carries to the next slot, never waits, offsets or sounds.
 if(carry)for(const [style,value] of carry)tokens.push({at:0,style,value});
 const op=/\\(?:([a-zA-Z]+\d?[+-]?|-)\[|([.!^><|\\EN]|A[+-]|n(?![a-z\[])))|<([LCR])>/g;
 let text='',pos=0;
 for(let m;(m=op.exec(body));){
  text+=body.slice(pos,m.index);pos=op.lastIndex;
  const at=text.length,key=m[1]||m[2];
  if(m[3]){tokens.push({at,style:'align',value:alignment[m[3]]});continue;}
  if(m[2]){
   if(key==='\\')text+='\\';
   else if(key==='n')text+='\n';
   else if(key==='E'||key==='N')tokens.push({at,style:'outline',value:String(key==='E')});
   else if(key==='A+'||key==='A-')tokens.push({at,style:'antiAlias',value:String(key==='A+')});
   else if(controls[key])tokens.push({at,type:controls[key],...(fields&&key==='.'&&{value:'250ms'})});
   continue;
  }
  const end=endOfOperand(body,pos);
  if(end<0){text+=body.slice(m.index);pos=body.length;break;}
  const value=body.slice(pos,end);
  pos=op.lastIndex=end+1;
  if(variable.test(key))tokens.push({at,ref:key+'['+value+']'});
  else if(key==='r'){
   const parts=/^([^,]+),(.+)$/.exec(value);
   if(parts){
    const [,base,reading]=parts;
    text+=base;
    tokens.push({at,base,reading});
   }
  }else if(Object.hasOwn(styles,key)){
   if(fields&&key==='wE'){
    if(!/^[1-5]$/.test(value))continue;
    tokens.push({at,style:'outline',value:'true'});
   }
   tokens.push({at,style:styles[key],value:/^[+-]?\d+$/.test(value)?value:null});
  }else if(Object.hasOwn(directives,key)&&/^[+-]?\d+$/.test(value)){
   const unit=key==='sp'?'chars/s':key==='m'?null:'px';
   tokens.push({at,type:directives[key],value,...(fields&&unit&&{unit})});
  }else if(key==='se')tokens.push({at,type:'sound',...(fields?sound(value):{value})});
  else if(key==='isize'&&/^\d+$/.test(value))tokens.push({at,type:'imageScale',value,unit:'%'});
  else if((key==='img'||key==='imgS')&&value)tokens.push({at,type:'image',value,...(key==='imgS'&&{pixelated:true})});
  else if(/^iS?$/.test(key)&&/^\d+$/.test(value))tokens.push({at,type:'icon',value,...(fields&&key==='iS'&&{pixelated:true})});
 }
 text+=body.slice(pos);
 const left=text.length-text.trimStart().length;
 text=text.trim();
 for(const token of tokens){
  const at=Math.min(text.length,Math.max(0,token.at-left));
  const {style,type}=token;
  let {value}=token;
  if(style){
   if(fields){
    // An absolute font size resets any accumulated increments. Relative
    // changes are stored as deltas when the underlying size is unknown.
    if(style==='sizeDelta'&&value!=null&&active.has(style)){
     const delta=Number(active.get(style).value)+Number(value);
     value=Number.isSafeInteger(delta)?String(delta):null;
    }
    if(style==='size')close('sizeDelta',at);
    if(style==='outline'&&value==='false')close('outlineWidth',at);
   }
   close(style,at);
   if(value!=null){
    const span={type:style,value,start:at,end:text.length};
    active.set(style,span);spans.push(span);
   }
  }else if(token.ref){
   for(let i=cues.length-1;i>=0&&cues[i].at===at;i--)cues[i].beforeRef=true;
   const effects=Array.from(active.values(),({type,value})=>({type,value}));
   refs.push({start:at,end:at,ref:token.ref,...(effects.length&&{effects})});
  }else if(token.base&&text.startsWith(token.base,at)){
   ruby.push([token.base,token.reading]);
   readings.push({start:at,end:at+token.base.length,reading:token.reading});
  }else if(type)cues.push({...token,at});
 }
 function close(style,at){
  if(active.has(style))active.get(style).end=at;
  active.delete(style);
 }
 if(carry){
  carry.clear();
  // A substituted string can contain formatting of its own.
  if(!refs.length)for(const [style,span] of active)carry.set(style,span.value);
 }
 const effects=spans.filter(s=>s.start<s.end),align=effects.find(s=>s.type==='align'&&s.start===0&&s.end===text.length);
 if(align)effects.splice(effects.indexOf(align),1);
 const size=fields&&!effects.some(s=>s.type==='sizeDelta')&&
  effects.find(s=>s.type==='size'&&s.start===0&&s.end===text.length)?.value;
 return {text,...(size>0&&Number.isSafeInteger(+size)&&{size:+size}),...(effects.length&&{effects}),...(align&&{align:align.value}),...(refs.length&&{refs}),
  ...(cues.length&&{controls:cues}),...(readings.length&&{ruby,readings})};
}
module.exports={message};
