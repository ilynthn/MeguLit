// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {key}=require('../study-dictionary.cjs');
const sounds={
  AA:'ɑ',AE:'æ',AH:'ʌ',AO:'ɔ',AW:'aʊ',AY:'aɪ',EH:'ɛ',ER:'ɝ',EY:'eɪ',IH:'ɪ',IY:'i',
  OW:'oʊ',OY:'ɔɪ',UH:'ʊ',UW:'u',B:'b',CH:'tʃ',D:'d',DH:'ð',F:'f',G:'ɡ',HH:'h',JH:'dʒ',
  K:'k',L:'l',M:'m',N:'n',NG:'ŋ',P:'p',R:'ɹ',S:'s',SH:'ʃ',T:'t',TH:'θ',V:'v',W:'w',Y:'j',Z:'z',ZH:'ʒ'
};
// ARPAbet marks vowels. Place IPA stress at the preceding legal onset.
function ipa(phones) {
  const parts=phones.trim().split(/\s+/);
  const syllables=parts.filter(p=>/\d$/.test(p)).length;
  const out=[];
  let last=-1;
  for (let i=0;i<parts.length;i++) {
    const sound=parts[i].replace(/\d$/,'');
    const symbol=({AH0:'ə',ER0:'ɚ'})[parts[i]] || sounds[sound];
    if (!symbol) return '';
    out.push(symbol);
    if (!/\d$/.test(parts[i])) continue;
    if (syllables>1 && !parts[i].endsWith('0')) {
      let j=i;
      while (j>last+1) {
        const onset=out.slice(j-1,i).join('');
        if (!/^(?:[bdfɡhklmnpɹstvwzʃθðʒj]|tʃ|dʒ|s?[ptk][ɹwj]|s?[pk]l|s[ptklmnwfj]|[bɡdfvʃθ][ɹj]|[bɡf]l|[tdkɡ][w]|[mnl][j])$/u.test(onset)) break;
        j--;
      }
      out[j]=(parts[i].endsWith('1')?'ˈ':'ˌ')+out[j];
    }
    last=i;
  }
  return out.join('');
}
const unique=values=>[...new Set(values.filter(Boolean))];
// The modal in "can't" cannot inherit WordNet's transitive verb "can".
// These are MeguLit's own grammatical notes, kept separate from dictionary senses.
const modals = {
  can:['能，会，也可用于请求许可','ability or permission','能力・許可'],
  could:['能够，也可表示委婉请求或可能性','past ability, polite request or possibility','過去の能力・依頼・可能性'],
  would:['会，愿意，也可表示假设','hypothesis, willingness or a past habit','仮定・意志・過去の習慣'],
  will:['将会，愿意','prediction or willingness','予測・意志'],
  shall:['将要，也可表示提议','intention or a suggestion','意志・提案'],
  should:['应该，按理会','advice or an expectation','助言・予想'],
  must:['必须，想必','obligation or a strong inference','義務・強い推測'],
  may:['可以，可能','permission or possibility','許可・可能性'],
  might:['也许，可能','tentative possibility','控えめな推量']
};
function pronunciations(rows) {
  const american=unique(rows.filter(r=>r.phones).map(r=>ipa(r.phones)));
  return american.length ? american : unique(rows.flatMap(r=>r.ipa||[]));
}
// Words the sources have no sense for but every film uses.
const spokenForms = {
  gonna:['即 going to，要，打算','going to','going to のくだけた形、〜するつもり'],
  wanna:['即 want to，想要','want to','want to のくだけた形、〜したい'],
  gotta:['即 have got to，得，必须','have got to, must','have got to のくだけた形、〜しなきゃ'],
  gimme:['即 give me，给我','give me','give me のくだけた形、ちょうだい'],
  lemme:['即 let me，让我','let me','let me のくだけた形、〜させて'],
  dunno:['即 don’t know，不知道','do not know','don’t know のくだけた形、知らない'],
  sorta:['即 sort of，有点，算是','sort of, somewhat','sort of のくだけた形、ちょっと'],
  outta:['即 out of，从……出来','out of','out of のくだけた形、〜から'],
  cuz:['即 because，因为','because','because のくだけた形、だって'],
  "'cause":['即 because，因为','because','because のくだけた形、だって'],
  these:['这些','plural of this','this の複数形、これら'],
  those:['那些','plural of that','that の複数形、それら、あれら']
};
const shortForms=new Map([
  ["can't",'can'],["won't",'will'],["shan't",'shall'],["let's",'let'],["ain't",'be']
]);
function contraction(text) {
  if (shortForms.has(text)) return shortForms.get(text);
  const negative=/^(.+)n't$/.exec(text);
  if (negative) return negative[1];
  const aux=/^(i|you|he|she|we|they|it|that|what|where|who|here|there|how|when|why)'(ll|ve|re|m|s|d)$/.exec(text);
  return aux && ({ll:'will',ve:'have',re:'be',m:'be',s:'be',d:'would'})[aux[2]];
}
// Accept regular inflections only if their dictionary headword exists. The
// lexicon's explicit exceptions (went, written, mice, better...) win first.
function regular(text) {
  const rules=[];
  const rule=(re,to,kind,pos)=>{if (re.test(text)) rules.push({lemma:text.replace(re,to),kind,pos});};
  rule(/'s$/,'','possessive','n');
  // An adjective never takes -s: news is not new, politics is not politic.
  rule(/ies$/,'y','-s','nv');
  rule(/ves$/,'f','plural','n');
  rule(/ves$/,'fe','plural','n');
  rule(/(ch|sh|ss|zz|[xos])es$/,'$1','-s','nv');
  rule(/([^s])s$/,'$1','-s','nv');
  rule(/ied$/,'y','-ed','v');
  rule(/ying$/,'ie','-ing','v');
  for (const suffix of ['ing','ed','er','est']) {
    if (!text.endsWith(suffix) || text.length<=suffix.length+1) continue;
    const stem=text.slice(0,-suffix.length),pos=suffix==='ing'||suffix==='ed'?'v':'a';
    const doubled=/([bdgklmnprt])\1$/.test(stem);
    for (const candidate of unique([doubled&&stem.slice(0,-1),stem.replace(/i$/,'y'),stem,stem+'e']))
      rules.push({lemma:candidate,kind:'-'+suffix,pos});
  }
  return rules;
}
const count=(rows,pos)=>rows.filter(e=>e.pos&&pos.includes(e.pos)).reduce((n,e)=>n+(e.definitions?.length||0),0);
// "number" is spelled like numb + er and "evening" like even + ing. The dictionary's own headword wins when the
// pronunciation does not continue the shorter word, or when -er cannot be a comparative of it.
const phones=rows=>rows.filter(r=>r.phones).map(r=>r.phones.replace(/\d/g,''));
const endings=/^(?:G )?(?:ER|[AI]H S T|I[HY] N(?:G)?|(?:[AI]H )?[DTSZ])$/;
function derived(text,candidate,literal,dict) {
  const base=dict.entries('en',candidate.lemma),whole=phones(dict.entries('en',text));
  const starts=phones(base).flatMap(p=>[p,p.replace(/ AH L$/,' L')]);
  if (whole.length && starts.length && !whole.some(w=>starts.some(p=>w.startsWith(p+' ')&&endings.test(w.slice(p.length+1))))) return false;
  if (!/^-e(?:r|st)$/.test(candidate.kind) || !count(literal,'nv')) return true;
  const short=(candidate.lemma.replace(/e$/,'').match(/[aeiouy]+/g)||[]).length<2 || /(?:y|le|ow|er)$/.test(candidate.lemma);
  return short && text!=='stranger' && count(base,'as')>count(literal,'nv');
}
function resolve(text,dict,context={}) {
  const short=contraction(text);
  if (short) {
    const base=dict.forms('en',short)[0]?.lemma||short;
    return {lemma:base,kind:text.endsWith("n't")?'negative':'contraction',pos:'v'};
  }
  const literal=dict.entries('en',text).filter(e=>e.pos);
  const noun=/^(?:an?|the|this|that|my|your|his|her|their|our)$/i.test(context.previous||'');
  if (noun && literal.some(e=>e.pos==='n')) return {lemma:text,pos:'n'};
  const verb=/^(?:to|i|you|he|she|it|we|they|can|could|may|might|must|shall|should|will|would|let|please|do|did|does|don't|didn't|doesn't)$/i.test(context.previous||'');
  if (Object.hasOwn(modals,text)) return {lemma:text,pos:'v'};
  if (/^(?:the|his|this|us|as|yes|its|is|was|has)$/.test(text) && !dict.forms('en',text).length)
    return {lemma:text};
  const forms=dict.forms('en',text).filter(f=>!literal.length||f.pos!=='a'||text!==f.lemma+'er'||derived(text,{lemma:f.lemma,kind:'-er'},literal,dict));
  if (forms.length) {
    const hit=forms.find(f=>f.pos===(noun?'n':'v'))||forms[0];
    return {...hit,kind:'inflection'};
  }
  for (const candidate of regular(text)) {
    const matches=dict.entries('en',candidate.lemma).filter(e=>e.pos && (!candidate.pos||candidate.pos.includes(e.pos)||e.pos==='s'&&candidate.pos==='a'));
    const match=matches.find(e=>e.pos==='v'&&!noun)||matches[0];
    if (match && (!literal.length || !literal.some(e=>e.pos===match.pos) && derived(text,candidate,literal,dict))) return {...candidate,pos:match.pos};
  }
  if (verb && literal.some(e=>e.pos==='v')) return {lemma:text,pos:'v'};
  return {lemma:text};
}
// Without a clue from the sentence, the part of speech with the most senses comes first: "want" is a verb, "minute" a noun.
function usual(rows) {
  const own=rows.filter(r=>r.source==='oewn');
  return ['n','v','a','s','r'].filter(p=>count(own,p)).sort((a,b)=>count(own,b)-count(own,a))[0]||rows.find(r=>r.pos)?.pos||'';
}
function analyze(surface,dict,context) {
  const text=key(surface), resolved=resolve(text,dict,context);
  const word=resolved.lemma;
  const rows=dict.entries('en',word);
  const readings=pronunciations(dict.entries('en',text));
  const baseReadings=pronunciations(rows);
  return {word,reading:readings[0]||'',readings,baseReading:baseReadings[0]||'',
    kind:resolved.kind||'',pos:resolved.pos||usual(rows.filter(r=>r.word===word||r.source!=='oewn')),
    forms:unique(rows.flatMap(r=>r.forms||[]))};
}
function entries(token,dict,language) {
  const out=[];
  if (Object.hasOwn(modals,token.word) && token.pos!=='n') {
    const i=language==='ja'?2:language==='en'?1:0;
    const gloss=modals[token.word][i];
    const note=token.kind==='negative'?['否定形式 · ','negative · ','否定形 · '][i]:'';
    out.push({word:token.word,readings:pronunciations(dict.entries('en',token.word)),pos:'modal',source:'grammar',
      definitions:[note+gloss]});
  }
  const spokenForm=Object.hasOwn(spokenForms,key(token.surface))&&spokenForms[key(token.surface)];
  if (spokenForm) out.push({word:key(token.surface),readings:token.readings||[],pos:/^th/.test(key(token.surface))?'pron':'phrase',source:'grammar',
    definitions:[spokenForm[language==='ja'?2:language==='en'?1:0]]});
  // "building": the verb the form belongs to, then the word's own entry, then the rest of the base word.
  const order=[[],[],[]];
  for (const word of unique([token.word,key(token.surface)])) {
    const all=dict.entries('en',word);
    const readings=pronunciations(all);
    const rows=all.filter(e=>e.definitions?.length);
    // Surnames and names such as Book (the Bible) or Friend (a Quaker) come after the ordinary word, unless the
    // text is capitalised and the name is the bigger entry (China, not china).
    const named=e=>e.pos==='name'||e.word!==key(e.word);
    const names=rows.filter(named),plain=rows.filter(e=>!named(e)),size=list=>list.reduce((n,e)=>n+e.definitions.length,0);
    const nameFirst=token.surface!==key(token.surface)&&size(names)>size(plain);
    const kindOf=e=>({adv:'r',adj:'a'})[e.pos]||(e.pos==='s'?'a':/^(?:n|v|a|r|noun|verb)$/.test(e.pos)?e.pos[0]:'');
    // The Chinese Wiktionary entry reads best but is often a stub: two senses of "run" must not hide the other forty.
    const zhSenses=(source,kind)=>rows.filter(e=>e.source===source&&kindOf(e)===kind&&!named(e)).flatMap(e=>e.definitions).filter(s=>source==='zhwiktionary'||dict.equivalents(s.ili)?.length).length;
    const first=kind=>language==='zh'&&zhSenses('zhwiktionary',kind)*2>=zhSenses('oewn',kind)?'zhwiktionary':'oewn';
    const rank=e=>(named(e)===nameFirst?0:8)+(kindOf(e)===(token.pos==='s'?'a':token.pos)?0:e.pos==='intj'?4:2)+(e.source===first(kindOf(e))?0:1);
    rows.sort((a,b)=>rank(a)-rank(b));
    for (const e of rows) {
      const wiki=e.source==='zhwiktionary',english=e.source==='enwiktionary';
      const senses=e.definitions.map(s=>wiki?{gloss:s}:english?s:{...s,zh:dict.equivalents(s.ili)});
      order[word!==token.word?1:kindOf(e)===(token.pos==='s'?'a':token.pos)?0:2].push({word:e.word,readings,pos:e.pos,source:e.source,senses,
        sourcePage:wiki||english?'https://'+(wiki?'zh':'en')+'.wiktionary.org/wiki/'+encodeURIComponent(e.word):'https://en-word.net/',
        definitions:senses.map(s=>language==='zh'&&s.zh?.length?s.zh.join('、')+' · '+s.gloss:s.gloss)});
    }
  }
  return out.concat(...order);
}
module.exports={ipa,analyze,entries};
