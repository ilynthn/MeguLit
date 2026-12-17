// SPDX-License-Identifier: GPL-3.0-or-later
/* 库主题「原创」：MeguLit 最早的游戏库，搜索胶囊加多轨道、无限墙、简单网格三种显示方式（胶囊里的 LED 开关切换），书在书架页。
   画面在 app.js 和 library-series.js、library-switch-motion.js；三种显示方式存在 megulit-library-view / megulit-library-wall，换主题不动它们。 */
import { resolveOldView } from './library-manage-model.js';

/* 缩略图：顶上搜索胶囊，下面一面错落的竖封面墙 */
const wall = [0, 1, 2].map(row => Array.from({ length: 7 }, (_, col) => {
  const x = 6 + col * 18 + (row % 2 ? 9 : 0), y = 22 + row * 19;
  return x + 14 > 132 ? '' : `<rect class="lt-cover${(row + col) % 4 === 1 ? ' lt-strong' : ''}" x="${x}" y="${y}" width="14" height="17" rx="2"/>`;
}).join('')).join('');
const thumbnail = `<svg class="lib-theme-thumb" viewBox="0 0 136 80" aria-hidden="true">
<rect class="lt-bg" width="136" height="80" rx="6"/>
<rect class="lt-panel" x="34" y="6" width="68" height="10" rx="5"/><rect class="lt-accent" x="40" y="10" width="20" height="2" rx="1"/>
<circle class="lt-line" cx="94" cy="11" r="1.5"/><circle class="lt-line" cx="89" cy="11" r="1.5"/><circle class="lt-accent" cx="84" cy="11" r="1.5"/>
${wall}
</svg>`;

export default {
  id: 'original',
  /* 主题之前叫「旧版游戏库」，megulit-library-edition 里存的是 old */
  aliases: ['old'],
  names: { zh: '原创', en: 'Original', ja: 'オリジナル' },
  blurbs: {
    zh: '游戏和书架分开，保留原来的多轨道、无限墙和简单网格',
    en: 'Games kept apart from the shelf, with the tracks, infinite wall and grid you had before.',
    ja: 'ゲームと本棚を分け、マルチトラック・無限ウォール・一覧をそのまま使います'
  },
  merged: false,
  view: resolveOldView,
  thumbnail
};
