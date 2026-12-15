// SPDX-License-Identifier: GPL-3.0-or-later
import { lookupHost } from './lookup-host.js';
import { adjustedNativeLines, comicLineQuad, comicPassages, comicFragmentRects, nativeComicColumns, nativeNeedsOcr, projectComicRect, quadBounds, rectQuad, repairNativeColumns, studyText, tokenWords, validComicQuad } from './novel-comic-layout.js';

const modes = ['original', 'tap'];
const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const punctuation = /^[\p{P}\p{S}\s]+$/u;
const studyLabels = {
  zh: { back:'返回句子', edit:'校订原文', save:'保存校订', failed:'保存校订失败' },
  ja: { back:'文に戻る', edit:'原文を修正', save:'修正を保存', failed:'修正を保存できませんでした' },
  en: { back:'Back to sentence', edit:'Correct text', save:'Save correction', failed:'Could not save correction' }
};
const correctionLabels={
  zh:{adjust:'拖动页上的框角，调整识别范围',corner:'调整识别框',recognize:'重新识别',empty:'框内没有识别到文字'},
  ja:{adjust:'ページ上の枠の角をドラッグして範囲を調整',corner:'認識範囲を調整',recognize:'再認識',empty:'枠内に文字が見つかりませんでした'},
  en:{adjust:'Drag the corners on the page to adjust the OCR region',corner:'Resize OCR region',recognize:'Recognize again',empty:'No text found in this region'}
};
const modelLabels={
  zh:{download:'下载识别模型',working:'正在安装识别模型',check:'正在检查已有组件',transfer:'正在下载识别模型',dependency:'正在下载运行依赖',error:'模型下载失败，点击重试'},
  ja:{download:'認識モデルをダウンロード',working:'認識モデルをインストール中',check:'既存のファイルを確認中',transfer:'認識モデルをダウンロード中',dependency:'依存パッケージをダウンロード中',error:'ダウンロードに失敗しました。再試行'},
  en:{download:'Download OCR models',working:'Installing OCR models',check:'Checking installed files',transfer:'Downloading OCR models',dependency:'Downloading dependency',error:'Download failed. Retry'}
};
export const comicLabels = {
  zh: { label:'漫画文字', ruby:'注音', tokenizer:'注音需要安装日语分词组件', original:'原图', tap:'原图点读', working:'正在识别本页日文…', empty:'本页未识别到日文', failed:'本页文字识别失败', missing:'此设备需要本地日语识别组件' },
  ja: { label:'漫画の文字', ruby:'ふりがな', tokenizer:'ふりがなには日本語の形態素解析機能が必要です', original:'原画', tap:'原画で辞書引き', working:'ページ内の日本語を認識中…', empty:'日本語を認識できませんでした', failed:'文字認識に失敗しました', missing:'ローカルの日本語認識機能が必要です' },
  en: { label:'Comic text', ruby:'Furigana', tokenizer:'Install the Japanese tokenizer to display furigana', original:'Original image', tap:'Look up on image', working:'Recognizing Japanese…', empty:'No Japanese text found', failed:'Text recognition failed', missing:'This device needs a local Japanese recognizer' }
};

export function comicModeControls(w, esc) {
  return `<fieldset class="nv-comic-modes"><legend>${esc(w.label)}</legend>
    ${modes.map(mode => `<button type="button" data-comic-mode="${mode}" aria-pressed="false">${esc(w[mode])}</button>`).join('')}
    <button type="button" data-comic-ruby aria-pressed="false">${esc(w.ruby)}</button>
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

export function bindComic({ api, host, layer, sheet, pop, locale, id, title, esc, toast, lookup, signal, loadPage, dragPans = () => false, claimDrag = () => {} }) {
  const w = comicLabels[locale] || comicLabels.zh;
  const labels = studyLabels[locale] || studyLabels.zh;
  const correction=correctionLabels[locale]||correctionLabels.zh;
  const buttons = [...host.querySelectorAll('[data-comic-mode]')];
  const status = host.querySelector('[data-comic-status]');
  const installButton=host.querySelector('[data-comic-model]');
  const modelLabelsForLocale=modelLabels[locale]||modelLabels.zh;
  const pages = new Map();
  const preference = `megulit-comic-study:${id}`;
  let mode = savedMode(preference);
  const rubyButton = host.querySelector('[data-comic-ruby]');
  let ruby = false;
  try { ruby = localStorage.getItem(preference + ':ruby') === 'true'; } catch {}
  let number = 1, idle, pending = false, total = 0, direction = 1, preload = 4;
  let enhanced = true, selected, drag;
  let modelJob, modelTimer;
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

  function closeAll(restoreFocus=false) {
    const open=!!selected;
    lookupHost.close();
    pop.hidden=true;
    for (const {box} of selected?.adjustments||[]) box.remove();
    for (const button of selected?.buttons||[]) button.removeAttribute('aria-current');
    if (restoreFocus===true) selected?.trigger?.focus({preventScroll:true});
    selected=null;
    highlights.replaceChildren();
    return open;
  }

  function openCorrection(card) {
    const lines=[...new Set(card.passage.fragments.map(piece=>piece.line))].filter(line=>line.ref);
    if (!lines.length) return;
    const overlay=surfaces.get(card.page)?.overlay;
    if (!overlay) return;
    card.adjustments=lines.map(line=>editableBox(overlay,comicLineQuad(line,card.aspect),correction.corner));
    for (const button of card.buttons) button.removeAttribute('aria-current');
    lookupHost.close();
    selected=card;
    pop.hidden=false;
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
    form.querySelector('[data-back]').onclick=()=>showSentence(card);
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
      if (!corrections.length) {showSentence(card);return;}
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

  /* 这一格对白在页上的位置（屏幕坐标），给点读框定位；点读框不盖在这一格上（keep） */
  const passageRects=card=>card.buttons.map(button=>button.getBoundingClientRect());
  /* 校订原文从点读框上进（识别出来的对白才有） */
  const actionsOf=card=>card.passage.fragments.some(({line})=>line.ref)?[{label:labels.edit,icon:'edit',run:()=>openCorrection(card)}]:[];
  const contextOf=card=>({bookId:id,title,sentence:card.passage.text,excerpt:{page:card.page,chapterIdx:card.page-1}});
  /* 整格对白：和游戏里拖选一句一样，出整句翻译和逐词分段；校订原文从卡片上进 */
  function showSentence(card) {
    if (selected!==card) return;
    for (const {box} of card.adjustments||[]) box.remove();
    card.adjustments=null;
    pop.hidden=true;
    highlights.replaceChildren();
    for (const button of card.buttons) button.setAttribute('aria-current','true');
    const text=card.passage.text;
    lookupHost.range({text,start:0,end:[...text].length,rects:passageRects(card),keep:passageRects(card),context:contextOf(card),actions:actionsOf(card)})
      .catch(error=>toast?.(String(error?.message||error)));
  }
  /* 对白已经选中时再点里面的字：查这个词 */
  function showWord(card,index,point) {
    const text=card.passage.text;
    lookupHost.word({text,position:[...text.slice(0,index)].length,point,keep:passageRects(card),context:contextOf(card),actions:actionsOf(card),
      rects:(start,end)=>{
        const units=n=>[...text].slice(0,n).join('').length;
        paintWord({start:units(start),end:units(end)});
        const marks=[...highlights.children].map(node=>node.getBoundingClientRect());
        return marks.length?marks:passageRects(card);
      }}).catch(error=>toast?.(String(error?.message||error)));
  }
  /* 指针落在这一格对白的第几个字上：按这一列的方向等分，漫画对白是等宽字 */
  function charIndex(card,button,x,y) {
    const fragment=card.passage.fragments[card.buttons.indexOf(button)];
    if (!fragment) return -1;
    const rect=button.getBoundingClientRect(), count=fragment.end-fragment.start;
    const along=fragment.line.vertical?(y-rect.top)/Math.max(1,rect.height):(x-rect.left)/Math.max(1,rect.width);
    return fragment.offset+fragment.start+Math.max(0,Math.min(count-1,Math.floor(along*count)));
  }

  const scrollAt=()=>layer?`${layer.scrollLeft},${layer.scrollTop}`:'';
  /* 选中这一格对白（页上标出来），还没开点读框 */
  function pick(passage, trigger) {
    if (selected?.passage===passage && pop.hidden && selected.scroll===scrollAt()) return selected;
    closeAll();
    const hits=[...hitByButton].filter(([,value])=>value===passage).map(([button])=>button);
    const overlay=trigger.closest('.nv-comic-layer'), page=Number(overlay.dataset.page);
    const result=pages.get(page);
    selected={passage,buttons:hits,trigger,rect:sentenceBounds(hits),page,result,aspect:result.aspect,scroll:scrollAt()};
    overlay.append(highlights);
    return selected;
  }
  /* 和游戏里一样：点哪个字查那个字所在的词；键盘上按这一格（没有指针位置）出整句 */
  function openSentence(passage, trigger, point) {
    const card=pick(passage,trigger);
    const index=point?charIndex(card,trigger,point.x,point.y):-1;
    if (index>=0&&japanese.test(passage.text[index]||'')) showWord(card,index,point);
    else showSentence(card);
  }
  /* 在对白上拖过一段字（可以跨列）：选中的这一段出选区翻译和逐词分段，整格对白作上下文 */
  function showRange(card,start,end,point) {
    const text=card.passage.text, units=n=>[...text.slice(0,n)].length;
    paintWord({start,end});
    lookupHost.range({text,start:units(start),end:units(end),point,keep:passageRects(card),context:contextOf(card),actions:actionsOf(card),
      rects:[...highlights.children].map(node=>node.getBoundingClientRect())}).catch(error=>toast?.(String(error?.message||error)));
  }
  const offClosed=lookupHost.onClosed(()=>{
    if (!selected||!pop.hidden||drag?.moved) return;
    for (const button of selected.buttons) button.removeAttribute('aria-current');
    highlights.replaceChildren();
    selected=null;
  });
  /* 点读层挂上；点读设置的入口在阅读菜单里（novel-reader-controls.js 的 lookupTools），书页上不另浮胶囊 */
  lookupHost.capsule(true,{right:12,bottom:96,dock:true});
  signal.addEventListener('abort',()=>{offClosed();lookupHost.capsule(false);},{once:true});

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

  /* 这一格对白里离指针最近的一列，和它到指针的距离（px）。识别出来的列很细（约一个字宽的一半），
     拖选的起点很难正好按在上面：按在列与列之间、对白框的空白里，或者从框外拖进来，都按最近的一列算 */
  function nearestLine(passage,x,y) {
    let best=null;
    for (const [button,value] of hitByButton) {
      if (value!==passage) continue;
      const rect=button.getBoundingClientRect();
      const distance=Math.hypot(Math.max(rect.left-x,0,x-rect.right),Math.max(rect.top-y,0,y-rect.bottom));
      if (!best||distance<best.distance) best={button,distance,thick:Math.min(rect.width,rect.height)};
    }
    return best;
  }
  /* 指针没按在字上，但紧挨着某一格对白的字：那一格里最近的一列 */
  function nearHit(x,y) {
    let best=null;
    for (const passage of new Set(hitByButton.values())) {
      const line=nearestLine(passage,x,y);
      if (line&&line.distance<=Math.max(14,line.thick*1.5)&&(!best||line.distance<best.distance)) best=line;
    }
    return best?.button;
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
    rubyButton.disabled = mode === 'original';
    rubyButton.setAttribute('aria-pressed', String(ruby && mode !== 'original'));
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.comicMode === mode));
    const result = pages.get(number);
    const label = mode === 'original' || !surfaces.size ? '' : !result ? w.working :
      result.error === 'missing' ? w.missing : result.error ? w.failed :
      ruby && result.tokenizerMissing ? w.tokenizer : result.passages.length ? '' : w.empty;
    status.hidden = !label;
    status.textContent = label;
    installButton.hidden=mode==='original'||enhanced;
    const active=['queued','downloading'].includes(modelJob?.state);
    installButton.disabled=active;
    const {stage,received,total}=modelJob||{};
    let progress=stage==='check'?modelLabelsForLocale.check:modelLabelsForLocale.working;
    if ((stage==='download'||stage==='dependency')&&total>0) {
      const label=stage==='dependency'?modelLabelsForLocale.dependency:modelLabelsForLocale.transfer;
      progress=`${label} ${received.toLocaleString(locale)} / ${total.toLocaleString(locale)} B`;
    }
    installButton.textContent=active?progress:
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

  async function readings(passages) {
    const groups = [];
    for (let i = 0; i < passages.length; i += 64) {
      const comicLines = passages.slice(i, i + 64).map(({ text }) => text);
      const data = await api('novel_annotate', { comicLines });
      if (signal.aborted || !data.available) return null;
      groups.push(...data.paragraphs);
    }
    return groups;
  }

  async function paintRuby(surface, result) {
    const { overlay, page } = surface;
    overlay.querySelectorAll('.nv-comic-ruby').forEach(node => node.remove());
    if (!ruby || mode === 'original' || !result?.passages.length) return;
    result.readings ??= readings(result.passages).then(groups => {
      result.tokenizerMissing = groups === null;
      return groups;
    }).catch(() => null);
    const groups = await result.readings;
    if (!groups) result.readings = null;
    if (!ruby || mode === 'original' || signal.aborted || surfaces.get(page) !== surface || pages.get(page) !== result) return;
    if (page === number) refresh();
    if (!groups) return;
    const spans = [];
    groups.forEach((group, i) => {
      const { fragments, text } = result.passages[i];
      const chars = [...text];
      for (const [start, end, reading] of group) {
        // The annotator counts code points. OCR fragments use UTF-16 offsets.
        const from = chars.slice(0, start).join('').length;
        const to = from + chars.slice(start, end).join('').length;
        const fragment = fragments.find(f => f.start + f.offset <= from && from < f.end + f.offset);
        if (!fragment || !reading) continue;
        const { line, offset } = fragment;
        const rects = comicFragmentRects(line, from - offset, Math.min(fragment.end, to - offset));
        const bounds = quadBounds(rects.flatMap(rectQuad));
        const [x, y, width, height] = quadBounds(projectComicRect(line, bounds, result.aspect));
        const span = document.createElement('span');
        span.className = 'nv-comic-ruby';
        span.setAttribute('aria-hidden', 'true');
        span.lang = 'ja';
        span.textContent = reading;
        const vertical = line.vertical;
        const thickness = vertical ? width : height / result.aspect;
        const length = vertical ? height / result.aspect : width;
        const size = Math.min(thickness * .55, length / [...reading].length);
        span.style.fontSize = `${100 * size}cqw`;
        if (vertical) {
          span.style.writingMode = 'vertical-rl';
          setRect(span, [Math.min(1 - size, x + width), y, size, height]);
        } else {
          setRect(span, [x, Math.max(0, y - size * result.aspect), width, size * result.aspect]);
        }
        spans.push(span);
      }
    });
    overlay.querySelectorAll('.nv-comic-ruby').forEach(node => node.remove());
    overlay.append(...spans);
  }

  rubyButton.onclick = () => {
    ruby = !ruby;
    try { localStorage.setItem(preference + ':ruby', String(ruby)); } catch {}
    refresh();
    for (const surface of surfaces.values()) void paintRuby(surface, pages.get(surface.page));
  };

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
        /* 刚拖选完的那一下松手不算点击 */
        if (dragged) {dragged=false;return;}
        const target=event.detail>0?pageHit(event.clientX,event.clientY)||button:button;
        openSentence(hitByButton.get(target)||passage,target,event.detail>0?{x:event.clientX,y:event.clientY}:null);
      };
      hitByButton.set(button,passage);
      surface.buttons.push(button);
      box.append(button);
      return box;
    }));
    overlay.replaceChildren(...boxes);
    void paintRuby(surface, result);
    if (selected?.page===page) {
      selected.buttons=[...hitByButton].filter(([,passage])=>passage===selected.passage).map(([button])=>button);
      if (selected.buttons.length) {
        overlay.append(highlights);
        selected.trigger=selected.buttons[0];
        selected.rect=sentenceBounds(selected.buttons);
        if (!pop.hidden) positionPanel(pop,sheet,selected.rect);
      }
    }
  }

  let dragged=false;
  sheet.addEventListener('pointerdown',event=>{
    if (pop.contains(event.target)||event.target.closest('.nv-comic-adjust')) return;
    const direct=pageHit(event.clientX,event.clientY)||event.target.closest('.nv-comic-line-hit');
    const button=hitByButton.has(direct)?direct:nearHit(event.clientX,event.clientY);
    const passage=hitByButton.get(button);
    dragged=false;
    if (!hitByButton.has(direct)) closeAll();
    if (event.button!==0) return;
    if (passage) {
      /* 紧挨着字按下的（没按在字上）：阅读器这时已经把这一下当成拖动页面的开始（它的监听在里层，先收到），
         所以真拖起来的那一刻要它放手（claim，见下面的 pointermove） */
      drag={passage,button,id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,claim:button!==direct};
    }
    /* 按在对白外面：页面这时不会跟着拖动（单页、没放大）的话，拖进哪一格对白就从那一格选起 */
    else if (!dragPans()) drag={passage:null,button:null,id:event.pointerId,x:event.clientX,y:event.clientY,moved:false,claim:true};
  },{signal});
  window.addEventListener('pointermove',event=>{
    if (drag?.id!==event.pointerId) return;
    if (!drag.moved&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<=5) return;
    const hit=pageHit(event.clientX,event.clientY);
    if (!drag.passage) {
      if (!hit) return;
      /* 从外面拖进这一格：起点算在离按下位置最近的那一列、最近的那个字上 */
      drag.passage=hitByButton.get(hit);
      drag.button=nearestLine(drag.passage,drag.x,drag.y).button;
    }
    if (!hitByButton.has(drag.button)) {drag=null;return;}
    if (!drag.moved) {
      drag.moved=true;
      /* 这次拖动是选字：让阅读器取消它已经开始的拖动页面（本监听先于它的 pointermove 注册，这一下它还没来得及移动页面） */
      if (drag.claim) claimDrag();
      drag.card=pick(drag.passage,drag.button);
      drag.from=charIndex(drag.card,drag.button,drag.x,drag.y);
    }
    /* 拖出这一格对白以后保持最后的范围 */
    if (hit&&hitByButton.get(hit)===drag.passage) drag.to=charIndex(drag.card,hit,event.clientX,event.clientY);
    if (drag.from<0||drag.to==null||drag.to<0) return;
    drag.range=[Math.min(drag.from,drag.to),Math.max(drag.from,drag.to)+1];
    paintWord({start:drag.range[0],end:drag.range[1]});
  },{signal});
  window.addEventListener('pointerup',event=>{
    if (drag?.id!==event.pointerId) return;
    const {card,range,moved}=drag;
    drag=null;
    if (!moved) return;
    dragged=true;
    setTimeout(()=>{dragged=false;},0);
    if (range&&selected===card) showRange(card,range[0],range[1],{x:event.clientX,y:event.clientY});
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
        let recognized = enhanced ? await api('novel_comic_ocr', args) : null;
        if (recognized?.available === false) {enhanced=false;void updateModel();}
        // Scanned pages are read only by the manga models. Without them the page offers the download.
        if (!enhanced && !damaged) throw Error('COMIC_OCR_MISSING');
        if (recognized?.available && !recognized.regions) {
          raster = await loadPage(target);
          if (!raster || signal.aborted) return;
          const { blob } = await artwork(raster.canvas, 'jpeg', signal);
          recognized = await api('novel_comic_ocr', { ...args, data: await blobData(blob) });
        }
        const regions = recognized?.regions || [];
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
    close() { return closeAll(); },
    dismiss: closeAll,
    /* 页面滚动了：收起点读。滚动事件下一帧才派发，切换翻页方式、重排时位置在点开之前就变了、事件却晚到；
       位置和点开时一样，就是点开之前那次滚动，不收（2026-12-15，CI #2335） */
    scrolled() { if (!selected||scrollAt()!==selected.scroll) closeAll(); },
    count(count) { total = count; },
    setPreload(value) { preload=value; schedule(); },
    page(next) {
      if (number === next) return;
      direction=Math.sign(next-number);
      number = next;
      // A page whose recognition failed is read again when the reader returns to it.
      if (pages.get(next)?.error==='failed') pages.delete(next);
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
