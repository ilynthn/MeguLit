// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/*
 * Modified for MeguLit: JavaScript port of the Vecalign 2.0.0 cost and DP
 * routines. Use exact DP within short windows and deterministic normalization.
 * See LICENSE in this directory for the upstream license.
 *
 * Copyright 2019 Brian Thompson
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// A group of two or three sentences needs its own embedding. Averaging the
// individual embeddings would let a single strong sentence hide a deletion.
function overlaps(units) {
  return units.map((unit, end) => {
    const texts = [unit.text];
    for (let n = 1; n <= 2 && end >= n; n++) {
      const prev = units[end - n];
      if (unit.paragraph !== prev.paragraph || prev.silent || unit.silent) break;
      texts.push(prev.text + ' ' + texts.at(-1));
    }
    return texts;
  });
}

function dot(a, b) {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] * b[i];
  return total;
}

// The mean dot product against the other side equals a single dot product
// against its centroid. Use the chapter's candidates, since a window may
// contain just one pair. Input embeddings have unit L2 norm.
function centroid(rows) {
  const vectors = rows.flat();
  const center = new Float64Array(vectors[0].length);
  for (const vector of vectors) {
    if (vector.length !== center.length) throw Error('Embedding dimension mismatch');
    for (let i = 0; i < center.length; i++) center[i] += vector[i] / vectors.length;
  }
  return center;
}

function normalize(rows, center) {
  return rows.map(group => group.map(vector => ({
    // In a one-pair interval, an unclipped norm makes every non-identical
    // pair cost exactly one, even for a near-perfect translation.
    vector, norm: Math.max(.5, 1 - dot(vector, center))
  })));
}

function distance(a, b) {
  return 2 * Math.max(0, 1 - dot(a.vector, b.vector)) / (1e-6 + a.norm + b.norm);
}

// Each output range is half-open. A skip consumes exactly one sentence on
// one side. The local reader displays many-to-one links on the last source
// sentence, so don't emit opaque many-to-many blocks.
function solve(ja, zh, gap) {
  const width = zh.length + 1;
  const costs = new Float64Array((ja.length + 1) * width).fill(Infinity);
  const trace = new Int32Array(costs.length);
  costs[0] = 0;
  for (let i = 0; i <= ja.length; i++) {
    for (let j = 0; j <= zh.length; j++) {
      const cell = i * width + j;
      function step(x, y, cost) {
        const prev = cell - x * width - y;
        if (costs[prev] + cost < costs[cell]) {
          costs[cell] = costs[prev] + cost;
          trace[cell] = prev;
        }
      }
      if (i) step(1, 0, gap);
      if (j) step(0, 1, gap);
      if (!i || !j) continue;
      for (const [a, source] of ja[i - 1].entries()) {
        for (const [b, target] of zh[j - 1].entries()) {
          if (a && b) continue;
          step(a + 1, b + 1, distance(source, target) * (a + 1) * (b + 1));
        }
      }
    }
  }
  const matches = [];
  for (let cell = costs.length - 1; cell; cell = trace[cell]) {
    const prev = trace[cell];
    const start = Math.floor(prev / width), end = Math.floor(cell / width);
    if (start !== end && prev % width !== cell % width)
      matches.push([start, end, prev % width, cell % width]);
  }
  return matches.reverse();
}

function alignWindows(windows, embedding, gap) {
  const lookup = units => overlaps(units).map(row => row.map(text => embedding(text)));
  const inputs = windows.map(({ ja, zh }) => ({ ja: lookup(ja), zh: lookup(zh) }));
  if (!inputs.length) return [];
  const left = centroid(inputs.flatMap(({ ja }) => ja));
  const right = centroid(inputs.flatMap(({ zh }) => zh));
  if (left.length !== right.length || !Number.isFinite(gap) || gap <= 0) throw Error('Invalid alignment inputs');
  return inputs.map(({ ja, zh }) => solve(normalize(ja, right), normalize(zh, left), gap));
}

// Each trusted range is a boundary, including swaps and the reader's
// sentence splits. Never infer a match across a trusted range. Ignore
// one-sided gaps and long intervals without enough reliable context.
function uncertainWindows(ja, zh, trusted) {
  const windows = [];
  let i = 0, j = 0;
  for (const [start, end, from, to] of [...trusted, [ja.length, ja.length, zh.length, zh.length]]) {
    if (start < i || from < j) throw Error('Crossing alignment boundaries');
    if (start > i && from > j && Math.max(start - i, from - j) <= 32) {
      windows.push({ i, j, ja: ja.slice(i, start), zh: zh.slice(j, from) });
    }
    i = end;
    j = to;
  }
  return windows;
}

module.exports = { alignWindows, overlaps, uncertainWindows };
