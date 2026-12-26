// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Engine diff: YU-RIS (ysbin / *.ypf). Only keys of core/profiles/defaults.cjs that every YU-RIS game needs and no other engine does;
   one game's fix goes to its seed. */
function canvas(t){return t?.engine==='yuris'&&Array.isArray(t.canvas)&&t.canvas.length===2
 &&t.canvas.every((n,i)=>Number.isInteger(n)&&n>=(i?240:320)&&n<=8192);}
const label=(s,limit)=>typeof s==='string'&&s.length<limit&&/^[\w.-]+$/.test(s);
// The legacy WORD grammar also used by engine/src/yuris.rs. A named
// ERIS slot is resolved separately by the semantic reader.
function message(text){
 const m=/^(?:【([^【】\r\n]{1,12})】|([^\\\s、。！？「」『』…【】]{1,12}))(「.*」)$/u.exec(text);
 return m?{name:m[1]||m[2],text:m[3]}:null;
}
/* the text goes on outside its brackets: another pair right behind the first (「…」（…）) is still what the name says */
function quotes(text){
 let depth=0;
 for(const c of text){
  if('「『（'.includes(c))depth++;
  else if('」』）'.includes(c))depth=Math.max(0,depth-1);
  else if(!depth&&/\S/.test(c))return true;
 }
 return false;
}
module.exports={
 engine:'yuris',message,
 combinedMessage(draw,stream){
  // Only the rasterizer path blanks the full WORD message. A separate
  // CG name window is outside that draw and still belongs to the game,
  // and so does a name in text where the positions are taken (draw.yurisBody, YurisMessageHide.h NameRuns).
  return stream==='EmbedYURISMessage'&&draw?.yurisMessage===true&&draw.yurisBody!==true&&!this.nameLayout(draw);
 },
 splitSpeaker(text,stream){
  if(stream==='EmbedYURISMessage'){
   // RETURNCODE delivers the original ERIS message. NameOf in YurisNamePlate.h
   // uses its first name mark, including the thought mark.
   const m=/^([^\x00-\x1f「『（【】]{1,16})([「『（][\s\S]*)$/u.exec(text);
   // 「…」 closed before the end is a quotation inside a narration line (私は「はい」と答えた。 『昼』と『夜』), not what the name in front says
   if(m&&m[1].trim()&&!quotes(m[2]))return {name:m[1].trim(),text:m[2]};
  }
  if(/^(?:EmbedYURIS6|YU-RIS6|EmbedEuphoria474_DrawHide)/.test(stream||''))return message(text);
 },
 nameLayout(draw){
  const t=draw?.engineTable;
  return canvas(t)&&t.nameMode==='separate'&&Number.isInteger(t.nameCg)&&t.nameCg>=0&&t.nameCg<=255
   &&Number.isInteger(t.nameFile)&&t.nameFile>=1&&t.nameFile<=255&&label(t.nameLayer,32)
   &&Number.isInteger(t.nameSize)&&t.nameSize>=8&&t.nameSize<=200&&Array.isArray(t.nameAt)&&t.nameAt.length===2
   &&t.nameAt.every((n,i)=>Number.isInteger(n)&&n>=0&&n<t.canvas[i]);
 },
 /* The message hook answers for itself at its instruction, so the first message can be hidden while the host has chosen no stream yet
    (core/hook-native.cjs; as NScripter's): from the moment the game is attached until a stream is selected */
 pendingBody(draw,state){
  return draw?.yurisBody===true&&draw.yurisMessage===true&&state?.processAttached===true&&!state.streamSelected&&!state.receivedText;
 },
 /* draw.yurisBody: the build's CG instruction and its X / Y arguments, with the canvas (core/yuris-draw.cjs reads them from the game) */
 bodyLayout(draw){
  const t=draw?.engineTable,arg=n=>Number.isInteger(n)&&n>=0&&n<=255;
  return canvas(t)&&arg(t.cg)&&arg(t.cgX)&&arg(t.cgY)&&t.cgX!==t.cgY;
 },
 choiceLayout(draw){
  const t=draw?.engineTable;
  return canvas(t)&&label(t.choiceLayer,32)&&label(t.choiceTarget,24);
 },
 logLayout(draw){
  const t=draw?.engineTable;
  if(!canvas(t)||!Number.isInteger(t.logCg)||t.logCg<0||t.logCg>255)return false;
  const labels=[t.logOpen,t.logClose,t.logDraw,t.logReady];
  return label(t.logLayer,24)&&labels.every(s=>label(s,48))&&new Set(labels.map(s=>s.toUpperCase())).size===4;
 },
 /* a game nobody calibrated (core/profiles/index.cjs engine-uncalibrated): the message is read and hidden at the script instruction
    that ends it (draw.yurisMessage), from the instruction on, and every character goes where the glyph loop puts it
    (draw.yurisBody). Nothing is shown first to be checked, and no line is passed back unchanged to try the font layer: the
    engine itself draws the line blank. A build whose handlers or whose CG arguments are not found keeps the kernel's behaviour */
 uncalibrated:{
  /* the glyph loop is called with the text's own colour (native/megulithook/YurisBody.h): dark text stays dark, without an outline */
  draw:{yurisMessage:true,yurisBody:true,placedRubyFit:true,inkIsText:true},
  /* nothing is read off the picture first; a build the hook cannot place says so and runs without this block (core/yuris-draw.cjs left) */
  placement:{calibrateThenHide:false},
  /* the glyph loop names every character's cell: the reader keeps the engine's rows and pitch, not its own font's */
  /* a message is all its box holds, the part behind a click wait too (core/yuris-draw.cjs): the next one is never the rest of it */
  page:{engineRows:true,engineRowsFit:true,textPages:false},
  hide:{preflight:false,drawsHidden:true,glyphTrial:false,awayWithoutLine:true},
 },
 settings:{
  source:{scriptSemantics:true},
  /* #1143 (euphoria HD) and E334 (女装山脈): with Ctrl held the script stream hands over every skipped line as one text; an ADV box shows
     at most about 90 characters, so a merged text with no speaker change keeps its last sentences up to that */
  page:{skipMergedTail:90},
  /* 2026-12-08 (女装山脈) the message stream (EmbedYURISMessage, draw.yurisMessage) is hidden at the rasterizer and rebuilt by the
     engine's WORD code; the script's string stays as written: its lines stay hidden while the game skips, so the line it stops on
     never shows the original. The register streams (EmbedYURIS6: サイコロジック crashed when a skip was written back) keep E422 */
  hide:{skipHidden:['^EmbedYURISMessage$']},
 },
};
