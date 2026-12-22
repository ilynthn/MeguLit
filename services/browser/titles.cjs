// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* MeguLit 窗口（services/browser/session.cjs 的 app 窗口，没有地址栏和标签栏）只露一个标题，标题说明它为什么出现。书架来源和
   游戏库的清单入口都从这里取，三种语言在一处。 */
const words = {
  verify:{ zh:host => `需要在 ${host} 完成验证 · MeguLit`, en:host => `Verify on ${host} · MeguLit`, ja:host => `${host} で認証してください · MeguLit` },
  download:{ zh:(name, code) => `在 MeguLit 中下载：${name}${code ? `（提取码 ${code}）` : ''}`,
    en:(name, code) => `Download in MeguLit: ${name}${code ? ` (code ${code})` : ''}`, ja:(name, code) => `MeguLit でダウンロード：${name}${code ? `（パスワード ${code}）` : ''}` },
  site:{ zh:host => `${host} · MeguLit`, en:host => `${host} · MeguLit`, ja:host => `${host} · MeguLit` }
};

function windowTitle(kind, locale, ...values) {
  return (words[kind][locale] || words[kind].zh)(...values);
}

/* the language a window title is written in: the one the page asked for, else MeguLit's interface language */
function interfaceLocale(root, asked) {
  if (['zh', 'en', 'ja'].includes(asked)) return asked;
  try { return require('../store.cjs').publicPreferences(root).language; } catch { return 'zh'; }
}

module.exports = { windowTitle, interfaceLocale };
