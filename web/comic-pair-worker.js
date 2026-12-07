// SPDX-License-Identifier: GPL-3.0-or-later
// 两本漫画的逐页对齐放在后台线程算，翻页不卡。
import { alignPages, refinePlacement } from './comic-pair-match.js';

self.onmessage = ({ data: { primary, other } }) => {
  try {
    const map = alignPages(primary, other).map((entry, index) => {
      const part = entry?.parts[0];
      return part ? refinePlacement(primary[index], other[part.page - 1], entry) : entry;
    });
    self.postMessage({ map });
  } catch (error) {
    self.postMessage({ error: String(error?.message || error) });
  }
};
