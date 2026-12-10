// SPDX-License-Identifier: GPL-3.0-or-later
import { bindPageCurlEdges, openPageCurl } from './novel-page-curl.js';

const active = new WeakMap();
const lastInput = new WeakMap();

export function stopReaderTurn(root) {
  active.get(root)?.();
}

export function turnReaderPage(root, stage, mode, forward, outgoing = [], shift = 0) {
  const now = performance.now();
  const rapid = now - (lastInput.get(root) ?? -Infinity) < 145;
  lastInput.set(root, now);
  stopReaderTurn(root);

  const animations = [];
  let release = () => {};
  const animate = (element, frames, timing) => animations.push(element.animate(frames, timing));
  if (mode === 'fade') {
    const timing = { duration: rapid ? 120 : 155, easing: 'ease-in-out', fill: 'both' };
    // Fade a sheet of paper over the viewport without compositing the chapter's columns.
    const veil = document.createElement('div');
    veil.className = 'nr-page-fade';
    veil.setAttribute('aria-hidden', 'true');
    stage.append(veil);
    animate(veil, [{ opacity: outgoing.length ? .27 : .42 }, { opacity: 0 }], timing);
    release = () => veil.remove();
    // Keep the outgoing illustration on its existing surface while the new page fades in underneath.
    const hold = { translate: shift + 'px', zIndex: 1, pointerEvents: 'none' };
    for (const picture of outgoing) animate(picture, [{ ...hold, opacity: .88 }, { ...hold, opacity: 0 }], timing);
  } else {
    // Move the clipped stage with the readings in its margins. A page curl in the paged horizontal layout is drawn by
    // createReaderCurl; the curl that still arrives here is a chapter change in vertical text, which has no page to curl.
    const distance = (forward ? 1 : -1) * (mode === 'curl' ? 14 : rapid ? 22 : 42);
    const frames = [{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0px)' }];
    animate(stage, frames, { duration: rapid ? 85 : 145, easing: 'cubic-bezier(.17,.72,.25,1)' });
  }
  const finish = () => {
    if (active.get(root) !== finish) return;
    active.delete(root);
    for (const animation of animations) animation.cancel();
    release();
  };
  active.set(root, finish);
  animations[0].finished.then(finish, finish);
}

/* 本地书的卷页（翻页方式选「卷页」、横排分页时）。几何、画法、页边热区上的指针都在 novel-page-curl.js（和网文书本视图同一份），
   这里只管本地书这边怎么接：
   - 本地书的正文是一整章排好分栏、整体平移来翻页的。翻页时书页上的字立刻换成新的一页，排版、注音、点读、进度都按新页走；
     卷起来的那张纸上还要显示的旧页，和纸背上的新页，用 snapshot(页码, 区域, 带注音) 照着现在的排版另外画一份（只复制那一页上的段落）。
   - 悬停页角：书页还是旧页，掀起的角里露出新页的那一份。
   - 按住拖：按下就换到新页，没翻过去的话在纸落回原处时换回来。
   - 摊开两页时，往后翻是右页绕书脊卷过去，纸背是新的左页；左页在纸盖过来之前一直显示旧的。
   view() 给现在的状态：{ on 用不用卷页, motion 能不能动（少动画时不能）, enabled 现在能不能用指针卷（开着面板、正在换话时不能）, page, pages, spread }；
   move(页码) 不带动画地换页、不打断卷着的纸；step(往后?) 按一次翻页键（这一话的头尾由它换话）。 */
export function createReaderCurl({ root, stage, signal, view, snapshot, move, step }) {
  const make = (className, parent) => { const el = document.createElement('div'); el.className = className; parent?.append(el); return el; };
  const deck = make('nr-curl-deck');
  deck.setAttribute('aria-hidden', 'true');
  deck.hidden = true;
  const slots = { full: make('nr-curl-slot', deck), left: make('nr-curl-slot', deck), right: make('nr-curl-slot', deck) };
  for (const [side, slot] of Object.entries(slots)) slot.dataset.side = side;
  const edges = ['prev', 'next'].map(side => { const edge = make('nr-curl-edge', deck); edge.dataset.edge = side; return edge; });
  stage.append(deck);
  let curl = null, lastTurnAt = -Infinity;

  /* 页边热区：在左右页边距里（页边距的七成，碰不到正文），上下和书页一样高 */
  function place() {
    const state = view();
    deck.hidden = !state.on;
    if (!state.on) return;
    if (deck.parentElement !== stage) stage.append(deck);
    const style = getComputedStyle(stage);
    for (const [edge, pad] of [[edges[0], style.paddingLeft], [edges[1], style.paddingRight]]) {
      const margin = parseFloat(pad) || 0;
      edge.style.width = Math.max(8, Math.min(margin - 4, Math.round(margin * 0.7))) + 'px';
    }
  }

  /* 卷的是哪一页（slot）、它在书页上占的区域（相对整个书页），和另一页 */
  function sides(delta, spread) {
    if (!spread) return { moving: 'full', other: null };
    return delta > 0 ? { moving: 'right', other: 'left' } : { moving: 'left', other: 'right' };
  }
  const region = side => {
    const width = stage.offsetWidth, height = stage.offsetHeight;
    if (side === 'right') return { left: width / 2, top: 0, width: width / 2, height };
    if (side === 'left') return { left: 0, top: 0, width: width / 2, height };
    return { left: 0, top: 0, width, height };
  };

  /* 开一张纸。live = 'old'：书页上还是旧页（悬停）；live = 'new'：书页上已经是新页（翻页键、按下拖），旧页的快照 old 盖在上面 */
  function build(delta, target, origin, live, old) {
    const { spread } = view();
    const { moving, other } = sides(delta, spread);
    const slot = slots[moving];
    const box = slot.getBoundingClientRect();
    const lay = !spread && delta < 0;
    const leaf = { delta, target, origin, slot, box, lay, spread, moving, other, committed: false, peek: false, moved: live === 'new', overlay: null, session: null };
    slot.style.zIndex = '3';
    const pages = live === 'new' ? stagePages(leaf, old) : {
      outPage: lay ? null : snapshot(target, region(moving), false),
      inPage: lay ? snapshot(target, region(moving), false) : null,
      back: spread ? snapshot(target, region(other), false) : null,
      /* 纸的正面：掀起来翻走时是书页上现在这一页，盖回来时是盖回来的那一页 */
      through: snapshot(lay ? target : origin, region(moving), !lay),
    };
    leaf.session = openPageCurl({
      slot, w: box.width, h: box.height, hinge: spread ? other : 'left', single: !spread, lay, ...pages,
      onDone(committed) {
        if (curl === leaf) curl = null;
        drive.drop(leaf);
        leaf.overlay?.remove();
        slot.style.zIndex = '';
        delete deck.dataset.landing;
        /* 拖了又放回去：换回原来那一页（纸已经落回原处，旧页的快照正盖着整页） */
        if (leaf.moved && !committed) move(leaf.origin);
      },
    });
    curl = leaf;
    return leaf;
  }

  /* 书页上已经是新页：旧页的快照放在还没翻过去的那一侧；摊开两页时另一页在纸盖过来之前也还是旧的 */
  function stagePages(leaf, old) {
    if (leaf.other && old.other) {
      leaf.overlay?.remove();
      leaf.overlay = old.other;
      slots[leaf.other].append(old.other);
    }
    return {
      outPage: leaf.lay ? old.moving : null,
      inPage: leaf.lay ? null : old.moving,
      back: leaf.spread ? snapshot(leaf.target, region(leaf.other), true) : null,
      /* 纸的正面从纸背透出来：掀起来翻走时是旧页（另复制一份），盖回来时是书页上已经换上的那一页 */
      through: leaf.lay ? snapshot(leaf.target, region(leaf.moving), true) : copyOf(old.moving),
    };
  }

  /* 书页上现在这一页（第 page 页）的快照：翻页之前、书页上还是它的时候拍，注音层也一起 */
  /* 快照再复制一份（canvas 插图照着画一遍） */
  function copyOf(node) {
    const copy = node.cloneNode(true);
    const canvases = node.querySelectorAll('canvas');
    if (canvases.length) copy.querySelectorAll('canvas').forEach((canvas, i) => canvas.getContext('2d')?.drawImage(canvases[i], 0, 0));
    return copy;
  }

  function capture(delta, page = view().page) {
    const { spread } = view();
    const { moving, other } = sides(delta, spread);
    return { moving: snapshot(page, region(moving), true), other: other ? snapshot(page, region(other), true) : null };
  }

  function finish() {
    curl?.session.finish();
  }

  function fastNow() {
    const now = performance.now();
    const fast = now - lastTurnAt < 450;
    lastTurnAt = now;
    return fast;
  }

  function land(leaf, fast) {
    leaf.committed = true;
    leaf.peek = false;
    /* 纸还在落：底下已经是新页，落定之前不接点击（不然点到的是被旧页盖着的新句子） */
    deck.dataset.landing = '';
    if (fast !== undefined) leaf.session.auto({ fast });
  }

  const drive = bindPageCurlEdges({
    edges, signal,
    enabled: () => view().enabled,
    deltaOf: edge => edge.dataset.edge === 'next' ? 1 : -1,
    current: () => curl,
    open(delta) {
      const { page, pages } = view();
      const target = page + delta;
      return target < 0 || target >= pages ? null : build(delta, target, page, 'old');
    },
    finish,
    press(leaf) {
      if (leaf.moved) return;
      const old = capture(leaf.delta);
      leaf.moved = true;
      move(leaf.target);
      leaf.session.setPages(stagePages(leaf, old));
    },
    click: leaf => land(leaf, fastNow()),
    turned: leaf => land(leaf),
  });
  /* 没有那一页可卷（这一话的头尾）、或者现在不卷（少动画）：点页边就是按一次翻页键 */
  for (const edge of edges) edge.addEventListener('click', () => step(edge.dataset.edge === 'next'), { signal });

  return {
    place,
    finish,
    /* 翻页键、滚轮、点了没有纸可掀的页边：在书页换页之前拍下旧页（第 from 页），换完以后（注音画好了）调返回的函数开始卷 */
    prepare(delta, from) {
      finish();
      const old = capture(delta, from);
      const fast = fastNow();
      return () => {
        /* 换话时这里是新一话排好、注音画好以后才调的（那时还在「换话中」，所以只看能不能动） */
        if (!view().motion) return;
        const { page } = view();
        const leaf = build(delta, page, page - delta, 'new', old);
        land(leaf, fast);
      };
    },
    state: () => curl ? { delta: curl.delta, committed: curl.committed, peek: curl.peek, moved: curl.moved, ...curl.session.state() } : null,
  };
}
