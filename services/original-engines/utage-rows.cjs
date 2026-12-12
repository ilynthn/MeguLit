// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {add,addGroup} = require('./semantic-rows.cjs');
const {utageMarkup} = require('../../core/utage-text.cjs');

function characterColors(chapters) {
  const colors = new Map();
  for (const grid of chapters.flat()) {
    const cols = grid.rows[0]?.map(s=>s.toLowerCase()) || [];
    const name = cols.indexOf('name'), rgb = ['r','g','b'].map(key=>cols.indexOf(key));
    if (!grid.name.endsWith('CharaSetting{}') || name < 0 || rgb.includes(-1)) continue;
    for (const cells of grid.rows.slice(1)) {
      const values = rgb.map(i=>cells[i]);
      if (values.every(v=>/^\d{1,3}$/.test(v) && +v <= 255))
        colors.set(cells[name], '#' + values.map(v=>(+v).toString(16).padStart(2,'0')).join(''));
    }
  }
  return colors;
}

function interpret(name, sheet, cols, speakerOf, colors, translation) {
  const scene = {name, records:[], choices:[]};
  const header = sheet.rows[cols.hi].map(s=>s.toLowerCase());
  let pending = [], after = -1;
  for (let i=cols.hi+1; i<sheet.rows.length; i++) {
    const cells = sheet.rows[i], get = key => cells[header.indexOf(key)] || '';
    const pos = sheet.positions?.[i] ?? i, cmd = get('command').trim();
    const raw = utageMarkup(cells[cols.srcCol]), actor = get('arg1');
    if (!cells.some(Boolean)) continue;
    if (sheet.comments?.[i] || cmd.startsWith('//') || (cmd && raw.startsWith('//'))) {
      add(scene,pos,'comment',raw || cmd || cells.find(Boolean)); continue;
    }
    const localized = translation(cells[cols.zhCol]);
    const langs = localized ? {langs:{'zh-Hans':localized}} : {};
    if (cmd === 'Selection') {
      pending.push(add(scene,pos,'choice',raw,{target:actor,...langs})); continue;
    }
    addGroup(scene,after,pending); pending = [];
    if (cmd === 'LimeSelect') {
      const options = [];
      for (let n=1; get('arg'+n) && get('arg'+(n+1)); n+=2)
        options.push(add(scene,pos+'.'+n,'choice',utageMarkup(get('arg'+n)),{target:get('arg'+(n+1))}));
      addGroup(scene,after,options); continue;
    }
    if ((!cmd || cmd === 'Lime') && raw.trim()) {
      const speaker = speakerOf(actor);
      if (speaker) add(scene,pos+'.name','speaker-name',speaker);
      const color = colors.get(actor) || colors.get(actor?'charDefault':'default');
      const line = add(scene,pos,speaker?'dialogue':'narration',raw,{
        ...(speaker && {speaker}), ...(actor && {speakerId:actor}), ...(color && {color}), ...(get('voice') && {voice:get('voice')}),
        ...(get('pagectrl') && {pageControl:get('pagectrl')}),
        ...langs
      });
      // The message window can flush its TMP body and name setters together.
      // Match this speaker to this line even when their name is also a choice.
      if (speaker && line.text) line.aliases = [line.text + '\n' + speaker];
      after = line.index;
    } else {
      const ui = ['NameChange','ShowMenuButton','HideMenuButton','SubMenu','StorySelectOpen','CharacterSelectOpen'].includes(cmd);
      add(scene,pos,ui?'ui':'system',raw || cmd,{command:cmd});
    }
  }
  addGroup(scene,after,pending);
  return scene;
}
module.exports = {characterColors, interpret};
