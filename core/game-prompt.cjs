// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 the per-game translation prompt (Alt+T 「自定义翻译提示词（本作品）」, data/config/game-translation-prompts.json),
   written from the game profile (core/game-memory.cjs) when the user has written none. Owner: 「启用api的话自动根据游戏写好提示词
   写进独立提示词里面啊」. What the user wrote is never replaced: a newer draft is offered as lines to append (Alt+T card).

   The prompt goes with every request (it follows the system prompt, so the provider caches it); the excerpt each line carries
   (core/game-memory.cjs excerpt) adds the details of whoever is on screen. So the prompt holds the main cast and the fixed
   renderings only, short. */
const fs=require('node:fs'),path=require('node:path');
const LIMITS={characters:10,calls:3,terms:24,chars:1500};
const MARK={zh:'【由游戏档案自动生成，可直接修改】',en:'[Written from the game profile; edit freely]'};
const GENDER={zh:{m:'男',f:'女'},en:{m:'male',f:'female'}};

/* view: core/game-memory.cjs view() of a profile; lang: the translation language ('en' or Chinese); title: the game's name.
   Returns '' when the profile has nothing worth a prompt. */
function draft(view,{lang='zh',title=''}={}){
 if(!view)return '';
 const en=lang==='en',L=en?'en':'zh';
 const cast=(view.characters||[]).filter(c=>c.name&&(c.lines>0||c.edited)).sort((a,b)=>(b.edited===true)-(a.edited===true)||(b.lines||0)-(a.lines||0)).slice(0,LIMITS.characters);
 const names=new Set(cast.map(c=>c.name));
 const person=c=>{
  const bits=[];
  const head=c.name+(c.reading&&c.reading!==c.name?(en?` (${c.reading}`:`（${c.reading}`):'')+(c.gender&&GENDER[L][c.gender]?(c.reading&&c.reading!==c.name?(en?', ':'，'):(en?' (':'（'))+GENDER[L][c.gender]:'')+((c.reading&&c.reading!==c.name)||GENDER[L][c.gender]?(en?')':'）'):'');
  if(!en&&c.zh&&c.zh!==c.name)bits.push(`译作「${c.zh}」`);
  if(c.firstPerson?.length)bits.push(en?`refers to self as ${c.firstPerson.map(x=>'「'+x+'」').join('/')}`:`自称${c.firstPerson.map(x=>'「'+x+'」').join('、')}`);
  const calls=Object.entries(c.calls||{}).filter(([who])=>names.has(who)).slice(0,LIMITS.calls);
  if(calls.length)bits.push(en?'calls '+calls.map(([who,form])=>`${who} 「${form}」`).join(', '):'称呼'+calls.map(([who,form])=>`${who}为「${form}」`).join('、'));
  if(c.tics?.length)bits.push(en?`habitual endings ${c.tics.slice(0,3).map(x=>'「'+x+'」').join(' ')}`:`口癖${c.tics.slice(0,3).map(x=>'「'+x+'」').join('')}`);
  if(c.style)bits.push(c.style);
  return '- '+head+(bits.length?(en?': ':'：')+bits.join(en?'; ':'；'):'');
 };
 /* terms: the ones with a fixed rendering first (user's or the profile's), then names of places, groups and things and the words
    the script glosses with ruby (大崩落 read グラン・フォルテ). A katakana word the builder could not type is left out: most are
    loanwords (ベッド, ワイン), which need no rule; the excerpt still sends it with the lines it appears in. */
 const terms=(view.terms||[]).filter(t=>t.ja&&!names.has(t.ja)&&t.kind!=='reading'&&(t.zh||t.edited||['name','place','org','item'].includes(t.kind)||(t.kind==='term'&&t.reading))).sort((a,b)=>(!!b.zh-!!a.zh)||(b.edited===true)-(a.edited===true)||(b.count||0)-(a.count||0)).slice(0,LIMITS.terms);
 const fixed=en?[]:terms.filter(t=>t.zh),plain=terms.filter(t=>en||!t.zh);
 const out=[MARK[L]];
 if(title)out.push(en?`Game: ${title}`:`游戏：${title}`);
 const sections=[];
 if(cast.length)sections.push([en?'Characters (keep names and forms of address the same in every line):':'人物（人名和称呼全篇保持一致）：',cast.map(person)]);
 if(fixed.length)sections.push([en?'Glossary:':'术语对照：',fixed.map(t=>`- ${t.ja} → ${t.zh}`)]);
 if(plain.length)sections.push([en?'Proper nouns (render each the same way every time):':'专有名词（每次译法保持一致）：',[plain.map(t=>t.ja+(t.reading&&t.reading!==t.ja?(en?` (${t.reading})`:`（${t.reading}）`):'')).join(en?', ':'、')]]);
 if(!sections.length)return '';
 const render=()=>[...out,...sections.flatMap(([head,lines])=>lines.length?[head,...lines]:[])].join('\n');
 /* over the length: drop from the end of the longest section, never the headings */
 while(render().length>LIMITS.chars){const s=sections.filter(([,lines])=>lines.length).sort((a,b)=>b[1].join('').length-a[1].join('').length)[0];if(!s)break;
  if(s[1].length===1&&s[1][0].includes(en?', ':'、')){const parts=s[1][0].split(en?', ':'、');parts.pop();s[1][0]=parts.join(en?', ':'、');if(!parts.length)s[1].pop();}else s[1].pop();}
 return render();
}

/* the lines of `next` that `current` does not have yet (by their text, the mark line left out): what the Alt+T card offers */
function newLines(current,next){
 const have=new Set(String(current||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean));
 const lines=String(next||'').split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!have.has(s)&&s!==MARK.zh&&s!==MARK.en);
 /* a section heading (人物：, Glossary:) only with something new under it */
 const heading=s=>/[：:]$/.test(s);
 return lines.filter((s,i)=>!heading(s)||(lines[i+1]!==undefined&&!heading(lines[i+1])));
}

/* data/config/game-translation-prompts-auto.json: per work key, the last draft written ({text, at}) and a newer one offered
   ({suggestion}) or set aside by the user ({ignored}). A prompt equal to the last draft was not edited and may be updated. */
function autoFile(folder){return path.join(folder,'game-translation-prompts-auto.json');}
function readAuto(folder){try{const v=JSON.parse(fs.readFileSync(autoFile(folder),'utf8').replace(/^﻿/,''));return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}}
function writeAuto(folder,value){fs.mkdirSync(folder,{recursive:true});const f=autoFile(folder),tmp=f+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,JSON.stringify(value,null,1));fs.renameSync(tmp,f);}

/* what to do with a new draft for one work key:
   - no prompt, or the prompt is the last draft unchanged: write the new draft (action 'write')
   - the user wrote or edited it: offer the lines it lacks (action 'suggest'), unless they are the ones set aside before
   - otherwise nothing */
function decide(current,auto={},text){
 if(!text)return {action:'none'};
 const mine=String(current||'').trim();
 if(!mine||mine===String(auto.text||'').trim())return mine===text.trim()?{action:'none'}:{action:'write',text};
 const lines=newLines(mine,text);
 if(!lines.length)return {action:'none'};
 if(auto.ignored&&newLines(auto.ignored,lines.join('\n')).length===0)return {action:'none'};
 return {action:'suggest',lines};
}

module.exports={draft,newLines,decide,readAuto,writeAuto,autoFile,MARK,LIMITS};
