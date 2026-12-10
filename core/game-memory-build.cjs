// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the offline layer of the game profile (core/game-memory.cjs): counts over the game's own script, no network, no model.
   Input: the script lines, the speaker of each line where the script names one (services/original-text.cjs index `who`), the
   scene sizes, the script's ruby, and the VNDB characters already cached by core/name-reading.cjs. Output: the automatic part of
   the characters and terms. Deterministic: the same script gives the same profile. */
const PRONOUNS=['わたくし','わたし','あたし','あたい','わらわ','ぼく','おれ','ワタシ','アタシ','オレ','ボク','私','僕','俺','わし','儂','拙者','我輩','吾輩'];
/* kanji pronouns: words they also start or end that are not the speaker (私立, 私服, 公僕, 下僕) */
const NOT_PRONOUN={'私':/^(?:立|服|物|生活|有|用|鉄|的|語|情|事|財|設|学|小説)/,'僕':/^(?:婢)/};
const NOT_PRONOUN_BEFORE={'僕':/(?:公|下|従|家)$/,'私':/(?:公|無)$/};
/* kana pronouns must stand as a word: not after a kana of the same script (くわしく, カフェオレ), and followed by a particle, a plural
   or punctuation (おれたち, オレって, ボクは), not by more of a word (オレンジ, ボクシング, わらわせる) */
const KANA_BEFORE={hira:/[ぁ-ゖ]$/,kata:/[ァ-ヺー]$/};
const KANA_AFTER=/^(?:$|[はがのもをにへとでやかなねよぞぜさわっ、。，！？!?…―ー」』）)\s　]|たち|達|ら|自身)/;
const SUFFIXES=['くん','君','さん','ちゃん','先輩','せんぱい','様','さま','殿','先生','せんせい','たん','ちゃま','氏','姉','兄','ねえ','にい','っち'];
const HIRA_END=/^[ぁ-ゖー]+$/;
/* endings that are not a way of speaking: a cut-off cry (あっ, んっ), a name suffix (さん, くん) */
const NOT_TIC=/(?:っ|ー|ん|さん|くん|ちゃん|さま|せんぱい)$|^[ぁあぃいぅうぇえぉおんっー]+$/;
const TRIM=/[\s　「」『』（）()【】〈〉《》“”"'’]+/g;

const speakerLabel=s=>String(s||'').replace(/[【】\[\]「」『』\s　:：]/g,'').slice(0,24);
const unknown=s=>!s||/^[?？・…\-―ー＊*]+$/.test(s);
const parts=original=>String(original||'').split(/[\s　・=＝]+/).map(s=>s.trim()).filter(s=>s.length>=1);

/* scene boundaries from sizes: line index -> {scene, line within the scene}; without sizes one scene */
function locator(sizes,total){
 const starts=[];let at=0;for(const n of Array.isArray(sizes)?sizes:[]){starts.push(at);at+=Math.max(0,n|0);}
 return i=>{if(!starts.length||at!==total)return {scene:0,line:i};let lo=0,hi=starts.length-1;while(lo<hi){const mid=(lo+hi+1)>>1;if(starts[mid]<=i)lo=mid;else hi=mid-1;}return {scene:lo,line:i-starts[lo]};};
}

function firstPersons(lines){
 const count=new Map();let total=0;
 for(const s of lines)for(const p of PRONOUNS){let from=0;for(;;){const at=s.indexOf(p,from);if(at<0)break;from=at+p.length;
  const after=s.slice(at+p.length),before=s.slice(0,at);
  if(/^[一-鿿]/.test(p)){if(NOT_PRONOUN[p]?.test(after)||NOT_PRONOUN_BEFORE[p]?.test(before))continue;}
  else{if(KANA_BEFORE[/^[ぁ-ゖ]/.test(p)?'hira':'kata'].test(before)||!KANA_AFTER.test(after))continue;}
  count.set(p,(count.get(p)||0)+1);total++;}}
 return [...count].filter(([,n])=>n>=3&&n/total>=0.3).sort((a,b)=>b[1]-a[1]).map(([p])=>p).slice(0,3);
}

/* the hiragana endings (2 to 4 kana) of each sentence of the lines */
function endings(lines){
 const out=[];
 for(const raw of lines)for(const sentence of String(raw).replace(TRIM,'').split(/[。！？!?]+/)){
  const s=sentence.replace(/[、…―ー〜～♪☆★・‥\s]+$/,'');if(s.length<3)continue;
  for(let k=2;k<=4&&k<=s.length;k++){const g=s.slice(-k);if(HIRA_END.test(g))out.push(g);}
 }
 return out;
}
/* sentence endings this speaker uses much more than the other speakers: their verbal tics (～なのです, ～っす, ～だぞ).
   own / others: the endings of this speaker's lines and of the other speakers' lines; ownCount / otherCount: how many lines.
   An ending counts as a unit when what comes before it varies: 思うよね, 晴れだよね give よね, not うよね; a longer ending that
   carries most of a shorter one's uses (なのです of のです) is the unit instead. */
function tics(own,others,ownCount,otherCount){
 const mine=new Map(),rest=new Map();for(const g of own)mine.set(g,(mine.get(g)||0)+1);for(const g of others)rest.set(g,(rest.get(g)||0)+1);
 const n=g=>mine.get(g)||0;
 const fragment=g=>{for(let k=2;k<g.length;k++){const s=g.slice(-k);if(n(s)&&n(g)<n(s)*0.7)return true;}return false;};
 const absorbed=g=>[...mine.keys()].some(l=>l.length>g.length&&l.endsWith(g)&&!fragment(l)&&n(l)>=n(g)*0.7);
 const rows=[];
 for(const [g,c] of mine){
  if(c<5||c/ownCount<0.03||NOT_TIC.test(g)||fragment(g)||absorbed(g))continue;
  const lift=(c/ownCount)/(((rest.get(g)||0)+0.5)/Math.max(1,otherCount));if(lift<3)continue;rows.push([g,c,lift]);
 }
 rows.sort((a,b)=>b[2]-a[2]||b[1]-a[1]);
 const kept=[];for(const r of rows){if(kept.some(k=>k[0].endsWith(r[0])||r[0].endsWith(k[0])))continue;kept.push(r);if(kept.length===3)break;}
 return kept.map(r=>'～'+r[0]);
}

/* Scripts whose reader gives no speaker column often still name the speaker in the text: in front of the quote (行人「…」, YU-RIS
   and others) or on a short line of its own just before it (BGI: 「太鼓腹の酔客」, a voice id, then 「ぐ……」). Used only when that
   shape covers at least a tenth of the quoted lines; otherwise there are no speakers. */
const NAMEISH=/^[^\s「『」』。、，！？!?…―（）()【】＜＞<>・:：]{1,10}$/,VOICE=/^[A-Za-z0-9_.\-]{4,}$/,QUOTE=/^[「『（(]/;
/* narration in front of a quote is not a name: 彼は「…」, そして「…」, 俺が「…」 */
/* names end in kana too (あかり, さくら, まこと), so only particles no name ends with, or a word in kanji or katakana followed by も, と,
   に or で (俺も, 彼と), mark narration */
const NARRATION=/(?:は|が|を|へ)$|[一-鿿ァ-ヺ](?:も|と|に|で)$|^(?:そして|でも|だが|しかし|すると|また|ただ|まず|ふと|やがて|再び|突然|思わず|小さく|静かに)$/;
const nameish=s=>NAMEISH.test(s)&&!VOICE.test(s)&&!NARRATION.test(s)&&/[ぁ-ヺ一-鿿Ａ-ｚA-Za-z]/.test(s);
function inferSpeakers(lines){
 /* quoted lines: opening with a quote, or with a short name in front of it */
 const inline=lines.map(s=>{const m=/^([^\s「『」』。、！？…―（）()]{1,10})[「『（(]/.exec(s);return m&&nameish(m[1])?m[1]:'';});
 const quoted=lines.reduce((n,s,i)=>n+(QUOTE.test(s)||inline[i]?1:0),0);if(quoted<20)return null;
 const before=lines.map(()=>'');
 for(let i=0;i<lines.length;i++){if(!QUOTE.test(lines[i]))continue;let j=i-1;if(j>=0&&VOICE.test(lines[j]))j--;if(j>=0&&nameish(lines[j]))before[i]=lines[j];}
 const share=list=>list.filter(Boolean).length/quoted;
 const best=share(inline)>=share(before)?inline:before;
 if(share(best)<0.1)return null;
 /* a label must recur: a one-off short narration line before a quote is not a speaker */
 const counts=new Map();for(const s of best)if(s)counts.set(s,(counts.get(s)||0)+1);
 return best.map(s=>s&&counts.get(s)>=3?s:'');
}

/* 2026-12-10 the Chinese name Bangumi gives a character (core/bangumi.cjs workCast), matched by the full name or an alias, without
   spaces, punctuation and width (高嶺 昂晴 = 高嶺昂晴); a form two Bangumi characters share decides nothing. It fills the automatic
   zh, which the model's and the user's own zh still win over (core/game-memory.cjs view). */
function chineseNames(characters,cast){
 if(!Array.isArray(cast)||!cast.length)return;
 const {fold}=require('./bangumi.cjs'),byForm=new Map();
 for(const b of cast){if(!b?.name||!b?.nameCn)continue;for(const k of new Set([b.name,...(Array.isArray(b.aliases)?b.aliases:[])].map(fold)))if(k.length>=2){const set=byForm.get(k)||new Set();set.add(b);byForm.set(k,set);}}
 for(const c of characters){
  const hits=new Set();for(const k of new Set([c.name,...c.aliases].map(fold))){const set=byForm.get(k);if(set?.size===1)hits.add([...set][0]);}
  if(hits.size===1){c.zh=String([...hits][0].nameCn).slice(0,60);c.from={...c.from,zh:'bangumi'};}
 }
}

const MAX_CHARACTERS=250,MAX_TERMS=400;
function build({lines=[],who=null,sizes=null,ruby=null,vndbCharacters=[],bangumiCharacters=[],title={},engine='',vndb=''}={}){
 lines=lines.map(s=>typeof s==='string'?s:'');
 const given=Array.isArray(who)&&who.length===lines.length&&who.some(Boolean)?who:null,inferred=given?null:inferSpeakers(lines);
 const at=locator(sizes,lines.length),speakers=(given||inferred)?.map(speakerLabel)||null;
 /* ruby readings by surface, most frequent first */
 const readings=new Map();
 if(Array.isArray(ruby))for(const row of ruby)if(Array.isArray(row))for(const pair of row)if(Array.isArray(pair)&&pair[0]&&pair[1]){
  const m=readings.get(pair[0])||new Map();m.set(pair[1],(m.get(pair[1])||0)+1);readings.set(pair[0],m);}
 const readingOf=s=>{const m=readings.get(s);return m?[...m].sort((a,b)=>b[1]-a[1])[0][0]:'';};

 /* characters: VNDB's, then speakers the script names that VNDB does not. partOwners: each name, part (also one kanji: 凛 of 遠坂 凛)
    and alias, with the characters it may mean */
 const characters=[],byLabel=new Map(),partOwners=new Map();
 const own=(label,c)=>{const set=partOwners.get(label)||new Set();set.add(c);partOwners.set(label,set);};
 for(const c of Array.isArray(vndbCharacters)?vndbCharacters:[]){
  const original=String(c.original||'').trim();if(!original)continue;
  const p=parts(original),entry={id:'vndb:'+String(c.id||original).slice(0,40),name:p.join(''),parts:p,aliases:[...new Set((Array.isArray(c.aliases)?c.aliases:[]).map(a=>String(a).trim()).filter(a=>a&&/[^\x00-\x7f]/.test(a)))].slice(0,8),
   gender:({f:'f',m:'m',b:'x',n:'x'})[Array.isArray(c.sex)?c.sex[0]:c.sex]||'',lines:0,firstSeen:null,from:{name:'vndb'}};
  characters.push(entry);
  for(const label of new Set([entry.name,...entry.parts,...entry.aliases]))own(label,entry);
 }
 /* a speaker label names a VNDB character when it is its name, one part of it or an alias that no other character shares */
 const owner=label=>{const set=partOwners.get(label);return set&&set.size===1?[...set][0]:null;};
 if(speakers){
  const counts=new Map();speakers.forEach(s=>{if(!unknown(s))counts.set(s,(counts.get(s)||0)+1);});
  for(const [label,n] of [...counts].sort((a,b)=>b[1]-a[1])){
   let c=owner(label);
   if(!c){if(n<5)continue;c={id:'name:'+label,name:label,parts:[label],aliases:[],gender:'',lines:0,firstSeen:null,from:{name:'script'}};characters.push(c);
    /* a script name is a name part too, so others' lines can be searched for it (春希くん) */
    own(label,c);}
   byLabel.set(label,c);if(!c.labels)c.labels=[];c.labels.push(label);
  }
 }
 /* lines and first appearance per character */
 const said=new Map();
 if(speakers)speakers.forEach((label,i)=>{const c=byLabel.get(label);if(!c)return;c.lines++;if(!c.firstSeen)c.firstSeen=at(i);const l=said.get(c)||[];l.push(lines[i]);said.set(c,l);});
 for(const c of characters)if(!c.firstSeen){const names=[...new Set([c.name,...c.parts,...c.aliases])].filter(n=>n.length>=2&&(n===c.name||owner(n)===c));const i=names.length?lines.findIndex(s=>names.some(n=>s.includes(n))):-1;if(i>=0)c.firstSeen=at(i);}
 /* the tic baseline is what the other speakers say, not the narration */
 const dialogue=speakers?lines.filter((s,i)=>byLabel.has(speakers[i])):[];
 const allEndings=endings(dialogue);
 for(const c of characters){
  const mine=said.get(c)||[];
  /* reading: the script's ruby for the full name, or for each part */
  const whole=readingOf(c.name),each=c.parts.map(readingOf);
  c.reading=whole||(each.every(Boolean)&&each.length>1?each.join(' '):'');if(c.reading)c.from.reading='ruby';
  if(mine.length){c.firstPerson=firstPersons(mine);if(c.firstPerson.length)c.from.firstPerson='script';
   const ownEndings=endings(mine),ownSet=new Map();for(const g of ownEndings)ownSet.set(g,(ownSet.get(g)||0)+1);
   const others=allEndings.filter(g=>{const k=ownSet.get(g);if(k){ownSet.set(g,k-1);return false;}return true;});
   c.tics=tics(ownEndings,others,mine.length,Math.max(1,dialogue.length-mine.length));if(c.tics.length)c.from.tics='script';}
 }
 /* how each speaker addresses the others: a name part with its suffix (保科君, 寧々ちゃん), the form used at least 3 times; a one-kanji
    name only with a suffix (凛さん), and never inside a longer word (リナ in カリナ) */
 for(const c of characters){
  const mine=said.get(c);if(!mine?.length)continue;const callsTo={};
  for(const other of characters){if(other===c)continue;
   const forms=new Map();
   for(const p of [...new Set([...other.parts,...other.aliases,other.name])].filter(p=>owner(p)===other))
    for(const s of mine){let from=0;for(;;){const i=s.indexOf(p,from);if(i<0)break;from=i+p.length;const rest=s.slice(from),prev=s.slice(0,i);
     if(/[ァ-ヺ一-鿿]$/.test(prev))continue;
     const suffix=SUFFIXES.find(x=>rest.startsWith(x))||'';if(!suffix&&(p.length<2||/^[ァ-ヺ一-鿿]/.test(rest)))continue;
     const form=p+suffix;forms.set(form,(forms.get(form)||0)+1);}}
   /* 綾地寧々さん holds 寧々さん too: the longer form wins a tie */
   const best=[...forms].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length)[0];if(best&&best[1]>=3)callsTo[other.name]=best[0];
  }
  if(Object.keys(callsTo).length){c.calls=callsTo;c.from.calls='script';}
 }

 /* terms: words the script gives ruby to, and katakana words it repeats, that are not names */
 const nameWords=new Set();for(const c of characters)for(const p of [c.name,...c.parts,...c.aliases,...(c.labels||[])])nameWords.add(p);
 const longNames=[...nameWords].filter(n=>n.length>=2);
 const terms=new Map(),add=(ja,kind,reading,from)=>{if(nameWords.has(ja)||longNames.some(n=>ja.includes(n)))return;const t=terms.get(ja)||{ja,kind,reading,from:{ja:from},count:0,firstSeen:null};if(reading&&!t.reading){t.reading=reading;t.from.reading='ruby';}terms.set(ja,t);};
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
 const termList=[...terms.values()].filter(t=>t.count>=(t.from.ja==='ruby'?1:5)).sort((a,b)=>rank[a.kind]-rank[b.kind]||b.count-a.count).slice(0,MAX_TERMS)
  .map(t=>({id:'term:'+t.ja,ja:t.ja,reading:t.reading||'',zh:'',kind:t.kind,count:t.count,firstSeen:t.firstSeen,from:t.from}));

 /* formerIds: the ids a character had before VNDB named it (name:寧々 while VNDB was not cached yet), so the user's edits follow it */
 const charList=characters.filter(c=>c.lines>0||c.firstSeen).sort((a,b)=>b.lines-a.lines).slice(0,MAX_CHARACTERS)
  .map(c=>({id:c.id,name:c.name,reading:c.reading||'',aliases:[...new Set([...c.aliases,...(c.labels||[]).filter(l=>l!==c.name)])].slice(0,12),zh:'',gender:c.gender,
   firstPerson:c.firstPerson||[],calls:c.calls||{},tics:c.tics||[],style:'',lines:c.lines,firstSeen:c.firstSeen,from:c.from,
   ...(c.id.startsWith('vndb:')?{formerIds:[...new Set([c.name,...c.parts,...(c.labels||[]),...c.aliases])].map(n=>'name:'+n)}:{})}));
 chineseNames(charList,bangumiCharacters);
 return {title:{ja:String(title.ja||''),zh:String(title.zh||'')},vndb:/^v\d+$/.test(vndb)?vndb:'',engine:String(engine||''),characters:charList,terms:termList,
  sources:{script:{lines:lines.length,scenes:Array.isArray(sizes)?sizes.length:0,speakers:given?'script':inferred?'text':''}}};
}

module.exports={build,chineseNames,inferSpeakers,speakerLabel,firstPersons,tics,endings,PRONOUNS,MAX_CHARACTERS,MAX_TERMS};
