(function install() {
  'use strict';
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded', install, { once: true });
    return;
  }
  if (window.__megulitChinese) return;
  const bridge = window.__megulitChinese = { current: '', serial: 0, timer: null };
  let guardTimers = [], guardText = '', guardAsked = false, guardHeld = null, sourcePreview = false;
  function resetGuard() { guardText = ''; guardAsked = false; guardHeld = null; for (const t of guardTimers) clearTimeout(t); guardTimers = []; }
  bridge.refresh = () => { bridge.cardinalPair?.refresh();bridge.choiceOverlay?.refresh();resetGuard();if(bridge.refreshPageTranslations?.())return;bridge.current = ''; bridge.serial++; clearTimeout(bridge.timer); schedule(); };
  bridge.sourceText = '';
  /* 2026-12-25 (cloud runs, every engine: each request left about 260 ms after its line, the answer took 40): the 220 ms of schedule() are for
     a line that grows character by character. One the engine has placed whole (text-place.js linePlaced) has nothing to wait for.
     The wait stays for a line that took the place of one shown for less than that (the player is skipping), unless both stand on the page,
     and for the rest of the run in a game whose placed line was seen to grow (TYPED_MS: a longer pause is the player going on). */
  const DEBOUNCE_MS = 220, TYPED_MS = 600;
  let whole = '', grows = false, shown = '', shownAt = -Infinity, before = '', rushed = false, asked = '', placed = { id: '', at: 0 };
  const stands = text => !!text && (bridge.linesStanding?.() || []).concat(bridge.hookPageLines?.() || []).some(line => flat(line) === flat(text));
  const arrived = text => !grows && !!text && asked !== text /* asked again (a setting changed) */ && whole === flat(text) && (!rushed || stands(before));
  function lineShown(text) {
    if (!text || text === shown) return;
    const now = Date.now(), more = grown(shown, text);
    rushed = now - shownAt < DEBOUNCE_MS;
    if (more && rushed && asked === shown) grows = true;
    before = shown; shown = text; shownAt = now;
    /* two rows a moment apart: the upper one lost its turn to be asked and stands there without a translation */
    if (before && !more && rushed && asked !== before && enabled && translationVisible && !sourcePreview && stands(before)) {
      asked = before;
      try { window.__megulitTranslateRequest(JSON.stringify({ type: 'translateGuard', text: before, speaker: bridge.hookLineSpeaker?.(before), detached: true })); } catch {}
    }
  }
  bridge.linePlaced = (id, text) => {
    const now = Date.now();
    if (id === placed.id && grown(whole, text) && now - placed.at < TYPED_MS) grows = true;
    whole = flat(text); placed = { id, at: now };
    if (shown && shown === bridge.sourceText && shown !== bridge.current && !bridge.studyLine && arrived(shown)) { clearTimeout(bridge.timer); read(); }
  };
  /* 2026-12-26 (cloud run, a game that puts its page on the screen line by line): three lines came within 0.4 s, the request for the first was
     still waiting its turn when the second asked, and the service gave it up as passed; it was asked for again after 3 s. A request
     names the lines asked for before it that are still on the screen: those keep their turn. */
  let requested = [];
  const stillStanding = text => { const lines = requested.filter(t => t !== text && stands(t)); requested = [...lines, text].slice(-12); return lines.slice(-11); };
  let row, output, parent, translatedLine = '';
  let translationVisible = true;
  bridge.isTranslationVisible = () => translationVisible;
  bridge.setTranslationVisible = value => {
    if (translationVisible === !!value) return;
    translationVisible = !!value;
    if (output) output.hidden = !enabled || !translationVisible;
    bridge.serial++;
    try { window.__megulitTranslateRequest(JSON.stringify({ id: bridge.serial, disabled: !translationVisible })); } catch {}
    bridge.refresh();
  };
  let enabled = localStorage.getItem('megulit-chinese-enabled') !== 'false';
  bridge.isEnabled = () => enabled;
  bridge.setEnabled = value => {
    const next = !!value;
    if (next === enabled) return;
    enabled = next;
    bridge.choiceOverlay?.refresh();
    bridge.cardinalPair?.refresh();
    localStorage.setItem('megulit-chinese-enabled', String(enabled));
    resetGuard();
    bridge.current = '';
    bridge.serial++;
    clearTimeout(bridge.timer);
    try { window.__megulitTranslateRequest(JSON.stringify({ id: bridge.serial, disabled: !enabled })); } catch {}
    if(bridge.refreshPageTranslations?.())return;
    if (output) { output.hidden = !enabled || !translationVisible; setText(enabled && !bridge.quietTranslation ? '等待翻译…' : ''); }
    schedule();
  };
  const style = document.createElement('style');
  style.textContent = `
    .sentence-window.megulit-cn-active { flex-direction:column!important; justify-content:flex-start!important; overflow-y:auto; }
    .megulit-cn-row { width:100%; box-sizing:border-box; margin-top:6px; padding:0; background:transparent; border:0; color:var(--theme-textSecondary,#c6c6d2); font-family:'Microsoft YaHei','Noto Sans SC',sans-serif; font-size:18px; line-height:1.6; flex-shrink:0; }
    .megulit-cn-row { text-align:left!important; align-self:stretch; }
    body.megulit-user-wide:not(.megulit-anchored):not(.megulit-placed) .megulit-soft-break { display:none; }
    body.megulit-user-wide:not(.megulit-anchored):not(.megulit-placed) .megulit-soft-break.megulit-soft-space { display:inline; white-space:normal; }
    .megulit-cn-output { white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; text-align:left!important; text-align-last:left!important; }
    body.mini-mode .megulit-cn-row { font-size:16px; }
    [data-megulit-transparent], [data-megulit-transparent]::before, [data-megulit-transparent]::after {
      background:transparent!important; background-image:none!important; border-color:transparent!important;
      box-shadow:none!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important;
    }
    [data-megulit-transparent] .sentence-text, [data-megulit-transparent] .megulit-cn-output { text-shadow:0 1px 3px #000c; }
  `;
  (document.head || document.documentElement).appendChild(style);
  /* 2026-11-19 (BGI: one quotation the game adds to piece by piece, each stage a new line): the translation of a line that
     grew stays on screen until the grown line's own arrives, which keeps what it shares with it and types only the rest */
  const flat = v => String(v || '').replace(/[\s\u3000]+/g, ''), grown = (before, next) => { const a = flat(before), c = flat(next); return !!a && c.length > a.length && c.startsWith(a); };
  /* 2026-11-21 (owner, 千恋＊万花: 「译文后出来的话就会把上面的挤上去」): the translation row keeps room for the translation from the moment the
     Japanese is shown: the height the recent translations took, or an estimate from the Japanese length, whichever is more. A late
     translation shows inside that room and never moves the Japanese (a block standing on its bottom edge grows upwards otherwise). */
  const recentHeights = [];
  /* the room a translation row of `text` needs, measured on the row element `el`: max(the last three settled translations,
     the Japanese length at the row's width, one row). Shared with the page's earlier lines (hook-reader.js) */
  function reserveHeight(text, el) {
    const cs = getComputedStyle(el), size = parseFloat(cs.fontSize) || 20, lh = parseFloat(cs.lineHeight) || size * 1.4, width = el.clientWidth || row?.clientWidth || 600;
    const estimate = Math.max(1, Math.ceil([...String(text || '').replace(/[\s\u3000]/g, '')].length * 1.2 * size / Math.max(size, width))) * lh;
    return Math.ceil(Math.max(estimate, ...recentHeights, lh));
  }
  bridge.translationReserveFor = (text, el) => el ? reserveHeight(text, el) : 0;
  function reserve(text) {
    if (!output) return;
    const h = reserveHeight(text, output);
    output.style.minHeight = h + 'px'; bridge.translationReserve = h;
  }
  function settled() { if (!output || output.dataset.state !== 'ready' || !output.textContent.trim() || output.textContent === '翻译中…') return; const prev = output.style.minHeight; output.style.minHeight = ''; const h = output.getBoundingClientRect().height; output.style.minHeight = prev;
    if (h > 0) { recentHeights.push(h); if (recentHeights.length > 3) recentHeights.shift(); if (h > (parseFloat(prev) || 0)) output.style.minHeight = Math.ceil(h) + 'px'; } }
  bridge.markTranslationSource=(node,context)=>{if(!node)return;
    const source=['script','patch','official','machine','local','api','mt','filled'].includes(context?.source)?context.source:'unknown';
    Object.assign(node.dataset,{translationSource:context?.cached?'cache':source,translationOrigin:source,translationProvider:context?.provider||''});
  };
  /* 2026-12-28 (大穢（大秽）, KiriKiri, no engine places: the text box dragged twice as wide, and the translation still turned after
     「年轻人们穿着时髦衣服，」): the script breaks its Japanese by hand to fit the game's box and the translator hands the break back. In the reader's own
     box, once the user dragged it wider by hand, a row that ends in a comma goes on, and turns where the user's width ends. Nobody else's layout moves. The break stays in the text: a line that stands on the
     game's own rows keeps it (web-two-row-translation.test.cjs), and so does every break after anything but a comma */
  function softBreaks() {
    if (!output || output.dataset.state !== 'ready' || !output.textContent.includes('\n') || output.querySelector('.megulit-soft-break')) return;
    const nodes = [], walker = document.createTreeWalker(output, NodeFilter.SHOW_TEXT); while (walker.nextNode()) nodes.push(walker.currentNode);
    let before = '';
    for (let node of nodes) {
      const at = node.data.indexOf('\n'); if (at < 0) { before = node.data.trimEnd().slice(-1) || before; continue; }
      /* one text node may hold several rows: each break gets a node of its own */
      if (node.data !== '\n') { const rest = node.splitText(at); before = node.data.trimEnd().slice(-1) || before; if (rest.data !== '\n') nodes.splice(nodes.indexOf(node) + 1, 0, rest.splitText(1)); node = rest; }
      if (/[，、；,;]/.test(before)) {
        const span = node.parentNode === output ? document.createElement('span') : node.parentNode;
        if (span !== node.parentNode) { node.replaceWith(span); span.append(node); }
        span.classList.add('megulit-soft-break'); span.classList.toggle('megulit-soft-space', /[,;]/.test(before));
      }
    }
  }
  bridge.softBreaks = softBreaks;
  function setText(text, error = false, animate = false, context=null) {
    if (!output) return;
    translatedLine = bridge.current;
    bridge.markTranslationSource(output,context);
    const was = output.dataset.state === 'ready' ? [...output.textContent] : [];
    output.dataset.state = error ? 'error' : 'ready';
    bridge.cardinalPair?.notify();
    if (output.textContent === text) return;
    if (animate && window.MeguLitTypewriter) { const now = [...text]; let from = 0; while (from < was.length && from < now.length && was[from] === now[from]) from++; window.MeguLitTypewriter.text(output, text, { from }); }
    else {
      window.MeguLitTypewriter?.stop(output); delete output.dataset.megulitTyping;
      const parts=text.split(/(\p{Script=Latin}+)/u);
      output.replaceChildren(...parts.map((part,index)=>{
        if(index%2===0)return part;
        const latin=document.createElement('span');latin.className='megulit-latin';latin.textContent=part;return latin;
      }));
    }
    if (document.body?.classList.contains?.('megulit-user-wide')) softBreaks();
    output.style.opacity = error ? '.7' : '';
    settled();
  }
  function ensureRow(sentence) {
    const nextParent = sentence.closest('.sentence-window');
    if (!nextParent) return false;
    if (parent !== nextParent || !row?.isConnected) {
      if (output) window.MeguLitTypewriter?.stop(output);
      row?.remove();
      parent = nextParent;
      parent.classList.add('megulit-cn-active');
      row = document.createElement('div');
      row.className = 'megulit-cn-row';
      output = document.createElement('div');
      output.className = 'megulit-cn-output';
      output.hidden = !enabled || !translationVisible;
      output.setAttribute('aria-live', 'polite');
      row.append(output);
      sentence.insertAdjacentElement('afterend', row);
      bridge.current = '';
      bridge.applyAppearance?.();
    }
    return true;
  }
  /* 2026-11-21 (r26: two lines paired with the patch were never asked for): every way read() leaves without asking is noted once per line and
     reason (reader-host.log, layoutDiagnostic kind translateSkip) */
  let skipKey = '';
  function skip(reason, text = '') { const k = reason + '|' + text; if (k === skipKey) return; skipKey = k; bridge.lastSkip = { reason, text: String(text).slice(0, 40) };
    try { window.__megulitTranslateRequest(JSON.stringify({ type: 'layoutDiagnostic', kind: 'translateSkip', reason, text: String(text).slice(0, 40) })); } catch {} }

  /* The pair already comes from one script occurrence. The bottom line must
     never be translated again from a projected (possibly translated) top line. */
  function showAssist(sentence, text) {
    const line = bridge.studyLine;
    if (!line || !text || line.text.trim() !== text || !ensureRow(sentence)) return;
    const assist = line.assist || {};
    bridge.backlogStudyAssist?.(line);
    if (bridge.current !== text) { bridge.current = text; bridge.serial++; }
    sentence.lang = line.displayLanguage ?? line.languages[0];
    output.lang = line.languages[1];
    output.hidden = false;
    bridge.returnedTranslation = {line:text,id:bridge.serial,target:line.languages[1],source:assist.source,provider:assist.provider};
    bridge.lastTranslationError = '';
    setText(assist.text || '',false,false,bridge.returnedTranslation);
    if (!assist.text) output.dataset.state = assist.state || 'pending';
    bridge.refreshTranslationOrigin?.();
  }
  bridge.studyAssist = (sequence,text,assist) => {
    const line = bridge.studyLine;
    if (!line || line.hookSequence !== sequence || line.text !== text) return;
    line.assist = assist;
    bridge.backlogStudyAssist?.(line);
    if (bridge.updateStudyPage?.(line)) return;
    const sentence = document.querySelector('.megulit-hook-reader .sentence-text');
    if (sentence && sentence.__megulitHookText === text) {
      showAssist(sentence, text.trim());
      bridge.alignText?.();
    }
  };
  function read() {
    if (sourcePreview) return;
    if(bridge.pageTranslationActive?.()){skip('page translation active');return;}
    const sentence = document.querySelector('.sentence-text');
    if (!sentence) {
      skip('no sentence on screen');
      if (bridge.sourceText) { bridge.sourceText = ''; bridge.onSourceText?.(''); }
      if (output) window.MeguLitTypewriter?.stop(output);
      row?.remove();
      parent?.classList.remove('megulit-cn-active');
      row = output = parent = null;
      bridge.applyTransparency?.();
      bridge.current = '';
      bridge.serial++;
      return;
    }
    if (!ensureRow(sentence)) { skip('no sentence window'); return; }
    const chars = sentence.querySelectorAll('.char-token');
    const text = (chars.length ? Array.from(chars, c => c.textContent).join('') : sentence.textContent).trim();
    bridge.cardinalPair?.bind(null, sentence, output);
    if (text !== bridge.sourceText) { bridge.sourceText = text; bridge.onSourceText?.(text); }
    if (bridge.studyLine) { showAssist(sentence,text); return; }
    if (!enabled || !translationVisible || !text || text === bridge.current) { lineAsked(text); skip(!enabled ? 'translation off' : !translationVisible ? 'translation hidden' : !text ? 'empty line' : 'already asked', text); return; }
    const growing = keepsTranslation(text);
    bridge.current = asked = text;
    const id = ++bridge.serial;
    bridge.lastTranslationError = '';
    /* 2026-11-19 (素晴らしき日々: the grown line's request failed and 「翻译暂不可用」 replaced the translation already shown) a grown
       line that gets no translation keeps the one on screen and asks again, twice at most (deliver) */
    bridge.growingId = growing ? id : 0; if (!growing) bridge.growRetries = 0;
    if (!growing) { reserve(text); setText(bridge.quietTranslation ? '' : '翻译中…'); output.dataset.state = 'pending'; }
    try {
      window.__megulitTranslateRequest(JSON.stringify({ id, text, speaker: bridge.hookLineSpeaker?.(text), standing: stillStanding(text), options: bridge.options?.() || {} }));
    } catch {
      setText('翻译组件未连接，请通过中文启动器重新打开 MeguLit', true);
    }
    lineAsked(text);
  }
  function keepsTranslation(text) {
    return output?.isConnected && output.dataset.state === 'ready' && !!output.textContent && grown(translatedLine, text);
  }
  function schedule() {
    if(bridge.pageTranslationActive?.())return;
    // Source masking is local and latency-sensitive; translation keeps its debounce.
    const sentence = document.querySelector('.sentence-text');
    const chars = sentence?.querySelectorAll('.char-token');
    const text = sentence ? (chars?.length ? Array.from(chars,c=>c.textContent).join('') : sentence.textContent).trim() : '';
    if(text !== bridge.sourceText){bridge.sourceText=text;bridge.onSourceText?.(text);}
    if (bridge.studyLine) {
      clearTimeout(bridge.timer); resetGuard();
      if (sentence && text) showAssist(sentence,text);
      return;
    }
    lineShown(text);
    guard(text); try { pageGuard(); } catch {}
    // Invalidate the old request on the visible change, before the 220 ms
    // debounce. The displayed prefix can outlive several cancelled requests.
    const keep = keepsTranslation(text);
    if (bridge.current && text !== bridge.current) {
      bridge.serial++;
      bridge.current = '';
    }
    /* the translation row and its room exist from the first frame of the line, not 220 ms later */
    if(sentence&&text&&enabled&&translationVisible&&!output?.isConnected&&ensureRow(sentence))reserve(text);
    if (output && enabled && translationVisible && !keep && (!text || text !== bridge.current) &&
        (output.dataset.state !== 'pending' || !text && output.textContent)) {
      if (text) reserve(text);
      window.MeguLitTypewriter?.stop(output);
      output.replaceChildren();
      bridge.markTranslationSource(output,null);
      output.dataset.state = 'pending';
    }
    clearTimeout(bridge.timer);
    if (text !== bridge.current && arrived(text)) read(); else bridge.timer = setTimeout(read, DEBOUNCE_MS);
  }
  /* E415: the local model is missing, so lines go to Microsoft machine translation (E406). Say it once, in one small
     line under the translation, then let it fade; the reader session never repeats it. */
  bridge.mtNotice = () => {
    if (bridge.mtNoticed) return; bridge.mtNoticed = true;
    const host = output?.parentElement; if (!host) return;
    const note = document.createElement('small');
    note.className = 'tm-mt-note';
    note.textContent = '当前为微软机器翻译，效果一般 · 想要更好的译文可在 设置 › 翻译 接入自己的 AI API（Alt+T）';
    note.style.cssText = 'display:block;margin-top:4px;font-size:11px;line-height:1.4;opacity:.72;transition:opacity .6s';
    host.appendChild(note);
    setTimeout(() => { note.style.opacity = '0'; setTimeout(() => note.remove(), 700); }, 9000);
  };
  /* 2026-11-19 (user rule: no line stays 「未翻译」) a translation that came from the background retry (services/translation-chain.cjs)
     fills the line still on screen when it shows none or an error; a line already translated is left as it is */
  /* 2026-11-21 (owner, 千恋＊万花 中文版: a line paired with the patch shown without Chinese; r26: the patch stored, no lookup ever came): the
     line on screen is the sentence the reader shows (bridge.sourceText), whether or not a request went out for it; it matches a filled
     line written another way (ruby / brackets / blanks: the same normal form as services/reader.cjs, or one inside the other, 60 %) */
  const normal = v => { let t = String(v || '').replace(/[｜|]([^《\[｜|]+)[《\[][^》\]]*[》\]]/g, '$1').replace(/《[^》]*》/g, '').replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, '').replace(/[\s\u3000\u200b\u001f]+/g, ''); for (let k = 0; k < 3; k++) t = t.replace(/^[「『“"（(【]+/, '').replace(/[」』”"）)】]+$/, ''); return t; };
  const sameLine = (a, b) => { const x = normal(a), y = normal(b); if (!x || !y) return false; if (x === y) return true; const lx = [...x].length, ly = [...y].length; return (x.includes(y) || y.includes(x)) && Math.min(lx, ly) / Math.max(lx, ly) >= .6; };
  /* 2026-11-21 translation guard: 600 ms, 1.5 s and 3 s after a line is shown, a line still without a translation is asked again by its
     text (services/reader.cjs translateGuard: cache, script, fallback chain), past the "already asked" check and the request serial; after 3 s
     a faint 「翻译中…」 stands where the translation will go, never an empty row */
  bridge.setHookSourcePreview = preview => {
    if (preview === sourcePreview) return;
    sourcePreview = preview;
    if (preview) {
      bridge.serial++;
      bridge.current = '';
    }
    resetGuard();
    schedule();
  };
  const guardNote = (what, text) => { try { window.__megulitTranslateRequest(JSON.stringify({ type: 'layoutDiagnostic', kind: 'translationGuard', what, text: String(text).slice(0, 40) })); } catch {} };
  const hasTranslation = () => output?.isConnected && output.dataset.state === 'ready' && !!output.textContent.trim() && output.textContent !== '翻译中…' && !bridge.lastTranslationError;
  function guard(text) {
    if (bridge.studyLine || sourcePreview || !text || !enabled || !translationVisible) { resetGuard(); return; }
    if (text === guardText) return; guardText = text; guardAsked = false; guardHeld = null; for (const t of guardTimers) clearTimeout(t); guardTimers = [];
    for (const [ms, last] of [[600, false], [1500, false], [3000, true]]) guardTimers.push(setTimeout(() => guardStep(text, last), ms));
  }
  /* 2026-12-15 (CI of #2307: a guard request carried the previous line's serial): the line's own request goes out after the 220 ms
     debounce, and on a busy machine that timer can fire after the 600 ms step. A step that comes due before read() has dealt with the
     line (sent its request, or found it already asked) waits for that and goes out right after it, with the line's serial; the steps
     still count from when the line was shown. */
  function guardStep(text, last) {
    if (sourcePreview || guardText !== text || !sameLine(bridge.sourceText, text) || hasTranslation()) return;
    if (!guardAsked) { guardHeld = { text, last: last || guardHeld?.last === true }; return; }
    guardNote(last ? 'still-missing' : 'retry', text);
    try { window.__megulitTranslateRequest(JSON.stringify({ type: 'translateGuard', text, speaker: bridge.hookLineSpeaker?.(text), visibleSerial: bridge.serial })); } catch {}
    if (last && output?.isConnected && (!output.textContent.trim() || output.textContent === '翻译中…')) { output.textContent = '翻译中…'; output.style.opacity = '.45'; output.dataset.state = 'pending'; }
  }
  function lineAsked(text) {
    if (!text || text !== guardText || guardAsked) return; guardAsked = true;
    const held = guardHeld; guardHeld = null; if (held) guardStep(held.text, held.last);
  }
  bridge.translationGuard = guard;
  /* the page's earlier lines (.megulit-page-tr, hook-reader): each one still empty at 0.6 / 1.5 / 3 s after it was first seen is asked by its text */
  const pageSeen = new Map();
  function pageGuard() {
    if (bridge.studyLine || sourcePreview || !enabled || !translationVisible) return; const now = performance.now();
    for (const tr of document.querySelectorAll('.megulit-page-lines .megulit-page-tr')) {
      const jp = [...(tr.parentElement?.querySelectorAll('.megulit-page-char') || [])].map(c => c.textContent).join('').trim(); if (!jp) continue;
      if (tr.textContent.trim()) { pageSeen.delete(jp); continue; }
      let s = pageSeen.get(jp); if (!s) { s = { at: now, step: 0 }; pageSeen.set(jp, s); if (pageSeen.size > 200) pageSeen.delete(pageSeen.keys().next().value); }
      const due = [600, 1500, 3000][s.step]; if (due == null || now - s.at < due) continue; s.step++;
      guardNote(s.step === 3 ? 'still-missing page' : 'retry page', jp);
      try { window.__megulitTranslateRequest(JSON.stringify({ type: 'translateGuard', text: jp, speaker: bridge.hookLineSpeaker?.(jp) })); } catch {}
    }
  }
  /* 2026-11-21: a page line was first seen at the next 300 ms scan, so its 600 ms check came at 0.9 to 1.2 s; the scan is every 100 ms and also runs when a line is shown */
  (window.__megulitReaderIntervals?.set||setInterval)(pageGuard, 100);
  bridge.translationTarget = () => bridge.studyLine ? bridge.studyLine.languages[1] : /^(english|bilingual-en)$/.test(bridge.galPreferences?.().display || '') || bridge.options?.().learnerLanguage === 'en' ? 'en' : 'zh';
  bridge.acceptTranslationTarget = context => !context || context.target === bridge.translationTarget();
  bridge.deliverBackfill = (source, text, kind = '', context = null) => {
    if (sourcePreview || bridge.studyLine) return;
    if (!bridge.acceptTranslationTarget(context)) return;
    if (!enabled || !translationVisible || !String(text || '').trim()) return;
    const shown = bridge.sourceText || bridge.current;
    if (!sameLine(shown, source)) { window.__megulitChinese?.pageTranslationFill?.(source, text); return; }
    if (!output?.isConnected) { const s = document.querySelector('.sentence-window .sentence-text:not(.megulit-old-line)'); if (!s || !ensureRow(s)) return; }
    const mine = sameLine(bridge.current, shown);
    if (mine && output.dataset.state === 'ready' && output.textContent.trim() && !bridge.lastTranslationError && kind !== 'better') return;
    if (!mine) { bridge.current = shown; bridge.serial++; }
    output.dataset.state = 'ready';
    bridge.returnedTranslation={line:shown,id:bridge.serial,target:bridge.translationTarget(),...context,source:context?.source||(['better','late','guard'].includes(kind)?'':kind)};bridge.refreshTranslationOrigin?.();
    bridge.lastTranslationError = ''; setText(text, false, true,bridge.returnedTranslation); bridge.alignText?.();
  };
  bridge.deliver = (id, text, error, message = '', context = null) => {
    if (bridge.studyLine || !bridge.acceptTranslationTarget(context)) return;
    if(bridge.deliverPageTranslation?.(id,text,error,message,context))return;
    if (id !== bridge.serial || !enabled || !translationVisible || !output?.isConnected) return;
    if ((error || !String(text || '').trim()) && bridge.growingId === id && output.textContent) {
      const source = bridge.current;
      if ((bridge.growRetries = (bridge.growRetries || 0) + 1) <= 2) setTimeout(() => {
        if (bridge.serial !== id || bridge.current !== source || !enabled || !translationVisible) return;
        const again = ++bridge.serial; bridge.growingId = again;
        try { window.__megulitTranslateRequest(JSON.stringify({ id: again, text: source, speaker: bridge.hookLineSpeaker?.(source), options: bridge.options?.() || {} })); } catch {}
      }, 1500);
      return;
    }
    bridge.returnedTranslation={line:bridge.current,id,target:bridge.translationTarget(),...context,source:error?'':context?.source};bridge.refreshTranslationOrigin?.();
    bridge.lastTranslationError = error ? message || '暂时无法翻译，请检查网络' : '';
    const local = /^LOCAL_RUNTIME_DOWNLOADING:?(\d*)/.exec(message||'') ? (Number(/:(\d+)/.exec(message)?.[1])>0 ? `正在下载本地翻译服务程序 ${/:(\d+)/.exec(message)[1]}%，下载完自动开始翻译` : '正在下载本地翻译服务程序，下载完自动开始翻译')
      : message === 'LOCAL_STARTING' ? '服务程序已就绪，正在启动本地模型…'
      : message === 'LOCAL_RUNTIME_DOWNLOAD_FAILED' ? '本地翻译服务程序下载失败 · 检查网络后翻到下一句会重试'
      : message === 'LOCAL_SERVER_FAILED' ? '本地模型没能启动（可能是显存不够）· 可以换小一点的模型或改用在线翻译'
      : message === 'LOCAL_RUNTIME_MISSING' ? '缺少本地翻译服务程序 · Alt+T 打开设置安装' : '';
    if (error && local) bridge.lastTranslationError = local;
    setText(error ? local || (bridge.quietTranslation ? '翻译暂不可用 · Alt+T' : message || '暂时无法翻译，请检查网络，按 Alt+T 打开设置重试') : text, !!error, !error,error?null:context);
    bridge.alignText?.();
  };
  const observer = new MutationObserver(records => {
    if(records.some(record=>{const target=record.target.nodeType===3?record.target.parentElement:record.target;if(target?.closest?.('.sentence-text'))return true;return [...record.addedNodes,...record.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('.sentence-text,.sentence-window')||n.querySelector?.('.sentence-text')));} ))schedule();
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  schedule();
})();
