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
  rule(/ies$/,'y','-s');
  rule(/ves$/,'f','plural','n');
  rule(/ves$/,'fe','plural','n');
  rule(/(ch|sh|ss|zz|[xos])es$/,'$1','-s');
  rule(/([^s])s$/,'$1','-s');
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
  const forms=dict.forms('en',text);
  if (forms.length) {
    const hit=forms.find(f=>f.pos===(noun?'n':'v'))||forms[0];
    return {...hit,kind:'inflection'};
  }
  for (const candidate of regular(text)) {
    const matches=dict.entries('en',candidate.lemma).filter(e=>e.pos && (!candidate.pos||candidate.pos===e.pos||e.pos==='s'&&candidate.pos==='a'));
    const match=matches.find(e=>e.pos==='v'&&!noun)||matches[0];
    if (match && (!literal.length || !literal.some(e=>e.pos===match.pos))) return {...candidate,pos:match.pos};
  }
  if (verb && literal.some(e=>e.pos==='v')) return {lemma:text,pos:'v'};
  return {lemma:text};
}
function analyze(surface,dict,context) {
  const text=key(surface), resolved=resolve(text,dict,context);
  const word=resolved.lemma;
  const rows=dict.entries('en',word);
  const readings=pronunciations(dict.entries('en',text));
  const baseReadings=pronunciations(rows);
  return {word,reading:readings[0]||'',readings,baseReading:baseReadings[0]||'',
    kind:resolved.kind||'',pos:resolved.pos||rows.find(r=>r.pos)?.pos||'',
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
  for (const word of unique([token.word,key(token.surface)])) {
    const all=dict.entries('en',word);
    const readings=pronunciations(all);
    const rows=all.filter(e=>e.definitions?.length);
    const rank=e=>(e.pos?.[0]===token.pos?0:2)+(e.source===(language==='zh'?'zhwiktionary':'oewn')?0:1);
    rows.sort((a,b)=>rank(a)-rank(b));
    for (const e of rows) {
      const wiki=e.source==='zhwiktionary',english=e.source==='enwiktionary';
      const senses=e.definitions.map(s=>wiki?{gloss:s}:english?s:{...s,zh:dict.equivalents(s.ili)});
      out.push({word:e.word,readings,pos:e.pos,source:e.source,senses,
        sourcePage:wiki||english?'https://'+(wiki?'zh':'en')+'.wiktionary.org/wiki/'+encodeURIComponent(e.word):'https://en-word.net/',
        definitions:senses.map(s=>language==='zh'&&s.zh?.length?s.zh.join('、')+' · '+s.gloss:s.gloss)});
    }
  }
  return out;
}
module.exports={ipa,analyze,entries};
