// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const rows={'う':['わ','い','え','お'],'く':['か','き','け','こ'],'ぐ':['が','ぎ','げ','ご'],'す':['さ','し','せ','そ'],'つ':['た','ち','て','と'],'ぬ':['な','に','ね','の'],'ぶ':['ば','び','べ','ぼ'],'む':['ま','み','め','も'],'る':['ら','り','れ','ろ']};
const kata=s=>String(s||'').replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
/* Spoken contractions SudachiDict keeps as one auxiliary: 食べ｜てる, 飲ん｜じゃう, 言っ｜とく */
const CONTRACTED={'てる':'ている','でる':'でいる','ちゃう':'てしまう','じゃう':'でしまう','ちまう':'てしまう','じまう':'でしまう','とく':'ておく','どく':'でおく','てく':'ていく','でく':'でいく'};
function conjugation(group,language='zh'){
 const tokens=group.parts||[group],first=tokens[0]||group,base=group.derived_from||group.base_form||first.base_form||group.surface,surface=group.surface||'',grammar=first.grammar||[],type=grammar[4]||'',form=grammar[5]||'',forms=[],rules=[];
 const potential=group.derivation==='potential',godan=type.startsWith('五段')||potential,ichidan=/[上下]一段/.test(type)&&!group.derivation,suru=type.includes('サ行変格'),kuru=type.includes('カ行変格'),adjective=first.pos==='形容詞';
 const short=group.derivation==='causative',shortOf=short?rows[[...base].at(-1)]?.[0]:'',shortEnd=short&&(group.base_form===base.slice(0,-1)+shortOf+'す')?shortOf:''; // short: 持たす, conjugated as a verb in す
 const aux=surface===base?[]:tokens.slice(1); // a listed word cut in pieces (あぶらそ｜ば) is not inflected
 const typeOf=t=>t?.grammar?.[4]||'',isType=(t,name)=>typeOf(t)==='助動詞-'+name,passive=t=>isType(t,'レル'),causes=t=>['せる','させる'].includes(t?.base_form);
 const hasPassive=aux.some(passive),causative=short||aux.some(causes);
 const add=(name,rule)=>{if(name&&!forms.includes(name))forms.push(name);if(rule&&!rules.includes(rule))rules.push(rule);};
 /* how the head verb or adjective changes before what follows it, taken from its reading: 言っ is う→っ, 来 (き) is 来る→き */
 const said=kata(first.reading).slice(-1),whole=base.match(/[すず]る?$/)?.[0]||'する';
 function head(ending){const tail=ending?'＋'+ending:'';
  if((ichidan||potential)&&/撥音便/.test(form))return ''; // くんない
  if(ichidan||potential)return '去る'+(ending==='ば'?'＋れば':tail);
  if(godan){const last=[...(short?group.base_form:base)].at(-1);if(/省略/.test(form)||!rows[last]?.includes(said)&&!'っんいう'.includes(said))return '';
   return last+'→'+said+tail+(said==='っ'&&/^(?:行く|往く|いく)$/.test(base)?'（行く的例外音便）':'');}
  if(suru)return whole+'→'+(said==='れ'?whole[0]+'れ':said)+tail;
  if(kuru)return '来る（くる）→'+(causes(aux[0])||passive(aux[0])||isType(aux[0],'ヌ')?'こ':said==='れ'?'くれ':said)+tail; // SudachiDict can read 来させる, 来ねば, 来れる as き
  if(adjective&&first.surface.startsWith(first.base_form.slice(0,-1)))return '去い＋'+first.surface.slice(first.base_form.length-1)+ending;
  return '';}
 /* the next form is made from the word before it, not from the head verb: 言われて is れる→れ＋て */
 const step=(i,ending)=>{if(!i)return head(ending);const from=aux[i-1],word=from.base_form;return (from.surface===word?word:word+'→'+from.surface)+'＋'+ending;};
 const imperative=/命令/.test(form),asked=potential&&imperative; // a potential has no imperative: 帰れ is 帰る told to do it
 if(asked)add('命令形',[...base].at(-1)+'→'+(rows[[...base].at(-1)]?.[2]||''));
 else if(potential)add('可能形',[...base].at(-1)+'→'+(rows[[...base].at(-1)]?.[2]||'')+'＋る');
 if(short&&!hasPassive)add('使役形',shortEnd?[...base].at(-1)+'→'+shortEnd+'＋す':'去る＋さす');
 if(surface!==base){
  if(/意志推量/.test(form))add('意志形',godan&&!potential?head('う').replace('→う＋','→'+(rows[[...(short?group.base_form:base)].at(-1)]?.[3]||'')+'＋'):ichidan||potential?'去る＋よう':suru?whole+'→'+(whole[0]==='ず'?'じよう':'しよう'):kuru?'来る（くる）→こよう':'');
  if(imperative&&!asked)add('命令形',ichidan?'去る'+(first.surface.match(/[ろよ]$/)?'＋'+first.surface.slice(-1):''):suru?whole+'→'+first.surface.match(/[しじせぜ]?[ろよい]?$/)[0]:kuru?'来る（くる）→こい':head(''));
 }
 aux.forEach((t,i)=>{
  const before=aux[i-1],next=aux[i+1],kind=typeOf(t),voiced=/^[だで]/.test(t.surface);
  if(causes(t))add(passive(next)?'使役受身':'使役形',step(i,t.base_form)+(passive(next)?'→去る＋られる':''));
  else if(passive(t)){if(short&&!i)add('使役受身',(shortEnd?[...base].at(-1)+'→'+shortEnd+'＋す':'去る＋さす')+'→さ＋れる');else if(!causes(before))add('れる／られる形',step(i,t.base_form));}
  else if(isType(t,'マス')){const negative=isType(next,'ヌ');add(negative?'礼貌否定形':'礼貌形',step(i,negative?'ません':'ます'));if(/意志推量/.test(t.grammar[5]))add('意志形','ます→ましょう');}
  else if(isType(t,'タイ'))add('愿望形',step(i,'たい'));
  else if(isType(t,'ナイ')||t.base_form==='ない')add('否定形',step(i,t.base_form));
  else if(isType(t,'ヌ')){if(!isType(before,'マス')&&/^(?:未然|連用)/.test((before||first).grammar?.[5]||''))add('否定形',step(i,t.surface==='ね'?'ぬ':t.surface));}
  else if(isType(t,'タ')){
   if(isType(before,'デス')&&isType(aux[i-2],'ヌ')&&isType(aux[i-3],'マス'))add('礼貌过去否定','ません→ませんでした');else if(before?.base_form==='ない')add('过去否定','ない→なかった');else if(isType(before,'マス'))add('过去礼貌','ます→ました');
   else add('た形／过去形',step(i,voiced?'だ':'た'));
   if(/仮定/.test(t.grammar[5]))add('たら形／条件','た形＋ら（条件，不单独断定为过去时）');}
  else if(CONTRACTED[t.base_form]){const full=CONTRACTED[t.base_form];add('て形',step(i,full[0]));add(full.endsWith('いる')?'ている形':'',t.base_form+'＝'+full+'（口语缩约）');}
  else if(t.pos==='助詞'&&['て','で'].includes(t.surface))add('て形',step(i,t.surface));
  else if(t.surface==='ば')add('ば形／假定形',step(i,'ば'));
  else if(['いる','居る'].includes(t.base_form))add('ている形','て形＋いる（进行／结果状态，需结合语境）');
  if(/意志推量/.test(t.grammar?.[5]||'')&&!/^助動詞-(?!レル)/.test(kind)&&!isType(next,'ダ')&&!isType(next,'デス'))add('意志形',t.base_form+'→'+t.surface);
  /* すみませーん and しちゃえば have parts SudachiDict calls imperative; ませ is one only in いらっしゃいませ, 下さいませ */
  if(/命令/.test(t.grammar?.[5]||'')&&!next&&(!isType(t,'マス')||/イ音便/.test((before||first).grammar?.[5]||'')))add('命令形',t.base_form+'→'+t.surface);
 });
 if(!forms.length&&surface!==base&&/連用/.test(form))add('连用形',head(''));
 const wordClass=short?(shortEnd?'五段动词（一类）':'一段动词（二类）'):godan?'五段动词（一类）':ichidan?(type.startsWith('上一段')?'上一段动词（二类）':'下一段动词（二类）'):suru?'サ变动词（三类）':kuru?'カ变动词（三类）':adjective?'い形容词':first.pos==='形状詞'?'な形容词':first.pos||'';
 const ending=tokens.at(-1),linking=/^連用/.test(ending?.grammar?.[5]||'')&&!typeOf(ending).startsWith('助動詞-')||ending?.pos==='助詞'&&['て','で'].includes(ending.surface); // goes on to the next word: 食べて, 早く, not 食べちゃった or 思わず
 const ambiguity=hasPassive&&!causative?'れる／られる可能表示受身、可能、自发或尊敬；仅靠词形不能确定这里是哪一种':'';
 const lookup=group.lookup_from||group.derived_from||'';
 const lookupReading=group.suru_noun?.reading?kata(group.suru_noun.reading):'';
 const normalized=group.normalized||'';
 if(language==='en'){const labels={'意志形':'Volitional','命令形':'Imperative','可能形':'Potential','否定形':'Negative','礼貌形':'Polite','礼貌否定形':'Polite negative','礼貌过去否定':'Polite past negative','过去否定':'Past negative','过去礼貌':'Polite past','たら形／条件':'Conditional (-tara)','た形／过去形':'Past / ta form','て形':'Te form','ている形':'Te-iru form','愿望形':'Desiderative','ば形／假定形':'Conditional (-ba)','れる／られる形':'-reru / -rareru form','使役形':'Causative','使役受身':'Causative passive','连用形':'Continuative'};return {base,lookup,lookupReading,normalized,surface,wordClass:short?(shortEnd?'Godan verb (class 1)':'Ichidan verb (class 2)'):godan?'Godan verb (class 1)':ichidan?'Ichidan verb (class 2)':suru?'Suru verb (class 3)':kuru?'Kuru verb (class 3)':adjective?'I-adjective':first.pos,forms:forms.map(f=>labels[f]||f),linking,rules:rules.map(r=>r.replace(/去る/g,'drop る').replace(/去い/g,'drop い').replace('（口语缩约）',' (spoken contraction)').replace('（行く的例外音便）',' (exceptional stem for 行く)').replace('（进行／结果状态，需结合语境）',' (progressive/resultative; context required)').replace('た形＋ら（条件，不单独断定为过去时）','ta form + ら (condition; not necessarily past tense)')),reading:kata(tokens.map(t=>t.reading||'').join('')),ambiguity:ambiguity?'This form may be passive, potential, spontaneous or honorific; context is required.':'',source:'SudachiDict Full conjugation tags + local inflection rules'};}
 return {base,lookup,lookupReading,normalized,surface,wordClass,forms,linking,rules,reading:kata(tokens.map(t=>t.reading||'').join('')),ambiguity,source:'SudachiDict Full 活用信息＋本地规则'};
}
module.exports={conjugation,rows};
