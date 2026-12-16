// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Only unambiguous work marks. "logo" by itself is often the publisher.
// The caller supplies already indexed images. No filesystem or URL probing.
async function titleArt(images, nameOf, read) {
  const candidates = images.filter(item => /(?:^|\/)(?:(?:title|series|work)[-_]?logo|logo[-_]?title|タイトルロゴ)\.(?:png|webp|jpe?g)$/i.test(nameOf(item)));
  if (candidates.length !== 1) return null;
  const limit = 2 * 1024 * 1024;
  try {
    const bytes = await read(candidates[0], limit);
    return bytes && bytes.length <= limit ? bytes : null;
  } catch { return null; }
}
module.exports = { titleArt };
