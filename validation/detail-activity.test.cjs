// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「动态」 on a work's page (2026-12-15): the day-by-day record services/detail-activity.cjs reads from what is already kept,
   我的评价 and 笔记 kept by services/library-marks.cjs, and in a real browser the tab web/detail-activity.js draws. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { launch } = require('../services/cardinal/cdp.cjs');
const web = path.join(__dirname, '../web');

function library(t) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'detail-activity-'));
  const db = require('../services/store.cjs').openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, db };
}
/* a local wall-clock moment, as unix seconds: days are the user's days */
const at = (month, day, hour, minute = 0) => Math.floor(new Date(2026, month - 1, day, hour, minute).getTime() / 1000);

test('game: reading, new words and saved sentences land on their own days, newest first, with the release day apart', t => {
  const { root, db } = library(t), { activity } = require('../services/detail-activity.cjs');
  db.prepare("INSERT INTO games(id,title,executable,original) VALUES('g1','Sample','',?)").run(JSON.stringify({ media: { release_date: '2020-06-18' } }));
  const session = db.prepare('INSERT INTO reading_sessions(game_id,started_at,active_seconds,characters,sentences) VALUES(?,?,?,?,?)');
  session.run('g1', at(11, 9, 5, 35), 300, 1000, 40);
  session.run('g1', at(11, 9, 5, 50), 373, 1129, 39);
  session.run('g1', at(11, 13, 15, 52), 1494, 13148, 1378);
  const word = db.prepare("INSERT INTO vocabulary(id,spelling,reading,definitions,created_at,original) VALUES(?,?,?,?,?,'{}')");
  const example = db.prepare("INSERT INTO examples(word_id,game_id,text,translation,created_at,original) VALUES(?,?,?,?,?,'{}')");
  ['友達', '誰', '呼び鈴', '理不尽', '少女'].forEach((spelling, i) => word.run(i + 1, spelling, '', JSON.stringify(['m' + i]), at(11, 9, 5)));
  example.run(1, 'g1', '「ふぅん、あいつ友達なんかいたんだ」', '“哼嗯，那家伙居然还有朋友啊。”', at(11, 9, 5, 45));
  example.run(2, 'g1', '誰だ', '', at(11, 9, 5, 46));
  example.run(3, 'g1', '呼び鈴が鳴った', '', at(11, 9, 5, 47));
  example.run(4, 'g1', '理不尽だ', '', at(11, 9, 5, 48));
  example.run(1, 'g1', 'また友達', '', at(11, 14, 4, 0)); /* met again later: still counted on the day it was first met */
  example.run(5, 'g1', '少女', '', at(11, 14, 4, 29));
  example.run(5, 'other', '少女', '', at(11, 1, 4, 29)); /* another game's line is not this game's */
  db.prepare("INSERT INTO saved_sentences(game_id,text,translation,created_at,original) VALUES('g1','保存した文','保存的句子',?,'{}')").run(at(11, 14, 4, 30));

  const value = activity(db, root, { kind: 'game', id: 'g1' });
  assert.equal(value.released, '2020-06-18');
  assert.equal(value.more, false);
  assert.deepEqual(value.days.map(d => d.day), ['2026-11-14', '2026-11-13', '2026-11-09'], 'newest day first, one entry per local day');
  const [d14, d13, d09] = value.days;
  assert.deepEqual(d14.events.map(e => e.type), ['sentences', 'words']);
  assert.equal(d14.events[1].count, 1, 'a word counts on the day it was first met in this game');
  assert.deepEqual(d14.events[0].items, [{ id: d14.events[0].items[0].id, text: '保存した文', translation: '保存的句子' }]);
  assert.deepEqual(d13.events.map(e => [e.type, e.count, e.seconds, e.characters, e.lines]), [['read', 1, 1494, 13148, 1378]]);
  const read09 = d09.events.find(e => e.type === 'read'), words09 = d09.events.find(e => e.type === 'words');
  assert.deepEqual([read09.count, read09.seconds, read09.characters, read09.lines], [2, 673, 2129, 79], 'a day\'s sessions add up');
  assert.equal(words09.count, 4);
  assert.deepEqual(words09.words.map(w => w.spelling), ['友達', '誰', '呼び鈴', '理不尽']);
  assert.deepEqual(words09.line, { text: '「ふぅん、あいつ友達なんかいたんだ」', translation: '“哼嗯，那家伙居然还有朋友啊。”' }, 'the line the first word was met in');
  assert.ok(d09.events.some(e => e.type === 'first' && e.at === at(11, 9, 5, 35)), 'the first session marks the first launch');
  assert.throws(() => activity(db, root, { kind: 'game', id: 'missing' }), /GAME_NOT_FOUND/);
  assert.throws(() => activity(db, root, { kind: 'film', id: 'g1' }), /INVALID_WORK/);
});

test('book: where the reader stands, saved lines and the shelf day; the publication day from its Bangumi record', t => {
  const { root, db } = library(t), { activity } = require('../services/detail-activity.cjs'), novels = require('../services/novel/library.cjs');
  const id = 'novel-0123456789abcdef';
  db.prepare("INSERT INTO novels(id,source,title,chapter_count,added_at,original) VALUES(?,?,?,?,?,'{}')").run(id, 'syosetu', 'Book', 286, at(12, 6, 18, 10));
  db.prepare('INSERT INTO novel_progress(novel_id,chapter_idx,percent,updated_at) VALUES(?,?,?,?)').run(id, 12, 0.3, at(12, 14, 19, 14));
  db.prepare('INSERT INTO novel_reading_sessions(id,novel_id,title,format,started_at,ended_at,active_seconds,characters,chapter_idx) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('s1', id, 'Book', 'txt', at(12, 14, 18, 0), at(12, 14, 18, 30), 1500, 9000, 10);
  db.prepare("INSERT INTO novel_excerpts(novel_id,chapter_idx,text,chapter_title,created_at) VALUES(?,?,?,?,?)").run(id, 3, '一文', '第四話', at(12, 7, 9, 0));
  novels.setOnlineInfo(db, root, id, { subjectId: 7, title: 'Book', date: '2014-01-23' });

  const value = activity(db, root, { kind: 'book', id });
  assert.equal(value.released, '2014-01-23');
  assert.equal(value.chapters, 286);
  assert.deepEqual(value.days.map(d => d.day), ['2026-12-14', '2026-12-07', '2026-12-06']);
  const read = value.days[0].events[0];
  assert.deepEqual([read.type, read.count, read.seconds, read.chapter], ['read', 1, 1500, 12], 'the furthest chapter of the day, the saved place included');
  assert.deepEqual(value.days[1].events[0].items[0].chapter, '第四話');
  assert.deepEqual(value.days[2].events.map(e => [e.type, e.chapters, e.source]), [['first', 286, 'syosetu']]);
  assert.throws(() => activity(db, root, { kind: 'book', id: 'novel-ffffffffffffffff' }), /NOVEL_NOT_FOUND/);
});

test('我的评价 and 笔记 stay with their own work on this PC', t => {
  const { db } = library(t), marks = require('../services/library-marks.cjs');
  assert.deepEqual(marks.marks(db, { kind: 'game', id: 'g1' }), { favorite: false, at: 0, review: null, notes: [] });
  assert.equal(marks.setReview(db, { kind: 'game', id: 'g1', text: '  良かった\r\n二行目  ' }).review.text, '良かった\n二行目');
  assert.equal(marks.setReview(db, { kind: 'game', id: 'g1', text: '改めて' }).review.text, '改めて', 'one review per work, replaced');
  assert.equal(marks.marks(db, { kind: 'book', id: 'g1' }).review, null, 'a book with the same id is another work');
  marks.addNote(db, { kind: 'game', id: 'g1', text: '第一条' });
  const two = marks.addNote(db, { kind: 'game', id: 'g1', text: '第二条' }).notes;
  assert.deepEqual(two.map(n => n.text).sort(), ['第一条', '第二条']);
  assert.deepEqual(marks.deleteNote(db, { kind: 'book', id: 'g1', note: two[0].id }).notes, [], 'another work cannot take a note away');
  assert.equal(marks.marks(db, { kind: 'game', id: 'g1' }).notes.length, 2);
  assert.equal(marks.deleteNote(db, { kind: 'game', id: 'g1', note: two[0].id }).notes.length, 1);
  assert.equal(marks.setReview(db, { kind: 'game', id: 'g1', text: '   ' }).review, null, 'an empty review takes it away');
  assert.throws(() => marks.addNote(db, { kind: 'game', id: 'g1', text: ' ' }), /EMPTY_NOTE/);
  assert.throws(() => marks.setReview(db, { kind: 'game', id: 'g1', text: 'x'.repeat(4001) }), /TEXT_TOO_LONG/);
});

const PAGE = `<!doctype html><html data-theme="dark"><head><meta charset="utf-8"><link rel="stylesheet" href="https://detail.invalid/detail-activity.css">
<style>body{margin:0;width:1200px}</style></head><body><div id="host"></div></body></html>`;

test('动态 tab: the days are drawn, a review is written or kept on failure, notes come and go', { timeout: 120000 }, async () => {
  const browser = await launch({ viewport: { width: 1280, height: 900 } }), page = browser.page;
  try {
    page.route(url => {
      const u = new URL(url);
      if (u.origin !== 'https://detail.invalid') return 'abort';
      const file = path.resolve(web, '.' + decodeURIComponent(u.pathname));
      if (!file.startsWith(web + path.sep) || !fs.existsSync(file)) return 'abort';
      return { body: fs.readFileSync(file), headers: { 'content-type': file.endsWith('.css') ? 'text/css' : 'text/javascript', 'access-control-allow-origin': '*' } };
    });
    await page.goto('data:text/html;charset=utf-8,' + encodeURIComponent(PAGE));
    await page.evaluate(`(async () => {
      const m = await import('https://detail.invalid/detail-activity.js');
      const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      const t = (mo, d, h, mi) => Math.floor(new Date(2026, mo - 1, d, h, mi).getTime() / 1000);
      window.failWrites = false; window.toasts = []; window.opened = 0; window.marksDelay = 0;
      let marks = { favorite: false, at: 0, review: null, notes: [] }, nextNote = 1;
      const api = async (action, request) => {
        if (action === 'detail_activity') return { released: '2020-06-18', more: false, days: [
          { day: '2026-11-14', events: [{ type: 'words', at: t(11, 14, 4, 29), count: 16, hard: 1, words: [{ spelling: '少女', reading: 'しょうじょ', definitions: '["女孩","少女"]' }], line: { text: '人間の少女なら', translation: '如果是人类少女' } }] },
          { day: '2026-11-13', events: [{ type: 'read', at: t(11, 13, 15, 52), count: 8, seconds: 1494, characters: 13148, lines: 1378 }] },
          { day: '2026-11-09', events: [{ type: 'first', at: t(11, 9, 5, 35) }] }] };
        if (action === 'library_marks') { await new Promise(r => setTimeout(r, window.marksDelay)); return marks; }
        if (window.failWrites) throw Error('DISK');
        if (action === 'library_review_set') { const text = request.text.trim(); marks = { ...marks, review: text ? { text, at: 1 } : null }; return marks; }
        if (action === 'library_note_add') { marks = { ...marks, notes: [{ id: nextNote++, text: request.text.trim(), at: t(11, 15, 9, 0) }, ...marks.notes] }; return marks; }
        if (action === 'library_note_delete') { marks = { ...marks, notes: marks.notes.filter(n => n.id !== request.note) }; return marks; }
        throw Error('UNKNOWN ' + action);
      };
      window.mount = () => { const host = document.querySelector('#host'); host.innerHTML = m.activityHTML({ esc, locale: 'zh', shots: true });
        window.unmount = m.mountActivity(host, { api, kind: 'game', id: 'g1', locale: 'zh', esc, toast: s => toasts.push(s), title: 'Sample', meta: '你已读了 36 分钟',
          shots: { count: 0, scenes: [] }, onSentences: () => opened++ }); };
      window.settle = () => new Promise(r => setTimeout(r, 60));
      mount();
    })()`);
    await page.evaluate('settle()');
    const feed = await page.evaluate(`[...document.querySelectorAll('.da-day')].map(day => day.querySelector('h3 time').getAttribute('datetime') + ' ' + [...day.querySelectorAll('.da-event h4, .da-release h4')].map(h => h.textContent).join('|'))`);
    assert.deepEqual(feed, ['2026-11-14 收录 16 个生词', '2026-11-13 读了 8 次', '2026-11-09 第一次启动', '2020-06-18 2020年6月18日'], 'each day with its events, the release day last');
    assert.equal(await page.evaluate('document.querySelector("[data-da-event=read] .da-meta").textContent'), '25 分钟 · 13,148 字 · 1,378 句');
    assert.equal(await page.evaluate('document.querySelector(".da-word rt")?.textContent'), 'しょうじょ', 'a word keeps its reading');
    const columns = await page.evaluate(`(() => { const f = document.querySelector('.da-feed').getBoundingClientRect(), a = document.querySelector('.da-aside').getBoundingClientRect(); const col = (f.width + a.width + 24 - 11 * 24) / 12; return [Math.round((f.width + 24) / (col + 24) * 100) / 100, Math.round(a.left - f.right)]; })()`);
    assert.deepEqual(columns, [8, 24], 'the timeline takes 8 of 12 columns, the right column the other 4, a 24px gutter between');

    /* 我的评价: written, kept, shown */
    await page.evaluate('document.querySelector("[data-da-edit-review]").click()');
    assert.equal(await page.evaluate('document.activeElement.tagName'), 'TEXTAREA', 'the editor takes the focus');
    await page.evaluate('document.activeElement.value = "最后一章的雨很好"; document.querySelector("[data-da-editor]").requestSubmit()');
    await page.evaluate('settle()');
    assert.equal(await page.evaluate('document.querySelector(".da-review-text")?.textContent'), '最后一章的雨很好');
    /* a failed save keeps what was typed and says so */
    await page.evaluate('failWrites = true; document.querySelector("[data-da-edit-review]").click(); document.activeElement.value = "改一下"; document.querySelector("[data-da-editor]").requestSubmit()');
    await page.evaluate('settle()');
    assert.deepEqual(await page.evaluate('[document.querySelector("[data-da-editor] textarea")?.value, document.querySelector(".da-save").disabled, toasts]'), ['改一下', false, ['没能保存，再试一次']]);
    await page.evaluate('failWrites = false; document.querySelector("[data-da-cancel]").click()');
    assert.equal(await page.evaluate('document.querySelector(".da-review-text")?.textContent'), '最后一章的雨很好', 'cancel leaves the saved review');

    /* 笔记: added, then taken away in two clicks */
    await page.evaluate('document.querySelector("[data-da-add-note]").click(); document.activeElement.value = "アトリ＝亚托莉"; document.querySelector("[data-da-editor]").requestSubmit()');
    await page.evaluate('settle()');
    assert.deepEqual(await page.evaluate('[[...document.querySelectorAll(".da-notes p")].map(p => p.textContent), document.querySelector("[data-da-notes] .da-card-meta").textContent]'), [['アトリ＝亚托莉'], '1 条']);
    await page.evaluate('document.querySelector("[data-da-remove-note]").click()');
    assert.equal(await page.evaluate('document.querySelector("[data-da-remove-note]").textContent'), '确认删除', 'the first click only asks');
    assert.equal(await page.evaluate('document.querySelectorAll(".da-notes li").length'), 1);
    await page.evaluate('document.querySelector("[data-da-remove-note]").click()');
    await page.evaluate('settle()');
    assert.equal(await page.evaluate('document.querySelectorAll(".da-notes li").length'), 0);

    /* marks that arrive late do not throw away an editor the user already opened */
    await page.evaluate('unmount(); marksDelay = 200; mount(); document.querySelector("[data-da-edit-review]").click(); document.activeElement.value = "还在写"');
    await page.evaluate('new Promise(r => setTimeout(r, 400))');
    assert.equal(await page.evaluate('document.querySelector("[data-da-editor] textarea")?.value'), '还在写');
  } finally { await browser.close(); }
});
