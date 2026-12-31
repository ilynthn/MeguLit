// SPDX-License-Identifier: GPL-3.0-or-later
/* 库主题「标准」：游戏和书在同一个库里，左栏列表，右栏最近货架和封面网格，点开是作品详情。
   画面在 library-manage.js（样式 library-manage.css），这里只是它在主题注册表里的那一条。 */

import { novelView, comicView } from './library-book-view.js';
import { videoView } from './video-page.js';

/* 缩略图照这个主题的真实布局画：左栏列表（选中的一行是金色），右上「最近」第一张横向大卡，下面封面网格。颜色由 library-themes.css 的 .lt-* 给 */
const thumbnail = `<svg class="lib-theme-thumb" viewBox="0 0 136 80" aria-hidden="true">
<rect class="lt-bg" width="136" height="80" rx="6"/>
<rect class="lt-panel" width="36" height="80" rx="6"/><rect class="lt-panel" x="30" width="6" height="80"/>
<rect class="lt-line" x="6" y="8" width="24" height="4" rx="2"/>
<rect class="lt-accent" x="6" y="18" width="20" height="2" rx="1"/>
<rect class="lt-line" x="6" y="24" width="22" height="2" rx="1"/><rect class="lt-line" x="6" y="30" width="18" height="2" rx="1"/>
<rect class="lt-line" x="6" y="36" width="23" height="2" rx="1"/><rect class="lt-line" x="6" y="42" width="16" height="2" rx="1"/>
<rect class="lt-line" x="6" y="48" width="21" height="2" rx="1"/><rect class="lt-line" x="6" y="54" width="19" height="2" rx="1"/>
<rect class="lt-cover lt-strong" x="42" y="8" width="44" height="24" rx="2"/>
<rect class="lt-cover" x="90" y="8" width="17" height="24" rx="2"/><rect class="lt-cover" x="111" y="8" width="17" height="24" rx="2"/>
<g class="lt-cover"><rect x="42" y="40" width="14" height="18" rx="2"/><rect x="60" y="40" width="14" height="18" rx="2"/><rect x="78" y="40" width="14" height="18" rx="2"/>
<rect x="96" y="40" width="14" height="18" rx="2"/><rect x="114" y="40" width="14" height="18" rx="2"/>
<rect x="42" y="62" width="14" height="18" rx="2"/><rect x="60" y="62" width="14" height="18" rx="2"/><rect x="78" y="62" width="14" height="18" rx="2"/>
<rect x="96" y="62" width="14" height="18" rx="2"/><rect x="114" y="62" width="14" height="18" rx="2"/></g>
</svg>`;

export default {
  id: 'standard',
  /* 主题之前叫「新版库」，megulit-library-edition 里存的是 new */
  aliases: ['new'],
  names: { zh: '标准', en: 'Standard', ja: 'スタンダード' },
  blurbs: {
    zh: '游戏、小说和漫画放在一起，左栏切换作品，右边看封面和详情',
    en: 'Games, novels and manga together: pick from the list on the left, covers and details on the right.',
    ja: 'ゲーム・小説・漫画をまとめて表示。左のリストで選び、右で表紙と詳細を見ます'
  },
  /* 游戏和书合成一个库（顶栏的书架入口收起来） */
  merged: true,
  view: () => 'manage',
  /* 只筛出小说或只筛出漫画时右栏换成按类型的视图（小说「翻开的书」、漫画「系列大格」、影视「接着看和片单」） */
  kindViews: { novel: novelView, comic: comicView, video: videoView },
  thumbnail
};
