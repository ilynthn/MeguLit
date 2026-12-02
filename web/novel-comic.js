// SPDX-License-Identifier: GPL-3.0-or-later
import { bindLookup } from './daily-view.js';
import { novelMessages } from './novel-i18n.js';
import { adjustedNativeLines, comicLineQuad, comicPassages, comicFragmentRects, nativeComicColumns, nativeNeedsOcr, projectComicRect, quadBounds, rectQuad, repairNativeColumns, studyText, tokenWords, validComicQuad } from './novel-comic-layout.js';

const modes = ['original', 'tap'];
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const punctuation = /^[\p{P}\p{S}\s]+$/u;
const studyLabels = {
  zh: { sentence:'句子', words:'词语', back:'返回句子', close:'关闭', edit:'校订原文', save:'保存校订', failed:'保存校订失败', translating:'正在翻译…', noTranslation:'暂时无法翻译', retry:'重试' },
  ja: { sentence:'文', words:'単語', back:'文に戻る', close:'閉じる', edit:'原文を修正', save:'修正を保存', failed:'修正を保存できませんでした', translating:'翻訳中…', noTranslation:'翻訳できませんでした', retry:'再試行' },
  en: { sentence:'Sentence', words:'Words', back:'Back to sentence', close:'Close', edit:'Correct text', save:'Save correction', failed:'Could not save correction', translating:'Translating…', noTranslation:'Translation unavailable', retry:'Retry' }
};
const correctionLabels={
  zh:{adjust:'拖动页上的框角，调整识别范围',corner:'调整识别框',recognize:'重新识别',empty:'框内没有识别到文字'},
  ja:{adjust:'ページ上の枠の角をドラッグして範囲を調整',corner:'認識範囲を調整',recognize:'再認識',empty:'枠内に文字が見つかりませんでした'},
  en:{adjust:'Drag the corners on the page to adjust the OCR region',corner:'Resize OCR region',recognize:'Recognize again',empty:'No text found in this region'}
};
const modelLabels={
  zh:{download:'下载识别模型',working:'正在安装识别模型',error:'模型下载失败，点击重试'},
  ja:{download:'認識モデルをダウンロード',working:'認識モデルをインストール中',error:'ダウンロードに失敗しました。再試行'},
  en:{download:'Download OCR models',working:'Installing OCR models',error:'Download failed. Retry'}
};
export const comicLabels = {
  zh: { label:'漫画文字', original:'原图', tap:'原图点读', working:'正在识别本页日文…', empty:'本页未识别到日文', failed:'本页文字识别失败', missing:'此设备需要本地日语识别组件' },
  ja: { label:'漫画の文字', original:'原画', tap:'原画で辞書引き', working:'ページ内の日本語を認識中…', empty:'日本語を認識できませんでした', failed:'文字認識に失敗しました', missing:'ローカルの日本語認識機能が必要です' },
  en: { label:'Comic text', original:'Original image', tap:'Look up on image', working:'Recognizing Japanese…', empty:'No Japanese text found', failed:'Text recognition failed', missing:'This device needs a local Japanese recognizer' }
};

export function comicModeControls(w, esc) {
  return `<fieldset class="nv-comic-modes"><legend>${esc(w.label)}</legend>
    ${modes.map(mode => `<button type="button" data-comic-mode="${mode}" aria-pressed="false">${esc(w[mode])}</button>`).join('')}
  </fieldset><p class="nv-comic-status" data-comic-status role="status" hidden></p>
  <button type="button" data-comic-model hidden></button>`;
}

function savedMode(key) {
  try {
    const mode = localStorage.getItem(key);
    if (modes.includes(mode)) return mode;
  } catch {}
  return 'tap';
}

function cleanText(text) {
  return String(text || '').replace(/(?<=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '').trim();
}

function scanLine(line) {
  if (line.corrected) return line;
  let text=cleanText(line.text);
  if (line.vertical) text=text.replace(/([ぁ-ゖァ-ヺ])1(?=\1)|([ぁ-ゖ])1(?=[、。！？!?」』]|$)/gu,'$1$2ー');
  return {...line,text};
}

function blobData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',', 2)[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function artwork(canvas, action, signal) {
  const bitmap = await createImageBitmap(canvas);
  if (signal.aborted) { bitmap.close(); throw signal.reason; }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./novel-comic-worker.js', import.meta.url), { type: 'module' });
    const stop = () => {
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => { stop(); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.onerror = () => { stop(); reject(Error('COMIC_DETECTION_FAILED')); };
    worker.postMessage({ bitmap, action }, [bitmap]);
  });
}

async function legacyLines(canvas, api, signal) {
  const { regions, atlases } = await artwork(canvas, 'atlas', signal);
  for (const { blob, slots } of atlases) {
    if (signal.aborted) break;
    const { lines } = await api('novel_comic_ocr', { data: await blobData(blob) });
    for (const { id, top, bottom } of slots) {
      const matches = (lines || []).filter(line => line.y + line.h / 2 >= top && line.y + line.h / 2 < bottom &&
        (line.confidence == null || line.confidence >= 40));
      const region = regions[id];
      region.text = cleanText(matches.sort((a, b) => a.y - b.y || a.x - b.x).map(line => line.text).join(''));
    }
  }
  return regions.filter(region => studyText.test(region.text)).map(region => ({
    text: region.text, x: region.x + region.w / 2, y: region.y + region.h / 2,
    w: region.w, h: region.h, vertical: !!region.vertical, angle: 0, fit: region.fit, bg: null
  }));
}

function setRect(node, [x,y,w,h]) {
  Object.assign(node.style, { left:`${x*100}%`, top:`${y*100}%`, width:`${w*100}%`, height:`${h*100}%` });
}

function positionPanel(pop, sheet, rect) {
  const bounds = sheet.getBoundingClientRect();
  const width = pop.offsetWidth, height = pop.offsetHeight, gap = 12;
  const x = rect.left-bounds.left, y = rect.top-bounds.top;
  const right = rect.right-bounds.left, bottom = rect.bottom-bounds.top;
  const options = [
    [right+gap,y,bounds.width-right-gap-width], [x-width-gap,y,x-width-gap],
    [x,bottom+gap,bounds.height-bottom-gap-height], [x,y-height-gap,y-height-gap]
  ];
  const page=(sheet.querySelector('.nv-comic-layer:has([aria-current="true"])')||
    sheet.querySelector('.nv-comic-layer'))?.getBoundingClientRect();
  const clampedX=left=>Math.max(gap,Math.min(left,bounds.width-width-gap));
  const overlap=left=>page ? Math.max(0,Math.min(bounds.left+clampedX(left)+width,page.right)-
    Math.max(bounds.left+clampedX(left),page.left)) : 0;
  const fits=options.filter(option=>option[2]>=0).sort((a,b)=>overlap(a[0])-overlap(b[0]));
  const [left,top] = fits[0] || options.sort((a,b)=>b[2]-a[2])[0];
  pop.style.left = `${clampedX(left)}px`;
  pop.style.top = `${Math.max(gap,Math.min(top,bounds.height-height-gap))}px`;
}

function setPolygon(node,points) {
  const [x,y,w,h]=quadBounds(points);
  setRect(node,[x,y,w,h]);
  node.style.clipPath='polygon('+points.map(([px,py])=>`${(px-x)/w*100}% ${(py-y)/h*100}%`).join(',')+')';
}

function sentenceBounds(buttons) {
  const rects=buttons.map(button=>button.getBoundingClientRect());
  return {left:Math.min(...rects.map(r=>r.left)), top:Math.min(...rects.map(r=>r.top)),
    right:Math.max(...rects.map(r=>r.right)), bottom:Math.max(...rects.map(r=>r.bottom))};
}

function editableBox(overlay, initial, label) {
  const box=document.createElement('div');
  box.className='nv-comic-adjust';
  box.setAttribute('role','group');
  box.setAttribute('aria-label',label);
  let quad=initial;
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 1000 1000');
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  const polygon=svg.appendChild(document.createElementNS(ns,'polygon'));
  box.append(svg);
  const handles=[];
  const draw=()=>{
    polygon.setAttribute('points',quad.map(point=>point.map(x=>x*1000).join(',')).join(' '));
    quad.forEach(([x,y],i)=>{handles[i].style.left=x*100+'%';handles[i].style.top=y*100+'%';});
  };
  for (const [index,side] of ['nw','ne','se','sw'].entries()) {
    const handle=document.createElement('button');
    handle.type='button';
    handle.dataset.corner=side;
    handle.setAttribute('aria-label',label+' '+side.toUpperCase());
    const move=(x,y)=>{
      const next=quad.map((point,i)=>i===index?[x,y].map(value=>Math.max(0,Math.min(1,value))):point);
      if (!validComicQuad(next)) return;
      quad=next;
      draw();
    };
    handle.onpointerdown=event=>{if (event.button===0) handle.setPointerCapture(event.pointerId);};
    handle.onpointermove=event=>{
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const page=overlay.getBoundingClientRect();
      move((event.clientX-page.left)/page.width,(event.clientY-page.top)/page.height);
    };
    handle.onkeydown=event=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if (!delta) return;
      event.preventDefault();
      move(quad[index][0]+delta[0]*.003,quad[index][1]+delta[1]*.003);
    };
    box.append(handle);
    handles.push(handle);
  }
  overlay.append(box);
  draw();
  return {box,get quad(){return quad;}};
}

export function bindComic({ api, host, layer, sheet, pop, locale, id, title, esc, toast, lookup, signal, loadPage }) {
  const w = comicLabels[locale] || comicLabels.zh;
  const novel=novelMessages[locale]||novelMessages.zh;
  const labels = studyLabels[locale] || studyLabels.zh;
  const correction=correctionLabels[locale]||correctionLabels.zh;
  const buttons = [...host.querySelectorAll('[data-comic-mode]')];
  const status = host.querySelector('[data-comic-status]');
  const installButton=host.querySelector('[data-comic-model]');
  const modelLabelsForLocale=modelLabels[locale]||modelLabels.zh;
  const dictionary = document.createElement('div');
  dictionary.className='rd-pop nv-comic-study nv-comic-dictionary';
  dictionary.hidden=true;
  pop.after(dictionary);
  const study = bindLookup({text:layer,sheet,pop:dictionary,api,locale,esc,toast,lookup,signal,manual:true,
    keepInView:true,translateMissing:false,source:{title,bookId:id},onBack:card=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='rd-link';
      button.textContent=labels.back;
      button.onclick=backToSentence;
      card.querySelector('.rd-pop-actions').prepend(button);
      if (selected) positionPanel(card,sheet,selected.rect);
      button.focus({preventScroll:true});
    }});
  const pages = new Map();
  const preference = `megulit-comic-study:${id}`;
  let mode = savedMode(preference);
  let number = 1, idle, pending = false, total = 0, direction = 1, preload = 4;
  let enhanced = true, selected, pressedWord, drag;
  let modelJob, modelTimer;
  let translationMode='follow';
  const hitByButton = new Map(), surfaces = new Map();
  const highlights = document.createElement('div');
  highlights.className='nv-comic-highlights';

  function paintWord(word) {
    const spans=[];
    for (const fragment of selected?.passage.fragments||[]) {
      const {line,start,end,offset}=fragment;
      const from=Math.max(start,word.start-offset), to=Math.min(end,word.end-offset);
      if (from>=to) continue;
      const glyphs=comicFragmentRects(line,from,to,true);
      const rects=glyphs.length?glyphs:comicFragmentRects(line,start,end);
      for (const rect of rects) {
        const span=document.createElement('span');
        span.className='nv-comic-highlight';
        setPolygon(span,projectComicRect(line,rect,selected.aspect));
        spans.push(span);
      }
    }
    highlights.replaceChildren(...spans);
  }

  function backToSentence() {
    study.hide();
    if (!selected) return;
    pop.hidden=false;
    positionPanel(pop,sheet,selected.rect);
    pressedWord?.focus({preventScroll:true});
  }

  function closeAll(restoreFocus=false) {
    const open=!!selected||!dictionary.hidden;
    study.hide();
    pop.hidden=true;
    for (const {box} of selected?.adjustments||[]) box.remove();
    for (const button of selected?.buttons||[]) button.removeAttribute('aria-current');
    if (restoreFocus===true) selected?.trigger?.focus({preventScroll:true});
    selected=null;
    pressedWord=null;
    highlights.replaceChildren();
    return open;
  }

  function drawWords(container, card) {
    const content=document.createDocumentFragment();
    let offset=0;
    for (const word of card.passage.words) {
      if (word.start<offset) continue;
      content.append(card.passage.text.slice(offset,word.start));
      const button=document.createElement('button');
      button.type='button';
      button.className='nv-comic-word';
      button.textContent=word.surface;
      button.onpointerenter=button.onfocus=()=>paintWord(word);
      button.onpointerleave=button.onblur=()=>{if (dictionary.hidden) highlights.replaceChildren();};
      button.onclick=()=>{
        pressedWord=button;
        pop.hidden=true;
        study.word(word.base,card.rect,card.passage.text,{...word,translation:card.translation});
        positionPanel(dictionary,sheet,card.rect);
        paintWord(word);
      };
      content.append(button);
      offset=word.end;
    }
    content.append(card.passage.text.slice(offset));
    container.replaceChildren(content);
  }

  function openCorrection(card) {
    const lines=[...new Set(card.passage.fragments.map(piece=>piece.line))].filter(line=>line.ref);
    if (!lines.length) return;
    const overlay=surfaces.get(card.page)?.overlay;
    if (!overlay) return;
    card.adjustments=lines.map(line=>editableBox(overlay,comicLineQuad(line,card.aspect),correction.corner));
    for (const button of card.buttons) button.removeAttribute('aria-current');
    pop.innerHTML=`<form class="nv-comic-correction">
      <div class="rd-pop-head"><strong>${esc(labels.edit)}</strong></div>
      <p class="rd-wait">${esc(correction.adjust)}</p>
      ${lines.map(line=>`<label><textarea lang="ja" rows="2" required maxlength="1200" aria-label="${esc(labels.edit)}">${esc(line.text)}</textarea>
        </label><button type="button" class="rd-link nv-comic-redetect">${esc(correction.recognize)}</button>`).join('')}
      <div class="rd-pop-actions"><button type="button" class="rd-link" data-back>${esc(labels.back)}</button>
      <button class="dl-btn" type="submit">${esc(labels.save)}</button></div><p role="status" hidden></p></form>`;
    positionPanel(pop,sheet,card.rect);
    const form=pop.querySelector('form');
    const fields=[...form.querySelectorAll('textarea')];
    const message=form.querySelector('[role=status]');
    let retrying=false;
    for (const [index,button] of [...form.querySelectorAll('.nv-comic-redetect')].entries()) {
      button.onclick=async()=>{
        if (retrying) return;
        retrying=true;
        button.disabled=true;
        const submit=form.querySelector('[type=submit]');
        submit.disabled=true;
        const handles=[...card.adjustments.flatMap(({box})=>[...box.querySelectorAll('button')])];
        for (const handle of handles) handle.disabled=true;
        const quad=card.adjustments[index].quad;
        message.hidden=true;
        let raster;
        try {
          raster=await loadPage(card.page);
          if (!raster||selected!==card||!form.isConnected) return;
          const {blob}=await artwork(raster.canvas,'jpeg',signal);
          const line=lines[index];
          const result=await api('novel_comic_ocr',{id,page:card.page,data:await blobData(blob),
            region:{quad,vertical:!!line.vertical,document:!!(line.documentColumn||line.native)}});
          if (!form.isConnected||selected!==card) return;
          if (!result?.text) throw Error(correction.empty);
          fields[index].value=result.text;
          card.adjustments[index].recognition={quad,text:result.text,boxes:result.charBoxes};
          fields[index].focus({preventScroll:true});
        } catch (error) {
          if (form.isConnected) {message.textContent=String(error?.message||error);message.hidden=false;}
        } finally {
          if (raster) raster.canvas.width=raster.canvas.height=0;
          retrying=false;
          submit.disabled=false;
          button.disabled=false;
          for (const handle of handles) handle.disabled=false;
        }
      };
    }
    form.querySelector('[data-back]').onclick=()=>renderSentence(card);
    form.querySelector('textarea')?.focus({preventScroll:true});
    form.onsubmit=async event=>{
      event.preventDefault();
      const corrections=lines.flatMap((line,i)=>{
        const text=fields[i].value.trim();
        const initial=comicLineQuad(line,card.aspect), {quad,recognition}=card.adjustments[i];
        const changed=quad.some((point,j)=>point.some((n,k)=>Math.abs(n-initial[j][k])>.00001));
        const charBoxes=recognition?.quad===quad&&recognition.text===text?recognition.boxes:undefined;
        return text&&(text!==line.text||changed||charBoxes)?[{ref:line.ref,text,quad,charBoxes}]:[];
      });
      if (!corrections.length) {renderSentence(card);return;}
      const submit=form.querySelector('[type=submit]');
      submit.disabled=true;
      try {
        const updated=await api('novel_comic_ocr',{id,page:card.page,corrections});
        if (signal.aborted || !Array.isArray(updated.regions)) throw Error('INVALID_COMIC_CORRECTION');
        const base=pages.get(card.page);
        pages.set(card.page,makeResult(updated.regions,card.aspect,base?.native,updated.nativeCorrections));
        if (surfaces.has(card.page)) {
          const reopen=selected===card;
          const ref=corrections[0].ref;
          if (reopen) closeAll();
          const surface=surfaces.get(card.page);
          renderSurface(surface);
          const replacement=surface.buttons.find(button=>hitByButton.get(button).fragments.some(piece=>piece.line.ref===ref));
          if (reopen && replacement) openSentence(hitByButton.get(replacement),replacement);
        }
      } catch {
        submit.disabled=false;
        message.hidden=false;
        message.textContent=labels.failed;
      }
    };
  }

  function renderSentence(card) {
    const { passage }=card;
    if (selected!==card) return;
    for (const {box} of card.adjustments||[]) box.remove();
    card.adjustments=null;
    for (const button of card.buttons) button.setAttribute('aria-current','true');
    pop.innerHTML=`<div class="rd-pop-head"><strong>${esc(labels.sentence)}</strong></div>
      <p lang="ja" class="nv-comic-sentence" data-comic-sentence></p><p class="rd-gloss" data-comic-translation>${esc(labels.translating)}</p>
      <div class="rd-pop-actions"><button type="button" data-close class="rd-link">${esc(labels.close)}</button>
      <button type="button" data-excerpt class="dl-btn"${passage.excerpt?' disabled':''}>${esc(passage.excerpt?novel.noteSaved:novel.addNote)}</button>
      ${passage.fragments.some(({line})=>line.ref)?`<button type="button" data-edit class="rd-link">${esc(labels.edit)}</button>`:''}</div>`;
    const content=pop.querySelector('[data-comic-sentence]');
    content.setAttribute('aria-label',labels.words);
    drawWords(content,card);
    pop.querySelector('[data-close]').onclick=()=>closeAll(true);
    const edit=pop.querySelector('[data-edit]');
    if (edit) edit.onclick=()=>openCorrection(card);
    const excerpt=pop.querySelector('[data-excerpt]');
    excerpt.onclick=async()=>{
      if (passage.excerpt) return;
      excerpt.disabled=true;
      try {
        passage.excerpt=await api('novel_excerpt_add',{id,page:card.page,chapterIdx:card.page-1,
          text:passage.text,translation:card.translation||''});
        excerpt.textContent=novel.noteSaved;
        toast?.(novel.noteSaved);
      } catch (error) {
        excerpt.disabled=false;
        toast?.(String(error?.message||error));
      }
    };
    pop.hidden=false;
    positionPanel(pop,sheet,card.rect);
    card.result.tokenized?.then(()=>{
      if (selected===card && content.isConnected && !content.contains(document.activeElement) && dictionary.hidden) drawWords(content,card);
    });
    const translation=pop.querySelector('[data-comic-translation]');
    card.translation='';
    const mode=translationMode;
    const translations=passage.translations ||= new Map();
    const translate=()=>{
      translation.textContent=labels.translating;
      if (!translations.has(mode)) {
        let deadline;
        const timeout=new Promise(resolve=>{deadline=setTimeout(()=>resolve(''),25000);});
        const result=Promise.resolve().then(()=>api('daily_translate',{
          texts:[passage.text],target:locale==='en'?'en':'zh',reader:'novel',mode,source:japanese.test(passage.text)?'ja':'en'
        })).then(value=>((Array.isArray(value)?value:value?.texts)?.[0]||'').trim()).catch(()=>'');
        translations.set(mode,Promise.race([result,timeout]).finally(()=>clearTimeout(deadline)));
      }
      translations.get(mode).then(text=>{
        if (selected!==card || !translation.isConnected) return;
        card.translation=text;
        translation.textContent=text||labels.noTranslation;
        if (!text) {
          const button=document.createElement('button');
          button.type='button';
          button.className='rd-link nv-comic-translation-retry';
          button.textContent=labels.retry;
          button.onclick=()=>{translations.delete(mode);translate();};
          translation.append(button);
        }
        if (!pop.hidden) positionPanel(pop,sheet,card.rect);
      });
    };
    translate();
  }

  function openSentence(passage, trigger) {
    if (selected?.passage===passage && !pop.hidden && pop.querySelector('[data-comic-sentence]')) return;
    closeAll();
    const hits=[...hitByButton].filter(([,value])=>value===passage).map(([button])=>button);
    const overlay=trigger.closest('.nv-comic-layer'), page=Number(overlay.dataset.page);
    const result=pages.get(page);
    selected={passage,buttons:hits,trigger,rect:sentenceBounds(hits),page,result,aspect:result.aspect};
    overlay.append(highlights);
    for (const button of hits) button.setAttribute('aria-current','true');
    renderSentence(selected);
  }

  function pageHit(x,y) {
    const boxes=document.elementsFromPoint(x,y)
      .filter(node=>hitByButton.has(node))
      .map(button=>{
        const rect=button.getBoundingClientRect();
        const xDistance=Math.abs((rect.left+rect.right)/2-x)/Math.max(1,rect.width);
        const yDistance=Math.abs((rect.top+rect.bottom)/2-y)/Math.max(1,rect.height);
        return {button,distance:xDistance*xDistance+yDistance*yDistance};
      });
    return boxes.sort((a,b)=>a.distance-b.distance)[0]?.button;
  }

  function makeResult(regions,aspect,native,corrections) {
    const scanned=regions.map(line=>line.native?line:scanLine(line));
    const lines=native?adjustedNativeLines(repairNativeColumns(native,scanned,aspect),corrections):scanned;
    const passages=comicPassages(lines.map(line=>({...line,text:line.native?line.text.trim():cleanText(line.text)}))
      .filter(line=>line.corrected||studyText.test(line.text)||(line.text&&punctuation.test(line.text))),aspect);
    const result={passages,aspect,native};
    if (!passages.length) return result;
    result.tokenized=Promise.resolve().then(async()=>{
      let batch=[],length=0;
      async function tokenize() {
        const text=batch.map(passage=>passage.text).join('\n');
        const words=tokenWords(text,await api('tokenize',{text}));
        let start=0;
        for (const passage of batch) {
          const end=start+passage.text.length;
          const local=words.filter(word=>word.start>=start&&word.end<=end)
            .map(word=>({...word,start:word.start-start,end:word.end-start}));
          if (local.length) passage.words=local.concat(passage.words.filter(word=>
            !local.some(token=>token.start<word.end&&token.end>word.start))).sort((a,b)=>a.start-b.start);
          start=end+1;
        }
      }
      for (const passage of passages) {
        if (passage.text.length>3900) continue;
        if (length+passage.text.length+1>3900) {await tokenize();batch=[];length=0;}
        batch.push(passage);
        length+=passage.text.length+1;
      }
      if (batch.length) await tokenize();
    }).catch(()=>{});
    return result;
  }

  function refresh() {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.comicMode === mode));
    const result = pages.get(number);
    const label = mode === 'original' || !surfaces.size ? '' : !result ? w.working :
      result.error === 'missing' ? w.missing : result.error ? w.failed : result.passages.length ? '' : w.empty;
    status.hidden = !label;
    status.textContent = label;
    installButton.hidden=mode==='original'||enhanced;
    const active=['queued','downloading'].includes(modelJob?.state);
    installButton.disabled=active;
    installButton.textContent=active?modelLabelsForLocale.working:
      modelJob?.state==='error'?modelLabelsForLocale.error:modelLabelsForLocale.download;
  }

  async function updateModel(action='pack_status') {
    clearTimeout(modelTimer);
    try {
      const packs=await api(action,action==='pack_download'?{ids:['comic-ocr']}:{});
      if (signal.aborted) return;
      const model=packs?.packs?.find(pack=>pack.id==='comic-ocr');
      modelJob=model?.job;
      if (model?.installed&&!enhanced) {
        enhanced=true;
        for (const [page,result] of pages) if (!result.native) pages.delete(page);
        closeAll();
        for (const surface of surfaces.values()) renderSurface(surface);
        schedule();
      }
      if (['queued','downloading'].includes(modelJob?.state)) modelTimer=setTimeout(updateModel,850);
    } catch {
      if (action==='pack_download') modelJob={state:'error'};
    }
    if (!signal.aborted) refresh();
  }
  installButton.onclick=()=>{installButton.disabled=true;void updateModel('pack_download');};
  signal.addEventListener('abort',()=>clearTimeout(modelTimer),{once:true});

  function renderSurface(surface) {
    const {page,overlay}=surface;
    const result=pages.get(page);
    for (const button of surface.buttons) hitByButton.delete(button);
    surface.buttons=[];
    if (mode==='original'||!result?.passages.length) {overlay.replaceChildren();return;}
    const boxes=result.passages.flatMap(passage=>passage.fragments.map(({line,start,end},i)=>{
      const box=document.createElement('div');
      box.className='nv-comic-line';
      const rects=comicFragmentRects(line,start,end);
      const button=document.createElement('button');
      button.type='button';
      button.className='nv-comic-line-hit';
      button.setAttribute('aria-label',passage.text);
      if (i) button.tabIndex=-1;
      if (selected?.passage===passage) button.setAttribute('aria-current','true');
      setPolygon(button,projectComicRect(line,quadBounds(rects.flatMap(rectQuad)),result.aspect));
      button.onclick=event=>{
        const target=event.detail>0?pageHit(event.clientX,event.clientY)||button:button;
        openSentence(hitByButton.get(target)||passage,target);
        if (!event.detail) pop.querySelector('.nv-comic-word, [data-close]')?.focus({preventScroll:true});
      };
      hitByButton.set(button,passage);
      surface.buttons.push(button);
      box.append(button);
      return box;
    }));
    overlay.replaceChildren(...boxes);
    if (selected?.page===page) {
      selected.buttons=[...hitByButton].filter(([,passage])=>passage===selected.passage).map(([button])=>button);
      if (selected.buttons.length) {
        overlay.append(highlights);
        selected.trigger=selected.buttons[0];
        selected.rect=sentenceBounds(selected.buttons);
        positionPanel(pop.hidden?dictionary:pop,sheet,selected.rect);
      }
    }
  }

  sheet.addEventListener('pointerdown',event=>{
    if (pop.contains(event.target)||dictionary.contains(event.target)||event.target.closest('.nv-comic-adjust')) return;
    const button=pageHit(event.clientX,event.clientY)||event.target.closest('.nv-comic-line-hit');
    const passage=hitByButton.get(button);
    if (!passage) {closeAll();return;}
    if (event.button===0) drag={passage,button,id:event.pointerId,x:event.clientX,y:event.clientY};
  },{signal});
  window.addEventListener('pointerup',event=>{
    if (drag?.id!==event.pointerId) return;
    const {passage,button,x,y}=drag;
    drag=null;
    if (hitByButton.has(button) && Math.hypot(event.clientX-x,event.clientY-y)>5) openSentence(passage,button);
  },{signal});
  window.addEventListener('pointercancel',()=>{drag=null;},{signal});
  function nextPage() {
    if (!pages.has(number)) return number;
    for (const page of surfaces.keys()) if (!pages.has(page)) return page;
    for (let distance = 1; distance <= preload; distance++) {
      for (const page of [number + distance * direction, number - distance * direction]) {
        if (page >= 1 && page <= total && !pages.has(page)) return page;
      }
    }
  }

  function schedule() {
    clearTimeout(idle);
    if (signal.aborted || pending || !surfaces.size || mode === 'original') return;
    idle = setTimeout(async () => {
      const target = nextPage();
      if (!target) return;
      pending = true;
      let raster;
      let result;
      try {
        const {native,aspect}=await loadPage(target,true)||{};
        if (signal.aborted) return;
        const columns=nativeComicColumns(native||[],aspect||1);
        const damaged=nativeNeedsOcr(columns);
        const args = { id, page: target, positioned:damaged&&columns.some(line=>line.documentColumn) };
        if (!damaged&&columns.some(line=>studyText.test(line.text))) {
          const saved=await api('novel_comic_ocr',{id,page:target,nativeOnly:true}).catch(()=>null);
          result=makeResult([],aspect,columns,saved?.nativeCorrections);
          return;
        }
        let recognized = enhanced ? await api('novel_comic_ocr', args).catch(() => null) : null;
        if (recognized?.available === false) {enhanced=false;void updateModel();}
        if (!recognized?.regions?.length) {
          raster = await loadPage(target);
          if (!raster || signal.aborted) return;
          if (recognized?.available && !recognized.regions) {
            try {
              const { blob } = await artwork(raster.canvas, 'jpeg', signal);
              recognized = await api('novel_comic_ocr', { ...args, data: await blobData(blob) });
            } catch { enhanced = false; }
          }
        }
        const regions = recognized?.regions || [];
        if (!regions.length && raster) regions.push(...await legacyLines(raster.canvas, api, signal));
        result=makeResult(regions,aspect||1,damaged?columns:undefined,recognized?.nativeCorrections);
      } catch (error) {
        result = { passages: [], error: String(error?.message || error).includes('COMIC_OCR_MISSING') ? 'missing' : 'failed' };
      } finally {
        if (raster) raster.canvas.width = raster.canvas.height = 0;
        pending = false;
        if (!signal.aborted && result) {
          pages.set(target, result);
          if (pages.size > 33) {
            const farthest = [...pages.keys()].reduce((a, b) => Math.abs(a - number) >= Math.abs(b - number) ? a : b);
            pages.delete(farthest);
          }
          if (target === number) refresh();
          if (surfaces.has(target)) renderSurface(surfaces.get(target));
        }
        if (result) schedule();
      }
    }, 140);
  }

  for (const button of buttons) button.onclick = () => {
    mode = button.dataset.comicMode;
    closeAll();
    try { localStorage.setItem(preference, mode); } catch {}
    if (pages.get(number)?.error) pages.delete(number);
    refresh();
    for (const surface of surfaces.values()) renderSurface(surface);
    schedule();
  };
  signal.addEventListener('abort', () => { clearTimeout(idle); pages.clear(); }, { once: true });
  refresh();
  return {
    close() { return dictionary.hidden ? closeAll() : (backToSentence(), true); },
    dismiss: closeAll,
    count(count) { total = count; },
    setTranslationMode(value) { translationMode=value; if (selected&&!pop.hidden) renderSentence(selected); },
    setPreload(value) { preload=value; schedule(); },
    page(next) {
      if (number === next) return;
      direction=Math.sign(next-number);
      number = next;
      refresh();
      schedule();
    },
    historyPassages(page) { return pages.get(page)?.passages; },
    present(page,overlay) {
      if (surfaces.get(page)?.overlay===overlay) return;
      overlay.dataset.page=page;
      const surface={page,overlay,buttons:[]};
      surfaces.set(page,surface);
      renderSurface(surface);
      refresh();
      schedule();
    },
    forget(page) {
      const surface=surfaces.get(page);
      if (!surface) return;
      if (selected?.page===page) closeAll();
      for (const button of surface.buttons) hitByButton.delete(button);
      surfaces.delete(page);
      refresh();
    }
  };
}
