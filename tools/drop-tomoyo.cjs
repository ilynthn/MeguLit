/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* The project's first code name was "tomoyo"; the code now says "megulit".

     node tools/drop-tomoyo.cjs --check            lists every tomoyo left that is not on the allow list (exit 1 when there is one)
     node tools/drop-tomoyo.cjs --write [paths…]   renames in the given files or folders (default: the whole repository)
     node tools/drop-tomoyo.cjs --collisions       lists names the rename would give to something that already exists

   The same goes for "tome", the code name before it: in the reader and the web pages (FULL below) every tome- class, id, variable,
   event and storage key is renamed; elsewhere only the JavaScript names (__tomeX, TomeX, tomeX). The hook protocol markers
   (ToMe_KRKR, ToMeTextPos, …), file and database names (tome_anki_links, TOMEBAK1, tome-takeover-…) and the product word ToMe stay: native
   programs and files on the user's machine already use them.

   What stays on purpose (ALLOWED below, or a line marked with @legacy-tomoyo):
   - the thanks to the author of the project that started this one, and the game "Tomoyo After";
   - the old names that are only read, so what the user saved before the rename still opens (ui-state keys, Anki tags and
     media names, old window titles);
   - recorded game and fixture data. */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..');

const ALLOWED=[
  /^AGENTS\.md$/,/^README\.md$/,/^THIRD-PARTY\.md$/,/^web\/credits\.json$/,/^web\/about\.js$/,/^The Seed\//,/^validation\/fixtures\/(?!.*\.case\.cjs$)/,
  /^services\/ui-state-keys\.cjs$/,/^validation\/ui-state-migration\.test\.cjs$/,
  /^tools\/drop-tomoyo\.cjs$/,/^validation\/legacy-project-name\.test\.cjs$/,
  /^core\/library\.cjs$/,
  /^preserved\/app\/about\.js$/,/^web\/reader\/modules\/about\.js$/,/^notes\.md$/,/^HANDOFF(?:-done)?\.md$/,/^docs\/bug-ledger\.md$/,/^validation\/credits-roll\.test\.cjs$/,/^validation\/reader-storage-names\.test\.cjs$/,/^web\/reader\/storage-names\.js$/,
  /* the Anki names in these files are the old ones on purpose: cards already in the user's Anki carry them */
  /^preserved\/app\/(?:anki|v4-config)\.cjs$/,/^validation\/(?:anki-[a-z-]+|saved-line-voice)\.test\.cjs$/,
];
const LEGACY_LINE=/@legacy-tomoyo/;
/* names that belong to the project the credits thank, or to its files; they are kept wherever they appear. The game 智代アフター
   (Tomoyo After) keeps its name too, as an id or a symbol (tomoyo-after, Reallive_tomoyo_after): it is a game, not the old code name */
const EXTERNAL=/tomoyo\.exe|com\.daishi\.tomoyo|46daishi\/tomoyo|tomoyo_full\.png|tomoyo on GitHub|GitHub 上的 tomoyo|GitHub の tomoyo|[Tt]omoyo[-_ ][Aa]fter/g;
/* the Anki names (tomoyo_megumin, tomoyo_g_…, tomoyo::…) are renamed by hand: the old ones stay recognised */
const ANKI=/tomoyo_|tomoyo::/;

/* longest and most specific first; every rule works on the text of one file */
const RULES=[
  /* megulit-about is the Alt+T about panel; the about dialog's own class keeps clear of its styles */
  [/\btome-about(?![-\w])/g,'megulit-about-modal'],
  [/tome-tomoyo-version/g,'megulit-version'],
  /* megulit-dialog-hidden already exists (bootstrap.js, host-surface.css) and means the box is gone for the reader host; the old class was toggled by v4.js */
  [/tomoyo-dialog-hidden/g,'megulit-dialog-text-hidden'],
  [/--tomoyo-/g,'--megulit-'],
  [/\btomoyo-/g,'megulit-'],
  [/(?<![A-Za-z0-9])tomoyo-/g,'megulit-'],
  [/__tomoyo/g,'__megulit'],
  [/TOMOYO_/g,'MEGULIT_'],
  [/\bTomoyo(?=[A-Z])/g,'MeguLit'],
  [/\btomoyo(?=[A-Z])/g,'megulit'],
  [/\btomoyo_/g,'megulit_'],
  [/\bTomoyo\b/g,'MeguLit'],
];

/* where a plain tome- is a name of the pages (not a file name, a mutex or a game id) */
const FULL=/^(?:web\/|core\/|tools\/|validation\/|preserved\/app\/|services\/anki-media\.cjs$)/;
const SKIP_TOME=/^(?:desktop|relay|site|setup|engine)\//;
const TOME_JS=[[/(['"`])tome\1(?=\s*\+)/g,'$1megulit$1'],[/\btome(?=\$\{)/g,'megulit'],[/--tome-/g,'--megulit-'],[/__TOME_/g,'__MEGULIT_'],[/__tome(?=[A-Z])/g,'__megulit'],[/\bTome(?=[A-Z])/g,'MeguLit'],[/\btome(?=[A-Z])/g,'megulit']];
const TOME_DASH=[/\btome-/g,'megulit-'];
const tomeRules=file=>SKIP_TOME.test(file)?[]:/^$/.test(file)||FULL.test(file)?[...TOME_JS,TOME_DASH]:TOME_JS;
const TOME_LEFT=file=>SKIP_TOME.test(file)?null:FULL.test(file)?/\btome\$\{|['"`]tome['"`]\s*\+|--tome-|\btome-|__TOME_|__tome[A-Z]|\bTome[A-Z]|\btome[A-Z]/:/\btome\$\{|['"`]tome['"`]\s*\+|--tome-|__TOME_|__tome[A-Z]|\bTome[A-Z]|\btome[A-Z]/;

function listFiles(paths){
  const args=['ls-files','-z','--cached','--others','--exclude-standard'];
  if(paths.length)args.push('--',...paths);
  return execFileSync('git',args,{cwd:ROOT,maxBuffer:1<<28}).toString('utf8').split('\0').filter(Boolean)
    .filter(f=>!/\.(?:png|jpe?g|webp|gif|ico|woff2?|ttf|otf|dll|exe|zip|db|sqlite|wav|mp3|ogg|bin|pdf)$/i.test(f));
}
/* the thanks pages keep tomoyo (the credited project) but their own names are renamed like everyone else's */
const CREDIT_PAGES=/^(?:web\/about\.js|web\/reader\/modules\/about\.js|preserved\/app\/about\.js|validation\/credits-roll\.test\.cjs)$/;
const allowed=file=>ALLOWED.some(re=>re.test(file))&&!CREDIT_PAGES.test(file);
function rename(text,file=''){
  const extra=file?tomeRules(file):[...TOME_JS,TOME_DASH];
  return text.split('\n').map(line=>{
    if(LEGACY_LINE.test(line)||ANKI.test(line))return line;
    const kept=[];let out=line.replace(EXTERNAL,m=>'\u0000'+kept.push(m)+'\u0000');
    for(const[re,to]of [...(CREDIT_PAGES.test(file)?[]:RULES),...extra])out=out.replace(re,to);
    return out.replace(/\u0000(\d+)\u0000/g,(_,n)=>kept[n-1]);
  }).join('\n');
}
function leftovers(file){
  let text;try{text=fs.readFileSync(path.join(ROOT,file),'utf8');}catch{return[];}
  const found=[],tome=TOME_LEFT(file);
  text.split('\n').forEach((line,i)=>{if(!LEGACY_LINE.test(line)&&((!CREDIT_PAGES.test(file)&&/tomoyo/i.test(line.replace(EXTERNAL,'')))||(tome&&tome.test(line))))found.push([i+1,line.trim().slice(0,160)]);});
  return found;
}

function main(argv){
  const mode=argv[0],paths=argv.slice(1);
  if(mode==='--check'){
    let bad=0;
    for(const file of listFiles(paths)){if(allowed(file))continue;for(const[n,line]of leftovers(file)){bad++;console.log(file+':'+n+': '+line);}}
    console.log(bad?bad+' left':'none left');return bad?1:0;
  }
  if(mode==='--write'){
    let files=0,lines=0;
    for(const file of listFiles(paths)){
      if(allowed(file))continue;
      const full=path.join(ROOT,file);let text;try{text=fs.readFileSync(full,'utf8');}catch{continue;}
      if(!/tomoyo|tome/i.test(text))continue;
      const next=rename(text,file);if(next===text)continue;
      fs.writeFileSync(full,next);files++;lines+=text.split('\n').filter((l,i)=>l!==next.split('\n')[i]).length;
    }
    console.log('changed '+files+' files, '+lines+' lines');return 0;
  }
  if(mode==='--collisions'){
    const names=new Map(),existing=new Set();
    for(const file of listFiles(paths)){
      if(allowed(file))continue;let text;try{text=fs.readFileSync(path.join(ROOT,file),'utf8');}catch{continue;}
      for(const m of text.matchAll(/[A-Za-z0-9_$.-]*(?:[Tt]omoyo|\btome-|__tome|__TOME_|Tome[A-Z]|tome[A-Z])[A-Za-z0-9_$-]*/g)){
        const to=rename(m[0],file);if(to!==m[0])names.set(m[0],to);
      }
      for(const m of text.matchAll(/(?:--)?[A-Za-z_$][A-Za-z0-9_$-]*/g))existing.add(m[0]);
    }
    let clash=0;
    for(const[from,to]of names){const bare=to.replace(/^[^A-Za-z_$-]+/,'');if(existing.has(bare)){clash++;console.log(from+' -> '+to+'  (already used)');}}
    console.log(names.size+' names, '+clash+' clash');return clash?1:0;
  }
  console.log('usage: node tools/drop-tomoyo.cjs --check | --write [paths] | --collisions');return 2;
}
if(require.main===module)process.exitCode=main(process.argv.slice(2));
module.exports={rename,RULES,ALLOWED};
