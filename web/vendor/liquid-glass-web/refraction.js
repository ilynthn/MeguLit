// SPDX-License-Identifier: MIT
// Adapted from xiaofangstudio/liquid-glass-web showcase.html at
// 3094add905e60ee5aeb45e806751beb94425dd73, based on Shu Ding's liquid-glass.
// See LICENSE for the attribution and license.

function smoothStep(a, b, t) {
  t = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function roundedRectSDF(x, y, w, h, r) {
  var qx = Math.abs(x) - w + r, qy = Math.abs(y) - h + r;
  return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - r;
}

export function makeRefractionMap(width, height, radius, edge) {
  const canvas = document.createElement('canvas');
  const density = Math.min(1, 240 / Math.max(width, height));
  const W = canvas.width = Math.max(1, Math.round(width * density));
  const H = canvas.height = Math.max(1, Math.round(height * density));
  const context = canvas.getContext('2d');
  const data = context.createImageData(W, H);
  const raw = new Float32Array(W * H * 2);
  let maxScale = 0;
  const corner = Math.min(.28, radius / Math.min(width, height));

  // Use the showcase's inset SDF and two smoothStep curves for the lens.
  for (let i = 0; i < raw.length; i += 2) {
    const ix = ((i / 2) % W + .5) / W - .5;
    const iy = (Math.floor(i / 2 / W) + .5) / H - .5;
    const d = roundedRectSDF(ix, iy, .3, .2, corner);
    const disp = smoothStep(.8, 0, d - .15 / edge);
    const s = smoothStep(0, 1, disp);
    const dx = ix * (s - 1) * width;
    const dy = iy * (s - 1) * height;
    maxScale = Math.max(maxScale, Math.abs(dx), Math.abs(dy));
    raw[i] = dx;
    raw[i + 1] = dy;
  }

  // SVG multiplies the centred channels [-.5, .5] by scale.
  const scale = 2 * maxScale;
  for (let i = 0; i < raw.length; i += 2) {
    data.data[i * 2] = (.5 + (scale ? raw[i] / scale : 0)) * 255;
    data.data[i * 2 + 1] = (.5 + (scale ? raw[i + 1] / scale : 0)) * 255;
    data.data[i * 2 + 3] = 255;
  }
  context.putImageData(data, 0, 0);
  return { image: canvas.toDataURL(), scale: Math.min(scale, 46) };
}
