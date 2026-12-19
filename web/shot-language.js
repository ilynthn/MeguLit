// SPDX-License-Identifier: GPL-3.0-or-later
/* 预览图按界面语言取（2026-12-19 店主）：中文界面先给中文版的截图，英文界面先给英文版的，其他界面语言也先给英文版的；
   没有对应语言的，照原来的顺序。截图带它所属发行版的语言（services/home-feed.cjs work() 从 VNDB 的 screenshots.release.languages 取），
   首页主角牌、类型横幅等所有用作品截图做预览图的地方都经过这里（home-cards.js cleanFirst），不各自挑。 */
const WANT = { zh:['zh-Hans','zh-Hant','zh'], en:['en'] };
const wanted = locale => WANT[locale] || WANT.en;

/* 0: from a release only in the UI language; 1: a release that has it among others (a 日英 release may show either); 2: none */
export function shotRank(shot, locale) {
  const langs = Array.isArray(shot?.langs) ? shot.langs : [], want = wanted(locale), hit = langs.filter(l => want.includes(l)).length;
  return !hit ? 2 : hit === langs.length ? 0 : 1;
}
/* the shots in the order a page shows them: the UI language's first, each group in its own order */
export function shotsFor(shots, locale) {
  const list = Array.isArray(shots) ? shots : [];
  return list.map((s, i) => [s, i]).sort((a, b) => shotRank(a[0], locale) - shotRank(b[0], locale) || a[1] - b[1]).map(([s]) => s);
}
