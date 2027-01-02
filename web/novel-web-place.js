// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文读到哪：按作品号记在本机，{ chapter, ord, offset, text, nth }，text 是那一块的原文。
   阅读页（novel-web.js）写和读，库的大卡（library-book-view.js）只读 */
const PLACE_KEY = 'megulit-novel-web-place';
export function webPlaces() {
  try { return JSON.parse(localStorage.getItem(PLACE_KEY) || '{}') || {}; } catch { return {}; }
}
export const saveWebPlaces = all => localStorage.setItem(PLACE_KEY, JSON.stringify(all));
