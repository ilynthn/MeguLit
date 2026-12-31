// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Build-time adapters for the specific releases in study-dictionary-sources.
   No media, executable code, markup or third-party example quotations. */
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const zip = require('../core/zip-extract.cjs');
const array = x => x == null ? [] : Array.isArray(x) ? x : [x];
const unique = a => [...new Set(a.filter(Boolean))];
// Chinese glosses are stored in simplified characters. English Wiktionary writes both scripts in one value (問題 /问题).
const {hans} = require('../services/chinese-script.cjs');
const simplified = text => hans(text.includes(' /') ? text.slice(text.lastIndexOf(' /')+2) : text);
async function simplify(words) {
  const out=[];
  for (const word of words) out.push(await simplified(word));
  return unique(out);
}
async function* jsonMembers(file,pattern) {
  const entries = await zip.entries(file);
  for (const e of entries) if (pattern.test(e.name)) {
    const data = await zip.readMember(file,e,110*1024*1024);
    yield JSON.parse(data.toString('utf8').replace(/^\uFEFF/,''));
  }
}

async function englishNet(file,index) {
  const senses = new Map();
  for await (const rows of jsonMembers(file,/\/(?:adj|adv|noun|verb)\.[^/]+\.json$/)) {
    for (const [id,row] of Object.entries(rows)) {
      const gloss = array(row.definition).filter(x=>typeof x==='string').join(' ');
      if (!gloss) continue;
      senses.set(id,{gloss,ili:/^i\d+$/.test(row.ili)?row.ili:undefined});
    }
  }
  for await (const entries of jsonMembers(file,/\/entries-[^/]+\.json$/)) {
    for (const [word,groups] of Object.entries(entries)) {
      for (const [pos,entry] of Object.entries(groups)) {
        const definitions = array(entry.sense).map(s=>senses.get(s.synset)).filter(Boolean);
        if (!definitions.length) continue;
        const ipa = unique(array(entry.pronunciation).map(p=>p.value));
        const forms = unique(array(entry.form));
        index.add('en','oewn',{word,pos:pos[0],definitions,...(ipa.length&&{ipa}),...(forms.length&&{forms})});
        for (const variant of forms) index.form('en',variant,word,'',pos[0]);
      }
    }
  }
}

async function chineseNet(file,index) {
  // The pinned WN-LMF 1.4 export uses a different synset numbering scheme.
  // Only the same nonempty Collaborative Interlingual Index ID is a match.
  const xml = execFileSync('tar',['-xOf',file,'cow/cow-1.1.xml'],{windowsHide:true,maxBuffer:64<<20,encoding:'utf8'});
  const lemmas = new Map(),translations = new Map();
  for (const m of xml.matchAll(/<LexicalEntry [^>]*>([\s\S]*?)<\/LexicalEntry>/g)) {
    const term = /<Lemma writtenForm="([^"]+)"/.exec(m[1])?.[1];
    if (!term || term.includes('&')) continue;
    for (const sense of m[1].matchAll(/<Sense id="([^"]+)"/g)) lemmas.set(sense[1],term);
  }
  for (const m of xml.matchAll(/<Synset [^>]*ili="(i\d+)"[^>]*members="([^"]+)"/g)) {
    const words = m[2].split(/\s+/).map(id=>lemmas.get(id)).filter(Boolean);
    if (words.length) translations.set(m[1],unique([...(translations.get(m[1])||[]),...words]));
  }
  for (const [ili,words] of translations) index.equivalent(ili,await simplify(words));
}

function cmu(file,index) {
  for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
    const [raw,...phones]=line.split('#')[0].trim().split(/\s+/);
    if (!raw || !phones.length || phones.some(x=>!/^[A-Z]+[012]?$/.test(x))) continue;
    index.add('en','cmudict',{word:raw.replace(/\(\d+\)$/,''),phones:phones.join(' ')});
  }
}
async function wiktionary(file,index) {
  for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const item=JSON.parse(line);
    if (!item.word || item.lang_code!=='en') continue;
    const pos = item.pos;
    const definitions = unique(array(item.senses).flatMap(s=>array(s.glosses)).filter(g=>typeof g==='string'&&/\p{Script=Han}/u.test(g)));
    const zh=[];
    for (const gloss of definitions) zh.push(await hans(gloss));
    if (zh.length) index.add('en','zhwiktionary',{word:item.word,pos,definitions:unique(zh)});
  }
}
async function englishWiktionary(file,index) {
  // Mandarin translations have a sense label of their own, often different
  // from the full definition. Keep it verbatim, never guess an OEWN sense.
  const input=fs.createReadStream(file,{encoding:'utf8'});
  const closed=new Set(['conj','det','intj','particle','prep','pron','postp','article']);
  for await (const line of require('node:readline').createInterface({input,crlfDelay:Infinity})) {
    if (!line.includes('"cmn"') && !/"pos": "(?:conj|det|intj|particle|prep|pron|postp|article)"/.test(line)) continue;
    const row=JSON.parse(line);
    const {word,pos}=row;
    if (row.lang_code!=='en' || !word || word.length>80 || pos==='name') continue;
    const senses=new Map();
    const collect=(tr,label)=>{
      if (tr.code!=='cmn' || typeof tr.word!=='string' || !/\p{Script=Han}/u.test(tr.word)) return;
      const sense=tr.sense||label;
      if (!sense || typeof sense!=='string') return;
      if (!senses.has(sense)) senses.set(sense,new Set());
      senses.get(sense).add(tr.word);
    };
    for (const t of array(row.translations)) collect(t);
    for (const s of array(row.senses)) {
      if (s.form_of || s.alt_of) continue;
      const label=s.glosses?.[0];
      for (const t of array(s.translations)) collect(t,label);
      if (closed.has(pos) && label && senses.size===0) senses.set(label,new Set());
    }
    const definitions=[];
    for (const [gloss,words] of senses) definitions.push({gloss,zh:await simplify(words)});
    if (definitions.length) index.add('en','enwiktionary',{word,pos,definitions});
  }
}
const feature = (item,att) => array(item?.feat).find(f=>f.att===att)?.val || '';
const equivalents = {중국어:'zh',영어:'en',일본어:'ja'};
async function koreanEntry(entry,index) {
  const word=feature(entry.Lemma,'writtenForm'),pos=feature(entry,'partOfSpeech');
  if (!word) return;
  const readings=[],forms=[];
  for (const f of array(entry.WordForm)) {
    const type=feature(f,'type'),pron=feature(f,'pronunciation');
    if (type==='발음' && pron) readings.push(pron);
    if (type==='활용') {
      const variant=feature(f,'writtenForm');
      if (variant) {
        forms.push(variant);
        index.form('ko',variant,word,pron,pos);
      }
    }
  }
  const definitions=[];
  for (const sense of array(entry.Sense)) {
    const text={ko:feature(sense,'definition')};
    for (const equivalent of array(sense.Equivalent)) {
      const lang=equivalents[feature(equivalent,'language')];
      if (!lang) continue;
      const gloss=unique([feature(equivalent,'lemma'),feature(equivalent,'definition')]).join(' · ');
      if (gloss) text[lang]=lang==='zh'?await hans(gloss):gloss;
    }
    if (Object.values(text).some(Boolean)) definitions.push(text);
  }
  if (definitions.length) index.add('ko','krdict',{word,pos,id:entry.val,readings:unique(readings),forms:unique(forms),
    grade:feature(entry,'vocabularyLevel'),definitions});
}
async function korean(file,index) {
  for await (const doc of jsonMembers(file,/^\d+_\d+_\d+\.json$/)) {
    for (const row of doc.LexicalResource.Lexicon.LexicalEntry) await koreanEntry(row,index);
  }
}
function cedict(file,index) {
  const data=require('node:zlib').gunzipSync(fs.readFileSync(file),{maxOutputLength:64<<20}).toString('utf8');
  for (const line of data.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const m=/^(\S+) (\S+) \[([^\]]+)\] \/(.+)\/\s*$/.exec(line);
    if (!m) throw Error('Unrecognized CC-CEDICT entry');
    const [,traditional,word,pinyin,gloss]=m;
    index.add('zh','cedict',{word,...(traditional!==word&&{traditional}),pinyin,definitions:gloss.split('/')},[traditional,word]);
  }
}
/* The commonest English words with short Chinese and Japanese glosses, written for MeguLit (tools/study-common-en.jsonl,
   one word per line: {"w":"thing","s":[{"p":"n","zh":"东西；事情","ja":"もの、こと","ipa":"optional"}]}), and their irregular
   forms (tools/study-common-en-forms.jsonl: {"f":"went","w":"go"}). A word becomes one entry per part of speech and
   pronunciation, in the order of the list. A mistake in the list stops the build with its line number. */
const parts={n:'n',noun:'n',v:'v',verb:'v',a:'a',adj:'a',s:'a',r:'r',adv:'r',prep:'prep',pron:'pron',conj:'conj',det:'det',
  article:'det',art:'det',num:'num',intj:'intj',int:'intj',interj:'intj',aux:'aux',modal:'aux',particle:'particle',phrase:'phrase'};
// The same way of writing American sounds as the CMUdict readings: /prɪˈzɛnt/ and /ɪnˈkriːs/ become pɹɪˈzɛnt and ɪnˈkɹis.
const american=ipa=>ipa.replace(/^[/[]|[/\]]$/g,'').replace(/ː/g,'').replace(/r/g,'ɹ').replace(/e(?!ɪ)/g,'ɛ').replace(/g/g,'ɡ');
function commonWords(text,formsText) {
  const lines=(value,name)=>value.replace(/^\uFEFF/,'').split(/\r?\n/).map((line,i)=>{
    if (!line.trim()) return null;
    const fail=why=>{ throw Error(name+' line '+(i+1)+': '+why); };
    try { return {row:JSON.parse(line),fail}; } catch { return fail('not JSON'); }
  }).filter(Boolean);
  const words=new Map(),forms=new Map();
  const word=(value,fail)=>typeof value==='string'&&value.trim()===value&&value&&value.length<=40?value:fail('bad word');
  for (const {row,fail} of lines(text,'words')) {
    const w=word(row.w,fail);
    if (words.has(w)) fail('"'+w+'" is listed twice');
    if (!Array.isArray(row.s)||!row.s.length) fail('"'+w+'" has no senses');
    const entries=new Map();
    for (const s of row.s) {
      const pos=Object.hasOwn(parts,s.p)?parts[s.p]:fail('unknown part of speech '+s.p),ipa=s.ipa?american(String(s.ipa)):'';
      for (const lang of ['zh','ja']) if (typeof s[lang]!=='string'||!s[lang].trim()) fail('"'+w+'" has no '+lang);
      const id=pos+' '+ipa;
      if (!entries.has(id)) entries.set(id,{word:w,pos,...(ipa&&{ipa}),definitions:[]});
      entries.get(id).definitions.push({zh:s.zh.trim(),ja:s.ja.trim()});
    }
    words.set(w,[...entries.values()]);
  }
  for (const {row,fail} of lines(formsText,'forms')) {
    const f=word(row.f,fail),w=word(row.w,fail);
    if (!forms.has(w)) forms.set(w,new Set());
    if (f!==w) forms.get(w).add(f.toLowerCase());
  }
  return {words,forms};
}
function common(index,text,formsText) {
  const {words,forms}=commonWords(text,formsText);
  for (const [w,entries] of words) {
    const own=[...(forms.get(w)||[])];
    for (const entry of entries) index.add('en','common',{...entry,...(own.length&&{forms:own})});
  }
  for (const [w,list] of forms) {
    const entries=words.get(w)||[],pos=entries.find(e=>e.pos==='v')?.pos||entries[0]?.pos||'';
    for (const f of list) index.form('en',f,w,'',pos);
  }
}
module.exports={common,commonWords,englishNet,chineseNet,cmu,wiktionary,englishWiktionary,korean,koreanEntry,cedict};
