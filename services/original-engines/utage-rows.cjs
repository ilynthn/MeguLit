// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup,rendered,unityRuby} = require('./semantic-rows.cjs');
const {utageMarkup} = require('../../core/utage-text.cjs');
const {stripRichText} = require('../../core/rich-text.cjs');

function characterColors(chapters) {
  const colors = new Map();
  for (const grid of chapters.flat()) {
    const cols = grid.rows[0]?.map(s=>s.toLowerCase()) || [];
    const name = cols.indexOf('name'), rgb = ['r','g','b'].map(key=>cols.indexOf(key));
    if (!grid.name.endsWith('CharaSetting{}') || name < 0 || rgb.includes(-1)) continue;
    for (const cells of grid.rows.slice(1)) {
      const values = rgb.map(i=>cells[i]);
      if (values.every(v=>/^\d{1,3}$/.test(v) && +v <= 255))
        colors.set(cells[name], '#' + values.map(v=>(+v).toString(16).padStart(2,'0')).join(''));
    }
  }
  return colors;
}

// Utage tutorial, テキスト表示 / テキストのタグ. The usual text path
// removes Utage tags, so retain their offsets before they disappear.
function annotations(row, source) {
  if (!source?.includes('<')) return;
  const raw = source.replace(/\\n/g,'\n').replace(unityRuby,'$3');
  const stack = [], types = {em:'emphasis', strike:'strike', speed:'speed'};
  let previous = 0, at = 0;
  for (const tag of raw.matchAll(/<(\/?)(em|strike|speed|interval|param|format)(?:=([^<>\r\n]*))?>/gi)) {
    const run = utageMarkup(raw.slice(previous,tag.index));
    at = Math.min(row.text.length, at + stripRichText(at ? run : run.trimStart()).length);
    previous = tag.index + tag[0].length;
    const name = tag[2].toLowerCase(), value = tag[3], type = types[name];
    if (tag[1]) {
      const i = stack.findLastIndex(s=>s.type===type);
      if (i >= 0) {
        const effect = stack.splice(i,1)[0];
        if (at > effect.start) (row.effects??=[]).push({...effect,end:at});
      }
    } else if (name==='param' || name==='format') {
      const formatted = name==='format' && /^(.*):([^:]+)$/.exec(value||'');
      const ref = name==='param' ? value : formatted?.[2];
      if (ref) {
        for (const c of row.controls||[]) if (c.at===at && c.type==='pause') c.beforeRef=true;
        (row.refs??=[]).push({start:at,end:at,ref,...(formatted&&{format:formatted[1]})});
      }
    } else if (name==='interval') {
      if (value && Number.isFinite(+value)) (row.controls??=[]).push({type:'pause',at,value:value+'s'});
    } else if (type) stack.push({type,start:at,value:value??'true'});
  }
}

const endControls = new Map([
  ['Input',['wait']], ['InputBr',['wait','break']], ['InputBrPage',['wait','page']],
  ['Next',[]], ['Br',['break']], ['BrPage',['page']]
]);
function selection(get) {
  const condition=get('arg2'), setExpression=get('arg3'), id=get('arg4'), window={};
  if (id) window.id=id;
  for (const [key,axis] of [['arg5','x'],['arg6','y']]) {
    const v=get(key).trim();
    if (v && Number.isFinite(+v)) window[axis]=+v;
  }
  return {...(condition&&{conditional:true,condition}),...(setExpression&&{setExpression}),
    ...(Object.keys(window).length&&{window})};
}

// A character label may resolve to a localized name containing several
// parameters. A partial match must not promote a single slot to the full name.
function nameplate(label,resolve) {
  const speaker=resolve(label,false);
  if (!speaker) return label && resolve.reference?.(label);
  if (!/<(?:param|format)=/i.test(speaker)) return {speaker};
  const row=rendered(utageMarkup(speaker));
  annotations(row,speaker);
  return row.refs?.length ? {speakerTemplate:{text:row.text,refs:row.refs}} : undefined;
}

const seconds=v=>/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(v.trim())?v.trim()+'s':undefined;
function commandControls(row,cmd,get) {
  const arg=get('arg1').trim(), duration=seconds(get('arg6'));
  const waitType=get('waittype');
  const control=(type,extra)=>{row.controls=[{type,at:0,...extra}];};
  switch (cmd) {
    case 'Wait': case 'WaitEffectTime':
      if (duration) control('pause',{value:duration,...(waitType&&{waitType})});
      break;
    case 'WaitInput':
      control('wait',duration&&{value:duration});
      break;
    case 'WaitConditional':
      if (arg) row.condition=arg;
      control('waitCondition',duration&&{minimum:duration});
      break;
    case 'WaitSound':
      // Arg2 identifies the character whose voice is awaited, never a clip.
      if (/^Voice$/i.test(arg)) control('waitVoice',{...(get('arg2')&&{voiceOwner:get('arg2')}),...(waitType&&{waitType})});
      break;
    case 'StopVoice':
      control('stopVoice');
      break;
    case 'StopSound':
      // A blank channel list only stops Bgm and Ambience.
      if (arg.split(',').some(s=>/^(?:Voice|All)$/i.test(s.trim()))) control('stopVoice',duration&&{fade:duration});
      break;
    case 'Voice': {
      row.backlog=false;
      if (!get('voice')) break;
      row.voice=get('voice');
      if (arg) row.voiceOwner=arg;
      const track={voice:row.voice,...(arg&&{voiceOwner:arg})};
      const loop=get('arg2').trim(), volume=get('arg3').trim();
      if (/^(?:TRUE|FALSE)$/i.test(loop)) track.loop=/^TRUE$/i.test(loop);
      if (volume && +volume>=0 && +volume<=1) track.volume=+volume;
      row.voiceTracks=[track];
      break;
    }
  }
}

function interpret(name, sheet, cols, speakerOf, colors, translation, semanticMode=true) {
  const scene = {name, records:[], choices:[]};
  const header = sheet.rows[cols.hi].map(s=>(semanticMode?s.trim():s).toLowerCase());
  let pending = [], after = -1, windowId;
  for (let i=cols.hi+1; i<sheet.rows.length; i++) {
    const cells = sheet.rows[i], get = key => cells[header.indexOf(key)] || '';
    const pos = sheet.positions?.[i] ?? i, cmd = get('command').trim();
    const raw = utageMarkup(cells[cols.srcCol]), actor = get('arg1');
    if (!cells.some(Boolean)) continue;
    if (sheet.comments?.[i] || cmd.startsWith('//') || (cmd && raw.startsWith('//'))) {
      add(scene,pos,'comment',raw || cmd || cells.find(Boolean)); continue;
    }
    const localized = translation(cells[cols.zhCol]);
    const langs = localized ? {langs:{'zh-Hans':localized}} : {};
    if (cmd === 'Selection') {
      const row = add(scene,pos,'choice',raw,{target:actor,...langs,...(semanticMode&&selection(get))});
      if (semanticMode) annotations(row,cells[cols.srcCol]);
      pending.push(row); continue;
    }
    addGroup(scene,after,pending); pending = [];
    if (cmd === 'LimeSelect') {
      const options = [];
      for (let n=1; get('arg'+n) && get('arg'+(n+1)); n+=2) {
        const source = get('arg'+n);
        const row = add(scene,pos+'.'+n,'choice',utageMarkup(source),{target:get('arg'+(n+1))});
        if (semanticMode) annotations(row,source);
        options.push(row);
      }
      addGroup(scene,after,options); continue;
    }
    if ((!cmd || cmd === 'Lime') && (raw.trim() || (semanticMode && /<(?:param|format)=/i.test(cells[cols.srcCol])))) {
      const reference = semanticMode ? nameplate(actor,speakerOf) : {speaker:speakerOf(actor,true)};
      const speaker = reference?.speaker;
      if (speaker) add(scene,pos+'.name','speaker-name',speaker);
      const color = colors.get(actor) || colors.get(actor?'charDefault':'default');
      const line = add(scene,pos,speaker||reference?.speakerRef||reference?.speakerTemplate?'dialogue':'narration',raw,{
        ...(speaker && {speaker}), ...(semanticMode && actor && !/<(?:param|format)=/i.test(actor) && {speakerId:actor}),
        ...(semanticMode && !speaker && reference),
        ...(color && {color}), ...(get('voice') && {voice:get('voice')}),
        ...(get('pagectrl') && {pageControl:get('pagectrl')}),
        ...langs
      });
      if (semanticMode) {
        annotations(line,cells[cols.srcCol]);
        if (!cmd) {
          if (get('windowtype')) windowId=get('windowtype');
          if (windowId) line.window={id:windowId};
          if (header.includes('pagectrl')) line.pageControl ||= 'InputBrPage';
          for (const type of endControls.get(line.pageControl)||[])
            (line.controls??=[]).push({type,at:line.text.length});
        }
      }
      // The message window can flush its TMP body and name setters together.
      // Match this speaker to this line even when their name is also a choice.
      if (speaker && line.text) line.aliases = [line.text + '\n' + speaker];
      after = line.index;
    } else {
      const ui = ['NameChange','ShowMenuButton','HideMenuButton','SubMenu','StorySelectOpen','CharacterSelectOpen'].includes(cmd);
      const row = add(scene,pos,ui?'ui':'system',raw || cmd,{command:cmd});
      if (semanticMode) {
        if (cmd==='InitMessageWindow'||cmd==='ChangeMessageWindow') {
          windowId=actor;
          if (actor) row.window={id:actor};
          if (cmd==='InitMessageWindow') {
            const ids=Array.from({length:6},(_,i)=>get('arg'+(i+1))).filter(Boolean);
            if (ids.length>1) (row.window??={}).ids=ids;
          }
        } else if (cmd==='ShowMessageWindow'||cmd==='HideMessageWindow') {
          if (windowId) row.window={id:windowId};
          row.controls=[{at:0,type:cmd==='ShowMessageWindow'?'showWindow':'hideWindow'}];
        } else if (cmd==='SelectionClick'||/^Jump(?:Subroutine)?(?:Random)?$/.test(cmd)) {
          // SelectionClick chooses an object. Arg4 is its ID, not a label.
          if (cmd==='SelectionClick' && get('arg4')) row.selection=get('arg4');
          if (cmd==='SelectionClick' && get('arg3')) row.setExpression=get('arg3');
          if (actor) { row.target=actor; row.targetKind='label'; }
          if (cmd.endsWith('Random') || get('arg2')) row.conditional=true;
          if (get('arg2')) row.condition=get('arg2');
          if (cmd.startsWith('JumpSubroutine') && get('arg3')) row.returnTarget=get('arg3');
          windowId=undefined;
        } else if (/^\*|^(?:If|ElseIf|Else|EndIf|EndSubroutine|ExitSubroutine|EndScenario)$/.test(cmd)) {
          if ((cmd==='If'||cmd==='ElseIf') && actor) row.condition=actor;
          windowId=undefined;
        } else commandControls(row,cmd,get);
      }
    }
  }
  addGroup(scene,after,pending);
  // Preserve the legacy model embedded by scenes().read() byte-for-byte.
  if (!semanticMode) {
    for (const r of scene.records) { delete r.targetKind; delete r.effects; delete r.controls; }
    for (const g of scene.choices) for (const o of g.options) delete o.targetKind;
  }
  return scene;
}
module.exports = {characterColors, interpret};
