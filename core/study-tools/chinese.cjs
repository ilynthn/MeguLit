// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const tones={a:'āáǎà',e:'ēéěè',i:'īíǐì',o:'ōóǒò',u:'ūúǔù',ü:'ǖǘǚǜ'};
const han=/^[\p{Script=Han}〇]+$/u;
const unique=values=>[...new Set(values.filter(Boolean))];
function syllable(raw,tone){
  const word=raw.replace(/u:|v/gi,x=>x===x.toUpperCase()?'Ü':'ü');
  const lower=word.toLowerCase(),n=Number(tone);
  if(n<1||n>4)return word;
  let i=lower.indexOf('a');
  if(i<0)i=lower.indexOf('e');
  if(i<0)i=lower.indexOf('ou');
  if(i<0)for(let j=lower.length-1;j>=0;j--)if('aeiouü'.includes(lower[j])){i=j;break;}
  if(i<0)i=lower.search(/[mn]/);
  if(i<0)return word;
  const marked=(tones[lower[i]]?.[n-1]||lower[i]);
  const letter=/[mn]/.test(lower[i])?(lower[i]+['\u0304','\u0301','\u030c','\u0300'][n-1]).normalize('NFC'):marked;
  return word.slice(0,i)+(word[i]===lower[i]?letter:letter.toUpperCase())+word.slice(i+1);
}
const pinyin=value=>String(value||'').replace(/([A-Za-zÜü:]+)([0-5])/g,(_,s,t)=>syllable(s,t));
function split(parts,dict){
  // Keep the segmenter's boundaries when it knows a whole dictionary word.
  // Break an unknown Han span (我想, 都很) using attested subwords only.
  const result=[];
  for(let k=0;k<parts.length;k++){
    const part=parts[k];
    if(!part.isWordLike||!han.test(part.surface)){result.push(part);continue;}
    const text=part.surface;
    if([...text].length===1&&parts[k+1]?.isWordLike&&han.test(parts[k+1].surface)&&
      [...parts[k+1].surface].length===1&&dict.has('zh',text+parts[k+1].surface)){
      const next=parts[++k];result.push({...part,surface:text+next.surface,end:next.end});continue;
    }
    const chars=[...text];
    if(chars.length<2||dict.has('zh',text)||!dict.open('zh')){result.push(part);continue;}
    for(let i=0;i<chars.length;){
      let n=Math.min(8,chars.length-i);
      while(n>1&&!dict.has('zh',chars.slice(i,i+n).join('')))n--;
      result.push({surface:chars.slice(i,i+n).join(''),start:part.start+i,end:part.start+i+n,isWordLike:true});
      i+=n;
    }
  }
  return result;
}
function ordered(dict,surface){
  // Ordinary words precede a surname or an explicitly rare alternate reading.
  const rank=r=>(/^(?:surname\b|variant of |old variant of |archaic |Taiwan pr\.)/i.test(r.definitions[0])?2:0)+
    (/^(?:also pr\.|also written)/i.test(r.definitions[0])?1:0);
  return dict.entries('zh',surface).slice().sort((a,b)=>rank(a)-rank(b));
}
function analyze(surface,dict){
  const rows=ordered(dict,surface),first=rows[0];
  if(!first)return {word:surface};
  const readings=unique(rows.map(r=>pinyin(r.pinyin)));
  return {word:surface,reading:readings[0]||'',baseReading:readings[0]||'',readings,
    simplified:first.word,traditional:first.traditional||first.word};
}
function entries(token,dict){
  return ordered(dict,token.surface).map(r=>({
    word:token.surface,spellings:unique([token.surface,r.word,r.traditional]),
    simplified:r.word,traditional:r.traditional||r.word,readings:[pinyin(r.pinyin)],
    source:'cedict',sourcePage:'https://www.mdbg.net/chinese/dictionary?page=cc-cedict',
    definitions:r.definitions.map(d=>d.replace(/\[([a-zA-ZüÜ:0-5 -]+)\]/g,(_,v)=>'['+pinyin(v)+']'))
  }));
}
module.exports={pinyin,analyze,split,entries};
