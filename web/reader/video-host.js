// SPDX-License-Identifier: GPL-3.0-or-later
/* 影视里的阅读层（library.html?video）。字幕这几行由阅读层自己的模块画：注音、字体字号、颜色描边、点词、生词标记、译文样式
   都是游戏里那一份代码和那一份设置（hook-reader.js、inject.js、gal.js、selection.js）。这里只做两件游戏里没有的事：
   一是排版，居中靠下、最多三行、副字幕小一档；二是跟播放页（web/video-player.js）来回传话。
   第二行就是阅读层的译文行；第三行、和没有原文时单独出现的字，用同一套样式变量另画。 */
const WORDS = {
  zh: { drag: '上下拖动字幕' }, en: { drag: 'Drag the subtitles up or down' }, ja: { drag: '字幕を上下に動かす' }
};
const FALLBACK = { stage: { left: 0, top: 0, width: 1280, height: 720 }, lift: 0, up: 0, mode: 'dual', place: 'bottom', back: 'none', assistSize: 60, thirdSize: 50, assistFade: 88, thirdFade: 70, swapped: false, reveal: false };

export function installVideo({ b, use }) {
  const root = document.documentElement, body = document.body, listeners = {}, tell = (name, value) => listeners[name]?.(value);
  let line = null, look = { ...FALLBACK }, serial = 0, native = 'zh', bound = false, grip = null, panel = null, told = '';
  /* 字幕整句一起出来，不逐字打 */
  const type = window.MeguLitTypewriter;
  if (type) { const reveal = type.reveal; type.reveal = (sentence, nodes, options) => reveal.call(type, sentence, nodes, { ...options, instant: true }); type.text = (node, text) => { type.stop?.(node); node.textContent = text; }; }
  b.quietTranslation = true;
  /* 英语音标默认不标在词上：几乎每个词都有，会把整句盖住；点开卡片照样看得到 */
  let phonetics = false;
  b.quietReadings = tag => !phonetics && /^en\b/.test(tag);

  const extra = document.createElement('div');
  extra.className = 'megulit-video-rows';
  extra.innerHTML = '<p data-row="assist"></p><p data-row="third"></p>';
  document.querySelector('#reader-host').append(extra);
  const rows = { assist: extra.children[0], third: extra.children[1] };
  const sentence = () => document.querySelector('.megulit-hook-reader .sentence-text'), output = () => document.querySelector('.megulit-hook-reader .megulit-cn-row');

  /* 阅读层自己要译文（没有 type 的那条消息）：这一句的第二行早就有了，当场给它 */
  function translate(message) {
    if (!message.text || !line || b.studyLine) return;
    if (line.rows[0]) b.deliver(message.id, line.rows[0], false, '', { source: line.sources[0], provider: '', target: b.translationTarget() });
  }
  function show(next) {
    line = next;
    const text = next?.text || '', foreign = !!next && !/^ja(-|$)/.test(next.language), id = ++serial;
    native = next?.native || native;
    if (!bound) { bound = true; b.galStatus({ bound: true, hookActive: true }); layout(); }
    /* 分词在字幕出来时就开始：先说清这句是哪种语言，外语不会去问日语分词 */
    if (text !== told) { told = text; use(foreign ? { studyLanguage: next.language, assistLanguage: native, sentence: text } : { sentence: text }); }
    const message = { hookActive: true, hookSource: text, hookSequence: id, hookSpeaker: next?.speaker || '', hookScriptReading: true, hookScriptFields: { text } };
    if (text && foreign) message.studyLine = { languages: [next.language, native], text, original: text, hookSequence: id, state: 'ready', assist: { text: next.rows[0] || '', state: 'ready', source: next.sources[0] } };
    if (text) b.linePlaced?.(String(id), text);
    b.galStatus(message);
    /* 外语见过音标以后，每一行都留出音标的位置，行距不会等音标出来再跳一下 */
    if (body.classList.contains('is-foreign') && document.querySelector('.megulit-hook-reader [data-megulit-reading]')) body.classList.add('has-readings');
    body.classList.toggle('is-foreign', foreign);
    /* 有原文时第二行是阅读层的译文行；没有原文时这里自己画 */
    rows.assist.textContent = text ? '' : next?.rows[0] || ''; rows.third.textContent = next?.rows[1] || '';
    /* 有原文时三行在同一个框里，先后由样式定 */
    const frame = text && sentence()?.closest('.sentence-window') || extra;
    if (rows.third.parentNode !== frame) frame.append(rows.third);
    if (next) { const main = sentence(); if (main) main.lang = next.language; rows.assist.lang = native; rows.third.lang = next.thirdLanguage || ''; if (output()) output().lang = native; }
    settle();
  }
  /* 机翻回来得晚：还是这一句才写上去 */
  function late(text, row, value, source) {
    if (!line || line.text !== text) return;
    line.rows[row] = value; line.sources[row] = source;
    if (row === 1) rows.third.textContent = value;
    else if (b.studyLine) b.studyAssist(serial, text, { text: value, state: 'ready', source });
    else b.deliver(b.serial, value, false, '', { source, provider: '', target: b.translationTarget() });
    settle();
  }

  /* ── 排版 ── */
  const px = value => Math.round(value * 100) / 100 + 'px';
  function layout(next = {}) {
    look = { ...look, ...next };
    const { stage } = look, dpr = window.devicePixelRatio || 1, wide = Math.min(stage.width, stage.height * 16 / 9), set = (name, value) => root.style.setProperty(name, value);
    /* 字号跟着画面走，和游戏里一样按画面宽 1280 时的大小算；竖着的画面、窄窗口按 16:9 那一块算，不会大得离谱 */
    b.galLayout({ clientX: (stage.left + (stage.width - wide) / 2) * dpr, clientY: stage.top * dpr, clientWidth: wide * dpr, clientHeight: stage.height * dpr, readerX: stage.left * dpr, readerY: stage.top * dpr, readerWidth: stage.width * dpr, readerHeight: stage.height * dpr });
    set('--vs-left', px(stage.left + stage.width * 0.05)); set('--vs-width', px(stage.width * 0.9));
    set('--vs-bottom', px(innerHeight - stage.top - stage.height * 0.95)); set('--vs-top', px(stage.top + stage.height * 0.05));
    set('--vs-lift', px(-(look.lift + stage.height * look.up / 100))); set('--vs-drop', px(look.lift ? 48 : 0));
    set('--vs-assist-size', look.assistSize / 100); set('--vs-third-size', look.thirdSize / 100); set('--vs-assist-fade', look.assistFade / 100); set('--vs-third-fade', look.thirdFade / 100);
    for (const name of ['main', 'dual', 'triple', 'peek', 'none']) body.classList.toggle('is-' + name, look.mode === name);
    body.classList.toggle('is-split', look.place === 'split'); body.classList.toggle('is-swapped', look.swapped === true);
    body.classList.toggle('is-shade', look.back === 'shade'); body.classList.toggle('is-revealed', look.reveal === true);
    settle();
  }
  const seen = node => node && node.isConnected && node.textContent.trim() && getComputedStyle(node).display !== 'none' && getComputedStyle(node).visibility !== 'hidden' ? node.getBoundingClientRect() : null;
  const boxes = () => [sentence(), output(), rows.assist, rows.third].map(seen).filter(box => box && box.width && box.height);
  /* 三行都折行时也不盖住半个画面：先缩副字幕，还放不下再缩主字幕 */
  let settling = 0;
  function settle() { cancelAnimationFrame(settling); settling = requestAnimationFrame(fit); }
  function fit() {
    const most = look.stage.height * 0.4;
    for (const [small, large] of [[1, 1], [0.85, 1], [0.72, 1], [0.72, 0.85], [0.72, 0.7]]) {
      root.style.setProperty('--vs-small', small); root.style.setProperty('--vs-large', large);
      const own = boxes(); if (!own.length || own.reduce((sum, box) => sum + box.height, 0) <= most) break;
    }
    /* 副字幕放在上面时两行各自定位：后一行让开前一行的高度 */
    const [upper, lower] = look.swapped ? [rows.third, output() || rows.assist] : [output() || rows.assist, rows.third];
    root.style.setProperty('--vs-upper', px((seen(upper)?.height || 0) + (seen(lower) ? 4 : 0)));
    tell('boxes', look.mode === 'none' ? [] : boxes().map(({ left, top, width, height: tall }) => ({ left, top, width, height: tall })));
  }
  document.fonts?.ready.then(settle);

  /* ── 鼠标 ── */
  const words = () => WORDS[(window.__megulitI18n?.get?.() || root.lang || 'zh').slice(0, 2)] || WORDS.zh;
  grip = document.createElement('button');
  grip.type = 'button'; grip.className = 'megulit-video-grip'; grip.hidden = true; grip.dataset.noI18n = '';
  extra.append(grip);
  function hover(x, y) {
    const list = boxes(), near = list.length && look.mode !== 'none' && x >= Math.min(...list.map(one => one.left)) - 32 && x <= Math.max(...list.map(one => one.right)) + 32 && y >= Math.min(...list.map(one => one.top)) - 40 && y <= Math.max(...list.map(one => one.bottom)) + 16;
    body.classList.toggle('is-near', !!near);
    grip.hidden = !near; grip.setAttribute('aria-label', words().drag);
    if (near && !grip.dataset.held) { const main = seen(sentence()) || list[0]; grip.style.left = px(main.left + main.width / 2); grip.style.top = px(Math.min(...list.filter(one => Math.abs(one.top - main.top) < look.stage.height / 2).map(one => one.top)) - 24); }
    return !!near;
  }
  grip.addEventListener('pointerdown', down => {
    down.preventDefault(); down.stopPropagation(); grip.setPointerCapture(down.pointerId); grip.dataset.held = '';
    const from = look.up, top = parseFloat(grip.style.top); body.classList.add('is-dragging');
    const move = event => { const up = Math.max(-4, Math.min(75, from + (down.clientY - event.clientY) / look.stage.height * 100)); grip.style.top = px(top - (up - from) * look.stage.height / 100); layout({ up }); };
    const end = () => { grip.removeEventListener('pointermove', move); delete grip.dataset.held; body.classList.remove('is-dragging'); tell('moved', look.up); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end, { once: true }); grip.addEventListener('pointercancel', end, { once: true });
  });
  /* 按在原文上：播放页停下来，把这一句的出处（时间、原声、画面）交过来，再由阅读层照常查词 */
  addEventListener('pointerdown', event => { if (event.button === 0 && event.target.closest?.('.megulit-hook-reader .sentence-text')) use(listeners.press?.() || {}); }, true);
  /* 松手以后查词可能还要一会儿（第一次分词、词典刚打开）：查完了才说松手，画面不会先走掉 */
  const asked = new Set(), lookup = b.localLookup;
  b.localLookup = (...args) => { const one = lookup(...args), done = () => asked.delete(one); asked.add(one); one.then(done, done); return one; };
  addEventListener('pointerup', () => setTimeout(async () => { while (asked.size) await Promise.allSettled([...asked]); tell('release'); }), true);
  addEventListener('pointermove', event => { hover(event.clientX, event.clientY); tell('move'); }, { capture: true, passive: true });
  /* 键盘和滚轮：焦点在这一层里、又不是在卡片和面板里输入时，都是播放页的 */
  addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.target?.closest?.('input,textarea,select,[contenteditable],[role=slider],[role=tab],.megulit-cn-dialog')) return;
    const page = window.parent, copy = new page.KeyboardEvent('keydown', { key: event.key, code: event.code, altKey: event.altKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, metaKey: event.metaKey, bubbles: true, cancelable: true });
    if (!page.document.dispatchEvent(copy)) event.preventDefault();
  });
  /* 开着一张卡点下一个词，旧卡和新卡是同一下换掉的，中间没有「没有卡」的时候：换成另一张也要说一声，不然播放页以为没查到，自己放起来 */
  let open = null;
  new MutationObserver(() => {
    const now = document.querySelector('.megulit-selection-card');
    if (now !== open) { open = now; body.classList.toggle('is-looking', !!now); if (now) tell('open'); }
    for (const page of document.querySelectorAll('[data-menu-category=video]')) if (!page.dataset.ready) { page.dataset.ready = '1'; draw(page); }
  }).observe(body, { childList: true, subtree: true });

  /* ── 设置面板里的「影视」一页：有哪些项由播放页给，控件就用面板里现成的那几种 ── */
  function draw(page) {
    page.replaceChildren(...(panel?.() || []).map(group => {
      const box = document.createElement('section');
      if (group.title) { const title = document.createElement('h4'); title.textContent = group.title; box.append(title); }
      for (const item of group.items) box.append(control(item, page));
      box.dataset.noI18n = ''; return box;
    }));
  }
  function control(item, page) {
    const label = document.createElement(item.kind === 'buttons' ? 'div' : 'label');
    if (item.kind === 'buttons') { label.className = 'megulit-video-buttons'; label.append(...item.buttons.map(one => { const button = document.createElement('button'); button.type = 'button'; button.textContent = one.label; button.onclick = () => one.run(); return button; })); return label; }
    let input;
    if (item.kind === 'select') { input = document.createElement('select'); for (const [value, text] of item.options) input.add(new Option(text, value, false, String(value) === String(item.value))); input.onchange = () => item.set(input.value); }
    else { input = document.createElement('input'); input.type = item.kind === 'check' ? 'checkbox' : item.kind;
      if (item.kind === 'check') { input.checked = item.value; input.onchange = () => item.set(input.checked); }
      else {
        Object.assign(input, { min: item.min, max: item.max, step: item.step, value: item.value });
        const readout = item.kind === 'range' ? document.createElement('output') : null, say = () => { if (readout) readout.textContent = input.value + '%'; };
        if (readout) { readout.className = 'megulit-slider-value'; label.dataset.slider = ''; say(); queueMicrotask(() => label.append(readout)); }
        input.oninput = () => { say(); if (input.value !== '') item.set(Number(input.value)); };
      } }
    input.name = 'video-' + item.name;
    if (item.kind === 'number') {
      const box = document.createElement('span'), by = (sign, text) => { const button = document.createElement('button'); button.type = 'button'; button.textContent = sign < 0 ? '−' : '+'; button.setAttribute('aria-label', text); button.onclick = event => { event.preventDefault(); input.value = Math.max(item.min, Math.min(item.max, Math.round((Number(input.value) + sign * item.step) * 100) / 100)); item.set(Number(input.value)); }; return button; };
      box.className = 'megulit-video-stepper'; box.append(by(-1, item.less), input, by(1, item.more)); label.append(item.label, box);
    } else if (item.kind === 'check') label.append(input, item.label); else label.append(item.label, input);
    if (item.note) { const note = document.createElement('small'); note.textContent = item.note; label.append(note); }
    input.addEventListener('change', () => { if (item.again) draw(page); });
    return label;
  }

  return {
    translate, solid: hit => !!hit.closest('.megulit-video-grip') || look.mode !== 'none' && !!hit.closest('.megulit-hook-reader .sentence-text'),
    host: {
      show, late, layout, hover, on: (name, run) => { listeners[name] = run; },
      hotkey: event => { const keys = window.MeguHotkeys, pressed = keys?.fromKeyboard(event); return pressed ? keys.ACTIONS.find(action => keys.get(action) === pressed) || '' : ''; },
      phonetics: value => { phonetics = value; if (line) { const now = line; told = ''; show(null); show(now); } },
      hotkeyName: action => window.MeguHotkeys?.display?.(action) || '',
      panel: run => { panel = run; }, repaint: () => { for (const page of document.querySelectorAll('[data-menu-category=video]')) draw(page); },
      /* 面板顶上写的是正在看的这部 */
      title: name => { b.galBoundTitle = name; b.galWorkTitle?.(name); },
      style: status => b.gameStyleStatus?.(status)
    }
  };
}
