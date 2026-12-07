// SPDX-License-Identifier: GPL-3.0-or-later
/* 书页的卷曲翻页（网文书本视图用）。
   纸沿一条折线折过来：抓住翻口上的一点 g，把它带到指针 P，折线就是 gP 的垂直平分线，所以折线的位置和角度每一帧都跟着指针走。
   折线一侧露出底下的新页，另一侧是折过来的纸背；折线旁的一条卷边（明暗渐变）和投在新页上的影子让它看起来是弯的而不是硬折。
   画的时候只动 transform 和 opacity：折线两侧各是一个跟着折线转的大裁剪框（overflow: hidden），里面的书页用反变换摆回原位，
   纸背再乘一个「先左右翻面、再沿折线反射」的矩阵（两次镜像合起来是一次旋转，字是正的）。正文不重排、不重画。
   几何（curlFold、curlRelease）不碰 DOM，在 node 里也能直接测。 */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/* 折线最多偏离竖直约 48°；抓的地方离页角越远，要拉出越多折线才肯斜（不然轻轻一动就折起半张纸） */
const TILT = 1.1;
const REACH = 1.5;
/* 松手：指针够快（px/ms）就按甩的方向走，不看位置；慢的时候看「再滑 120ms 会到哪」有没有过这条线 */
export const FLICK = 0.55;
export const TURN_AT = 0.4;

/* 坐标：装订边在 x = 0，翻口在 x = w。把翻口上的 (w, grabY) 带到 (x, y)，返回实际能到的位置和折线。
   纸不能拉长：折完以后装订边的两个角还得留在原地，所以 P 到这两个角的距离不能比 g 到它们的距离远。 */
export function curlFold({ w, h, grabY, x, y }) {
  const gy = clamp(grabY, 0, h);
  let px = clamp(x, -w, w), py = y;
  const pull = w - px;
  const down = py > gy;
  const far = down ? gy : h - gy;
  const room = far > 0.5 ? Math.min(TILT * pull, REACH * pull * pull / far) : TILT * pull;
  py = gy + clamp(py - gy, -room, room);
  const corners = [[0, Math.hypot(w, gy)], [h, Math.hypot(w, h - gy)]];
  for (let round = 0; round < 3; round++) {
    for (const [cy, reach] of corners) {
      const distance = Math.hypot(px, py - cy);
      if (distance > reach) { px *= reach / distance; py = cy + (py - cy) * reach / distance; }
    }
  }
  const dx = w - px, dy = gy - py;
  const lift = Math.hypot(dx, dy);
  const advance = clamp((w - px) / (2 * w), 0, 1);
  if (lift < 0.05) return { x: w, y: gy, grabY: gy, flat: true, fx: w, fy: gy, nx: 1, ny: 0, angle: 0, advance: 0, lift: 0, roll: 0 };
  const nx = dx / lift, ny = dy / lift;
  const fx = (w + px) / 2, fy = (gy + py) / 2;
  /* 卷边的粗细：刚掀起和快落下时都细 */
  const roll = Math.max(0, Math.min(clamp(w * 0.08, 12, 44), lift * 0.2, fx * 0.5));
  return { x: px, y: py, grabY: gy, flat: false, fx, fy, nx, ny, angle: Math.atan2(ny, nx) * 180 / Math.PI, advance, lift, roll };
}

/* advance：已经翻过去多少（0–1）；speed：指针朝「翻过去」方向的速度（px/ms，往回是负的）；span：指针从头到尾要走的距离 */
export function curlRelease({ advance, speed, span }) {
  if (speed >= FLICK) return 'turn';
  if (speed <= -FLICK) return 'back';
  return advance + speed * 120 / span >= TURN_AT ? 'turn' : 'back';
}

/* 临界阻尼弹簧的精确解：不抖、不发散，步长多大都稳 */
function approach(state, key, target, dt, omega) {
  const offset = state[key] - target;
  const push = state['v' + key] + omega * offset;
  const decay = Math.exp(-omega * dt);
  state[key] = target + (offset + push * dt) * decay;
  state['v' + key] = (push - omega * (offset + push * dt)) * decay;
}

/* cubic-bezier(.3, .04, .2, 1)：先轻轻掀起，中段快，落下去慢 */
function ease(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const bx = (u, a, b) => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u;
  let u = t;
  for (let i = 0; i < 6; i++) {
    const slope = 3 * (1 - u) * (1 - u) * 0.3 + 6 * (1 - u) * u * (0.2 - 0.3) + 3 * u * u * (1 - 0.2);
    if (Math.abs(slope) < 1e-5) break;
    u = clamp(u - (bx(u, 0.3, 0.2) - t) / slope, 0, 1);
  }
  return bx(u, 0.04, 1);
}

const div = className => { const el = document.createElement('div'); el.className = className; return el; };

/* 在 slot（一页大小、position: relative）里卷一张纸。
   hinge：装订边在这一页的哪一侧；single：单页（纸背翻过装订边就看不见了）；
   lay = false：这一页掀起来翻走，cover 是底下露出来的新页；
   lay = true：前一页从装订边盖回来（单页往回翻），cover 是盖回来的那一页。
   back：纸背上的那一页。onDone(committed) 在动画停下时调一次：翻过去了（true）还是回到原样（false）。 */
export function openPageCurl({ slot, w, h, hinge, single, lay, cover, back, onDone }) {
  const root = div('nwb-curl');
  root.dataset.hinge = hinge;
  if (single) root.dataset.single = '';
  root.setAttribute('aria-hidden', 'true');
  /* 折线上的原点离书页最远 (对角线 − 高) / 2，书页上的点离它最远就是一条半对角线；再留出影子的宽度 */
  root.style.setProperty('--nwb-curl-r', Math.ceil(Math.hypot(w, h) * 1.5 + 60) + 'px');
  const frame = div('nwb-curl-frame');
  const out = div('nwb-curl-half'), inside = div('nwb-curl-half');
  out.dataset.half = 'out';
  inside.dataset.half = 'in';
  const underHold = div('nwb-curl-hold'), under = div('nwb-curl-under'), cast = div('nwb-curl-cast');
  if (!lay) under.append(cover);
  under.append(cast);
  underHold.append(under);
  out.append(underHold);
  let frontHold = null;
  if (lay) {
    frontHold = div('nwb-curl-hold');
    frontHold.append(cover);
    inside.append(frontHold);
  }
  const flapHold = div('nwb-curl-hold'), drop = div('nwb-curl-drop'), paper = div('nwb-curl-paper'), tint = div('nwb-curl-tint'), gloss = div('nwb-curl-gloss');
  paper.append(back, tint, gloss);
  flapHold.append(drop, paper);
  inside.append(flapHold);
  frame.append(out, inside);
  root.append(frame);
  slot.append(root);

  /* 没动过的位置（rest）和翻过去以后的位置（goal）：P 的 x */
  const rest = lay ? -w : w, goal = lay ? w : -w;
  const span = lay ? w : 2 * w;
  const state = { x: rest, y: h, vx: 0, vy: 0, g: h, vg: 0 };
  const target = { x: rest, y: h, g: h };
  let mode = 'idle', raf = 0, last = 0, done = false, fold = null;
  let samples = [];
  let released = null;
  let auto = null;
  const toward = lay ? 1 : -1;
  const norm = x => hinge === 'left' ? x : w - x;

  function paint() {
    fold = curlFold({ w, h, grabY: state.g, x: state.x, y: state.y });
    const fx = norm(fold.fx), fy = fold.fy, nx = hinge === 'left' ? fold.nx : -fold.nx, ny = fold.ny;
    const theta = Math.atan2(ny, nx);
    const place = `translate(${fx.toFixed(2)}px,${fy.toFixed(2)}px) rotate(${theta.toFixed(5)}rad)`;
    const undo = `rotate(${(-theta).toFixed(5)}rad) translate(${(-fx).toFixed(2)}px,${(-fy).toFixed(2)}px)`;
    const along = fx * nx + fy * ny, turn = 1 - 2 * nx * nx, skew = 2 * nx * ny;
    const matrix = [-turn, skew, -skew, 1 - 2 * ny * ny, turn * w + 2 * along * nx, -skew * w + 2 * along * ny].map(n => n.toFixed(5)).join(',');
    frame.style.transform = place;
    underHold.style.transform = undo;
    if (frontHold) frontHold.style.transform = undo;
    flapHold.style.transform = `${undo} matrix(${matrix})`;
    const bend = clamp(fold.roll / 12, 0, 1);
    cast.style.transform = `${place} scaleX(${(fold.roll * 3.2 / 100).toFixed(4)})`;
    cast.style.opacity = bend.toFixed(3);
    gloss.style.transform = `translate(${(w - fx).toFixed(2)}px,${fy.toFixed(2)}px) rotate(${(Math.PI - theta).toFixed(5)}rad) scaleX(${(fold.roll * 2.6 / 100).toFixed(4)})`;
    gloss.style.opacity = bend.toFixed(3);
    drop.style.opacity = (clamp(fold.lift / 60, 0, 1) * clamp(fold.fx / 60, 0, 1)).toFixed(3);
    tint.style.opacity = clamp(fold.fx / (w * 0.6), 0, 1).toFixed(3);
  }

  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    onDone(mode === 'turn' || mode === 'auto');
    root.remove();
  }

  function tick(now) {
    raf = 0;
    if (done) return;
    const dt = clamp((now - last) / 1000, 0, 1 / 30);
    last = now;
    if (mode === 'auto') {
      const t = clamp((now - auto.start) / auto.duration, 0, 1);
      const e = auto.from + (1 - auto.from) * ease(t);
      const fade = 1 - ease(clamp(t * 2.5, 0, 1));
      const at = autoPath(e);
      state.x = at.x + auto.dx * fade;
      state.y = at.y + auto.dy * fade;
      paint();
      if (t >= 1) { finish(); return; }
    } else {
      const omega = mode === 'drag' ? 60 : mode === 'peek' ? 16 : mode === 'turn' ? 18 : 20;
      approach(state, 'x', target.x, dt, omega);
      approach(state, 'y', target.y, dt, omega);
      approach(state, 'g', target.g, dt, mode === 'drag' ? 28 : 18);
      paint();
      const away = Math.hypot(state.x - target.x, state.y - target.y), speed = Math.hypot(state.vx, state.vy);
      /* 弹簧的尾巴很长：离落点只剩几像素、几乎不动了就算到了，不让书页多等半秒才能点 */
      if ((mode === 'turn' || mode === 'back') && away < 4 && speed < 160) { finish(); return; }
      const still = away < 0.6 && Math.abs(state.g - target.g) < 0.6 && speed < 30;
      /* 悬停着不动、按住不动：停下这一帧一帧的循环，指针再动时接着走 */
      if (still) return;
    }
    raf = requestAnimationFrame(tick);
  }
  function run() {
    if (raf || done) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  /* 自动翻：页角沿一条抬起的弧线走到对面，折线从斜着慢慢立直 */
  function autoPath(e) {
    const corner = state.g > h / 2 ? 1 : -1;
    const rise = Math.min(h * 0.2, w * 0.32) * Math.abs(2 * state.g / h - 1);
    return { x: rest + (goal - rest) * e, y: state.g - corner * rise * Math.sin(Math.PI * e) };
  }
  const advanceNow = () => lay ? 1 - fold.advance : fold.advance;

  paint();
  return {
    get mode() { return mode; },
    /* 悬停预览：页角轻轻掀起一点 */
    peek(top) {
      if (done) return;
      mode = 'peek';
      target.g = top ? 0 : h;
      const size = clamp(w * 0.085, 26, 44);
      /* 掀起来翻走：页角折起一个小三角；从装订边盖回来：装订边露出窄窄一条（折线离装订边十来像素，留白里，不压正文） */
      const strip = clamp(w * 0.03, 10, 16);
      target.x = lay ? rest + strip * 2 : rest - size;
      target.y = target.g + (top ? 1 : -1) * (lay ? strip * 3 : size * 0.72);
      run();
    },
    /* 按住：x、y 是 slot 里的坐标 */
    grab(x, y, time) {
      if (done) return;
      const wasPeek = mode === 'peek' || mode === 'back';
      mode = 'drag';
      const nearCorner = wasPeek && Math.abs(y - target.g) < h * 0.22;
      if (!nearCorner) target.g = clamp(y, 0, h);
      if (!wasPeek) { state.g = target.g; state.y = target.g; }
      samples = [];
      this.move(x, y, time);
    },
    move(x, y, time) {
      if (done || mode !== 'drag') return;
      const px = norm(x);
      samples.push({ t: time, x: px, y });
      if (samples.length > 12) samples.shift();
      /* 掀起来翻走：抓住的那一点跟着指针；从装订边盖回来：折线跟着指针 */
      target.x = clamp(lay ? 2 * px - w : px, -w, w);
      target.y = lay ? 2 * y - target.g : y;
      run();
    },
    /* 松手：返回 'turn'（翻过去）或 'back'（弹回去），接着用弹簧走完 */
    release(time) {
      if (done || mode !== 'drag') return 'back';
      const recent = samples.filter(sample => time - sample.t <= 90);
      let vx = 0, vy = 0;
      /* 时间戳挤在一起（合并的事件、拿不到时间的输入）就当没有速度，只看位置，不把慢慢松手当成甩 */
      if (recent.length >= 2 && recent[recent.length - 1].t - recent[0].t >= 8) {
        const first = recent[0], end = recent[recent.length - 1], dt = end.t - first.t;
        vx = (end.x - first.x) / dt;
        vy = (end.y - first.y) / dt;
      }
      /* 按指针真正在的位置算（画出来的纸比指针慢一两帧） */
      const reached = curlFold({ w, h, grabY: target.g, x: target.x, y: target.y }).advance;
      const outcome = curlRelease({ advance: lay ? 1 - reached : reached, speed: vx * toward, span });
      released = { time, speed: vx * toward, advance: lay ? 1 - reached : reached, samples: samples.map(sample => sample.t), outcome };
      mode = outcome;
      const gain = lay ? 2 : 1;
      state.vx = clamp(vx * gain * 1000, -6000, 6000);
      state.vy = clamp(vy * gain * 1000, -6000, 6000);
      target.x = outcome === 'turn' ? goal : rest;
      target.y = state.g;
      target.g = state.g;
      run();
      return outcome;
    },
    /* 点击、键盘、滚轮：从现在的样子接着自动翻完 */
    auto({ fast = false } = {}) {
      if (done) return;
      const from = advanceNow();
      if (mode === 'idle') { state.g = target.g = h; state.y = h; }
      mode = 'auto';
      target.g = state.g;
      const at = autoPath(from);
      auto = { start: performance.now(), from, dx: state.x - at.x, dy: state.y - at.y, duration: (fast ? 300 : 540) * (0.45 + 0.55 * (1 - from)) };
      run();
    },
    /* 放下：弹回原样 */
    cancel() {
      if (done) return;
      mode = 'back';
      target.x = rest;
      target.y = state.g;
      target.g = state.g;
      run();
    },
    finish,
    /* 测试、诊断用：折线和抓住的点在 slot 里的位置 */
    state() {
      const real = x => norm(x);
      return {
        mode, lay, hinge, advance: advanceNow(), angle: fold.angle, roll: fold.roll, flat: fold.flat,
        /* 弹簧停了（悬停、按住不动时一帧一帧的循环已经歇了） */
        still: raf === 0,
        released,
        fold: { x: real(fold.fx), y: fold.fy }, grab: { x: real(w), y: fold.grabY }, point: { x: real(fold.x), y: fold.y },
      };
    },
  };
}
