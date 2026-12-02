// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { promisify } = require('node:util');
const { createHash, randomUUID } = require('node:crypto');

const run = promisify(execFile);
const maxBytes = 360 * 1024;
const maxPageBytes = 1024 * 1024;
const cacheVersion = 15;
const modelSessions = new Map();
const correctionWrites = new Map();
const latinWithBrackets = /[(（][A-Za-z][A-Za-zぁ-ゖァ-ヺ ]{1,40}[)）]|[(（][A-Za-z][A-Za-zぁ-ゖァ-ヺ ]{0,40}[A-Za-z]|[A-Za-z][A-Za-zぁ-ゖァ-ヺ ]{0,40}[A-Za-z][)）]/u;

function atlasBytes(data) {
  if (typeof data !== 'string' || data.length > Math.ceil(maxBytes / 3) * 4) throw Error('INVALID_COMIC_ATLAS');
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length < 33 || bytes.length > maxBytes ||
      bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.toString('ascii', 12, 16) !== 'IHDR' ||
      ![bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every(size => size > 0 && size <= 2400)) throw Error('INVALID_COMIC_ATLAS');
  return bytes;
}

async function portableOcr(runtime, bytes) {
  const { createWorker, PSM } = require(path.join(runtime, 'node_modules', 'tesseract.js'));
  const worker = await createWorker('jpn', 1, { langPath: runtime, gzip: false, cacheMethod: 'none' });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN, user_defined_dpi: '300' });
    const { data } = await worker.recognize(bytes, {}, { blocks: true });
    return (data.blocks || []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines.map(line => ({
      text: line.text, confidence: line.confidence, x: line.bbox.x0, y: line.bbox.y0,
      w: line.bbox.x1 - line.bbox.x0, h: line.bbox.y1 - line.bbox.y0
    }))));
  } finally {
    await worker.terminate();
  }
}

async function rereadDocument(runtime, image, dimensions, vertical) {
  const {createWorker,PSM}=require(path.join(runtime,'node_modules','tesseract.js'));
  const worker=await createWorker(vertical?'jpn_vert':'jpn',1,{langPath:runtime,gzip:false,cacheMethod:'none'});
  try {
    await worker.setParameters({tessedit_pageseg_mode:vertical?PSM.SINGLE_BLOCK_VERT_TEXT:PSM.SINGLE_BLOCK,
      user_defined_dpi:'300'});
    const {data}=await worker.recognize(Buffer.from(image,'base64'),{}, {blocks:true});
    if (data.confidence<52) return null;
    const [w,h]=dimensions.map(n=>n-16);
    const fraction=(n,size)=>Math.min(1,Math.max(0,(n-8)/size));
    const words=(data.blocks||[]).flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines.flatMap(line=>line.words)));
    let text='';
    const charBoxes=[];
    for (const word of words) {
      const glyphs=[...word.text.trim()];
      if (!glyphs.length) continue;
      if (/[A-Za-z]$/u.test(text)&&/^[A-Za-z]/u.test(glyphs[0])) {text+=' ';charBoxes.push(null);}
      const {x0,y0,x1,y1}=word.bbox;
      const [l,t,r,b]=[fraction(x0,w),fraction(y0,h),fraction(x1,w),fraction(y1,h)];
      const dw=(r-l)/(vertical?1:glyphs.length), dh=(b-t)/(vertical?glyphs.length:1);
      glyphs.forEach((char,i)=>{
        text+=char;
        charBoxes.push(dw>0&&dh>0?[l+(vertical?0:i*dw),t+(vertical?i*dh:0),dw,dh]:null);
      });
    }
    return text?{text,charBoxes}:null;
  } finally {await worker.terminate();}
}

async function documentOcr(runtime, data, layout, positioned) {
  const {createWorker,PSM}=require(path.join(runtime,'node_modules','tesseract.js'));
  const worker=await createWorker('jpn_vert',1,{langPath:runtime,gzip:false,cacheMethod:'none'});
  const [width,height]=layout.document;
  try {
    await worker.setParameters({tessedit_pageseg_mode:positioned?PSM.SINGLE_BLOCK_VERT_TEXT:PSM.AUTO,
      user_defined_dpi:'300'});
    const bytes=Buffer.from(layout.normalized||data,'base64');
    const {data:result}=await worker.recognize(bytes,{}, {blocks:true});
    if (result.confidence<55) return [];
    const lines=(result.blocks||[]).flatMap(block=>block.paragraphs.flatMap(paragraph=>paragraph.lines));
    const candidates=lines.flatMap(line=>{
      const {x0,y0,x1,y1}=line.bbox, w=x1-x0, h=y1-y0;
      if (w<=0||h<w*1.45||w>width*.09||line.confidence<30) return [];
      const band=layout.bands.findIndex(([top,bottom])=>(y0+y1)/2>=top&&(y0+y1)/2<bottom);
      if (band<0) return [];
      let text='';
      const charBoxes=[];
      const possibleLatin=[];
      let incompleteLatin;
      for (const word of line.words) {
        let next=word.text.trim();
        if (positioned&&word.confidence<55) next=next.replace(/[&|](?=[」』。！？?!])/gu,'');
        const chars=[...next];
        if (!chars.length) continue;
        if (/[A-Za-z]{2}$/u.test(text)&&/^[A-Za-z]{2}/u.test(next)) {text+=' ';charBoxes.push(null);}
        const top=Math.max(y0,word.bbox.y0), bottom=Math.min(y1,word.bbox.y1);
        const step=(bottom-top)/chars.length;
        const start=charBoxes.length, end=start+chars.length;
        if (!positioned) {
          const fragmented=incompleteLatin&&top>=incompleteLatin.bottom-w*.22&&top<=incompleteLatin.bottom+w*.68;
          if (word.confidence<58&&bottom-top>=w*(fragmented ? .72 : 1.48)&&bottom-top<=w*5.4&&
              /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{1,4}$/u.test(next)) {
            possibleLatin.push({start:fragmented?incompleteLatin.start:start,end,confidence:word.confidence});
          }
          const after=chars.findIndex(char=>/[<>|&$]/.test(char));
          incompleteLatin=after>=0?{start:start+after,bottom}:null;
        }
        for (let i=0;i<chars.length;i++) charBoxes.push(step>0?[0,(top+i*step-y0)/h,1,step/h]:null);
        text+=next;
      }
      if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return [];
      return [{text,charBoxes,possibleLatin,x:(x0+x1)/2/width,y:(y0+y1)/2/height,w:w/width,h:h/height,font:w/height,
        angle:0,vertical:true,documentColumn:true,documentBand:band,charMode:'line',confidence:line.confidence}];
    });
    if (candidates.filter(line=>line.confidence>=50&&line.text.length>=4).length<5) return [];
    const kept=[];
    for (const line of candidates.sort((a,b)=>b.confidence-a.confidence)) {
      if (kept.some(other=>Math.abs(line.x-other.x)<Math.min(line.w,other.w)*.50&&
          Math.abs(line.y-other.y)<Math.max(line.h,other.h)*.40)) continue;
      kept.push(line);
    }
    return kept;
  } finally { await worker.terminate(); }
}

async function verifyDocument(session, files, data, regions, [width,height]) {
  const hints=[], uncertain=[];
  const markers=regions.map(line=>{
    const x0=(line.x-line.w/2)*width, y0=(line.y-line.h/2)*height;
    const w=line.w*width, h=line.h*height;
    const x=Math.round(x0-w*.16), r=Math.round(x0+w*1.16);
    const hint=(start,end,bracketed,confidence)=>{
      const first=line.charBoxes[start], last=line.charBoxes[end-1];
      if (!first||!last) return null;
      const top=Math.round(y0+first[1]*h-w*.04), bottom=y0+(last[1]+last[3])*h;
      const boxes=[.48,-.60].map(padding=>[x,top,r,Math.round(bottom+w*padding)]);
      return {line,start,end,from:first[1],to:last[1]+last[3],boxes,bracketed,confidence};
    };
    if (files.english&&h>w*5) {
      const latin=latinWithBrackets.exec(line.text);
      if (latin) {
        const start=[...line.text.slice(0,latin.index)].length, end=start+[...latin[0]].length;
        const candidate=hint(start,end,true,0);
        if (candidate) hints.push(candidate);
      } else {
        for (const {start,end,confidence} of line.possibleLatin||[]) {
          const candidate=hint(start,end,false,confidence);
          if (candidate) uncertain.push(candidate);
        }
      }
    }
    delete line.possibleLatin;
    return [x,Math.round(y0-w*.14),r,Math.round(y0+w*1.12)];
  });
  const anchored=new Set(hints.map(probe=>probe.line));
  const probes=[...hints.slice(0,10),...uncertain.sort((a,b)=>a.confidence-b.confidence)
    .filter(probe=>{if (anchored.has(probe.line)) return false;anchored.add(probe.line);return true;}).slice(0,5)];
  const {details}=await session(data,false,{markers,latin:probes.flatMap(hint=>hint.boxes)});
  let worker;
  try {
    if (details.latin.some(Boolean)) {
      const {createWorker,PSM}=require(path.join(files.directory,'node_modules','tesseract.js'));
      worker=await createWorker('eng',1,{langPath:files.directory,gzip:false,cacheMethod:'none'});
      await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE,user_defined_dpi:'300'});
    }
    for (const [i,{line,start,end,from,to,bracketed}] of probes.entries()) {
      for (const image of details.latin.slice(i*2,i*2+2).filter(Boolean)) {
        const {data:ocr}=await worker.recognize(Buffer.from(image,'base64'));
        let text=ocr.text.trim().replace(/\s+/gu,' ');
        if (!bracketed) text=text.replace(/^\|\s*|\s*\|$/gu,'');
        const good=bracketed?ocr.confidence>=75&&/^\([A-Za-z]{3,}(?:[ -][A-Za-z]{2,})*\)$/u.test(text)
          :ocr.confidence>=90&&/^[A-Za-z]{3,14}$/u.test(text)&&/[aeiou]/iu.test(text);
        if (!good) continue;
        const chars=[...line.text], step=(to-from)/text.length;
        chars.splice(start,end-start,text);
        line.text=chars.join('');
        line.charBoxes.splice(start,end-start,...[...text].map((_,index)=>[0,from+step*index,1,step]));
        break;
      }
    }
  } finally { await worker?.terminate(); }
  for (const [i,line] of regions.entries()) {
    if (details.markers[i]) line.text=line.text.replace(/^./u,'◆');
  }
}

async function verifyLatin(directory, regions, enabled) {
  const hints=[];
  for (const line of regions) {
    for (const hint of line.latinHints || []) hints.push({ line, ...hint });
    delete line.latinHints;
  }
  if (!enabled||!hints.length) return;
  let worker;
  try {
    const {createWorker,PSM}=require(path.join(directory,'node_modules','tesseract.js'));
    worker=await createWorker('eng',1,{langPath:directory,gzip:false,cacheMethod:'none'});
    await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_LINE,
      tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -',user_defined_dpi:'300'});
    for (const hint of hints.slice(0,20).reverse()) {
      const {line,start,end,source,seen,boxes,image,scriptChange}=hint;
      const chars=[...line.text];
      if (chars.slice(start,end).join('')!==source) continue;
      const {data}=await worker.recognize(Buffer.from(image,'base64'));
      let word=data.text.trim().replace(/\s+/g,' ');
      const agreed=word.toLowerCase()===seen.toLowerCase();
      if (scriptChange&&(!agreed||data.confidence<62)) continue;
      if (data.confidence<(agreed?49:69) || word===source || !/^[A-Za-z0-9][A-Za-z0-9 -]{1,30}$/.test(word) ||
          !/[A-Za-z]/.test(word) || Math.abs(word.replace(/ /g,'').length-seen.length)>2) continue;
      if (word.length===seen.length && /[A-Z]l$/.test(word) && /[A-Z]I$/.test(seen)) word=word.slice(0,-1)+'I';
      if (line.charBoxes) {
        const first=(chars.slice(0,start).join('').match(/[！？]{2}|./gu)||[]).length;
        const letters=boxes.length===word.length?boxes:Array.from(word,()=>null);
        line.charBoxes.splice(first,end-start,...letters);
        if (letters.some(box=>!box)) line.charMode='partial';
      }
      chars.splice(start,end-start,word);
      line.text=chars.join('');
      delete line.cells;
    }
  } catch { /* The Japanese transcript and its owned regions remain available. */ }
  finally { await worker?.terminate().catch(()=>{}); }
}

async function windowsOcr(bytes) {
  if (process.platform !== 'win32') throw Error('COMIC_OCR_MISSING');
  const temp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'megulit-comic-'));
  const file = path.join(temp, 'atlas.png');
  try {
    await fs.promises.writeFile(file, bytes);
    const script = path.join(__dirname, '..', 'cold-ocr.ps1');
    const { stdout } = await run('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, file, '-ComicAtlas'
    ], { windowsHide: true, timeout: 24000, maxBuffer: 256 * 1024 });
    return JSON.parse(stdout);
  } catch (error) {
    throw Error(error.code === 3 ? 'COMIC_OCR_MISSING' : 'COMIC_OCR_FAILED');
  } finally {
    await fs.promises.unlink(file).catch(() => {});
    await fs.promises.rmdir(temp).catch(() => {});
  }
}

async function recognize(root, data) {
  const bytes = atlasBytes(data);
  const runtime = comicDirectory(root);
  if (fs.existsSync(path.join(runtime, 'jpn.traineddata')) &&
      fs.existsSync(path.join(runtime, 'node_modules', 'tesseract.js', 'package.json'))) {
    try { return { lines: await portableOcr(runtime, bytes) }; }
    catch { /* Try the installed Windows engine if the optional local runtime is damaged. */ }
  }
  return { lines: await windowsOcr(bytes) };
}

function comicDirectory(root) {
  return require('../../core/comic-ocr-pack.cjs').managedDirectory(root)||path.join(root,'runtime','comic-ocr');
}

function modelFiles(root) {
  const directory = comicDirectory(root);
  const python = path.join(root, 'runtime', 'python', 'python.exe');
  if (!fs.existsSync(path.join(directory, 'ctd.onnx')) ||
      !fs.existsSync(path.join(directory, 'manga-ocr-base', 'model.safetensors'))) return null;
  const override = path.join(directory, 'python-path.txt');
  let charFolder = path.join(directory, 'manga-ocr-charspot-small');
  try {
    const folder = fs.readFileSync(path.join(directory, 'charspot-path.txt'), 'utf8').trim();
    if (path.isAbsolute(folder)) charFolder = folder;
  } catch {}
  const chars = ['config.json', 'vocab.json', 'model.onnx'].every(name => fs.existsSync(path.join(charFolder, name))) ? charFolder : '';
  const tess=fs.existsSync(path.join(directory,'node_modules','tesseract.js','package.json'));
  const english=tess&&fs.existsSync(path.join(directory,'eng.traineddata'));
  const document=tess&&fs.existsSync(path.join(directory,'jpn_vert.traineddata'));
  return { directory, chars, english, document, python: fs.existsSync(override) ? fs.readFileSync(override, 'utf8').trim() : python };
}

function modelSession({ directory, python, chars }) {
  const sessionKey = JSON.stringify([directory, python, chars]);
  const existing = modelSessions.get(sessionKey);
  if (existing) return existing;
  const child = spawn(python, ['-I', '-u', path.join(__dirname, 'comic-model.py'), directory, ...(chars ? [chars] : [])], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, HF_HUB_OFFLINE: '1' }
  });
  const stream = createInterface({ input: child.stdout });
  let pending, stopTimer;
  const stop = () => {
    clearTimeout(stopTimer);
    if (modelSessions.get(sessionKey) === call) modelSessions.delete(sessionKey);
    pending?.reject(Error('COMIC_MODEL_FAILED'));
    pending = null;
    child.kill();
  };
  child.once('exit', stop);
  child.once('error', stop);
  child.stdin.on('error', stop);
  stream.on('line', line => {
    const current = pending;
    pending = null;
    clearTimeout(stopTimer);
    if (modelSessions.get(sessionKey) === call) stopTimer = setTimeout(stop, 90_000).unref();
    if (!current) return;
    try {
      const result = JSON.parse(line);
      if (!Array.isArray(result.regions)&&!Array.isArray(result.document)&&!result.details&&
          typeof result.selectionText!=='string'&&!result.selectionImage) throw Error('COMIC_MODEL_FAILED');
      current.resolve(result);
    } catch (error) { current.reject(error); }
  });
  let queue = Promise.resolve();
  const call = (data,inspectDocument=false,documentDetails,selection) => {
    const task = queue.then(() => new Promise((resolve, reject) => {
      if (modelSessions.get(sessionKey) !== call) return reject(Error('COMIC_MODEL_FAILED'));
      pending = { resolve, reject };
      clearTimeout(stopTimer);
      stopTimer = setTimeout(stop, 80_000).unref();
      child.stdin.write(JSON.stringify({ data, inspectDocument, documentDetails, selection }) + '\n');
    }));
    queue = task.catch(() => {});
    return task;
  };
  modelSessions.set(sessionKey, call);
  return call;
}

function lineId(line) {
  const coords = [...(line.anchor||[line.x,line.y,line.w,line.h]),line.angle].map(n => Math.round((n || 0)*1000));
  return createHash('sha256').update(JSON.stringify([coords, !!line.vertical])).digest('hex').slice(0, 20);
}

const nativeRef = /^native-(?:\d{1,5}_){4}[01]$/;

function correctionRect(rect) {
  if (!Array.isArray(rect)||rect.length!==4||!rect.every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
      rect[2]<.004||rect[3]<.004||rect[0]+rect[2]>1.000001||rect[1]+rect[3]>1.000001) throw Error('INVALID_COMIC_REGION');
  return rect;
}

function correctionQuad(quad) {
  if (!Array.isArray(quad)||quad.length!==4||!quad.every(point=>Array.isArray(point)&&point.length===2&&
    point.every(n=>Number.isFinite(n)&&n>=0&&n<=1))) throw Error('INVALID_COMIC_REGION');
  for (const [[x,y],i] of quad.map((point,i)=>[point,i])) {
    const [bx,by]=quad[(i+1)%4],[cx,cy]=quad[(i+2)%4];
    if ((bx-x)*(cy-by)-(by-y)*(cx-bx)<=.000004) throw Error('INVALID_COMIC_REGION');
  }
  return quad;
}

function correctionBoxes(boxes,length) {
  if (boxes==null) return undefined;
  if (!Array.isArray(boxes)||boxes.length>length||
      !boxes.every(box=>box===null||Array.isArray(box)&&box.length===4&&
        box.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&box[2]>0&&box[3]>0&&
        box[0]+box[2]<=1.000001&&box[1]+box[3]<=1.000001)) throw Error('INVALID_COMIC_REGION');
  return boxes;
}

function jpegData(data) {
  if (typeof data!=='string'||data.length>Math.ceil(maxPageBytes/3)*4||
      !Buffer.from(data,'base64').subarray(0,3).equals(Buffer.from([255,216,255]))) throw Error('INVALID_COMIC_PAGE');
  return data;
}

async function readCorrections(file) {
  try {
    const raw = (await fs.promises.readFile(file, 'utf8')).trim();
    const values = JSON.parse(raw || '{}');
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error('INVALID_COMIC_CORRECTIONS');
    return values;
  }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
}

async function saveCorrections(file, corrections) {
  const previous = correctionWrites.get(file) || Promise.resolve();
  const pending = previous.catch(() => {}).then(async () => {
    const values = await readCorrections(file);
    for (const { ref, text, rect, quad, charBoxes } of corrections) {
      const prior=values[ref];
      const points=quad||(rect?null:prior?.quad);
      const bounds=rect||prior?.rect;
      values[ref]=points?{text,quad:points,charBoxes}:bounds?{text,rect:bounds}:text;
    }
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      await fs.promises.writeFile(temporary, JSON.stringify(values));
      await fs.promises.rename(temporary, file);
    } finally { await fs.promises.unlink(temporary).catch(() => {}); }
  });
  correctionWrites.set(file, pending);
  try { await pending; }
  finally { if (correctionWrites.get(file) === pending) correctionWrites.delete(file); }
}

async function withCorrections(regions, file) {
  const corrections = await readCorrections(file).catch(() => ({}));
  return regions.map(line => {
    const ref = lineId(line);
    const correction=corrections[ref], text=correction?.text??correction;
    if (typeof text !== 'string' || !text.trim()) return { ...line, ref };
    const {rect,quad,charBoxes}=correction;
    return { ...line, ...(quad?{quad,fit:undefined}:rect?{x:rect[0]+rect[2]/2,y:rect[1]+rect[3]/2,w:rect[2],h:rect[3],
      fit:undefined,angle:0,originalCenter:[line.x,line.y,line.h]}:{}), ref, text, charMode: 'line', corrected: true,
      candidate: undefined, charBoxes, cells: undefined };
  });
}

async function nativeCorrections(file) {
  const values=await readCorrections(file).catch(()=>({}));
  return Object.fromEntries(Object.entries(values).filter(([ref])=>nativeRef.test(ref)));
}

async function pageText(db, root, request) {
  const id = String(request.id || '');
  const page = Number(request.page);
  if (!/^[\w-]{1,96}$/.test(id) || !Number.isSafeInteger(page) || page < 1 || page > 100000 ||
      !db.prepare("SELECT id FROM novels WHERE id=? AND status='active'").get(id)) throw Error('INVALID_COMIC_PAGE');
  const assets = path.join(root, 'data', 'novel-assets', id);
  const pdf = await fs.promises.stat(path.join(assets, 'document.pdf'));
  const directory = path.join(root, 'data', 'novel-cache', id);
  const cache = path.join(directory, `comic-${page}.json`);
  const correctionFile = path.join(directory, `comic-corrections-${page}.json`);
  const files = modelFiles(root);
  if (request.region) {
    if (!files) return {available:false};
    const data=jpegData(request.data);
    const quad=request.region.quad==null?undefined:correctionQuad(request.region.quad);
    const rect=quad?undefined:correctionRect(request.region.rect);
    const angle=Number(request.region.angle)||0;
    if (Math.abs(angle)>90) throw Error('INVALID_COMIC_REGION');
    const session=modelSession(files);
    const vertical=request.region.vertical===true;
    if (files.document&&request.region.document===true) {
      try {
        const {selectionImage,selectionDimensions}=await session(data,false,undefined,{rect,quad,angle,portable:true});
        const recognized=await rereadDocument(files.directory,selectionImage,selectionDimensions,vertical);
        if (recognized) return {available:true,...recognized};
      } catch { /* Reuse the manga recognizer if the document model cannot read the crop. */ }
    }
    const {selectionText,charBoxes}=await session(data,false,undefined,{rect,quad,angle,vertical});
    return {available:true,text:selectionText,charBoxes};
  }
  if (request.nativeOnly===true&&request.corrections==null&&request.correction==null) {
    return {available:true,nativeCorrections:await nativeCorrections(correctionFile)};
  }
  const positioned=request.positioned===true;
  const documentSuffix=files?.document?':vertical-4':'';
  const key = `${cacheVersion}:${pdf.size}:${pdf.mtimeMs}:${files?.chars ? 'charspot-small' : 'line'}${files?.english ? ':english' : ''}${documentSuffix}`;
  let saved;
  try {
    const parsed = JSON.parse(await fs.promises.readFile(cache, 'utf8'));
    if (parsed.key === key && Array.isArray(parsed.regions)) saved = parsed.regions;
  } catch {}
  if (request.corrections != null || request.correction != null) {
    const changes = request.corrections ?? [request.correction];
    if (!Array.isArray(changes) || !changes.length || changes.length > 48) throw Error('INVALID_COMIC_CORRECTION');
    const known = new Set((saved||[]).map(lineId));
    const corrections = changes.map(change => {
      const ref = change?.ref;
      const text = typeof change?.text === 'string' ? change.text.trim() : '';
      if ((!known.has(ref)&&!nativeRef.test(ref))||!text||[...text].length>1200) throw Error('INVALID_COMIC_CORRECTION');
      return { ref, text, rect:change.rect==null?undefined:correctionRect(change.rect),
        quad:change.quad==null?undefined:correctionQuad(change.quad),charBoxes:correctionBoxes(change.charBoxes,[...text].length) };
    });
    await fs.promises.mkdir(directory,{recursive:true});
    await saveCorrections(correctionFile, corrections);
    return { available:true,regions:await withCorrections(saved||[],correctionFile),nativeCorrections:await nativeCorrections(correctionFile) };
  }
  if (saved) return {available:true,regions:await withCorrections(saved,correctionFile),...(positioned?{nativeCorrections:await nativeCorrections(correctionFile)}:{})};
  if (!files) return {available:false};
  if (request.data == null) return { available: true };
  const data=jpegData(request.data);
  const session=modelSession(files);
  const analysis=await session(data,files.document);
  let regions=analysis.regions;
  if (analysis.document) {
    regions=await documentOcr(files.directory,data,analysis,positioned).catch(()=>[]);
    if (regions.length&&!positioned) await verifyDocument(session,files,data,regions,analysis.document).catch(()=>{});
    for (const line of regions) delete line.possibleLatin;
    if (!regions.length) ({regions}=await session(data));
  }
  await verifyLatin(files.directory,regions,files.english);
  await fs.promises.mkdir(directory, { recursive: true });
  const temporary = cache + '.' + randomUUID() + '.tmp';
  try {
    await fs.promises.writeFile(temporary, JSON.stringify({ key, regions }));
    await fs.promises.rename(temporary, cache);
  } catch {} finally { await fs.promises.unlink(temporary).catch(() => {}); }
  return {available:true,regions:await withCorrections(regions,correctionFile),...(positioned?{nativeCorrections:await nativeCorrections(correctionFile)}:{})};
}

module.exports = { recognize, pageText };
