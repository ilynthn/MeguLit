// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {isDeepStrictEqual} = require('node:util');
const key = text => String(text || '').normalize('NFC').replace(/\s+/gu,'');
/* how many single-character edits turn one label into the other */
const edits = (a,b) => {
  let row = Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    const next=[i];
    for (let j=1;j<=b.length;j++) next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1));
    row=next;
  }
  return row[b.length];
};
const labels = option => [option.text,...Object.values(option.langs || {})];
const isBody = row => row?.kind === 'dialogue' || row?.kind === 'narration' || row?.kind === 'monologue' ||
  (row?.kind === 'unknown' && row.role === 'body');
const roleOf = row => isBody(row) ? 'body' : row.kind==='speaker-name' ? 'ui' : row.kind;
const simplified = langs => langs?.['zh-Hans'] || langs?.['zh-hans'] || langs?.['zh-CN'] || langs?.['zh-cn'] || langs?.zh || '';
const accepts = (row, choice, selectedBody) => row
  ? isBody(row) || (choice && row.kind === 'choice')
  : selectedBody;

// A name in a selected packet is evidence only for literal, visible script rows.
const fixedName = row => !row.hiddenName && !row.speakerRef && !row.speakerTemplate &&
  !row.refs?.length && !row.branches?.length && !row.condition && !row.conditional;
const hasActor = row => row?.kind==='dialogue' && row.speaker && row.speaker!=='unknown' &&
  !/^[?？]+$/u.test(row.speaker) && fixedName(row);

// Ranges are measured against the displayed UTF-16 text. A zero-width
// name immediately before a ruby moves the start, but one after it must
// not extend the end. The cached row always retains its script offsets.
function reproject(row,text,project) {
  const ranges = spans => spans.map(s=>({...s,start:project(s.start,true),end:project(s.end,false)})).filter(s=>s.end>s.start);
  const cues = items => items.map(({beforeRef,...c})=>Number.isInteger(c.at)
    ? {...c,at:project(c.at,!beforeRef)} : c);
  return {...row,text,...(row.colors && {colors:ranges(row.colors)}),...(row.readings && {readings:ranges(row.readings)}),
    ...(row.effects && {effects:ranges(row.effects)}),
    ...(row.voiceTracks && {voiceTracks:cues(row.voiceTracks)}),
    ...(row.controls && {controls:cues(row.controls)})};
}

// Keep a sequence of literal alternatives. Independent conditions need space
// proportional to the script, even when they allow many combinations at runtime.
function conditional(row) {
  const parts = [];
  let last = 0;
  for (const branch of row.branches) {
    const literal = row.text.slice(last,branch.start);
    parts.push({literal, prefix:key(literal), options:branch.options.map(text=>({text,key:key(text)}))});
    last = branch.end;
  }
  const tail = row.text.slice(last);
  return observed => {
    const misses = new Set();
    function match(i, at) {
      if (i === parts.length) return observed.slice(at) === key(tail) ? [] : null;
      const memo = i+'/'+at, part = parts[i];
      if (misses.has(memo) || !observed.startsWith(part.prefix,at)) return null;
      at += part.prefix.length;
      for (const option of part.options) {
        if (!observed.startsWith(option.key,at)) continue;
        const rest = match(i+1,at+option.key.length);
        if (rest) return [option.text,...rest];
      }
      misses.add(memo);
      return null;
    }
    const selected = match(0,0);
    if (!selected) return null;
    const text = selected.map((s,i)=>parts[i].literal+s).join('')+tail;
    function project(offset) {
      let delta = 0;
      for (const [i,b] of row.branches.entries()) {
        if (offset <= b.start) break;
        if (offset < b.end) return b.start+delta+Math.min(offset-b.start,selected[i].length);
        delta += selected[i].length-(b.end-b.start);
      }
      return offset+delta;
    }
    return reproject(row,text,project);
  };
}

const fixedLength = row => key(row.text).length -
  row.refs.reduce((n,r,i) => r.joined && i && row.refs[i-1].start===r.start
    ? n : n + key(row.text.slice(r.start,r.end)).length, 0);

// A family name followed directly by a given name has an observable
// combined span, but no observable split. Both refs point to that span.
// Do not let a less specific template take the line (and its voice)
// just because it can swallow the greeting as a name.
function joinedReferences(row,parts) {
  const slots=[];
  // Punctuation alone cannot anchor a run of variables. Repeated keys
  // require checking individual values, which a joined span cannot prove.
  if (!parts.some(p=>/[\p{L}\p{N}]/u.test(p)) ||
      new Set(row.refs.map(r=>r.ref)).size!==row.refs.length) return ()=>null;
  for (let i=0;i<row.refs.length;i++) {
    const first=i;
    while(i+1<row.refs.length && !parts[i+1]) i++;
    if (first===i) slots.push(row.refs[i]);
    else {
      const group=row.refs.slice(first,i+1);
      slots.push({start:group[0].start,end:group.at(-1).end,ref:Symbol(),group});
    }
  }
  const match=referenced({...row,refs:slots});
  return (observed,source)=>{
    const hit=match(observed,source);
    if (!hit) return null;
    const refs=[];
    for (const slot of hit.refs) {
      const {group,start,end}=slot;
      if (!group) { refs.push(slot); continue; }
      if (Array.from(key(hit.text.slice(start,end))).length < group.length) return null;
      for (const r of group) refs.push({...r,start,end,joined:true});
    }
    return {...hit,refs};
  };
}

// Match bounded substitutions between fixed literals. Do not backtrack across
// possible names or treat an all-variable message as a match for arbitrary UI.
function referenced(row) {
  const parts=[];
  let prev=0;
  for(const ref of row.refs){
    parts.push(key(row.text.slice(prev,ref.start)));
    prev=ref.end;
  }
  parts.push(key(row.text.slice(prev)));
  if (parts.slice(1,-1).includes('')) return joinedReferences(row,parts);
  return (observed,source)=>{
    if(!observed.startsWith(parts[0])||!observed.endsWith(parts.at(-1))||!parts.some(Boolean))return null;
    let at=parts[0].length;
    const refs=[],values=new Map();
    let text='',from=0,offsets;
    for(const [i,{ref}] of row.refs.entries()){
      const tail=parts[i+1];
      const end=i===row.refs.length-1?observed.length-tail.length:tail?observed.indexOf(tail,at+1):-1;
      if(end<=at||end-at>64)return null;
      const value=observed.slice(at,end);
      if(values.has(ref)&&values.get(ref)!==value)return null;
      values.set(ref,value);
      const slot=row.refs[i];
      text+=row.text.slice(from,slot.start);
      from=slot.end;
      const start=text.length;
      // Lookup ignores whitespace. Preserve internal spaces of observed
      // names as well as authored line breaks outside the substitution.
      if(source!==observed){
        if(!offsets){
          source=String(source).normalize('NFC');
          offsets=[];
          for(let j=0;j<source.length;j++)if(!/\s/u.test(source[j]))offsets.push(j);
        }
        text+=source.slice(offsets[at],offsets[end-1]+1);
      }else text+=value;
      refs.push({...slot,start,end:text.length});
      at=end+tail.length;
    }
    function project(offset,right){
      let delta=0;
      for(const [i,slot] of row.refs.entries()){
        if(offset<slot.start||(!right&&offset===slot.start))break;
        delta=refs[i].end-slot.end;
      }
      return offset+delta;
    }
    return {...reproject(row,text+row.text.slice(from),project),refs};
  };
}

class ScriptLineSync {
  constructor(scripts) {
    this.byText = new Map();
    this.officialById = new Map();
    this.hasScriptLines = false;
    this.conditionals = [];
    this.comments = new Map();
    this.groups = [];
    this.rows = [];
    this.position = -1;
    this.partialAnchor = null;
    let start = 0;
    for (const scene of scripts) {
      const rows = scene.records || scene.lines;
      for (const row of rows) {
        this.rows[start+row.index] = row;
        if(isBody(row)||row.kind==='choice')this.hasScriptLines=true;
        if(row.official && simplified(row.langs)) this.officialById.set(row.id,row);
        if (row.kind !== 'comment' && row.branches?.length) this.conditionals.push({match:conditional(row),position:start+row.index});
        if (row.refs?.length) {
          if (isBody(row) || row.kind==='template') {
            const literals = fixedLength(row);
            this.conditionals.push({match:referenced(row),position:start+row.index,literals});
          }
          continue;
        }
        const forms = [row.text, ...Object.values(row.langs || {}), ...(row.aliases || [])];
        for (const text of new Set(forms.map(key).filter(Boolean))) {
          if (row.kind === 'comment') {
            this.comments.set(text,{row,position:start+row.index});
            continue;
          }
          if (!this.byText.has(text)) this.byText.set(text, []);
          this.byText.get(text).push({row, position:start+row.index});
        }
      }
      for (const group of scene.choices || []) this.groups.push({...group, after:start+group.after});
      start += rows.length;
    }
  }
  // Read an already identified line without advancing the cursor. An equal label
  // elsewhere in the story is insufficient evidence for a particular branch.
  languageRow(text, role, id, option, project) {
    let rows = this.byText.get(key(text))?.filter(({row}) =>
      (role === 'choice' ? row.kind === 'choice' : isBody(row)) &&
      (!id || id === 'unknown' || row.id === id) &&
      (role !== 'choice' || (!option?.choiceGroup || row.choiceGroup === option.choiceGroup) &&
        (option?.target == null || row.target === option.target) && (!option?.targetKind || row.targetKind === option.targetKind)));
    if (!rows?.length) return null;
    // Repeated originals can have different translations on different branches.
    // Compare the projected rows before accepting a text-only match.
    if (project) rows = rows.map(r => ({...r,row:project(r.row)}));
    if (role === 'choice') {
      const active = new Set(this.groups.filter(g => g.after === this.position).map(g => g.id));
      const options = rows.filter(({row}) => active.has(row.choiceGroup));
      if (options.length === 1) return options[0].row;
    } else {
      const current = rows.find(r => r.position === this.position);
      if (current) return current.row;
    }
    const first = rows[0].row;
    return rows.every(({row}) => row.text === first.text && row.lang === first.lang &&
      isDeepStrictEqual(row.langs, first.langs)) ? first : null;
  }
  // Only the reader of the installed localization can declare a pair official. Looking up a
  // menu or a delayed translation must never advance the script cursor to that occurrence.
  officialTranslation(text,role,id) {
    const observed=key(text);
    const acceptsRole=row=>!role || (role==='line' ? isBody(row)||row.kind==='choice' : roleOf(row)===role);
    if(id!=null){
      const row=this.officialById.get(id);
      return row && acceptsRole(row) && (!observed || key(row.text)===observed) ? simplified(row.langs) : '';
    }
    const candidates=this.byText.get(observed)?.filter(({row})=>acceptsRole(row) && key(row.text)===observed);
    if(!candidates?.length)return '';
    const translation=({row})=>row.official ? simplified(row.langs) : '';
    if(role==='line' || role==='body'){
      const current=candidates.find(c=>isBody(c.row)&&c.position===this.position);
      if(current)return translation(current);
    }
    let matches=candidates;
    if(role!=='ui' && candidates.length>1 && candidates.some(c=>c.row.kind==='choice')){
      const active=new Set(this.groups.filter(g=>g.after===this.position).map(g=>g.id));
      const options=candidates.filter(c=>active.has(c.row.choiceGroup));
      if(options.length)matches=options;
    }
    const first=translation(matches[0]);
    return first && matches.every(c=>translation(c)===first) ? first : '';
  }
  // find() may choose the first line ahead of the cursor for rendering. That
  // is not proof of the take when the same sentence occurs in other scenes.
  ambiguousVoice(text) {
    if (this.namedAnchor === this.position) return false;
    const observed=key(text), current=this.currentRow;
    const different=row=>isBody(row)&&row.voice!==current?.voice;
    if (this.byText.get(observed)?.some(({row})=>different(row))) return true;
    if (!current || !this.conditionals.length) return false;
    // Expanded names never enter byText. Only equally specific templates
    // compete, while authored alternatives are as specific as literals.
    this.voiceCandidates ??= Map.groupBy(this.conditionals,c=>c.literals ?? Infinity);
    const score=current.refs?.length ? fixedLength(current) : Infinity;
    return !!this.voiceCandidates.get(score)?.some(({position,match})=>
      position!==this.position && different(this.rows[position]) && match(observed,text));
  }
  find(text, preferBody = false) {
    const observed = key(text), exact = this.byText.get(observed);
    const next = candidates => candidates?.find(c => c.position >= this.position) || candidates?.[0];
    const literal = next(preferBody ? exact?.filter(c => isBody(c.row)) : exact);
    if (literal) return literal;
    // A short template such as 「<name>」 can absorb an entire sentence.
    // Prefer the most literal match, then the next occurrence in script order.
    let first = null, ahead = null, nonBody = null, best = -1;
    for (const candidate of this.conditionals) {
      const score = candidate.literals ?? Infinity;
      if (score < best || (score === best && ahead)) continue;
      const row = candidate.match(observed,text);
      if (!row) continue;
      const hit = {row,position:candidate.position};
      if (preferBody && !isBody(row)) { nonBody ||= hit; continue; }
      if (score > best) {
        first = hit;
        ahead = null;
        best = score;
      }
      if (hit.position >= this.position) {
        if (score === Infinity) return hit;
        ahead = hit;
      }
    }
    return ahead || first || next(exact) || nonBody || this.comments.get(observed) || null;
  }
  // Include localized forms, counting each authored row only once. A
  // setter that reports just these words cannot distinguish two takes.
  multipleBodies(text) {
    let found=false;
    for(const {row} of this.byText.get(key(text))||[]){
      if(!isBody(row))continue;
      if(found)return true;
      found=true;
    }
    return false;
  }
  // Check the displayed line and its literal successor without advancing
  // the cursor. The local index resets when the scene changes.
  nextLiteralBody(previous,text) {
    const row=this.currentRow, next=this.rows[this.position+1];
    const fixed=r=>isBody(r) && !r.condition && !r.conditional && !r.branches?.length && !r.refs?.length;
    return this.partialAnchor===this.position && fixed(row) && fixed(next) &&
      next.index===row.index+1 && row.text===previous && next.text===text;
  }
  /* a text the script holds only as a speaker name (no line of any other kind has it) */
  nameOnly(text) {
    const rows = this.byText.get(key(text));
    return !!rows && rows.every(c => c.row.kind === 'speaker-name');
  }
  // A selected text stream may deliver several widgets in one packet.
  // Keep an authored multiline sentence whole. Only separate widgets
  // identified by this script, never infer names from quotes or length.
  readingPacket(text, speakersOnly=false) {
    if (typeof text!=='string') return null;
    // Some transports concatenate the label and the utterance. A quote
    // alone is never evidence. A literal script row takes precedence.
    if (!text.includes('\n')) {
      const at=text.search(/[「『（(]/u);
      if (at<=0 || this.byText.has(key(text))) return null;
      const speaker=text.slice(0,at).trim(),source=text.slice(at);
      const row=this.find(source,true)?.row;
      return hasActor(row) && speaker===row.speaker && source===row.text ? {source,labels:[]} : null;
    }
    const whole=key(text), authored=this.byText.get(whole)?.filter(c=>isBody(c.row));
    // Preserve authored line breaks. Joining a name and a line can also
    // collide with an unrelated single-line sentence from a different actor.
    const literal=authored?.flatMap(({row})=>[row.text,...Object.values(row.langs||{})]).filter(t=>key(t)===whole);
    if (literal?.some(t=>t.includes('\n'))) return null;
    const lines=text.split(/\r?\n/).filter(s=>s.trim());
    if (lines.length<2) return null;
    // Ordinary script matching may remove a confirmed name, never consume
    // a menu or advance a choice group as a side effect.
    if (speakersOnly && lines.some(line=>this.byText.get(key(line))?.some(c=>c.row.kind==='choice'))) return null;
    // A name plus a line may also be an alias. Never split a button pair.
    const buttons=lines.every(line=>this.byText.get(key(line))?.some(c=>c.row.kind==='choice'));
    if (lines.length===2 && !buttons) {
      const names=lines.filter(line=>this.byText.get(key(line))?.some(c=>c.row.kind==='speaker-name' && c.row.text===line));
      if (names.length===1) {
        const source=lines.find(line=>line!==names[0]);
        const speaker=names[0];
        const named=!literal?.length && this.namedRepeat(source,speaker);
        // Only script reading can select a recording by name. Ordinary
        // matching still knows who spoke, but has no confirmed row or cue.
        if (named) return speakersOnly ? {source,labels:[],conflict:speaker} : {source,labels:[],named};
        if (this.conflictingTake(source,speaker,literal?.length?text:source))
          return {source,labels:[],conflict:speaker};
      }
    }
    if (authored?.length) return null;
    // A button can be a character name or share its label with a resource.
    // Resolve the complete screen before classifying individual lines.
    if (buttons) {
      const panel=this.readingPanel(lines);
      if (panel) return {source:'',labels:lines,panel};
    }
    const labels=[],body=[];
    for (const line of lines) {
      const hits=this.byText.get(key(line));
      if (hits?.every(c=>c.row.kind==='speaker-name')) continue;
      if (hits?.every(c=>c.row.kind==='choice')) labels.push(line);
      else body.push(line);
    }
    // Route labels can be character names. Require the adjacent line
    // itself to confirm which name belongs to this packet.
    if (body.length>1) for (const i of [0,body.length-1]) {
      const name=key(body[i]);
      const tagged=this.byText.get(name)?.some(c=>c.row.kind==='speaker-name');
      const source=(i===0?body.slice(1):body.slice(0,-1)).join('\n');
      if (!tagged && !this.byText.has(key(source))) continue;
      const row=this.find(source,true)?.row;
      // Some scripts store only the actor column on an utterance.
      if (tagged ? isBody(row)&&key(row.speaker)===name :
          hasActor(row)&&row.speaker===body[i]&&row.text===source) return {source,labels};
    }
    if (body.length===lines.length) return null;
    const source=body.join('\n');
    if (body.length && !isBody(this.find(source,true)?.row)) return null;
    return {source,labels};
  }
  readingPanel(labels) {
    if (!labels.length) return null;
    const group=this.choiceGroup(labels,true);
    if (!group || group.options.length<2 || labels.length===1 && (!this.currentRow || group.after!==this.position)) return null;
    return {options:group.options.map(o=>o.text),display:this.displayOptions(group,labels),group};
  }
  // 2026-12-22 a message window that keeps its text over a click wait (TyranoScript's [l]) shows the rows on both sides of the
  // wait as one message: the body row the cursor is on, then the next body rows of the same speaker, nothing between them but
  // speaker names. Only a page that reads its own line asks (hook-native emitSource, origin web or rpgm); the cursor moves to
  // the last row, whose voice is the one still to play. Ranges are moved onto the observed text.
  continued(text) {
    const first = this.rows[this.position], observed = key(text);
    if (!isBody(first) || first.refs?.length || first.branches?.length) return null;
    const head = key(first.text);
    if (!head || observed === head || !observed.startsWith(head)) return null;
    const parts = [first];
    let joined = head, last = this.position;
    for (let p = this.position + 1; p < this.rows.length && joined.length < observed.length; p++) {
      const row = this.rows[p];
      if (row?.kind === 'speaker-name') continue;
      if (!isBody(row) || row.refs?.length || row.branches?.length || row.condition || (row.speaker || '') !== (first.speaker || '')) return null;
      const k = key(row.text);
      if (!k || !observed.startsWith(k, joined.length)) return null;
      parts.push(row);
      joined += k;
      last = p;
    }
    if (joined !== observed || parts.length < 2) return null;
    // a character of the rows' text, counted without spaces, sits at that count in the observed text
    const at = [], seen = [...String(text)];
    let unit = 0;
    for (const ch of seen) { if (!/\s/u.test(ch)) at.push(unit); unit += ch.length; }
    at.push(unit);
    const ranges = (name, move) => {
      const out = [];
      let before = 0;
      for (const row of parts) {
        const chars = [...row.text], units = [];
        let u = 0, n = 0;
        for (const ch of chars) { units.push([u, n]); u += ch.length; if (!/\s/u.test(ch)) n++; }
        units.push([u, n]);
        const project = offset => { const hit = units.find(([x]) => x >= offset) || units.at(-1); return at[Math.min(before + hit[1], at.length - 1)]; };
        for (const item of row[name] || []) out.push(move(item, project));
        before += [...key(row.text)].length;
      }
      return out.length ? out : null;
    };
    const span = (s, project) => ({...s, start: project(s.start), end: project(s.end)});
    const cue = (c, project) => Number.isInteger(c.at) ? {...c, at: project(c.at)} : c;
    const row = {...this.rows[last], text};
    for (const [name, move] of [['colors', span], ['readings', span], ['effects', span], ['voiceTracks', cue], ['controls', cue]]) {
      const moved = ranges(name, move);
      if (moved) row[name] = name === 'controls' || name === 'voiceTracks' ? moved : moved.filter(s => s.end > s.start);
      else delete row[name];
    }
    this.previousPosition = this.partialAnchor;
    this.partialAnchor = this.position = last;
    this.currentRow = row;
    return row;
  }
  observe(text, preferBody = false, named = null, conflict = null) {
    // The observed words and name are known, the script position is not.
    // No row id or cue: scriptFields suppresses text-index voice fallback.
    if (conflict) {
      this.namedAnchor=undefined;
      this.partialAnchor=null;
      return {kind:'dialogue',text,speaker:conflict};
    }
    const hit = named || this.find(text, preferBody);
    this.namedAnchor = named?.position;
    if (isBody(hit?.row)) {
      if (hit.position !== this.position) this.previousPosition = this.partialAnchor;
      this.partialAnchor = this.position = hit.position;
      this.currentRow = hit.row;
    }
    return hit?.row;
  }
  namedAt(row,position) {
    const name=this.rows[position-1];
    return name?.kind==='speaker-name' && name.index===row.index-1 &&
      name.text===row.speaker && fixedName(name);
  }
  conflictingTake(source,speaker,lookup) {
    const hit=this.find(lookup,true), row=hit?.row;
    if (!hasActor(row)) return false;
    // The last occurrence can survive loss of the anchor after an unknown
    // line. A duplicate in another scene then rules out even a same-name cue.
    if (row.speaker===speaker && !(this.position===hit.position && this.partialAnchor===null)) return false;
    return this.byText.get(key(source))?.some(({row:r,position})=>
      r!==row && hasActor(r) && r.text===source && r.speaker===speaker && this.namedAt(r,position));
  }
  // Keep the normal lookup's scene and run. A visible speaker in the same
  // packet may identify one take, never a different spelling or a branch.
  namedRepeat(source,speaker) {
    const hit=this.find(source,true), row=hit?.row;
    if (!isBody(row) || row.text!==source) return null;
    const run=[row,...this.alternatives(row,hit.position)];
    if (run.length<2 || run.some(r=>!hasActor(r) || r.text!==source)) return null;
    const matches=run.filter(r=>r.speaker===speaker);
    if (matches.length!==1 || matches[0].index<row.index) return null;
    const match=matches[0];
    // The same actor can repeat the line in another scene. Require a local
    // observation before treating this occurrence as a particular recording.
    if (this.byText.get(key(source))?.some(c=>isBody(c.row) && c.row!==match && c.row.speaker===speaker)) {
      const previous=hit.position-(this.rows[hit.position-1]?.kind==='speaker-name'?2:1);
      if (this.namedAnchor!==hit.position &&
          (previous<hit.position-row.index || this.partialAnchor!==previous)) return null;
    }
    const position=hit.position+match.index-row.index;
    if (!this.namedAt(match,position)) return null;
    return {row:match,position};
  }
  // A hook redraw and the next identical sentence have the same text. Keep
  // the existing cursor for the reader, but do not claim that the text alone
  // identified an actor or a particular recording. Likewise, either arm of
  // an authored condition may print the same words after substitution.
  *alternatives(row,position) {
    if (!isBody(row) || (position==null && this.currentRow !== row)) return;
    position ??= this.position;
    const start = position - row.index, observed = key(row.text);
    for (const step of [-1, 1]) {
      let adjacent = true;
      for (let p = position + step; p >= start && p < this.rows.length; p += step) {
        const other = this.rows[p];
        if (other?.index !== p - start) break;
        if (other.kind === 'speaker-name') continue;
        if (!isBody(other)) break;
        const branch = row.condition?.at != null && row.condition.at === other.condition?.at;
        if (!adjacent && !branch) break;
        let match;
        if (other.refs?.length) {
          // Adjacent substitutions can hide a repeat even when their
          // expanded text is absent from the script. A broader wildcard
          // already lost to the more specific match in find().
          if (branch || row.refs?.length && fixedLength(other) === fixedLength(row))
            match = referenced(other)(observed,row.text);
        } else if (key(other.text) === observed) match = other;
        if (match) yield match;
        else if (branch) adjacent = false;
        else break;
      }
    }
  }
  /* the one choice group right after the current line, its conditional options left out; null when the script says anything else */
  choiceAfterLine() {
    const row = this.currentRow || this.rows[this.position];
    if (!isBody(row)) return null;
    const after = this.groups.filter(g=>g.after===this.position);
    if (after.length !== 1 || after[0].partial) return null;
    const options = after[0].options.filter(o=>!o.conditional);
    return options.length>=2 ? {...after[0],options} : null;
  }
  /* the choice group whose labels the picture shows, read by the OCR (素晴らしき日々: the options are pictures, and the script comes back
     to the same choice after each of them, so no line stands right before it): at least two rows, and half of the options, are its
     labels in the script's order, one of them read exactly. Groups with the same labels are one screen to the reader; two different
     ones are no answer. */
  choiceOnPicture(rows) {
    const letters = t => [...key(t).replace(/[^\p{L}\p{N}]/gu,'')];
    const seen = rows.map(letters).filter(k=>k.length>1), hits = [];
    for (const g of this.groups) {
      const options = g.partial ? [] : g.options.filter(o=>!o.conditional);
      if (options.length<2) continue;
      const names = options.map(o=>labels(o).map(letters).filter(n=>n.length));
      let last=-1, found=0, exact=false, ordered=true;
      for (const k of seen) {
        /* a row is the option it is nearest to: 「局島の教室へ」 is 高島の教室へ, not 自分の教室へ */
        const far = names.map(list=>Math.min(...list.map(n=>{const d=edits(n,k);return d<=Math.floor(n.length/3)?d:Infinity;})));
        const best = Math.min(...far), at = far.indexOf(best);
        if (best===Infinity || far.lastIndexOf(best)!==at) continue;
        if (at<=last) ordered=false;
        last=at; found++;
        if (!best && k.length>2) exact=true;
      }
      if (ordered && exact && found>1 && found*2>=options.length) hits.push({...g,options});
    }
    const unit = g => g.options.map(o=>key(o.text)).join('\n');
    if (!hits.length || hits.some(g=>unit(g)!==unit(hits[0]))) return null;
    return hits.find(g=>g.after===this.position) || hits[0];
  }
  /* the choice group the script puts right after the current line, when `text` (a side copy of the page) holds every one of its
     option labels after that line's own text (ライムライト・レモネードジャム: 「…どちらとも、余裕はなさそうだけど……。陽見さん莉々子陽見さん莉々子」);
     the line's own words never count (「陽見さんに伝えるか、莉々子に伝えるか」 names both options one line earlier) */
  optionsAfter(text) {
    const page = key(text), shown = g => g.options.filter(o=>!o.conditional);
    const groups = this.groups.filter(g=>!g.partial && shown(g).length>=2);
    /* a choice screen with no line before it (a save loaded at the choice): the text is nothing but one group's labels, drawn once
       or more (「陽見さん莉々子陽見さん莉々子」); groups with the same labels are the same screen to the reader */
    const unit = g => shown(g).map(o=>key(o.text)).join('');
    const only = groups.filter(g=>{const u=unit(g);return !!u && page.length%u.length===0 && page===u.repeat(page.length/u.length);});
    if (only.length && only.every(g=>unit(g)===unit(only[0]))) {const g=only.find(x=>x.after===this.position)||only[0];return {...g,options:shown(g)};}
    const row = this.currentRow || this.rows[this.position];
    if (!isBody(row)) return null;
    const after = groups.filter(g=>g.after===this.position);
    if (after.length !== 1) return null;
    const line = key(row.text), at = page.lastIndexOf(line);
    if (!line || at < 0) return null;
    const tail = page.slice(at+line.length), options = shown(after[0]);
    return options.every(o=>labels(o).some(l=>key(l) && tail.includes(key(l)))) ? {...after[0],options} : null;
  }
  displayOptions(group,observed) {
    const keys=observed.map(key);
    const lang=group.options.flatMap(o=>Object.keys(o.langs||{})).find(lang=>
      keys.every(k=>group.options.some(o=>key(o.langs?.[lang]||o.text)===k)));
    return group.options.map(o=>o.langs?.[lang]||o.text);
  }
  // Hook packets can stop partway through a menu. Keep any group located by
  // the cursor. For an unresolved repeated prompt only the preceding line
  // distinguishes routes, and all candidates must agree on the static labels.
  repeatedPromptGroup(options,matches) {
    const row=this.currentRow, seen=new Set(options);
    if (!row || this.partialAnchor!==this.position || seen.size!==options.length) return null;
    if (!matches.every(g=>g.options.length===seen.size && new Set(g.options.map(o=>o.text)).size===seen.size &&
        g.options.every(o=>!o.conditional && !o.refs?.length && seen.has(o.text)))) return null;
    let after=Infinity;
    for (const g of this.groups) if (g.after>=this.position && g.after<after) after=g.after;
    const local=matches.find(g=>g.after===after);
    if (!local || after===this.position || this.groups.filter(g=>g.after===after).length!==1) return null;
    const start=this.position-row.index;
    const at=i=>this.rows[i]?.index===i-start ? this.rows[i] : null;
    const literal=r=>r && !r.condition && !r.conditional && !r.branches?.length && !r.refs?.length;
    const named=i=>at(i)?.kind==='speaker-name' && literal(at(i)) && at(i).text===row.speaker;
    const same=r=>literal(r) && r.kind==='dialogue' && !r.hiddenName && !r.speakerRef && !r.speakerTemplate &&
      r.speaker===row.speaker && r.speakerId===row.speakerId && r.text===row.text;
    const prev=this.position-(named(this.position-1)?2:1), lead=at(prev);
    if (!row.speaker || row.speaker==='unknown' || /^[?？]+$/u.test(row.speaker) || !same(row) ||
        prev!==this.previousPosition || !isBody(lead) || !literal(lead) || this.byText.get(key(lead.text))?.length!==1) return null;
    let pos=this.position;
    while (pos<after) {
      if (named(pos+1)) pos++;
      if (!same(at(++pos))) return null;
    }
    return pos===after ? local : null;
  }
  choiceGroup(options,reading=false) {
    const keys = options.map(key);
    const has=(option,k)=>!!k&&labels(option).some(text=>key(text)===k);
    const matches = this.groups.filter(g=>!g.partial && keys.length && keys.every(k=>g.options.some(o=>has(o,k))));
    const current=matches.find(g=>g.after===this.position);
    if(!current){
      const expand=(option,i)=>option.refs?.length&&referenced(option)(keys[i],options[i]);
      const partial=this.groups.filter(g=>g.partial && g.after===this.partialAnchor &&
        g.options.some(o=>keys.some((k,i)=>o.refs?.length?expand(o,i):has(o,k))));
      if(partial.length===1){
        const known=partial[0].options.slice();
        return {...partial[0],options:options.map((text,i)=>{
          const match=known.findIndex(option=>!option.refs?.length&&has(option,keys[i]));
          if(match!==-1)return known.splice(match,1)[0];
          const hits=known.map((option,index)=>({index,result:expand(option,i)})).filter(h=>h.result);
          if(hits.length!==1)return {text,observedOnly:true};
          known.splice(hits[0].index,1);
          return hits[0].result;
        })};
      }
      if(partial.length)return null;
      if(reading && options.length>1 && matches.length>1)return this.repeatedPromptGroup(options,matches);
    }
    const group=current || (matches.length===1 ? matches[0] : null);
    if (!group?.options.some(o=>o.conditional)) return group;
    const available = keys.slice();
    const observe = option => {
      const forms = labels(option).map(key);
      const index = available.findIndex(seen=>forms.includes(seen));
      if (index < 0) return false;
      available.splice(index,1);
      return true;
    };
    group.options.filter(o=>!o.conditional).forEach(observe);
    return {...group,options:group.options.filter(o=>!o.conditional || observe(o))};
  }
}
// Literal ranges cannot include an expansion at either edge. A slot can
// also be the entire colored or emphasized range. Add only its own styles
// to the reader projection, never to the model or the live paint data.
function referenceStyles(fields) {
  const {refs} = fields;
  const additions = {colors:[],effects:[]};
  function add(key,span) {
    const spans = Array.isArray(fields[key]) ? fields[key] : [];
    const covers = s => s.start<=span.start && s.end>=span.end &&
      s.color===span.color && s.type===span.type && s.value===span.value;
    if (!spans.some(covers) && !additions[key].some(covers)) additions[key].push(span);
  }
  for (let i=0;i<refs.length;i++) {
    const first = i, {start,end} = refs[i];
    if (!(end>start)) continue;
    // Adjacent variables have a known combined extent but no known split.
    // Only formatting shared by every part applies to the full name.
    if (refs[i].joined) {
      while (refs[i+1]?.joined && refs[i+1].start===start && refs[i+1].end===end) i++;
    }
    const styles = refs.slice(first,i+1).map(r=>{
      const list = r.effects || [];
      return r.color ? [...list,{type:'color',value:r.color}] : list;
    });
    for (const {type,value} of styles[0]) {
      if (!styles.every(list=>list.some(s=>s.type===type && s.value===value))) continue;
      if (type==='color') add('colors',{start,end,color:value});
      else add('effects',{start,end,type,value});
    }
  }
  for (const key of ['colors','effects']) {
    if (!additions[key].length) continue;
    const spans = Array.isArray(fields[key]) ? fields[key] : [];
    fields[key] = [...spans,...additions[key]].sort((a,b)=>a.start-b.start);
  }
}
// Materialize missing facts only for the selected record. Keep the cached model
// sparse and never feed the unknown sentinel into the legacy rendering fields.
function scriptFields(row,gameRead,sync) {
  if (!row) return null;
  const fields = {};
  for (const key of ['id','text','kind','speaker','speakerId','speakerColor','speakerRef','speakerDefault','voice','voiceOwner','voiceTracks',
    'colors','color','effects','ruby','readings','layout','window','page','pageControl',
    'target','targetKind','choiceGroup','conditional','condition','enabledWhen','setExpression','returnTarget',
    'command','lineId','messageSerial',
    'read','backlog','refs','face','mode','role','selection']) fields[key] = row[key] ?? 'unknown';
  if (row.speakerTemplate) fields.speakerTemplate = row.speakerTemplate;
  if (row.targetTemplate) fields.targetTemplate = row.targetTemplate;
  if (row.styleDefaults) fields.styleDefaults = row.styleDefaults;
  if (row.recollectionId) fields.recollectionId = row.recollectionId;
  // A reset value is not evidence of the player's choice. Only the observed
  // expansion of this exact speaker slot can supply a missing display name.
  if (row.refs?.length) {
    fields.refs = row.refs.map(r => !r.joined && r.end > r.start ? {...r,value:row.text.slice(r.start,r.end)} : r);
    if (fields.refs.some(r=>r.color || r.effects?.length)) referenceStyles(fields);
    const observed = row.speakerRef && fields.refs.find(r => r.ref === row.speakerRef && r.value);
    if (!row.speaker && !row.speakerTemplate && observed) fields.speaker = observed.value;
    // Composite nameplates can contain literal suffixes and repeated slots.
    // Only resolve them from the very same line, never from a previous save.
    if (!row.speaker && row.speakerTemplate) {
      const used = new Map(fields.refs.filter(r => r.value).map(r => [r.ref,r.value]));
      const {text,refs} = row.speakerTemplate;
      if (refs.every(r => used.has(r.ref))) {
        let name = text;
        for (const r of refs.slice().reverse()) name = name.slice(0,r.start)+used.get(r.ref)+name.slice(r.end);
        fields.speaker = name;
      }
    }
  }
  if (typeof gameRead === 'boolean') fields.read = gameRead;
  if (typeof row.target === 'string' && row.target && !row.targetKind) fields.targetKind = 'label';
  fields.size = row.size ?? row.layout?.size ?? 'unknown';
  fields.align = row.align ?? row.layout?.align ?? 'unknown';
  fields.hiddenName = row.hiddenName ?? (typeof fields.speaker === 'string' && fields.speaker && fields.speaker !== 'unknown'
    ? /^[?？]+$/u.test(fields.speaker.trim()) : 'unknown');
  const controls = [...(row.controls || [])];
  for (const m of (row.text || '').matchAll(/\n/g)) controls.push({at:m.index,type:'break'});
  fields.controls = controls.length ? controls.sort((a,b)=>a.at-b.at) : 'unknown';
  for (const other of sync?.alternatives?.(row) || []) {
    const alternative = scriptFields(other,gameRead);
    for (const key of Object.keys(fields)) {
      if (key !== 'text' && !isDeepStrictEqual(fields[key],alternative[key])) fields[key] = 'unknown';
    }
  }
  return fields;
}
module.exports = {ScriptLineSync,isBody,accepts,scriptFields};
