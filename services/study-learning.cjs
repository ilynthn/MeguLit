// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {base,language} = require('../core/study-languages.cjs');
const {Dictionary,identity} = require('../core/study-dictionary.cjs');
const personal = require('./user-dictionaries.cjs');
const study = require('./study-dialogue.cjs');

const tools = {en:require('../core/study-tools/english.cjs'),ko:require('../core/study-tools/korean.cjs'),zh:require('../core/study-tools/chinese.cjs')};
const labels = {
  oewn:'Open English Wordnet',zhwiktionary:'中文维基词典',enwiktionary:'Wiktionary',
  grammar:'MeguLit',common:'MeguLit',krdict:'한국어기초사전',cedict:'CC-CEDICT'
};
const supported = ['ja',...Object.keys(tools)];
const forms = {
  possessive:{zh:'所有格',en:'possessive',ja:'所有格'},plural:{zh:'复数',en:'plural',ja:'複数形'},
  inflection:{zh:'词形变化',en:'inflection',ja:'語形変化'},negative:{zh:'否定形式',en:'negative',ja:'否定形'},
  contraction:{zh:'缩约形式',en:'contraction',ja:'短縮形'},conjugation:{zh:'活用',en:'conjugation',ja:'活用'}
};
function formLabel(token,tag,locale) {
  if (!token.kind) return '';
  const label=forms[base(tag)==='ko'?'conjugation':token.kind];
  return label?.[base(locale)]||label?.zh||token.kind;
}
function forReader(reader) {
  const selected=study.choice(reader);
  if (!selected) return null;
  const tag=language(reader.studyLine?.displayLanguage??selected.languages[0]);
  return base(tag)==='ja'?null:tag;
}
function cardLine(reader,args,snapshot) {
  if (args.dictionary) return null;
  const selected=study.choice(reader);
  if (!selected) {
    if (args.studyLanguage!==undefined) throw Error('STUDY_LINE_EXPIRED');
    return null;
  }
  const same=line=>line?.text===args.text&&(!args.studyLine||
    args.studyLine.text===line.text&&args.studyLine.original===line.original&&args.studyLine.hookSequence===line.hookSequence);
  const line=same(snapshot)?snapshot:reader.studyLine;
  if (!same(line)||line.languages?.[0]!==selected.languages[0]||line.languages?.[1]!==selected.languages[1]||
      args.studyLanguage!==undefined&&language(args.studyLanguage)!==language(line.displayLanguage??line.languages[0])||
      args.hookSequence!=null&&line.hookSequence!==args.hookSequence)throw Error('STUDY_LINE_EXPIRED');
  if (line.state&&line.state!=='ready') throw Error('STUDY_LANGUAGE_UNKNOWN');
  return line;
}
function forWord(reader,args,line) {
  if (!args.dictionary&&!line) return forReader(reader);
  if (line) {
    const tag=language(line.displayLanguage??line.languages[0]);
    return base(tag)==='ja'?null:tag;
  }
  if (args.studyLanguage===undefined) return null;
  const tag=language(args.studyLanguage);
  return base(tag)==='ja'?null:tag;
}
function service(runtime,root) {
  if (!runtime) return new StudyLearning(root);
  if (!runtime.studyLearning) runtime.studyLearning=new StudyLearning(root||runtime.root);
  return runtime.studyLearning;
}
function segment(text,segmenter) {
  // The IPC coordinates count Unicode code points. Intl.Segmenter uses UTF-16.
  let offset=0;
  return Array.from(segmenter.segment(text),({segment:surface,isWordLike})=>{
    const start=offset;
    offset+=[...surface].length;
    return {surface,start,end:offset,isWordLike};
  });
}
function entry({word,spellings=[word],readings=[],definitions=[],pos,source,dictionary,...other}) {
  return {spellings,readings,definitions,pos:pos?[pos]:[],source,dictionary:dictionary||labels[source],...other};
}
function fromUser(hit) {
  return entry({word:hit.term,readings:hit.reading?[hit.reading]:[],definitions:hit.definitions,source:'user',
    dictionary:hit.dictionary.name,dictionaryId:hit.dictionary.id});
}

class StudyLearning {
  constructor(root) {
    this.root=root;
    this.dict=new Dictionary(root);
    this.segmenters=new Map();
  }
  close() { this.dict.close(); }
  word(args,tag,learner) { return this.selection(args,tag,learner).word; }
  selection(args,tag,learner) {
    const result=this.request('lookup_exact',args,tag,learner);
    if (!result) throw Error('INVALID_READER_RANGE');
    const chosen=args.entryId?result.entries.find(e=>e.id===args.entryId):result.entries[0];
    if(args.entryId&&!chosen)throw Error('INVALID_READER_ENTRY');
    const base=chosen?.spellings?.[0]||result.morphology.base;
    const reading=chosen?.readings?.[0];
    const word={studyLanguage:tag,studyKey:chosen?.studyKey,base,surface:result.surface,clickedSurface:result.surface,
      reading:args.entryId&&base===result.surface&&reading?reading:result.reading,
      ...(chosen?.simplified&&{simplified:chosen.simplified,traditional:chosen.traditional}),
      lemmaReading:reading||result.lemmaReading,inflection:result.inflection,forms:chosen?.forms||result.wordForms,
      pronunciationForm:'surface',pos:chosen?.pos?.[0]||result.morphology.wordClass,
      meaning:chosen?.definitions.join('\n')||'',dictionary:chosen?.dictionary||'',sourcePage:chosen?.sourcePage,
      pitch:[],pitchSource:chosen?.dictionary||'',ambiguous:false,
      sentence:args.dictionary?String(args.sentence||'').slice(0,1000):args.text};
    return {word,entry:chosen};
  }
  request(command,args,tag,learner='zh',locale=learner) {
    const text=args?.text;
    if (typeof text!=='string' || text.length>4000) throw Error('INVALID_READER_TEXT');
    const lang=base(language(tag)), tool=tools[lang];
    if (!lang) return command==='tokenize_text'||command==='scan_sentence'?[]:null;
    if (!this.segmenters.has(lang)) this.segmenters.set(lang,new Intl.Segmenter(lang,{granularity:'word'}));
    const user=personal.prepareLookup(this.root,{studyLanguage:tag});
    const parts=segment(text,this.segmenters.get(lang));
    const spans=tool?.split?tool.split(parts,this.dict):parts;
    let previous='';
    const analyze=(span,index)=>{
      const {surface,start,end,isWordLike}=span;
      const after=spans[index+1],next=(after&&!after.surface.trim()?spans[index+2]:after)?.surface;
      const data=isWordLike&&tool?tool.analyze(surface,this.dict,{previous,next,particle:span.particle,tag}):null;
      const word=data?.word||surface;
      const row={...data,start,end,surface,word,base_form:word,normalized:word,studyLanguage:tag,
        source:'study',reading:data?.reading||'',pos:data?.pos||'',isWordLike};
      if (isWordLike&&!row.reading) row.reading=user([surface,surface.toLowerCase()]).find(h=>h.reading)?.reading||'';
      if (isWordLike) previous=surface;
      else if (surface.trim()) previous='';
      return row;
    };
    const tokens=spans.map(analyze);
    if (command==='tokenize_text') return tokens;
    const lookup=token=>{
      if (!token?.isWordLike) return null;
      const {surface,word,start,end}=token;
      const builtin=tool?tool.entries(token,this.dict,learner).map(entry):[];
      const imported=user([surface,word,surface.toLowerCase()]).map(fromUser);
      const entries=builtin.concat(imported).map(row=>({...row,...identity(tag,row)}));
      const lemmaReading=token.baseReading||entries[0]?.readings[0]||'';
      const reading=token.reading||(surface===word?lemmaReading:'');
      const form=formLabel(token,tag,locale);
      /* the card offers the download: nothing but the reader's own notes answered, because this language's dictionary is not here */
      const dictionaryMissing=!!tool&&!entries.some(e=>e.source!=='grammar')&&!this.dict.open(lang);
      return {...(dictionaryMissing&&{dictionaryMissing}),start,end,surface,entries,related_entries:[],studyLanguage:tag,reading,lemmaReading,
        inflection:token.kind||'',wordForms:token.forms||[],deconjugated_from:token.kind||null,
        morphology:{surface,base:word,reading,wordClass:token.pos,forms:form?[form]:[],rules:[],source:entries[0]?.dictionary||''}};
    };
    if (command==='scan_sentence') return tokens.map(lookup).filter(r=>r?.entries.length);
    if (command==='lookup_at_position') {
      if (Number(args.skip)>0) return null;
      return lookup(tokens.find(t=>t.start<=args.position && args.position<t.end));
    }
    if (command!=='lookup_exact') throw Error('UNKNOWN_READER_COMMAND');
    const {start,end}=args,chars=[...text];
    if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>chars.length)
      throw Error('INVALID_READER_RANGE');
    const exact=tokens.find(t=>t.start===start&&t.end===end);
    if (exact) return lookup(exact);
    previous='';
    const surface=chars.slice(start,end).join('');
    const result=lookup(analyze({surface,start,end,isWordLike:true}));
    if (!result.entries.length) {
      const parts=tokens.filter(t=>t.start>=start&&t.end<=end).map(lookup).filter(Boolean);
      if (parts.length) result.analysis=parts;
    }
    return result;
  }
}

function dictionary(root,runtime,query,studyLanguage,learner) {
  const tag=language(studyLanguage);
  if (!tag) throw Error('LAUNCH_MODE_INVALID');
  const learning=service(runtime,root);
  try {
    const result=learning.request('lookup_exact',{text:query,start:0,end:[...query].length},tag,learner);
    return (result?.entries||[]).slice(0,24).map(e=>({entryId:e.id,spelling:e.spellings[0],reading:e.readings.join(' · '),
      definition:e.definitions.join('\n'),dictionary:e.dictionary,source:e.source,studyLanguage:tag,
      ...(e.sourcePage&&{sourcePage:e.sourcePage}),...(result.inflection&&{inflection:result.inflection,surface:query})}));
  } finally { if (!runtime) learning.close(); }
}
module.exports={service,forReader,forWord,cardLine,dictionary,supported,StudyLearning};
