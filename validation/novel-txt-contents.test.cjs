// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The table of contents at the start of a TXT is a list of chapter titles. Each of them became an empty chapter, so
   the book opened on a blank page and every chapter was listed twice. */
const assert = require('node:assert/strict');
const test = require('node:test');
const { splitChapters } = require('../services/novel/parse-txt.cjs');

const TITLES = ['第一章　出会い', '第二章　別れ', '第三章　再会'];
const BODY = '春の日だった。';
const body = titles => titles.map(title => title + '\n\n' + BODY + '\n').join('\n');
const list = text => splitChapters(text).map(({ title, text }) => [title, text]);
const whole = titles => titles.map(title => [title, BODY]);

test('the titles of a table of contents are not chapters', () => {
  const front = '魔法の本\n作者：桜\n\n目次\n';
  assert.deepEqual(list(front + TITLES.join('\n') + '\n\n' + body(TITLES)), whole(TITLES));
  for (const entry of [t => t.replace('　', ' '), t => t + '……12', t => t + '...........３', t => t + '・・・・4', t => t + '．．．．4', t => t + '‥‥', t => '　　' + t])
    assert.deepEqual(list(front + TITLES.map(entry).join('\n') + '\n\n' + body(TITLES)), whole(TITLES), entry(TITLES[0]));
});

test('a title without text stays when it is no table of contents', () => {
  // a part, and a chapter that was left out
  assert.deepEqual(list('第一部\n\n' + body(['第一章']) + '\n第二章\n\n' + body(['第三章'])),
    [['第一部', ''], ['第一章', BODY], ['第二章', ''], ['第三章', BODY]]);
  // the parts are in the table of contents as well
  assert.deepEqual(list('第一部\n第一章\n第二部\n第二章\n\n第一部\n\n' + body(['第一章']) + '\n第二部\n\n' + body(['第二章'])),
    [['第一部', ''], ['第一章', BODY], ['第二部', ''], ['第二章', BODY]]);
  assert.deepEqual(list('Chapter 1\n\nChapter 2\n\n' + BODY), [['Chapter 1', ''], ['Chapter 2', BODY]]);
  // only a table of contents
  assert.deepEqual(list(TITLES.join('\n') + '\n'), [['', TITLES.join('\n') + '\n']]);
});

test('a chapter counted again in every part stays, with a table of contents or without', () => {
  const part = title => title + '\n第一章\n' + body(['第一節', '第二節']) + '\n';
  const book = part('第一部') + part('第二部');
  const chapters = ['第一部', '第二部'].flatMap(title => [[title, ''], ['第一章', ''], ['第一節', BODY], ['第二節', BODY]]);
  assert.deepEqual(list(book), chapters);
  assert.deepEqual(list('目次\n' + chapters.map(([title]) => title).join('\n') + '\n\n' + book), chapters);
  // the volume is only named after the table of contents
  assert.deepEqual(list(TITLES.join('\n') + '\n\n第一部\n\n' + body(TITLES)), [['第一部', ''], ...whole(TITLES)]);
  // each volume with its own table of contents
  const volume = TITLES.join('\n') + '\n\n' + body(TITLES) + '\n';
  assert.deepEqual(list(volume + volume), [...whole(TITLES), ...whole(TITLES)]);
});

test('chapters with the same title and their own text all stay', () => {
  const twice = '第一部\n\n' + body(['第一章']) + '\n第二部\n\n' + body(['第一章']);
  assert.deepEqual(list(twice), [['第一部', ''], ['第一章', BODY], ['第二部', ''], ['第一章', BODY]]);
});
