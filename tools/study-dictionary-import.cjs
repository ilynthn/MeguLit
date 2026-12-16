// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Build-time adapters for the specific releases in study-dictionary-sources.
   No media, executable code, markup or third-party example quotations. */
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const zip = require('../core/zip-extract.cjs');
const array = x => x == null ? [] : Array.isArray(x) ? x : [x];
const unique = a => [...new Set(a.filter(Boolean))];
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
      const example = array(row.example).find(x=>typeof x==='string');
      senses.set(id,{gloss,example,ili:/^i\d+$/.test(row.ili)?row.ili:undefined});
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

function chineseNet(file,index) {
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
  for (const [ili,words] of translations) index.equivalent(ili,words);
}

function cmu(file,index) {
  for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
    const [raw,...phones]=line.split('#')[0].trim().split(/\s+/);
    if (!raw || !phones.length || phones.some(x=>!/^[A-Z]+[012]?$/.test(x))) continue;
    index.add('en','cmudict',{word:raw.replace(/\(\d+\)$/,''),phones:phones.join(' ')});
  }
}
function wiktionary(file,index) {
  for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const item=JSON.parse(line);
    if (!item.word || item.lang_code!=='en') continue;
    const pos = item.pos;
    const definitions = unique(array(item.senses).flatMap(s=>array(s.glosses)).filter(g=>typeof g==='string'&&/\p{Script=Han}/u.test(g)));
    if (definitions.length) index.add('en','zhwiktionary',{word:item.word,pos,definitions});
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
    const definitions=Array.from(senses,([gloss,words])=>({gloss,zh:[...words]}));
    if (definitions.length) index.add('en','enwiktionary',{word,pos,definitions});
  }
}
const feature = (item,att) => array(item?.feat).find(f=>f.att===att)?.val || '';
const equivalents = {중국어:'zh',영어:'en',일본어:'ja'};
function koreanEntry(entry,index) {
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
      if (gloss) text[lang]=gloss;
    }
    if (Object.values(text).some(Boolean)) definitions.push(text);
  }
  if (definitions.length) index.add('ko','krdict',{word,pos,id:entry.val,readings:unique(readings),forms:unique(forms),
    grade:feature(entry,'vocabularyLevel'),definitions});
}
async function korean(file,index) {
  for await (const doc of jsonMembers(file,/^\d+_\d+_\d+\.json$/)) {
    for (const row of doc.LexicalResource.Lexicon.LexicalEntry) koreanEntry(row,index);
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
module.exports={englishNet,chineseNet,cmu,wiktionary,englishWiktionary,korean,koreanEntry,cedict};
