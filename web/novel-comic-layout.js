// SPDX-License-Identifier: GPL-3.0-or-later
export const studyText = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Latin}]/u;
const brackets = new Map([['「','」'],['『','』'],['（','）'],['(',')'],['【','】'],['［','］'],['《','》'],['“','”']]);
const closers = new Set(brackets.values());
const sentenceEnd = /[。！？!?]/u;
const wordSegmenter = new Intl.Segmenter('ja', { granularity:'word' });
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const missingGlyph = /[\0\uFFFD\p{Co}]/u;
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];

function combineNativeColumn(parts, aspect, font) {
  parts.sort((a,b)=>a.y-a.h/2-(b.y-b.h/2));
  const left=Math.min(...parts.map(part=>part.x-part.w/2));
  const top=parts[0].y-parts[0].h/2;
  const right=Math.max(...parts.map(part=>part.x+part.w/2));
  const bottom=Math.max(...parts.map(part=>part.y+part.h/2));
  const w=right-left, h=bottom-top;
  const charBoxes=parts.flatMap(part=>{
    const chars=[...part.text];
    return chars.map((_,i)=>[(part.x-part.w/2-left)/w,(part.y-part.h/2-top+part.h*i/chars.length)/h,
      part.w/w,part.h/chars.length/h]);
  });
  return { text:parts.map(part=>part.text).join(''), x:left+w/2,y:top+h/2,w,h,font, charBoxes,
    native:true, vertical:true, documentColumn:true, angle:0 };
}

export function nativeComicColumns(items, aspect) {
  const normalized=items.map(item=>({...item,text:item.text.replace(/[\u2F00-\u2FD5\uFE10-\uFE19\uFE30-\uFE4F]/gu,
    form=>form.normalize('NFKC')).replace(/[\0\uFFFD\p{Co}]/gu,'\uFFFD')}));
  const body=normalized.filter(line=>Math.abs(line.angle)<12&&(japanese.test(line.text)||missingGlyph.test(line.text)||
    /^[\p{P}\p{N}\p{S}]+$/u.test(line.text)));
  const font=median(body.map(line=>line.font));
  const upright=body.filter(line=>line.font>=font*.70&&(line.vertical||
    [...line.text].length<=2&&line.w*aspect<=font*1.5&&line.h<=font*1.5));
  const tracks=[];
  for (const part of upright.sort((a,b)=>b.x-a.x)) {
    const track=tracks.at(-1);
    if (track&&Math.abs(track.x-part.x)*aspect<font*.45) track.parts.push(part);
    else tracks.push({x:part.x,parts:[part]});
  }
  const vertical=tracks.filter(track=>{
    if (track.parts.some(line=>line.vertical)) return true;
    const positions=track.parts.map(line=>line.y).sort((a,b)=>a-b);
    const step=(y,i)=>i>0&&y-positions[i-1]>=font*.65&&y-positions[i-1]<=font*1.30;
    return positions.filter(step).length>=2;
  });
  const used=new Set(vertical.flatMap(track=>track.parts));
  const explicit=body.filter(line=>line.vertical).length;
  if ((vertical.length<3||used.size<body.length*.65)&&(!explicit||!vertical.length||used.size<explicit)) return normalized;
  for (const part of normalized.filter(line=>!line.vertical&&Math.abs(line.angle-90)<10)) {
    const track=vertical.find(column=>Math.abs(column.x-part.x)*aspect<font*.65&&
      column.parts.some(letter=>Math.abs(letter.y-part.y)<Math.max(part.w*aspect,font*1.5)));
    if (!track) continue;
    track.parts.push({...part,w:part.h/aspect,h:part.w*aspect,angle:0,vertical:true});
    used.add(part);
  }
  const columns=vertical.flatMap(track=>{
    const groups=[];
    for (const part of track.parts.sort((a,b)=>a.y-a.h/2-(b.y-b.h/2))) {
      const group=groups.at(-1), prior=group?.at(-1);
      if (prior&&part.y-part.h/2-(prior.y+prior.h/2)<=font*1.65) group.push(part);
      else groups.push([part]);
    }
    return groups.map(group=>combineNativeColumn(group,aspect,font));
  });
  return [...columns,...normalized.filter(line=>!used.has(line)&&!missingGlyph.test(line.text)&&
    (line.font<font*.70||line.w*aspect>font*1.5||Math.abs(line.angle)>=12))];
}

export function nativeNeedsOcr(lines) {
  return lines.some(line=>missingGlyph.test(line.text));
}

// Keep each known PDF glyph. Align OCR only to holes in the same physical column.
function restoreColumn(line, scan) {
  const source=[...line.text], indexed=[...scan.text].map((char,i)=>({char,box:scan.charBoxes?.[i]})).filter(({char})=>/\S/u.test(char));
  const guess=indexed.map(({char})=>char);
  if (!guess.length||source.length>200||Math.abs(guess.length-source.length)>Math.max(3,source.length*.22)) return null;
  const scores=Array.from({length:source.length+1},()=>new Float32Array(guess.length+1));
  for (let i=0;i<=source.length;i++) scores[i][0]=i*1.5;
  for (let j=0;j<=guess.length;j++) scores[0][j]=j*1.5;
  const equivalent=(a,b)=>a.normalize('NFKC')===b.normalize('NFKC');
  const match=(i,j)=>{
    if (!missingGlyph.test(source[i])) return equivalent(source[i],guess[j])?0:2.5;
    const nativeBox=line.charBoxes[i], guessBox=indexed[j].box;
    if (!nativeBox||!guessBox) return .05;
    const nativeY=line.y+(nativeBox[1]+nativeBox[3]/2-.5)*line.h;
    const scannedY=scan.y+(guessBox[1]+guessBox[3]/2-.5)*scan.h;
    return .05+Math.min(1.8,Math.abs(nativeY-scannedY)/line.font)*.72;
  };
  for (let i=1;i<=source.length;i++) for (let j=1;j<=guess.length;j++) {
    scores[i][j]=Math.min(scores[i-1][j-1]+match(i-1,j-1),
      scores[i-1][j]+1.5,scores[i][j-1]+1.5);
  }
  let i=source.length,j=guess.length, anchors=0;
  while (i&&j) {
    const cost=match(i-1,j-1);
    if (Math.abs(scores[i][j]-scores[i-1][j-1]-cost)<.001) {
      if (!cost) anchors++;
      if (missingGlyph.test(source[i-1])) source[i-1]=guess[j-1];
      i--; j--;
    } else if (Math.abs(scores[i][j]-scores[i-1][j]-1.5)<.001) i--;
    else j--;
  }
  if (!anchors&&Math.abs(guess.length-source.length)>1) return null;
  if (source.some(char=>missingGlyph.test(char))) return null;
  return {...line,text:source.join(''),ref:scan.ref,documentBand:scan.documentBand};
}

export function repairNativeColumns(native, scanned, aspect) {
  const used=new Set();
  const repaired=native.flatMap(line=>{
    if (!line.documentColumn) return nativeNeedsOcr([line]) ? [] : [line];
    const scan=scanned.filter(part=>{
      const [x,y,h]=part.originalCenter||[part.x,part.y,part.h];
      return !used.has(part)&&part.documentColumn&&Math.abs(x-line.x)*aspect<line.font*.85&&
        Math.min(y+h/2,line.y+line.h/2)-Math.max(y-h/2,line.y-line.h/2)>Math.min(h,line.h)*.65;
    })
      .sort((a,b)=>Math.abs(a.y-line.y)-Math.abs(b.y-line.y))[0];
    if (scan) used.add(scan);
    if (!missingGlyph.test(line.text)) return [line];
    if (!scan) return [];
    if (scan.corrected) return [scan];
    return [restoreColumn(line,scan)||scan];
  });
  return [...repaired,...scanned.filter(line=>!used.has(line)&&!repaired.some(part=>part.documentColumn&&
    Math.abs(part.x-line.x)*aspect<part.font*.68&&Math.abs(part.y-line.y)<Math.max(part.h,line.h)*.45))];
}

export function adjustedNativeLines(lines,corrections={}) {
  return lines.map(line=>{
    const key=[line.x,line.y,line.w,line.h].map(value=>Math.round(Math.max(0,Math.min(1,value))*10000));
    const ref=line.ref||['native-',key.join('_'),'_',Number(!!line.vertical)].join('');
    const correction=corrections[ref],text=correction?.text??correction;
    if (typeof text!=='string'||!text.trim()) return {...line,ref};
    if (correction.quad) return {...line,ref,text,corrected:true,quad:correction.quad,fit:undefined,
      charBoxes:correction.charBoxes,cells:undefined};
    if (!correction.rect) return {...line,ref,text,corrected:true,charBoxes:undefined};
    const [x,y,w,h]=correction.rect;
    return {...line,ref,text,corrected:true,x:x+w/2,y:y+h/2,w,h,angle:0,fit:undefined,charBoxes:undefined};
  });
}

export function quadBounds(points) {
  const x=Math.min(...points.map(p=>p[0])), y=Math.min(...points.map(p=>p[1]));
  return [x,y,Math.max(...points.map(p=>p[0]))-x,Math.max(...points.map(p=>p[1]))-y];
}

export function rectQuad([x,y,w,h]) {
  return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
}

function projectQuad([a,b,c,d],u,v) {
  const dx1=b[0]-c[0], dx2=d[0]-c[0], dx3=a[0]-b[0]+c[0]-d[0];
  const dy1=b[1]-c[1], dy2=d[1]-c[1], dy3=a[1]-b[1]+c[1]-d[1];
  const det=dx1*dy2-dx2*dy1;
  const g=(dx3*dy2-dx2*dy3)/det, h=(dx1*dy3-dx3*dy1)/det;
  const project=i=>((b[i]-a[i]+g*b[i])*u+(d[i]-a[i]+h*d[i])*v+a[i])/(1+g*u+h*v);
  return [project(0),project(1)];
}

export function validComicQuad(points) {
  return points.every(([x,y],i)=>{
    const [bx,by]=points[(i+1)%4], [cx,cy]=points[(i+2)%4];
    return (bx-x)*(cy-by)-(by-y)*(cx-bx)>.000004;
  });
}

export function projectComicRect(line,[x,y,w,h],aspect) {
  const angle=(line.angle||0)*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  return rectQuad([x,y,w,h]).map(([u,v])=>{
    if (line.quad) return projectQuad(line.quad,u,v);
    const dx=(u-.5)*line.w*aspect,dy=(v-.5)*line.h;
    return [line.x+(dx*cos-dy*sin)/aspect,line.y+dx*sin+dy*cos];
  });
}

export function comicLineQuad(line,aspect) {
  if (line.quad) return line.quad;
  const rects=comicFragmentRects(line,0,line.text.length);
  const rect=quadBounds(rects.flatMap(rectQuad));
  const points=projectComicRect(line,rect,aspect).map(point=>point.map(value=>Math.max(0,Math.min(1,value))));
  return validComicQuad(points)?points:rectQuad(quadBounds(points));
}

function printedBounds(line, aspect) {
  if (line.quad) {
    const [[ax,ay],[bx,by],[cx,cy],[dx,dy]]=line.quad;
    const w=Math.hypot((bx-ax+cx-dx)*aspect,by-ay+cy-dy)/2;
    const h=Math.hypot((dx-ax+cx-bx)*aspect,dy-ay+cy-by)/2;
    return {x:(ax+bx+cx+dx)*aspect/4,y:(ay+by+cy+dy)/4,w,h,
      angle:Math.atan2(by-ay+cy-dy,(bx-ax+cx-dx)*aspect),font:line.vertical?w:h};
  }
  let [x,y,w,h] = line.fit || [0,0,1,1];
  const boxes=line.charBoxes?.filter(Boolean);
  if (boxes?.length>=2 && boxes.length>=line.charBoxes.length*.60) {
    x=Math.min(...boxes.map(box=>box[0]));
    y=Math.min(...boxes.map(box=>box[1]));
    w=Math.max(...boxes.map(box=>box[0]+box[2]))-x;
    h=Math.max(...boxes.map(box=>box[1]+box[3]))-y;
  }
  const angle = (line.angle || 0) * Math.PI / 180;
  const dx = (x+w/2-.5)*line.w*aspect, dy = (y+h/2-.5)*line.h;
  return { x:line.x*aspect+dx*Math.cos(angle)-dy*Math.sin(angle), y:line.y+dx*Math.sin(angle)+dy*Math.cos(angle),
    w:w*line.w*aspect, h:h*line.h, angle,
    font:Math.max(line.font||0,line.vertical ? w*line.w*aspect : h*line.h) };
}

function overlappingBubble(a, b) {
  if (!a.bubbleBounds||!b.bubbleBounds) return false;
  const [x,y,w,h]=a.bubbleBounds, [nx,ny,nw,nh]=b.bubbleBounds;
  const width=Math.min(x+w,nx+nw)-Math.max(x,nx);
  const height=Math.min(y+h,ny+nh)-Math.max(y,ny);
  return width>Math.min(w,nw)*.30 && height>Math.min(h,nh)*.46;
}

function nextColumn(a, b) {
  if (a.line.panelRow!==b.line.panelRow) return Infinity;
  const shared = a.line.bubble && b.line.bubble &&
    (a.line.bubble === b.line.bubble || (Math.sign(a.line.bubble)===Math.sign(b.line.bubble)&&overlappingBubble(a.line,b.line)));
  if (a.line.bubble && b.line.bubble && !shared && (a.line.bubble>0 || b.line.bubble>0)) return Infinity;
  const mixed=!!a.line.vertical!==!!b.line.vertical;
  const compact=node=>node.line.text.length<=4 && Math.max(node.w,node.h)<=Math.min(node.w,node.h)*2.4;
  if (mixed && (!shared || !compact(a.line.vertical?b:a))) return Infinity;
  if (Math.abs(a.angle-b.angle)>(shared ? .38 : .23)) return Infinity;
  const vertical = a.line.vertical||b.line.vertical;
  const angle=(a.angle+b.angle)/2, dx=b.x-a.x, dy=b.y-a.y;
  const right=dx*Math.cos(angle)+dy*Math.sin(angle), down=dy*Math.cos(angle)-dx*Math.sin(angle);
  const across = vertical ? -right : down, advance=vertical?down:right;
  const size=Math.max(a.font,b.font), smaller=Math.min(a.font,b.font);
  if (smaller<size*(shared ? .42 : .56)) return Infinity;
  const aLength=vertical?a.h:a.w, bLength=vertical?b.h:b.w;
  const gap=advance-(aLength+bLength)/2;
  const inlineLimit=a.line.native&&b.line.native ? 1.25 : vertical ? .62 : 2.05;
  if (!a.line.eol&&Math.abs(across)<size*.35&&advance>0&&gap>-size*.45&&gap<size*inlineLimit) {
    return -.9+Math.max(0,gap)/size;
  }
  if (across <= size*.45 || across > size*(shared ? 3.7 : 2.05)) return Infinity;
  const aStart=-aLength/2, bStart=advance-bLength/2;
  const aEnd=aLength/2, bEnd=advance+bLength/2;
  const overlap = Math.min(aEnd,bEnd)-Math.max(aStart,bStart);
  const stepped=vertical&&b.line.anchor&&Math.abs(a.angle)>.035&&bStart>aStart&&bStart-aEnd<size*1.25;
  if (overlap < Math.min(aEnd-aStart,bEnd-bStart)*(shared ? .13 : .38) &&
      Math.abs(aStart-bStart) > size*(shared ? 3.2 : 1.6) && !stepped) return Infinity;
  return across/size + Math.abs(aStart-bStart)*.12/size;
}

function columns(lines, aspect) {
  const printed = lines.map(line => ({ line, ...printedBounds(line,aspect) }));
  const laidOut = printed.filter(part => {
    if (!part.line.native || !/^[ぁ-ゖァ-ヺ]+$/u.test(part.line.text)) return true;
    return !printed.some(other => {
      if (!other.line.native || !!other.line.vertical!==!!part.line.vertical || part.font>other.font*.64 ||
          !/\p{Script=Han}/u.test(other.line.text)) return false;
      const vertical=part.line.vertical;
      const side=vertical? part.x-other.x : other.y-part.y;
      const end=vertical?Math.abs(part.y-other.y):Math.abs(part.x-other.x);
      const length=vertical?other.h:other.w;
      return side>other.font*.22&&side<other.font*.95&&end<length*.46;
    });
  });
  const visited=new Set();
  const links = new Map(), incoming = new Map();
  for (const a of laidOut) {
    let best, cost = Infinity;
    for (const b of laidOut) {
      if (a === b) continue;
      const score = nextColumn(a,b);
      if (score < cost) { best = b; cost = score; }
    }
    if (!best || (incoming.has(best) && incoming.get(best).cost <= cost)) continue;
    if (incoming.has(best)) links.delete(incoming.get(best).node);
    incoming.set(best,{node:a,cost});
    links.set(a,best);
  }
  return laidOut.sort((a,b)=>Number(incoming.has(a))-Number(incoming.has(b)) ||
    a.y-a.h/2-(b.y-b.h/2)||b.x-a.x).flatMap(start=>{
    const group=[];
    for (let node=start;node&&!visited.has(node);node=links.get(node)) {
      visited.add(node);
      group.push(node.line);
    }
    return group.length?[group]:[];
  });
}

function documentGroups(lines,aspect) {
  const parts=lines.map(line=>({line,left:line.x*aspect,start:line.y-line.h/2,end:line.y+line.h/2}));
  const next=new Map(), incoming=new Map();
  for (const current of parts) {
    const {line,start,end,left}=current;
    const font=line.font;
    const neighbors=parts.filter(other=>other!==current&&(other.line.documentBand||0)===(line.documentBand||0)&&Math.abs(other.left-left)<font*5&&
      Math.abs(other.start-start)<=font*2.4&&other.line.font>=font*.66&&other.line.font<=font*1.5);
    const bottom=Math.max(end,...neighbors.map(other=>other.end));
    if (end<bottom-font*2.1||/[。！？!?]$/u.test(line.text)) continue;
    const candidates=neighbors.filter(other=>left-other.left>font*.55&&left-other.left<font*2.85&&
      other.start<=start+font*1.25&&Math.min(end,other.end)-Math.max(start,other.start)>font*2.2&&
      !/^[◆◇■●「『]/u.test(other.line.text)&&
      (!/[」』]$/u.test(line.text)||/^(?:で|と|に|の|が|は|を|も|から|という)/u.test(other.line.text)));
    const target=candidates.sort((a,b)=>b.left-a.left||Math.abs(a.start-start)-Math.abs(b.start-start))[0];
    if (!target) continue;
    const old=incoming.get(target);
    if (old&&old.left<=left) continue;
    if (old) next.delete(old);
    incoming.set(target,current);
    next.set(current,target);
  }
  return parts.filter(part=>!incoming.has(part)).sort((a,b)=>(a.line.documentBand||0)-(b.line.documentBand||0)||b.left-a.left).map(part=>{
    const group=[];
    for (let current=part;current;current=next.get(current)) group.push(current.line);
    return group;
  });
}

function sentenceRanges(text, documentText=false) {
  const ranges=[], stack=[];
  let start=0, offset=0, ended=false;
  for (const char of text) {
    if (ended && !sentenceEnd.test(char) && !closers.has(char) && !/\s/u.test(char)) {
      ranges.push([start,offset]);
      start=offset;
      ended=false;
    }
    offset+=char.length;
    if (brackets.has(char)) stack.push(brackets.get(char));
    else if (stack.at(-1)===char) stack.pop();
    const inDialogue=documentText&&stack.length===1&&stack[0]==='」'&&text.startsWith('「');
    if ((!stack.length||inDialogue) && (sentenceEnd.test(char) || (char==='.' &&
      /[\p{Script=Latin}\p{Number}]/u.test(text[offset-2]||'') && /\s/u.test(text[offset]||'')))) ended=true;
  }
  if (start<text.length) ranges.push([start,text.length]);
  return ranges;
}

export function comicPassages(lines, aspect=1, { withWords=true }={}) {
  const groups=[...documentGroups(lines.filter(line=>line.documentColumn),aspect),
    ...columns(lines.filter(line=>!line.documentColumn),aspect)];
  return groups.flatMap(group=>{
    let joined='';
    const pieces=group.map(line=>{
      if (/[\p{Script=Latin}\d]$/u.test(joined)&&/^[\p{Script=Latin}\d]/u.test(line.text) &&
          (!line.vertical&&line.native)) joined+=' ';
      const start=joined.length;
      joined+=line.text;
      return {line,start,end:joined.length};
    });
    return sentenceRanges(joined,group[0].documentColumn).flatMap(([start,end])=>{
      const text=joined.slice(start,end);
      if (!studyText.test(text)) return [];
      const fragments=pieces.filter(piece=>piece.start<end&&piece.end>start).map(piece=>({
        line:piece.line, start:Math.max(piece.start,start)-piece.start, end:Math.min(piece.end,end)-piece.start,
        offset:piece.start-start
      }));
      return [{text,fragments,words:withWords?fallbackWords(text):[]}];
    });
  });
}

export function fallbackWords(text) {
  return [...wordSegmenter.segment(text)].filter(word=>word.isWordLike&&studyText.test(word.segment)).map(word=>({
    surface:word.segment, base:word.segment, start:word.index, end:word.index+word.segment.length
  }));
}

export function tokenWords(text, tokens) {
  const offsets=[0];
  for (const char of text) offsets.push(offsets.at(-1)+char.length);
  const words=[];
  for (const token of tokens || []) {
    const { surface, base_form:base, start, end } = token;
    if (!studyText.test(surface||'') || !Number.isInteger(start) || !Number.isInteger(end) ||
        text.slice(offsets[start],offsets[end])!==surface) continue;
    words.push({surface,base:base&&base!=='*'?base:surface,start:offsets[start],end:offsets[end]});
  }
  return words;
}

const glyphUnits = line => [...line.text.matchAll(line.documentColumn||line.quad?/./gu:/[！？]{2}|./gu)];

// Where each glyph sits along its line, as [from,to] in the line's own box: the character box when there is one,
// else the recognizer's cell edges, else equal steps. Manga lettering is close to fixed pitch.
function glyphSpans(line, glyphs) {
  const axis=line.vertical?1:0, fit=line.fit||[0,0,1,1];
  const edges=line.cells?.length===glyphs.length+1?line.cells:glyphs.map((_,i)=>i/glyphs.length).concat(1);
  return glyphs.map((_,i)=>{
    const box=line.charBoxes?.[i];
    return box?[box[axis],box[axis]+box[axis+2]]:[fit[axis]+fit[axis+2]*edges[i],fit[axis]+fit[axis+2]*edges[i+1]];
  });
}

// The offset in passage.text of the character under a pointer. `along` is the pointer's position on the fragment's
// hit area from 0 to 1 in reading direction: top to bottom on a vertical column, left to right on a horizontal line.
export function comicCharAt(fragment, along) {
  const {line,start,end,offset}=fragment, glyphs=glyphUnits(line), spans=glyphSpans(line,glyphs);
  const inside=glyphs.flatMap((glyph,i)=>glyph.index<end&&glyph.index+glyph[0].length>start?[i]:[]);
  if (!inside.length) return -1;
  const from=Math.min(...inside.map(i=>spans[i][0])), to=Math.max(...inside.map(i=>spans[i][1]));
  const point=from+(to-from)*Math.max(0,Math.min(1,along));
  const hit=inside.find(i=>point<spans[i][1])??inside.at(-1);
  return offset+glyphs[hit].index;
}

export function comicFragmentRects(line, start, end, word=false) {
  const fit=line.fit||[0,0,1,1];
  const glyphs=glyphUnits(line);
  const indices=glyphs.flatMap((glyph,i)=>glyph.index<end&&glyph.index+glyph[0].length>start?[i]:[]);
  const matches=indices.map(i=>line.charBoxes?.[i]);
  const letters=indices.filter(i=>/[\p{L}\p{N}]/u.test(glyphs[i][0]));
  if (letters.length && letters.every(i=>line.charBoxes?.[i])) return matches.filter(Boolean);
  if (word&&!line.corrected) return [];
  if (!indices.length || (start===0&&end===line.text.length)) return [fit];
  const edges=line.cells?.length===glyphs.length+1?line.cells:null;
  const first=indices[0], last=indices.at(-1)+1;
  const from=edges?.[first]??first/glyphs.length, to=edges?.[last]??last/glyphs.length;
  const [x,y,w,h]=fit;
  return [line.vertical?[x,y+h*from,w,h*(to-from)]:[x+w*from,y,w*(to-from),h]];
}
