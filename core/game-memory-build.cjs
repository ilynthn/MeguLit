// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the offline layer of the game profile (core/game-memory.cjs): counts over the game's own script, no network, no model.
   Input: the script lines, the speaker of each line where the script names one (services/original-text.cjs index `who`), the
   scene sizes, the script's ruby, and the VNDB characters already cached by core/name-reading.cjs. Output: the automatic part of
   the characters and terms. Deterministic: the same script gives the same profile. */
const PRONOUNS=['わたくし','わたし','あたし','あたい','わらわ','ぼく','おれ','ワタシ','アタシ','オレ','ボク','私','僕','俺','わし','儂','拙者','我輩','吾輩'];
/* words a first-person kanji also starts or ends that are not the speaker (私立, 私服, 公僕, 下僕) */
const NOT_PRONOUN={'私':/^(?:立|服|物|生活|有|用|鉄|的|語|情|事|財|設|学|小説)/,'僕':/^(?:婢)/,'おれ':/^(?:い|る|た|て|ず|な|ま|ば)/,'ぼく':/^(?:じょう|ちく|めつ)/};
const NOT_PRONOUN_BEFORE={'僕':/(?:公|下|従|家)$/,'私':/(?:公|無)$/};
const SUFFIXES=['くん','君','さん','ちゃん','先輩','せんぱい','様','さま','殿','先生','せんせい','たん','ちゃま','氏','姉','兄','ねえ','にい','っち'];
const KANA_END=/^[ぁ-ゖァ-ヺー]+$/;
/* endings that are not a way of speaking: a cut-off cry (あっ, んっ), a name suffix (さん, くん) */
const NOT_TIC=/(?:っ|ッ|ー|ん|さん|くん|ちゃん|さま|せんぱい)$|^[ぁあぃいぅうぇえぉおんっー]+$/;
const TRIM=/[\s　「」『』（）()【】〈〉《》“”"'’]+/g;

const speakerLabel=s=>String(s||'').replace(/[【】\[\]「」『』\s　:：]/g,'').slice(0,24);
const unknown=s=>!s||/^[?？・…\-―ー＊*]+$/.test(s);
const parts=original=>String(original||'').split(/[\s　・=＝]+/).map(s=>s.trim()).filter(s=>s.length>=1);

/* scene boundaries from sizes: line index -> {scene, line} */
function locator(sizes,total){
 const starts=[];let at=0;for(const n of Array.isArray(sizes)?sizes:[]){starts.push(at);at+=Math.max(0,n|0);}
 return i=>{if(!starts.length||at!==total)return {scene:0,line:i};let lo=0,hi=starts.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(starts[mid]<=i)lo=mid;else hi=mid-1;}return {scene:lo,line:i};};
}

function firstPersons(lines){
 const count=new Map();let total=0;
 for(const s of lines)for(const p of PRONOUNS){let from=0;for(;;){const at=s.indexOf(p,from);if(at<0)break;from=at+p.length;
  const after=s.slice(at+p.length),before=s.slice(0,at);
  if(NOT_PRONOUN[p]?.test(after)||NOT_PRONOUN_BEFORE[p]?.test(before))continue;
  /* わたし inside わたくし is not counted twice; お礼 and 折れる are not おれ (NOT_PRONOUN) */
  if(p==='わたし'&&s.slice(at,at+4)==='わたくし')continue;
  count.set(p,(count.get(p)||0)+1);total++;}}
 return [...count].filter(([,n])=>n>=3&&n/total>=0.3).sort((a,b)=>b[1]-a[1]).map(([p])=>p).slice(0,3);
}

function endings(lines){
 const out=[];
 for(const raw of lines)for(const sentence of String(raw).replace(TRIM,'').split(/[。！？!?]+/)){
  const s=sentence.replace(/[、…―ー〜～♪☆★・‥\s]+$/,'');if(s.length<3)continue;
  for(let k=2;k<=4&&k<=s.length;k++){const g=s.slice(-k);if(KANA_END.test(g))out.push(g);}
 }
 return out;
}
/* sentence endings this speaker uses much more than the rest of the script: their verbal tics (～なのです, ～っす, ～だぞ) */
function tics(own,all,ownCount,allCount){
 const mine=new Map(),every=new Map();for(const g of own)mine.set(g,(mine.get(g)||0)+1);for(const g of all)every.set(g,(every.get(g)||0)+1);
 const rows=[];
 for(const [g,n] of mine){const rest=(every.get(g)||0)-n,restLines=Math.max(1,allCount-ownCount);
  if(n<5||n/ownCount<0.03||NOT_TIC.test(g))continue;const lift=(n/ownCount)/((rest+1)/restLines);if(lift<3)continue;rows.push([g,n,lift]);}
 rows.sort((a,b)=>b[2]-a[2]||b[1]-a[1]);
 /* a longer ending that carries most of a shorter one's uses replaces it (なのです over のです and です) */
 const covered=r=>rows.some(o=>o!==r&&o[0].length>r[0].length&&o[0].endsWith(r[0])&&o[1]>=r[1]*0.7);
 const kept=[];for(const r of rows.filter(r=>!covered(r))){if(kept.some(k=>k[0].endsWith(r[0])||r[0].endsWith(k[0])))continue;kept.push(r);if(kept.length===3)break;}
 return kept.map(r=>'～'+r[0]);
}

/* Scripts whose reader gives no speaker column often still name the speaker in the text: in front of the quote (行人「…」, YU-RIS
   and others) or on a short line of its own just before it (BGI: 「太鼓腹の酔客」, a voice id, then 「ぐ……」). Used only when that
   shape covers at least a tenth of the quoted lines; otherwise there are no speakers. */
const LABEL=/^[^s「『」』。、，！？!?…―（）()【】＜＞<>・:：]{1,10}$/,VOICE=/^[A-Za-z0-9_.-]{4,}$/,QUOTE=/^[「『（(]/;
function inferSpeakers(lines){
 /* quoted lines: opening with a quote, or with a short name in front of it */
 const quoted=lines.reduce((n,s)=>n+(QUOTE.test(s)||/^[^s「『」』。、！？…―（）()]{1,10}[「『（(]/.test(s)?1:0),0);if(quoted<20)return null;
 const inline=lines.map(s=>{const m=/^([^s「『」』。、！？…―（）()]{1,10})([「『（(])/.exec(s);return m&&!VOICE.test(m[1])?m[1]:'';});
 const before=lines.map(()=>'');
 for(let i=0;i<lines.length;i++){if(!QUOTE.test(lines[i]))continue;let j=i-1;if(j>=0&&VOICE.test(lines[j]))j--;if(j>=0&&LABEL.test(lines[j])&&!VOICE.test(lines[j])&&/[ぁ-ヺ一-鿿Ａ-ｚ]/.test(lines[j]))before[i]=lines[j];}
 const share=list=>list.filter(Boolean).length/quoted;
 const best=share(inline)>=share(before)?inline:before;
 if(share(best)<0.1)return null;
 /* a label must recur: a one-off short narration line before a quote is not a speaker */
 const counts=new Map();for(const s of best)if(s)counts.set(s,(counts.get(s)||0)+1);
 return best.map(s=>s&&counts.get(s)>=3?s:'');
}

function build({lines=[],who=null,sizes=null,ruby=null,vndbCharacters=[],title={},engine='',vndb=''}={}){
 lines=lines.map(s=>typeof s==='string'?s:'');
 const given=Array.isArray(who)&&who.length===lines.length&&who.some(Boolean)?who:null,inferred=given?null:inferSpeakers(lines);
 const at=locator(sizes,lines.length),speakers=(given||inferred)?.map(speakerLabel)||null;
 /* ruby readings by surface, most frequent first */
 const readings=new Map();
 if(Array.isArray(ruby))for(const row of ruby)if(Array.isArray(row))for(const pair of row)if(Array.isArray(pair)&&pair[0]&&pair[1]){
  const m=readings.get(pair[0])||new Map();m.set(pair[1],(m.get(pair[1])||0)+1);readings.set(pair[0],m);}
 const readingOf=s=>{const m=readings.get(s);return m?[...m].sort((a,b)=>b[1]-a[1])[0][0]:'';};

 /* characters: VNDB's, then speakers the script names that VNDB does not */
 const characters=[],byLabel=new Map(),partOwners=new Map();
 for(const c of Array.isArray(vndbCharacters)?vndbCharacters:[]){
  const original=String(c.original||'').trim();if(!original)continue;
  const p=parts(original),entry={id:'vndb:'+String(c.id||original).slice(0,40),name:p.join(''),parts:p,aliases:[...new Set((Array.isArray(c.aliases)?c.aliases:[]).map(a=>String(a).trim()).filter(a=>a&&/[^\x00-\x7f]/.test(a)))].slice(0,8),
   gender:({f:'f',m:'m',b:'x',n:'x'})[Array.isArray(c.sex)?c.sex[0]:c.sex]||'',lines:0,firstSeen:null,from:{name:'vndb'}};
  characters.push(entry);
  for(const label of [entry.name,...entry.parts,...entry.aliases]){if(label.length<2&&label!==entry.name)continue;const set=partOwners.get(label)||new Set();set.add(entry);partOwners.set(label,set);}
 }
 /* a speaker label names a VNDB character when it is its name, one part of it or an alias that no other character shares */
 const owner=label=>{const set=partOwners.get(label);return set&&set.size===1?[...set][0]:null;};
 if(speakers){
  const counts=new Map();speakers.forEach(s=>{if(!unknown(s))counts.set(s,(counts.get(s)||0)+1);});
  for(const [label,n] of [...counts].sort((a,b)=>b[1]-a[1])){
   let c=owner(label);
   if(!c){if(n<5)continue;c={id:'name:'+label,name:label,parts:[label],aliases:[],gender:'',lines:0,firstSeen:null,from:{name:'script'}};characters.push(c);
    /* a script name is a name part too, so others' lines can be searched for it (春希くん) */
    if(label.length>=2){const set=partOwners.get(label)||new Set();set.add(c);partOwners.set(label,set);}}
   byLabel.set(label,c);if(!c.labels)c.labels=[];c.labels.push(label);
  }
 }
 /* lines and first appearance per character */
 const said=new Map();
 if(speakers)speakers.forEach((label,i)=>{const c=byLabel.get(label);if(!c)return;c.lines++;if(!c.firstSeen)c.firstSeen=at(i);const l=said.get(c)||[];l.push(lines[i]);said.set(c,l);});
 for(const c of characters)if(!c.firstSeen){const names=[...new Set([c.name,...c.parts,...c.aliases])].filter(n=>n.length>=2&&(n===c.name||owner(n)===c));const i=names.length?lines.findIndex(s=>names.some(n=>s.includes(n))):-1;if(i>=0)c.firstSeen=at(i);}
 const allEndings=speakers?endings(lines):[];
 for(const c of characters){
  const own=said.get(c)||[];
  /* reading: the script's ruby for the full name, or for each part */
  const whole=readingOf(c.name),each=c.parts.map(readingOf);
  c.reading=whole||(each.every(Boolean)&&each.length>1?each.join(' '):'');if(c.reading)c.from.reading='ruby';
  if(own.length){c.firstPerson=firstPersons(own);if(c.firstPerson.length)c.from.firstPerson='script';
   c.tics=tics(endings(own),allEndings,own.length,lines.length);if(c.tics.length)c.from.tics='script';}
 }
 /* how each speaker addresses the others: a name part with its suffix (保科君, 寧々ちゃん), the form used at least 3 times */
 for(const c of characters){
  const own=said.get(c);if(!own?.length)continue;const callsTo={};
  for(const other of characters){if(other===c)continue;
   const forms=new Map();
   for(const p of [...new Set([...other.parts,...other.aliases,other.name])].filter(p=>p.length>=2&&owner(p)===other))
    for(const s of own){let from=0;for(;;){const i=s.indexOf(p,from);if(i<0)break;from=i+p.length;const rest=s.slice(from);
     const suffix=SUFFIXES.find(x=>rest.startsWith(x))||'';if(!suffix&&/^[ァ-ヺ一-鿿]/.test(rest))continue;/* inside a longer word */
     const form=p+suffix;forms.set(form,(forms.get(form)||0)+1);}}
   const best=[...forms].sort((a,b)=>b[1]-a[1])[0];if(best&&best[1]>=3)callsTo[other.name]=best[0];
  }
  if(Object.keys(callsTo).length){c.calls=callsTo;c.from.calls='script';}
 }

 /* terms: words the script gives ruby to, and katakana words it repeats, that are not names */
 const nameWords=new Set();for(const c of characters)for(const p of [c.name,...c.parts,...c.aliases,...(c.labels||[])])nameWords.add(p);
 const terms=new Map(),add=(ja,kind,reading,from)=>{if(nameWords.has(ja)||[...nameWords].some(n=>n.length>=2&&ja.includes(n)))return;const t=terms.get(ja)||{ja,kind,reading,from:{ja:from},count:0,firstSeen:null};if(reading&&!t.reading){t.reading=reading;t.from.reading='ruby';}terms.set(ja,t);};
 /* a ruby word is a term when it carries one kana reading wherever it appears (大崩落 グラン・フォルテ), not a reading that changes
    with the scene (彼女 read せつな once) */
 for(const [surface,m] of readings){if(!/[一-鿿]/.test(surface)||surface.length<2||surface.length>12)continue;const total=[...m.values()].reduce((a,b)=>a+b,0),top=readingOf(surface);
  /* a katakana reading is the game's own word for it (a term); a hiragana one may only help with a hard kanji (a reading) */
  if(total>=3&&m.get(top)/total>=0.6&&/^[ぁ-ゖァ-ヺー・＝=]+$/.test(top))add(surface,/[ァ-ヺ]/.test(top)?'term':'reading',top,'ruby');}
 const katakana=new Map();for(const s of lines)for(const m of s.matchAll(/[ァ-ヺー]{3,}/g))if(!/^ー/.test(m[0]))katakana.set(m[0],(katakana.get(m[0])||0)+1);
 for(const [w,n] of katakana)if(n>=5&&!/^ー+$/.test(w))add(w,'','','script');
 /* one pass over the script for all candidates (a 100 000-line script and hundreds of words): lines containing each, longest word first */
 const candidates=[...terms.values()].sort((x,y)=>(y.from.ja==='ruby')-(x.from.ja==='ruby')||(katakana.get(y.ja)||0)-(katakana.get(x.ja)||0)).slice(0,800);terms.clear();for(const c of candidates)terms.set(c.ja,c);
 if(candidates.length){const re=new RegExp(candidates.map(c=>c.ja).sort((x,y)=>y.length-x.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g');
  lines.forEach((s,i)=>{const seen=new Set();for(const m of s.matchAll(re))seen.add(m[0]);for(const w of seen){const c=terms.get(w);c.count++;if(!c.firstSeen)c.firstSeen=at(i);}});}
 const rank={term:0,'':1,reading:2};
 const termList=[...terms.values()].filter(t=>t.count>=(t.from.ja==='ruby'?1:5)).sort((a,b)=>rank[a.kind]-rank[b.kind]||b.count-a.count).slice(0,400)
  .map(t=>({id:'term:'+t.ja,ja:t.ja,reading:t.reading||'',zh:'',kind:t.kind,count:t.count,firstSeen:t.firstSeen,from:t.from}));

 const charList=characters.filter(c=>c.lines>0||c.firstSeen).sort((a,b)=>b.lines-a.lines)
  .map(c=>({id:c.id,name:c.name,reading:c.reading||'',aliases:[...new Set([...c.aliases,...(c.labels||[]).filter(l=>l!==c.name)])].slice(0,12),zh:'',gender:c.gender,
   firstPerson:c.firstPerson||[],calls:c.calls||{},tics:c.tics||[],style:'',lines:c.lines,firstSeen:c.firstSeen,from:c.from}));
 return {title:{ja:String(title.ja||''),zh:String(title.zh||'')},vndb:/^v\d+$/.test(vndb)?vndb:'',engine:String(engine||''),characters:charList,terms:termList,
  sources:{script:{lines:lines.length,scenes:Array.isArray(sizes)?sizes.length:0,speakers:given?'script':inferred?'text':''}}};
}

module.exports={build,inferSpeakers,firstPersons,tics,endings,PRONOUNS};
