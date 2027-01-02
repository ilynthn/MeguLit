// SPDX-License-Identifier: GPL-3.0-or-later
/* 作品下面那行小字（类型、年份、集数、进度…）：一项一项分开摆，靠间距隔开，不用逗号、点号、竖线串起来（2027-01-02 店主）。
   首页在用，影视页和社区也用这一份；间距在 meta-line.css。
   metaLine([项, 项, …], esc) 返回 HTML。空项和 0（不知道年份）自动去掉，一项都没有时返回 ''。一项是文字（这里转义），或 { html }（调用的一方已经转义好，比如「已适配」）。
   字号、颜色、一行放不下时省略还是换行，都跟着外面的元素。项和项之间留着一个空格，读屏和复制时不会粘在一起。 */
export function metaLine(parts, esc) {
  const items = parts.map(one => one?.html ?? (one ? esc(String(one)) : '')).filter(Boolean);
  return items.length ? `<span class="meta-line">${items.map(one => `<span>${one}</span>`).join(' ')}</span>` : '';
}
