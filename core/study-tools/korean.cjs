// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// KRDICT provides the lemma, common conjugations and their pronunciations.
// Keep its actual variants ahead of any productive spelling rule.
const initial='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const final=' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const clusters={'ㄳ':'ㄱㅅ','ㄵ':'ㄴㅈ','ㄶ':'ㄴㅎ','ㄺ':'ㄹㄱ','ㄻ':'ㄹㅁ','ㄼ':'ㄹㅂ','ㄽ':'ㄹㅅ','ㄾ':'ㄹㅌ','ㄿ':'ㄹㅍ','ㅀ':'ㄹㅎ','ㅄ':'ㅂㅅ'};
const strong={'ㄱ':'ㄲ','ㄷ':'ㄸ','ㅂ':'ㅃ','ㅅ':'ㅆ','ㅈ':'ㅉ'};
const aspirated={'ㄱ':'ㅋ','ㄷ':'ㅌ','ㅂ':'ㅍ','ㅈ':'ㅊ'};
const nasal={'ㄱ':'ㅇ','ㄷ':'ㄴ','ㅂ':'ㅁ'};
const grade={초급:0,중급:1,고급:2};
const unique=values=>[...new Set(values.filter(Boolean))];
const predicate=pos=>/동사|형용사|서술격/.test(pos);
const nominal=pos=>/명사|수사/.test(pos);
const hangul=text=>/^[가-힣]+$/u.test(text);
function jamo(c){
  const n=c.charCodeAt(0)-0xac00;
  return {head:initial[Math.floor(n/588)],vowel:Math.floor(n/28)%21,tail:final[n%28].trim()};
}
function syllable({head,vowel,tail}){
  return String.fromCharCode(0xac00+initial.indexOf(head)*588+vowel*28+final.indexOf(tail||' '));
}
function removeTail(word,expected){
  if(!word||!hangul(word))return '';
  const s=jamo(word.at(-1));
  return s.tail===expected?word.slice(0,-1)+syllable({...s,tail:''}):'';
}
function coda(tail){
  if(/[ㄱㄲㅋㄳㄺ]/.test(tail))return 'ㄱ';
  if(/[ㄷㅌㅅㅆㅈㅊㅎ]/.test(tail))return 'ㄷ';
  if(/[ㅂㅍㅄㄿ]/.test(tail))return 'ㅂ';
  if(/[ㄴㄵㄶ]/.test(tail))return 'ㄴ';
  if(/[ㄹㄼㄽㄾㅀ]/.test(tail))return 'ㄹ';
  return tail==='ㄻ'?'ㅁ':tail;
}
// Pronunciation spelling for forms not individually indexed by the dictionary.
// Apply liaison before coda neutralization, then nasalization and tensification.
function pronunciation(text){
  if(!hangul(text))return '';
  const parts=Array.from(text,jamo);
  for(let i=0;i<parts.length;i++){
    const a=parts[i],b=parts[i+1];
    if(!a.tail)continue;
    if(!b){a.tail=coda(a.tail);continue;}
    const cluster=clusters[a.tail]||'';
    if(b.head==='ㅇ'&&a.tail!=='ㅇ'){
      let shifted=cluster?cluster[1]:a.tail;
      a.tail=cluster?cluster[0]:'';
      if(shifted==='ㅎ'){shifted=a.tail||'ㅇ';a.tail='';}
      if(b.vowel===20&&/[ㄷㅌ]/.test(shifted))shifted=shifted==='ㄷ'?'ㅈ':'ㅊ';
      if(cluster&&shifted==='ㅅ')shifted='ㅆ';
      b.head=shifted;
      continue;
    }
    if((a.tail==='ㅎ'||cluster.endsWith('ㅎ'))&&(aspirated[b.head]||b.head==='ㅅ')){
      a.tail=cluster[0]||'';
      b.head=aspirated[b.head]||'ㅆ';
      continue;
    }
    if(b.head==='ㅎ'&&aspirated[a.tail]){
      b.head=aspirated[a.tail];a.tail='';continue;
    }
    if(a.tail==='ㄺ'&&b.head==='ㄱ'){a.tail='ㄹ';b.head='ㄲ';continue;}
    a.tail=coda(a.tail);
    if((a.tail==='ㄴ'&&b.head==='ㄹ')||(a.tail==='ㄹ'&&b.head==='ㄴ'))a.tail=b.head='ㄹ';
    if(b.head==='ㄹ'&&/[ㄱㄷㅂㅁㅇ]/.test(a.tail))b.head='ㄴ';
    if(nasal[a.tail]&&/[ㄴㅁ]/.test(b.head))a.tail=nasal[a.tail];
    else if(nasal[a.tail]&&strong[b.head])b.head=strong[b.head];
  }
  return parts.map(syllable).join('');
}
function ranked(rows){
  return rows.slice().sort((a,b)=>(grade[a.grade]??3)-(grade[b.grade]??3)||Number(/^보조/.test(a.pos))-Number(/^보조/.test(b.pos)));
}
function wordRows(dict,word){return ranked(dict.entries('ko',word));}
const copulas=['이었습니다','이었어요','이었어','였습니다','였어요','이었다','였어','입니다','입니까','이에요','예요','이다','이야'];
const particles=['에게서','한테서','으로부터','에서부터','에게','에서','한테','까지','부터','처럼','보다','하고','으로','께서','이랑','이라도','라도','이나','은','는','이','가','을','를','에','의','와','과','도','만','로','랑','께'];
function split(parts,dict){
  return parts.flatMap(part=>{
    const {surface:text,start}=part;
    if(!part.isWordLike||text.length<2||!hangul(text)||dict.has('ko',text))return [part];
    const variants=dict.forms('ko',text);
    // Contractions like 내가 are attested pronoun forms. Keep them as one lookup.
    if(variants.some(v=>v.pos==='대명사'))return [part];
    for(const particle of [...copulas,...particles]){
      if(!text.endsWith(particle))continue;
      const stem=text.slice(0,-particle.length);
      if(!stem)continue;
      if(particle==='하고'&&dict.has('ko',stem+'하다'))continue;
      const plural=stem.endsWith('들')&&stem.length>1&&!dict.has('ko',stem);
      const head=plural?stem.slice(0,-1):stem;
      // A topic-marked pronoun (나는, 너는) can also look like a verb.
      const nouns=wordRows(dict,head).filter(r=>nominal(r.pos));
      if(!nouns.length||variants.length&&!nouns.some(r=>r.pos==='대명사'))continue;
      let offset=start;
      return [head,...(plural?['들']:[]),particle].map((surface,i)=>{
        const span={surface,start:offset,end:offset+surface.length,isWordLike:true,...(i&&{particle:copulas.includes(surface)?'이다':surface})};
        offset=span.end;return span;
      });
    }
    return [part];
  });
}
const endings=['시겠어요','셨습니다','겠습니까','겠습니다','습니까','습니다','었어요','았어요','였어요','겠어요','셨어요',
  '으세요','세요','시다','시고','시죠','십시오','으니까','으면서','으려고','어요','아요','여요','었어','았어',
  '었다','았다','였다','겠다','으니','으면','은데','는데','지만','려고','면서','어도','아도','어서','아서','니까','는지',
  '네요','군요','나요','구나','도록','는다','는','고','지','면','다','어','아','요','죠','니','자','네','라','게','던','든','은','을'];
function candidates(text,dict,particle,next){
  const output=[],seen=new Set();
  function add(word,form,reading,match,score){
    if(!word||seen.has(word))return;
    const rows=wordRows(dict,word).filter(row=>!match||match(row.pos));
    if(!rows.length)return;
    seen.add(word);
    output.push({word,form,reading,rows,score:score+(grade[rows[0].grade]??3)});
  }
  if(particle){
    add(particle,text,'',p=>p==='조사',0);
    return output;
  }
  const direct=wordRows(dict,text);
  for(const hit of dict.forms('ko',text))if(hit.pos==='대명사')add(hit.lemma,text,hit.reading,p=>p==='대명사',-4);
  if(direct.length)add(text,text,'',null,text.endsWith('고')&&/^싶|^있/.test(next||'')?10:0);
  if(text.length===1&&direct.some(r=>r.pos==='조사')&&!direct.some(r=>nominal(r.pos)))return output;
  const indexed=(form,score)=>{
    for(const hit of dict.forms('ko',form))add(hit.lemma,form,hit.reading,predicate,score+(form.endsWith('는')&&hit.pos==='형용사'?1:0));
  };
  indexed(text,0);
  if(text.length===1&&direct.length)return output;
  function contracted(value,score){
    const last=jamo(value.at(-1));
    const full=({6:[20,'어'],9:[8,'아'],10:[11,'어'],14:[13,'어']})[last.vowel];
    if(!full||last.tail)return;
    const uncontracted=value.slice(0,-1)+syllable({...last,vowel:full[0]});
    indexed(uncontracted+full[1],score);
  }
  function stem(value,score){
    if(!value)return;
    indexed(value,score);
    contracted(value,score);
    add(value+'다',value,'',predicate,score+2);
    if(value.endsWith('해'))add(value.slice(0,-1)+'하다',value,'',predicate,score);
    if(value.endsWith('돼'))add(value.slice(0,-1)+'되다',value,'',predicate,score);
    const past=removeTail(value,'ㅆ');
    if(past){
      indexed(past,score);
      contracted(past,score);
      add(past+'다',past,'',predicate,score+2);
      if(past.endsWith('해'))add(past.slice(0,-1)+'하다',past,'',predicate,score);
      if(past.endsWith('돼'))add(past.slice(0,-1)+'되다',past,'',predicate,score);
    }
  }
  for(const ending of endings){
    if(text.length<=ending.length||!text.endsWith(ending))continue;
    const root=text.slice(0,-ending.length);
    stem(root,4);
    if(root.endsWith('시')&&root.length>1)stem(root.slice(0,-1),5);
    if(root.endsWith('으시'))stem(root.slice(0,-2),5);
  }
  if(text.endsWith('니다')||text.endsWith('니까'))stem(removeTail(text.slice(0,-2),'ㅂ'),3);
  if(text.endsWith('다'))stem(removeTail(text.slice(0,-1),'ㄴ'),4);
  for(const tail of ['ㄴ','ㄹ','ㅁ'])stem(removeTail(text,tail),6);
  if(text.endsWith('해')||text.endsWith('돼'))stem(text,3);
  else contracted(text,4);
  // A conjugation explicitly listed for the competing irregular lemma
  // outranks a reconstructed stem, with beginner entries breaking ties.
  return output.sort((a,b)=>a.score-b.score);
}
function analyze(surface,dict,{particle,next}={}){
  const text=surface.normalize('NFC');
  if(!hangul(text)||text.length>60)return {word:surface};
  const hits=candidates(text,dict,particle,next);
  const first=hits[0],word=first?.word||text,lemma=first?.rows[0];
  const baseReading=lemma?.readings?.[0]||pronunciation(word);
  const exact=text===word?baseReading:first?.form===text?first.reading:'';
  const reading=exact||pronunciation(text);
  return {word,reading,baseReading,kind:word===text?'':text+' → '+word,pos:lemma?.pos||'',
    forms:unique(first?.rows.flatMap(r=>r.forms)||[]),alternatives:hits.slice(1,5).map(h=>h.word)};
}
function entries(token,dict,learner){
  const out=[];
  for(const word of [token.word,...(token.alternatives||[])]){
    const rows=wordRows(dict,word);
    if(token.pos)rows.sort((a,b)=>Number(b.pos===token.pos)-Number(a.pos===token.pos));
    for(const r of rows){
      const translated=r.definitions.filter(s=>s[learner]);
      const definitions=unique([...translated,...r.definitions.filter(s=>!s[learner])].map(s=>s[learner]||s.en||s.ko));
      if(!definitions.length)continue;
      out.push({word,readings:r.readings?.length?r.readings:[pronunciation(word)],pos:r.pos,
        source:'krdict',sourcePage:'https://krdict.korean.go.kr/kor/dicSearch/SearchView?ParaWordNo='+r.id,
        definitions,senses:r.definitions,grade:r.grade,forms:r.forms});
    }
  }
  return out;
}
module.exports={split,analyze,entries,pronunciation};
