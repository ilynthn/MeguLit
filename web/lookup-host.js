// SPDX-License-Identifier: GPL-3.0-or-later
/* 文库、漫画、日报的点读。
   点读框、胶囊和设置面板只有一份，归游戏阅读层（web/reader/modules）所有；这里把那一层以透明 iframe（reader/library.html）
   盖在主窗口上，阅读页只负责告诉它「点了哪句话的第几个字、字画在哪里」。所以外观和功能跟 Alt+T 里的完全一样，
   不另画一张卡片。
   坐标：iframe 铺满窗口，主窗口和它的客户区坐标是同一套。
   鼠标：平时这一层不接事件（pointer-events:none），指针移到卡片、面板、胶囊上才接，移开就还给书页。 */

const HIGHLIGHT = 'mg-lookup';
const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々〆ヶー]/u;
const SKIP = 'rt,rp,[data-reader-ruby],[data-lookup-skip]';

let frame = null, ready = null, host = null;
/* 这一层现在给谁用：书页（library）还是影视（video，字幕也由它画） */
let kind = 'library';
let capsule = { shown: false, inset: {} };
/* 阅读器被停放（在书里直接点顶栏去了别的页面，回来接着读）时它要的胶囊状态 */
let parked = null;
const closed = new Set(), menuClosed = new Set(), dockBack = new Set();
/* 每次 dock / undock 换一个号：mount() 等完以后号变了，说明这次嵌入已经作废 */
let docking = 0;

/* 阅读页上可点的东西：胶囊浮在书页上面，不能压住它们（漫画菜单的「全屏阅读 / 返回书籍」、日报的今日热词） */
const CONTROL = 'button,a[href],input,select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=option],[role=slider],[role=link],[tabindex]:not([tabindex="-1"])';

const plainRect = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
const clearHighlight = () => { try { CSS.highlights?.delete(HIGHLIGHT); } catch { /* 没有 Highlight API 就不标 */ } };

function route() {
  document.addEventListener('fullscreenchange', follow);
  /* 指针到了卡片 / 面板 / 胶囊上：让那一层接事件。移开由它自己还回来（library-bootstrap.js） */
  addEventListener('megulit-lookup-glass', event => glass(event.detail?.rects));
  addEventListener('pointermove', event => {
    if (host && frame && frame.style.pointerEvents !== 'auto' && host.solid(event.clientX, event.clientY)) frame.style.pointerEvents = 'auto';
  }, { capture: true, passive: true });
  /* 触屏和笔没有先行的移动：按下时落在那一层上，就替它点一下 */
  addEventListener('pointerdown', event => {
    if (!host) return;
    if (event.pointerType !== 'mouse' && host.solid(event.clientX, event.clientY)) {
      event.preventDefault(); event.stopPropagation();
      frame.style.pointerEvents = 'auto';
      frame.contentDocument.elementFromPoint(event.clientX, event.clientY)?.click();
      return;
    }
    /* 和游戏里一样：点卡片以外的地方，卡片就收起；点到另一个词会马上开新的 */
    if (host.isOpen()) host.close();
  }, true);
  /* 点一下、按一个键以后页面可能开了或收了菜单：胶囊马上重新找位置，不等它自己的定时检查 */
  const avoid = () => { if (capsule.shown) requestAnimationFrame(() => host?.avoid?.()); };
  addEventListener('click', avoid, true);
  addEventListener('keyup', avoid, true);
  addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !host) return;
    if (host.isOpen()) { event.stopPropagation(); event.preventDefault(); host.close(); }
    else if (host.menuOpen()) { event.stopPropagation(); event.preventDefault(); host.closeMenu(); }
  }, true);
}

/* 毛玻璃：外观里给 Alt+T 菜单或点读框选了「毛玻璃」时，游戏里由 MeguLit 读出面板背后的游戏画面再模糊。
   书页上面板背后就是这一页，所以在 iframe 正下方垫一块同样大小、同样圆角的 backdrop-filter，把书页模糊掉；
   面板自己的底色（不透明度）照旧画在 iframe 里。rects 是 background.js 报的设备像素，和游戏里给桥的是同一份。 */
const plates = [];
function glass(rects) {
  const list = frame && Array.isArray(rects) ? rects.slice(0, 16) : [], scale = devicePixelRatio || 1;
  while (plates.length > list.length) plates.pop().remove();
  list.forEach((r, i) => {
    let plate = plates[i];
    if (!plate) { plate = document.createElement('div'); plate.className = 'mg-lookup-glass'; plate.setAttribute('aria-hidden', 'true'); plates.push(plate); }
    if (plate.nextElementSibling !== frame) frame.before(plate);
    const px = n => (Number(n) || 0) / scale + 'px', filter = `blur(${px(r.blur)}) brightness(${1 - (Number(r.dim) || 0) / 100}) saturate(${(Number.isFinite(Number(r.saturate)) ? Number(r.saturate) : 100) / 100})`;
    plate.style.cssText = `position:fixed;left:${px(r.x)};top:${px(r.y)};width:${px(r.width)};height:${px(r.height)};border-radius:${px(r.radius)};` +
      `opacity:${Math.max(0, Math.min(100, Number(r.alpha) || 0)) / 100};-webkit-backdrop-filter:${filter};backdrop-filter:${filter};pointer-events:none;z-index:2147483600`;
  });
}

/* 现在看得见、点得到的控件各占哪一块（窗口坐标，四周留 6px）。铺满大半个页面的可点区域（翻页热区、书页本身）不算：
   那是页面，不是要让开的按钮。被别的东西盖住的（阅读页底下的书架）也不算。 */
export function pageControls() {
  const out = [], limit = innerWidth * innerHeight * 0.2;
  for (const node of document.querySelectorAll(CONTROL)) {
    if (node === frame || node.disabled) continue;
    const r = node.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight || r.width * r.height > limit) continue;
    if (node.checkVisibility && !node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    const top = document.elementsFromPoint(x, y).find(hit => hit !== frame);
    if (!top || !(node.contains(top) || top.contains(node))) continue;
    out.push({ x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 });
  }
  return out;
}

function mount() {
  if (ready) return ready;
  let page;
  /* 页面不是从文件或 http 来的（没有可相对的地址）就没有这一层 */
  try { page = new URL('./reader/library.html' + (kind === 'video' ? '?video' : ''), import.meta.url).href; } catch (error) { return Promise.reject(error); }
  const mine = frame = document.createElement('iframe');
  frame.className = 'mg-lookup-host';
  frame.setAttribute('tabindex', '-1');
  frame.setAttribute('aria-label', 'MeguLit lookup');
  /* 层级压过全屏阅读（novel.css 里 body > .nr-host.nr-fullscreen 是 2147483000） */
  /* 2026-12-12（浅色主题打开书页整屏发黑）：页面还没起来时它的 :root 是 color-scheme:dark（reader.css），主界面是浅色，
     两边不一致浏览器就给整个 iframe 垫一层不透明的深色底，盖住整本书。起来之前不画这一层，起来以后两边保持一致 */
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;padding:0;background:transparent;pointer-events:none;z-index:2147483600;visibility:hidden';
  ready = new Promise((resolve, reject) => {
    addEventListener('megulit-lookup-host', event => {
      if (frame !== mine) return;
      if (!event.detail?.ready) {
        frame.remove(); frame = null; ready = null;
        reject(Error(event.detail?.error || 'LOOKUP_HOST_FAILED'));
        return;
      }
      host = frame.contentWindow.__megulitLibraryHost;
      /* 两边配色方案不一致时浏览器会给 iframe 垫一层不透明底；切换明暗主题时这一层自己改配色，这里跟着改 */
      const inner = frame.contentDocument.documentElement, scheme = () => { if (frame) frame.style.colorScheme = getComputedStyle(inner).colorScheme || 'normal'; };
      scheme();
      new MutationObserver(scheme).observe(inner, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
      frame.style.visibility = '';
      host.onClosed(() => { clearHighlight(); refocus(); for (const fn of closed) { try { fn(); } catch { /* 页面已经关了 */ } } });
      host.onMenuClosed?.(() => { refocus(); for (const fn of menuClosed) { try { fn(); } catch { /* 页面已经关了 */ } } });
      host.onDockBack?.(backFromDock);
      host.capsule(capsule.shown, capsule.inset);
      host.controls?.(pageControls);
      resolve(host);
    }, { once: true });
  });
  frame.src = page;
  home().append(frame);
  if (!route.done) { route.done = true; route(); }
  return ready;
}

/* 这一层挂在哪：浏览器原生全屏时只画全屏的那个元素，挂在它外面就看不见，所以跟进全屏元素里；平时挂在 body 上 */
const home = () => document.fullscreenElement || document.body;
function follow() {
  if (!frame || frame.parentNode === home()) return;
  /* moveBefore 搬动时不重载 iframe；没有这个接口的环境里重新挂一次（iframe 换父节点必然重载） */
  if (typeof home().moveBefore === 'function') { home().moveBefore(frame, null); for (const plate of plates) frame.before(plate); return; }
  glass([]); frame.remove(); frame = null; ready = null; host = null;
  if (capsule.shown) mount().catch(error => console.error('lookup host', error));
}

/* 卡片或面板收起以后，键盘焦点如果还留在这一层里，还给阅读页：方向键、PageDown、Esc 才到得了阅读页 */
function refocus() {
  if (!frame || document.activeElement !== frame) return;
  frame.blur();
  window.focus();
  if (document.activeElement === frame) document.body.focus?.();
}

/* 点读框不盖主窗口的顶栏：能用的范围从页面内容区的上沿开始（全屏阅读时就是整个窗口） */
function prepare(h, context, area) {
  h.setContext(context || {});
  h.setArea(area || { top: Math.max(0, document.querySelector('#main')?.getBoundingClientRect().top || 0) });
}

/* 点一个字：text 是这句话，position 是点到的字（按字符数）。rects 给出查到的词画在哪里：
   数组，或 (start, end) => 数组，后者在查到词的范围后才调用。keep 是要留着看得见的那一块字（漫画里是整格对白）：
   点读框放在它的上、下或左右，不盖在上面。返回查到的范围 {start, end}；被后一次点读顶掉时是 null */
async function word({ text, position, rects, point, keep, context, actions, area }) {
  const h = await mount();
  prepare(h, context, area);
  const list = typeof rects === 'function' ? (start, end) => rects(start, end).map(plainRect) : (rects || []).map(plainRect);
  return h.word({ text, position, rects: list, point, keep: (keep || []).map(plainRect), actions });
}

/* 拖选一段：和游戏里拖选台词一样，出选区翻译和逐词分段 */
async function range({ text, start, end, rects, point, keep, context, actions, area }) {
  const h = await mount();
  prepare(h, context, area);
  h.range({ text, start, end, rects: (rects || []).map(plainRect), point, keep: (keep || []).map(plainRect), actions });
}

/* 这一句：position 所在、以 。！？ 结尾的那一句和它在 text 里的起点。整段太长时给 AI 解释和做卡都不合适 */
export function sentenceAt(text, position) {
  const chars = [...String(text || '')];
  const at = Math.max(0, Math.min(chars.length - 1, position));
  let start = at, end = at;
  while (start > 0 && !/[。！？!?\n]/.test(chars[start - 1])) start--;
  while (end < chars.length && !/[。！？!?\n]/.test(chars[end])) end++;
  while (end < chars.length && /[。！？!?」』）)]/.test(chars[end])) end++;
  while (start < at && /[\s　]/.test(chars[start])) start++;
  return { text: chars.slice(start, end).join(''), start, end };
}

/* 一块 DOM 文字去掉注音后的纯文本，和 DOM 位置 ↔ 纯文本位置（按字符数）的换算 */
export function textOf(block) {
  const parts = [];
  let length = 0;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  for (let node; (node = walker.nextNode());) {
    const size = [...node.data].length;
    parts.push({ node, start: length, size });
    length += size;
  }
  const text = parts.map(part => part.node.data).join('');
  const units = (data, count) => [...data].slice(0, count).join('').length;
  return {
    text,
    /* DOM 位置（节点 + 偏移）在纯文本里是第几个字符；不在这块里是 -1 */
    offset(node, unit) {
      const part = parts.find(item => item.node === node);
      if (part) return part.start + [...node.data.slice(0, unit)].length;
      /* 元素边界（三击、选到段首段尾）或落在注音里：数它前面完整的文本节点 */
      if (!block.contains(node)) return -1;
      const before = document.createRange();
      try { before.setStart(block, 0); before.setEnd(node, unit); } catch { return -1; }
      return parts.reduce((count, item) => count + (before.comparePoint(item.node, item.node.data.length) === 0 ? item.size : 0), 0);
    },
    /* 纯文本的一段在 DOM 里的 Range */
    range(start, end) {
      const place = (position, closing) => {
        for (const part of parts) {
          if (position < part.start + part.size || (closing && position === part.start + part.size)) {
            return [part.node, units(part.node.data, position - part.start)];
          }
        }
        const last = parts.at(-1);
        return last ? [last.node, last.node.data.length] : null;
      };
      const from = place(start, false), to = place(end, true);
      if (!from || !to) return null;
      const result = document.createRange();
      result.setStart(...from); result.setEnd(...to);
      return result;
    }
  };
}

/* 指针下面是这块文字的第几个字符；不在字上是 -1 */
export function charAt(block, x, y, plain = textOf(block)) {
  const caret = document.caretRangeFromPoint?.(x, y);
  const node = caret?.startContainer;
  if (!node || node.nodeType !== 3 || !block.contains(node) || node.parentElement?.closest(SKIP)) return -1;
  /* 光标位置在两个字之间：看指针落在前一个字还是后一个字的框里 */
  const probe = document.createRange();
  for (const unit of [caret.startOffset, caret.startOffset - 1]) {
    if (unit < 0 || unit >= node.data.length) continue;
    const size = node.data.codePointAt(unit) > 0xffff ? 2 : 1;
    probe.setStart(node, unit); probe.setEnd(node, unit + size);
    for (const r of probe.getClientRects()) {
      if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) return plain.offset(node, unit);
    }
  }
  return -1;
}

function mark(domRange) {
  try {
    if (domRange && window.Highlight && CSS.highlights) CSS.highlights.set(HIGHLIGHT, new Highlight(domRange));
  } catch { /* 没有 Highlight API 就不标 */ }
}

/* 一页由 DOM 文字组成的阅读视图（日报、日中对照）接点读：点字查词，拖选一段出选区翻译。
   blockOf(node) 返回这个节点所在的那一段日文（没有就是 null），contextOf(block) 返回出处（书、文章）；
   letters 是哪些字能点（默认日文），sentenceOf 是点到的字属于哪一句（默认按句号切），area 是点读框只能放在窗口的哪一块（默认顶栏以下），
   started(查的结果) 在真的开始查时叫一声：卡片可能过一会儿才出来。 */
export function bindTextLookup({ root, blockOf, contextOf = () => ({}), letters = () => JAPANESE, sentenceOf = sentenceAt, area = () => null, started = () => {}, signal }) {
  let pressed = null;
  const context = (block, sentence) => ({ ...contextOf(block), sentence });
  /* 几像素以内的拖动算单击：手抖带出的一两个字的选区不查，交给 click 点读这个词 */
  const nudged = (origin, event) => origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) <= 4;
  root.addEventListener('pointerdown', event => {
    pressed = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    /* 上一次的选区还在（点读框开着）：从它里面按下时浏览器会把选中的字当成拖放来拖走，先清掉，这一下就是重新拖选 */
    if (pressed && event.pointerType === 'mouse' && !event.target.closest('input,textarea,select,[contenteditable]')) getSelection()?.removeAllRanges();
  }, { signal });
  root.addEventListener('click', event => {
    const origin = pressed; pressed = null;
    if (event.button !== 0 || event.target.closest('button,a,input,select,textarea,summary')) return;
    if (origin && !nudged(origin, event)) return;
    const selection = getSelection();
    if (selection && !selection.isCollapsed) return;
    const block = blockOf(event.target);
    if (!block) return;
    const plain = textOf(block), position = charAt(block, event.clientX, event.clientY, plain);
    if (position < 0 || !letters().test([...plain.text][position] || '')) return;
    const sentence = sentenceOf(plain.text, position);
    let hit = null;
    started(word({
      text: sentence.text, position: position - sentence.start, point: { x: event.clientX, y: event.clientY },
      context: context(block, sentence.text), area: area(),
      rects: (start, end) => { hit = plain.range(sentence.start + start, sentence.start + end); return hit ? [...hit.getClientRects()] : []; }
    }).then(found => { if (found && hit) mark(hit); }).catch(error => console.error('lookup', error)));
  }, { signal });
  root.addEventListener('mouseup', event => {
    if (event.button !== 0) return;
    const selection = getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) return;
    if (nudged(pressed, event)) { selection.removeAllRanges(); return; }
    const picked = selection.getRangeAt(0);
    const block = blockOf(picked.startContainer.nodeType === 3 ? picked.startContainer.parentElement : picked.startContainer);
    if (!block || !block.contains(picked.endContainer)) return;
    const plain = textOf(block);
    const start = plain.offset(picked.startContainer, picked.startOffset), end = plain.offset(picked.endContainer, picked.endOffset);
    if (start < 0 || end <= start || !letters().test([...plain.text].slice(start, end).join(''))) return;
    /* 给整句作上下文：从选区所在句的句首到句尾 */
    const first = sentenceOf(plain.text, start), last = sentenceOf(plain.text, end - 1);
    const text = first.start === last.start ? first.text : [...plain.text].slice(first.start, last.end).join('');
    started(range({ text, start: start - first.start, end: end - first.start, rects: [...picked.getClientRects()],
      point: { x: event.clientX, y: event.clientY }, context: context(block, text), area: area() }).catch(error => console.error('lookup', error)));
  }, { signal });
  signal?.addEventListener('abort', () => { clearHighlight(); host?.close(); }, { once: true });
}

/* 换一个宿主（接口同 library-bootstrap.js 的 __megulitLibraryHost）。测试里用它接住点读请求，不必起整套阅读层 */
export function useLookupHost(other) {
  host = other || null;
  ready = other ? Promise.resolve(other) : null;
  other?.capsule?.(capsule.shown, capsule.inset);
  other?.controls?.(pageControls);
  other?.onClosed?.(() => { clearHighlight(); for (const fn of closed) { try { fn(); } catch { /* 页面已经关了 */ } } });
  other?.onMenuClosed?.(() => { for (const fn of menuClosed) { try { fn(); } catch { /* 页面已经关了 */ } } });
  other?.onDockBack?.(backFromDock);
}
/* 嵌着的面板里按了 Esc：焦点还给阅读页，由侧栏退回一级 */
function backFromDock() {
  refocus();
  for (const fn of dockBack) { try { fn(); } catch { /* 页面已经关了 */ } }
}

/* 换用途：两种的页签、字幕和存样式的地方都不一样，重新起一层 */
function use(next) {
  if (next === kind) return;
  kind = next;
  if (!frame) return;
  glass([]); frame.remove(); frame = null; ready = null; host = null;
}

function showCapsule(shown, inset = {}) {
  capsule = { shown: shown === true, inset };
  if (capsule.shown) mount().catch(error => console.error('lookup host', error));
  host?.capsule(capsule.shown, capsule.inset);
  if (!capsule.shown) { host?.close(); host?.closeMenu(); }
}

export const lookupHost = {
  word, range,
  close() { host?.close(); },
  /* 阅读页一打开就让服务备好语音引擎（原来只在胶囊显示时做），不挂胶囊的阅读页（网文对照阅读）第一次点读朗读也不用等冷启动 */
  async warm() { const h = await mount(); h.warm?.(); },
  /* 阅读页打开时显示胶囊；inset 是右边、下边要让开的宽度（阅读页自己的按钮）。inset.dock：点读层照常挂上，但不浮胶囊，
     入口在阅读页自己的菜单里（lookupTools / settings） */
  capsule: showCapsule,
  /* 打开点读设置面板的某一页（translate / learn / voice / misc）。书页把胶囊并进自己的阅读菜单时（capsule 的 inset.dock），从这里进 */
  async settings(tab) { (await mount()).openMenu?.(tab); },
  /* 影视播放页：换成画字幕的那一层，拿到它（reader/video-host.js 的 host） */
  async video() { use('video'); return (await mount()).video; },
  videoOff() { use('library'); },
  /* 播放页弹出菜单时把那一块让出来：字幕被菜单盖住，不叠在上面。rect 是窗口坐标，null 收回 */
  hole(rect) { if (frame) frame.style.clipPath = rect ? `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${rect.left} ${rect.top}H${rect.right}V${rect.bottom}H${rect.left}Z")` : ''; },
  menuOpen: () => !!host?.menuOpen(), closeMenu: () => host?.closeMenu(), isOpen: () => !!host?.isOpen(),
  /* 把设置面板的某一页嵌进阅读页自己的侧栏（rect 是侧栏里留给它的那一块，窗口坐标）：还是同一个面板、同一份设置和保存，
     只是不画标题栏和左边页签、不浮在书页上，换页和返回由侧栏管。侧栏挪动或变大小时再调一次。 */
  async dock(tab, rect, options = {}) {
    const ticket = ++docking, h = await mount();
    /* 点读层还在起来的时候侧栏就关了、换了或退出了阅读页（undock 换了号）：这次不再摆 */
    if (ticket !== docking) return false;
    return (await h.dock?.(tab, plainRect(rect), { parked: options.parked === true })) ?? false;
  },
  undock() { docking++; host?.undock?.(); },
  /* 侧栏一级时面板藏着（parked），推入二级时露出；藏着时还开着，四页都搭好了，下次进来不用等 */
  dockShow(shown) { host?.dockShow?.(shown); },
  /* 侧栏推入推出、开关时让嵌着的面板跟着同一段动画（Web Animations 的关键帧和时间）；面板没嵌着时是 null */
  dockAnimate(keyframes, options) { return host?.dockAnimate?.(keyframes, options) || null; },
  /* 嵌着的面板里按了 Esc */
  onDockBack(fn) { dockBack.add(fn); return () => dockBack.delete(fn); },
  /* 设置面板收起时通知（嵌在侧栏里时，面板自己按 Esc 收起，侧栏回到一级菜单） */
  onMenuClosed(fn) { menuClosed.add(fn); return () => menuClosed.delete(fn); },
  /* 阅读器停放 / 回来：停放期间胶囊、点读框、设置面板都收起，不留在别的页面上（v1.4.29：在书里点顶栏去日报，
     胶囊留在日报页上压住今日热词）；回来时恢复阅读器要的样子。停放期间别的阅读页（日报文章）照常用自己的胶囊。 */
  suspend(on) {
    if (on) { parked = capsule; showCapsule(false); }
    else if (parked) { const back = parked; parked = null; showCapsule(back.shown, back.inset); }
  },
  /* 卡片收起时通知一次（阅读页用来去掉自己画的选中标记） */
  onClosed(fn) { closed.add(fn); return () => closed.delete(fn); }
};
