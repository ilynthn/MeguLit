// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const key = text => String(text || '').normalize('NFC').replace(/\s+/gu,'');
const labels = option => [option.text,...Object.values(option.langs || {})];
const isBody = row => row?.kind === 'dialogue' || row?.kind === 'narration';
const accepts = (row, choice, selectedBody) => row
  ? isBody(row) || (choice && row.kind === 'choice')
  : selectedBody;

class ScriptLineSync {
  constructor(scripts) {
    this.byText = new Map();
    this.comments = new Map();
    this.groups = [];
    this.position = -1;
    let start = 0;
    for (const scene of scripts) {
      const rows = scene.records || scene.lines;
      for (const row of rows) {
        const forms = [row.text, ...Object.values(row.langs || {}), ...(row.aliases || [])];
        for (const text of new Set(forms.map(key).filter(Boolean))) {
          if (row.kind === 'comment') {
            this.comments.set(text,{row,position:start+row.index});
            continue;
          }
          if (!this.byText.has(text)) this.byText.set(text, []);
          this.byText.get(text).push({row, position:start+row.index});
        }
      }
      for (const group of scene.choices || []) this.groups.push({...group, after:start+group.after});
      start += rows.length;
    }
  }
  find(text) {
    const normalized = key(text);
    const candidates = this.byText.get(normalized);
    if (!candidates) return this.comments.get(normalized) || null;
    return candidates.find(c => c.position >= this.position) || candidates[0];
  }
  observe(text) {
    const hit = this.find(text);
    if (isBody(hit?.row)) this.position = hit.position;
    return hit?.row;
  }
  displayOptions(group,observed) {
    const keys=observed.map(key);
    const lang=group.options.flatMap(o=>Object.keys(o.langs||{})).find(lang=>
      keys.every(k=>group.options.some(o=>key(o.langs?.[lang]||o.text)===k)));
    return group.options.map(o=>o.langs?.[lang]||o.text);
  }
  choiceGroup(options) {
    const keys = options.map(key);
    const matches = this.groups.filter(g=>keys.some(Boolean) && keys.every(k=>g.options.some(o=>labels(o).some(text=>key(text)===k))));
    return matches.find(g=>g.after===this.position) || (matches.length===1 ? matches[0] : null);
  }
}
module.exports = {ScriptLineSync,isBody,accepts};
