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
// CC-CEDICT lists the readings of one character by the alphabet: háng before xíng, zhāo before zhe. On its own a
// character is read the usual way first; the sentence decides through whole words (银行), which are looked up as such.
const usual=new Map((
  '的de5 了le5 着zhe5 得de5 地de5 行xing2 还hai2 都dou1 会hui4 大da4 好hao3 长chang2 只zhi3 没mei2 为wei4 重zhong4 干gan4 乐le4 '+
  '觉jue2 教jiao1 发fa1 数shu4 种zhong3 相xiang1 间jian1 中zhong1 当dang1 倒dao4 调diao4 少shao3 便bian4 空kong1 差cha4 处chu4 '+
  '传chuan2 转zhuan3 分fen1 率lu:4 背bei4 藏cang2 朝chao2 称cheng1 答da2 担dan1 斗dou4 恶e4 缝feng2 冠guan1 喝he1 和he2 划hua4 '+
  '假jia3 降jiang4 角jiao3 结jie2 解jie3 尽jin4 禁jin4 卷juan3 看kan4 落luo4 量liang4 论lun4 难nan2 宁ning2 铺pu1 切qie1 曲qu3 '+
  '散san4 色se4 上shang4 舍she3 省sheng3 盛sheng4 石shi2 似si4 宿su4 提ti2 挑tiao1 吐tu3 校xiao4 血xue4 应ying1 与yu3 载zai4 '+
  '脏zang1 扎zha1 涨zhang3 折zhe2 正zheng4 作zuo4 钉ding1 呢ne5 吗ma5 啊a5 吧ba5 那na4 哪na3 么me5 过guo4 打da3 说shuo1 可ke3 '+
  '见jian4 把ba3 被bei4 给gei3 几ji3 强qiang2 模mo2 薄bao2 系xi4 弹dan4 参can1 将jiang1 奇qi2 其qi2 更geng4 要yao4 供gong1 号hao4 '+
  '兴xing1 听ting1 车che1 单dan1 合he2 露lu4 片pian4 期qi1 亲qin1 识shi2 食shi2 王wang2 鲜xian1 咽yan4 饮yin3 语yu3 占zhan4 子zi3 '+
  '头tou2 里li3 边bian1 别bie2 不bu4 从cong2 横heng2 咳ke2 俩lia3 磨mo2 泡pao4 圈quan1 塞sai1 扫sao3 杉shan1 属shu3 泊bo2 咱zan2 '+
  '炸zha4 粘zhan1 仔zi3 钻zuan4 哦o4 嗯en5 喂wei4 哈ha1 啦la5'
).split(' ').map(x=>[x[0],x.slice(1)]));
function ordered(dict,surface){
  // Ordinary words precede a surname or an explicitly rare alternate reading.
  const common=r=>{const p=[...surface].length===1&&usual.get(r.word);return p&&r.pinyin.replace(/v/g,'u:')===p?-4:0;};
  const rank=r=>common(r)+(/^(?:surname\b|variant of |old variant of |archaic |Taiwan pr\.)/i.test(r.definitions[0])?2:0)+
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
