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
const count=(rows,pos)=>rows.filter(e=>e.source!=='common'&&e.pos&&pos.includes(e.pos)).reduce((n,e)=>n+(e.definitions?.length||0),0);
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
// MeguLit's own list of the commonest words (source "common", tools/study-common-en.jsonl) also says which parts of
// speech a word really has in use, so the sentence is only read for a choice between those.
const common=rows=>rows.filter(r=>r.source==='common');
const determiner=/^(?:an?|the|this|that|my|your|his|her|its|their|our)$/i;
const be=/^(?:am|is|are|was|were|be|been|(?:i'm|(?:you|we|they)'re|(?:he|she|it|that|there|what|who)'s)|(?:is|are|was|were|ai)n't)$/i;
const subject=/^(?:to|i|you|he|she|it|we|they|can|could|may|might|must|shall|should|will|would|let|please|do|did|does|never|always|gonna|wanna|gotta|(?:do|did|does|ca|wo|could|would|should)n't|(?:i|you|he|she|it|we|they)'(?:ll|d))$/i;
const object=/^(?:me|him|them|us|you|it)$/i;
function chosen(own,dict,{previous='',next=''}) {
  const has=pos=>own.some(e=>e.pos===pos),before=previous.replace(/’/g,"'"),after=next.replace(/’/g,"'");
  if (determiner.test(before)) {
    if (has('a') && after && common(dict.entries('en',after))[0]?.pos==='n') return 'a';
    return has('n')?'n':has('a')?'a':'';
  }
  if (has('r') && after && common(dict.entries('en',after))[0]?.pos==='a') return 'r';
  if (be.test(before)) return own.find(e=>e.pos!=='v')?.pos||'';
  // "Like a dog", "looks like a dog": a comparison, not liking one.
  if (has('prep') && has('v') && (/^(?:(?:look|sound|feel|smell|act|taste)(?:s|ed)?|felt|smelt|something|someone|just|exactly)$/i.test(before) || !before&&determiner.test(after))) return 'prep';
  return has('v') && (subject.test(before)||object.test(after)) ? 'v' : '';
}
function resolve(text,dict,context={}) {
  const short=contraction(text);
  if (short && common(dict.entries('en',text)).length) return {lemma:text,also:short};
  if (short) {
    const base=dict.forms('en',short)[0]?.lemma||short;
    return {lemma:base,kind:text.endsWith("n't")?'negative':'contraction',pos:'v'};
  }
  const literal=dict.entries('en',text).filter(e=>e.pos),own=common(literal);
  const noun=/^(?:an?|the|this|that|my|your|his|her|their|our)$/i.test(context.previous||'');
  if (noun && own.length) return {lemma:text,pos:chosen(own,dict,context)};
  const listed=f=>common(dict.entries('en',f.lemma)).some(e=>e.forms?.includes(text));
  if (noun && literal.some(e=>e.pos==='n') && !dict.forms('en',text).some(listed) &&
    !regular(text).some(c=>c.pos.includes('n')&&common(dict.entries('en',c.lemma)).some(e=>e.pos==='n'))) return {lemma:text,pos:'n'};
  const verb=/^(?:to|i|you|he|she|it|we|they|can|could|may|might|must|shall|should|will|would|let|please|do|did|does|don't|didn't|doesn't)$/i.test(context.previous||'');
  if (Object.hasOwn(modals,text)) return {lemma:text,pos:'v'};
  if (/^(?:the|his|this|us|as|yes|its|is|was|has)$/.test(text) && !dict.forms('en',text).length)
    return {lemma:text};
  const doer=subject.test((context.previous||'').replace(/’/g,"'"));
  const forms=dict.forms('en',text).filter(f=>own.length?listed(f):!literal.length||f.pos!=='a'||text!==f.lemma+'er'||derived(text,{lemma:f.lemma,kind:'-er'},literal,dict));
  // "lost" and "broken" are words of their own as well as forms: the listed word first, the verb it comes from after it.
  const before=(context.previous||'').replace(/’/g,"'"),participle=forms.some(f=>f.pos==='v') &&
    (/(?:^(?:have|has|had|having)|'ve)$/i.test(before) || be.test(before) && !own.some(e=>e.pos==='a'));
  if (forms.length && own.length && !doer && !participle && !determiner.test(context.next||'') && !object.test(context.next||''))
    return {lemma:text,pos:chosen(own,dict,context),also:forms.find(listed).lemma};
  // "he lives", "she leaves": after a subject this is the verb, not the plural of life or leaf.
  if (forms.length && !(doer && /s$/.test(text) && forms.every(f=>f.pos==='n'))) {
    const hit=forms.find(f=>f.pos===(noun?'n':'v'))||forms.find(listed)||forms[0];
    return {...hit,kind:'inflection'};
  }
  // "They are building a house" is the verb. Anywhere else a listed word such as "building" or "interesting" is itself.
  const doing=be.test((context.previous||'').replace(/’/g,"'")) && (determiner.test(context.next||'')||object.test(context.next||''));
  let also,plural;
  for (const candidate of regular(text)) {
    const matches=dict.entries('en',candidate.lemma).filter(e=>e.pos && (!candidate.pos||candidate.pos.includes(e.pos)||e.pos==='s'&&candidate.pos==='a'));
    // "eyes" and "letters" are nouns first and "looks" a verb first, as the list has them, unless the sentence says so.
    const acts=doer||determiner.test(context.next||'')||object.test(context.next||''),usually=common(matches)[0];
    const match=noun?matches.find(e=>e.pos==='n')||matches[0]:candidate.kind==='-s'&&!acts&&usually||matches.find(e=>e.pos==='v')||matches[0];
    if (!match) continue;
    if (own.length && !(doing && candidate.kind==='-ing')) {
      if (!also && derived(text,candidate,literal,dict)) also=candidate.lemma;
      continue;
    }
    if (doer && match.pos!=='v') { plural||={...candidate,pos:match.pos}; continue; }
    // "things" has an entry of its own (chattels), but a listed word behind the form is what people mean.
    if (common(matches).length && derived(text,candidate,literal,dict)) return {...candidate,pos:match.pos};
    if (!literal.length || own.length || !literal.some(e=>e.pos===match.pos) && derived(text,candidate,literal,dict)) return {...candidate,pos:match.pos};
  }
  if (plural && !literal.length) return plural;
  if (own.length) return {lemma:text,pos:chosen(own,dict,context),also};
  if (verb && literal.some(e=>e.pos==='v')) return {lemma:text,pos:'v'};
  return {lemma:text};
}
// Without a clue from the sentence, the part of speech with the most senses comes first: "want" is a verb, "minute" a noun.
function usual(rows) {
  if (common(rows).length) return common(rows)[0].pos;
  const own=rows.filter(r=>r.source==='oewn');
  return ['n','v','a','s','r'].filter(p=>count(own,p)).sort((a,b)=>count(own,b)-count(own,a))[0]||rows.find(r=>r.pos)?.pos||'';
}
function analyze(surface,dict,context) {
  const text=key(surface), resolved=resolve(text,dict,context);
  const word=resolved.lemma;
  const rows=dict.entries('en',word);
  const pos=resolved.pos||usual(rows.filter(r=>r.word===word||r.source!=='oewn'));
  // "live" is said two ways; the list gives the one that belongs to this part of speech.
  const said=common(rows).find(e=>e.pos===pos&&e.ipa)?.ipa;
  const readings=unique([word===text&&said,...pronunciations(dict.entries('en',text))]);
  const baseReadings=unique([said,...pronunciations(rows)]);
  return {word,reading:readings[0]||'',readings,baseReading:baseReadings[0]||'',
    kind:resolved.kind||'',pos,...(resolved.also&&{also:resolved.also}),
    forms:unique(rows.flatMap(r=>r.forms||[]))};
}
// Coarse senses are kept, after the ordinary ones.
const coarse=/\b(?:obscene|vulgar)\b|粗俗|鄙俗/i;
const kindOf=e=>({noun:'n',verb:'v',adj:'a',adv:'r',s:'a'})[e.pos]||e.pos||'';
// The separate Chinese words of a gloss, without notes in brackets or a closing 的/地.
const glossWords=text=>text.replace(/[（(［[][^）)］\]]*[）)］\]]/gu,'').split(/[、，；;,/。]/u).map(w=>w.trim().replace(/(?<=..)[的地]$/u,'')).filter(Boolean);
function entries(token,dict,language) {
  const out=[],surface=key(token.surface),words=unique([token.word,surface,token.also]);
  const lists=new Map(words.map(word=>[word,language==='zh'||language==='ja'?
    common(dict.entries('en',word)).filter(e=>e.definitions.some(s=>s[language])):[]]));
  if (Object.hasOwn(modals,token.word) && token.pos!=='n' && (token.kind==='negative'||!lists.get(token.word)?.length)) {
    const i=language==='ja'?2:language==='en'?1:0;
    const gloss=modals[token.word][i];
    const note=token.kind==='negative'?['否定形式 · ','negative · ','否定形 · '][i]:'';
    out.push({word:token.word,readings:pronunciations(dict.entries('en',token.word)),pos:'modal',source:'grammar',
      definitions:[note+gloss]});
  }
  const spokenForm=Object.hasOwn(spokenForms,surface)&&!lists.get(surface)?.length&&spokenForms[surface];
  if (spokenForm) out.push({word:surface,readings:token.readings||[],pos:/^th/.test(surface)?'pron':'phrase',source:'grammar',
    definitions:[spokenForm[language==='ja'?2:language==='en'?1:0]]});
  // "building": the verb the form belongs to, then the word's own entry, then the rest of the base word.
  const mine=[],order=[[],[],[],[]],want=kindOf(token);
  for (const word of words) {
    const all=dict.entries('en',word);
    const list=lists.get(word),said=unique(pronunciations(all));
    const readingsFor=e=>unique([common(all).find(c=>c.pos===kindOf(e)&&c.ipa)?.ipa,...said]);
    // The list comes first: the part of speech the sentence asks for, then the others in the list's own order.
    for (const e of [...list.filter(e=>e.pos===want),...list.filter(e=>e.pos!==want)])
      (word===token.word||lists.get(token.word).length?mine:order[1]).push({word:e.word,readings:e.ipa?unique([e.ipa,...said]):readingsFor(e),pos:e.pos,source:'common',
        senses:e.definitions.map(s=>({...s,gloss:s.zh||s.ja})),definitions:unique(e.definitions.map(s=>s[language]))});
    // A sense repeats the list when a third of its words are there. For the leading sense of an entry one word is enough:
    // "爱、喜好、钟爱" adds nothing to 爱, while "跑、逃走、逃生" further down is another meaning than 跑.
    const known=new Map();
    for (const e of list) known.set(e.pos,[...(known.get(e.pos)||[]),...e.definitions.flatMap(s=>glossWords(s.zh||''))]);
    const repeated=(e,zh,leading)=>{
      const words=unique(glossWords(zh)),listed=known.get(kindOf(e))||[];
      const same=words.filter(w=>listed.some(k=>k===w||k.length>1&&w.includes(k))).length;
      return same>0 && (leading||same*3>=words.length);
    };
    const rows=all.filter(e=>e.definitions?.length&&e.source!=='common');
    // Surnames and names such as Book (the Bible) or Friend (a Quaker) come after the ordinary word, unless the
    // text is capitalised and the name is the bigger entry (China, not china).
    const named=e=>e.pos==='name'||e.word!==key(e.word);
    const names=rows.filter(named),plain=rows.filter(e=>!named(e)),size=list=>list.reduce((n,e)=>n+e.definitions.length,0);
    const nameFirst=token.surface!==surface&&size(names)>size(plain);
    // The Chinese Wiktionary entry reads best but is often a stub: two senses of "run" must not hide the other forty.
    const zhSenses=(source,kind)=>rows.filter(e=>e.source===source&&kindOf(e)===kind&&!named(e)).flatMap(e=>e.definitions).filter(s=>source==='zhwiktionary'||dict.equivalents(s.ili)?.length).length;
    const first=kind=>language==='zh'&&zhSenses('zhwiktionary',kind)*2>=zhSenses('oewn',kind)?'zhwiktionary':'oewn';
    const rank=e=>(named(e)===nameFirst?0:8)+(kindOf(e)===want?0:e.pos==='intj'?4:2)+(e.source===first(kindOf(e))?0:1);
    rows.sort((a,b)=>rank(a)-rank(b));
    for (const e of rows) {
      const wiki=e.source==='zhwiktionary',english=e.source==='enwiktionary';
      const senses=e.definitions.map(s=>wiki?{gloss:s,zh:[s]}:english?s:{...s,zh:dict.equivalents(s.ili)});
      // What the list already says is not said again, and a sense without Chinese waits behind those that have it.
      const leading=senses.find(s=>s.zh?.length);
      const shown=senses.filter(s=>language==='en'||!s.zh?.length||!repeated(e,s.zh.join('、'),s===leading));
      if (!shown.length||list.length&&e.pos==='intj'&&!shown.some(s=>s.zh?.length)) continue;
      const chinese=shown.filter(s=>s.zh?.length),decent=[...shown.filter(s=>!coarse.test(s.gloss)),...shown.filter(s=>coarse.test(s.gloss))],
        sorted=language==='zh'?[...decent.filter(s=>s.zh?.length),...decent.filter(s=>!s.zh?.length)]:decent;
      const group=language==='zh'&&(named(e)&&!nameFirst||!chinese.length)?3:word!==token.word?1:kindOf(e)===want?0:2;
      order[group].push({word:e.word,readings:readingsFor(e),pos:e.pos,source:e.source,senses,named:named(e)&&!nameFirst,
        sourcePage:wiki||english?'https://'+(wiki?'zh':'en')+'.wiktionary.org/wiki/'+encodeURIComponent(e.word):'https://en-word.net/',
        definitions:sorted.map(s=>language==='zh'&&s.zh?.length&&!wiki?s.zh.join('、')+' · '+s.gloss:s.gloss)});
    }
  }
  order[3].sort((a,b)=>a.named-b.named);
  return out.concat(mine,...order).map(({named,...e})=>e);
}
module.exports={ipa,analyze,entries};
