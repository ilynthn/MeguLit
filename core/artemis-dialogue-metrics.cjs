// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pfsList, pfsRead, decode} = require('../services/original-engines/scenes.cjs');
const {archives} = require('./artemis-language.cjs')._internal;

// The IET ADV library initialises the main message layer separately from names, menus and backlog.
// Only literal values and the named size constant in that font tag describe the normal dialogue.
function parse(ini, settings, message) {
  const windows = ini.split(/^\s*\[WINDOWS\]\s*$/im)[1]?.split(/^\s*\[/m)[0] || '';
  const width = Number(/^\s*WIDTH\s*=\s*(\d+)\s*(?:;[^\n]*)?$/im.exec(windows)?.[1]);
  const lua = text => text.replace(/--\[(=*)\[[\s\S]*?\]\1\]/g, '').replace(/--[^\n]*/g, '');
  const init = /\bfunction\s+AD_AdvMainWinFontInit\s*\([^)]*\)([\s\S]*?)^\s*end\b/m.exec(lua(message))?.[1];
  const tag = /\btag\s*\{\s*["']font["']\s*,([^{}]*)\}/.exec(init || '')?.[1] || '';
  const field = key => new RegExp('(?:^|,)\\s*' + key + '\\s*=\\s*(\\w+)\\s*(?=,|$)').exec(tag)?.[1];
  const sizeField = field('size');
  const size = Number(/^[A-Z_]\w*$/.test(sizeField || '')
    ? new RegExp('^\\s*' + sizeField + '\\s*=\\s*(\\d+)\\s*$', 'm').exec(lua(settings))?.[1] : sizeField);
  const step = size + Number(field('spacetop')) + Number(field('spacebottom'));
  return width > 0 && size > 0 && step >= size && step <= width ? {width, size, step} : null;
}

module.exports = function dialogueMetrics(dir) {
  const limit = 512 * 1024;
  const names = ['system.ini', 'system/setting.lua', 'system/adv_talk_msg.lua'];
  const files = new Map();
  try {
    for (const name of names) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      if (fs.statSync(file).size > limit) return null;
      files.set(name, decode(fs.readFileSync(file)));
    }
    for (const bundle of archives(dir).flatMap(group => group.files).reverse()) {
      if (files.size === names.length) break;
      const file = path.join(dir, bundle), index = pfsList(file);
      if (!index) return null;
      for (const entry of index.files) {
        const name = entry.name.replaceAll('\\', '/').toLowerCase();
        if (!names.includes(name) || files.has(name)) continue;
        if (entry.size > limit) return null;
        files.set(name, decode(pfsRead(file, entry, index.key)));
      }
    }
    return parse(...names.map(name => files.get(name) || ''));
  } catch { return null; }
};
