// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 文库、漫画、日报里的点读宿主（web/reader/library.html）。
   点读框、胶囊和 Alt+T 面板与游戏阅读层是同一套页面模块，查词、解释、选区翻译、Anki 也走 Reader 的同一段处理；
   这里只是换了宿主：没有游戏进程，不受「仅文库」开关影响，凡是会动游戏、钩子、窗口的消息一律不放行。
   译文显示、注音这类 gal 设置在游戏里是按游戏存的，文库没有游戏，单独存一份（library-reader-preferences.json）。 */
const fs = require('node:fs'), path = require('node:path');
const { readJSON, openStore } = require('./store.cjs');

/* 放行的消息：只读或只写学习数据与用户自己的设置 */
const MESSAGES = new Set(['learningRequest', 'learningSettings', 'learningInstall', 'lookupExplain', 'lookupTranslate', 'lookupCancel',
  'lookupConfigure', 'lookupViewed', 'loadPreferences', 'loadGalPreferences', 'galConfigure', 'galPreview', 'configure', 'keyStatus',
  'dictStatus', 'dictCheck', 'dictRepair', 'galReadings', 'nativeSettings', 'sentenceSave', 'sentenceDelete', 'sentenceState', 'v4']);
/* v4 里要游戏画面、游戏窗口或引擎组件的动作 */
const GAME_ACTIONS = new Set(['markSentence', 'gameFrame', 'ankiScreenshot', 'calibrate', 'unityFontStatus', 'unityFontDownload',
  'localeStatus', 'localeInstall']);

const atomic = (file, value) => { const tmp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(value, null, 2)); fs.renameSync(tmp, file); };

class LibraryReader {
  constructor(runtime) {
    const { Reader } = require('./reader.cjs');
    this.runtime = runtime;
    this.reader = new Reader(runtime);
    this.reader.active = () => true;
    this.file = path.join(runtime.folder, 'library-reader-preferences.json');
  }

  preferences() { return require('../core/game-style.js').clean(readJSON(this.file) || {}); }

  /* 这本书（或这篇文章）和这句话：记查词、做卡时的出处 */
  book(context) {
    if (!context?.bookId) return {};
    const db = openStore(this.runtime.root);
    try { return require('./learning-books.cjs').source(db, String(context.bookId)); } finally { db.close(); }
  }

  async message(message, context = {}) {
    if (!message || typeof message !== 'object' || !MESSAGES.has(message.type)) return { replies: [] };
    const sentence = String(context.sentence || '').slice(0, 1000), translation = String(context.translation || '').slice(0, 1000);
    switch (message.type) {
      case 'loadGalPreferences':
        return { replies: [{ method: 'restoreGalSettings', args: [{ ...this.preferences(), translationPrompt: '' }] },
          { method: 'learningStatus', args: [this.runtime.learning().status()] }] };
      case 'galConfigure':
        atomic(this.file, require('../core/game-style.js').clean({ ...this.preferences(), ...message.settings }));
        return { replies: [] };
      case 'galPreview':
        return { replies: [] };
      case 'lookupViewed': {
        const surface = typeof message.surface === 'string' ? message.surface.trim() : '';
        if (!surface || surface.length > 100 || typeof message.operationId !== 'string' || !/^[a-z0-9-]{8,100}$/i.test(message.operationId)) throw Error('INVALID_LOOKUP');
        const db = openStore(this.runtime.root);
        try {
          const book = require('./learning-books.cjs').source(db, String(context.bookId || ''));
          require('./unknown-words.cjs').recordLookupInStore(db, this.runtime.root, { ...book, surface, operationId: message.operationId, sentence: book.bookId ? sentence : '' });
        } finally { db.close(); }
        return { replies: [] };
      }
      /* 收藏句子：和游戏里同一张表（学习 → 句子），出处记这本书；日报没有书，就不带出处 */
      case 'sentenceSave': case 'sentenceDelete': case 'sentenceState': {
        const text = String(message.text || ''), lib = require('./saved-sentences.cjs'), db = openStore(this.runtime.root);
        try {
          const book = require('./learning-books.cjs').source(db, String(context.bookId || ''));
          const args = { ...book, text, translation: String(message.translation || translation), source: 'manual' };
          /* 书里的句子连同位置记进这本书的摘录（阅读页的摘录抽屉读它），摘录自己会写句子表 */
          const excerpt = book.bookId && context.excerpt && typeof context.excerpt === 'object' ? context.excerpt : null;
          const result = message.type === 'sentenceSave'
            ? (excerpt ? (require('./novel/library.cjs').addExcerpt(db, book.bookId, { ...excerpt, text, translation: args.translation }), { saved: true, created: true }) : lib.save(db, args))
            : message.type === 'sentenceDelete' ? lib.remove(db, args, { root: this.runtime.root }) : lib.state(db, args);
          if (message.type !== 'sentenceState') this.runtime.emit?.('reader-event', { type: 'sentence-saved' });
          return { replies: [{ method: 'sentenceState', args: [text, !!result.saved, '', !!result.created] }] };
        } catch (error) {
          return { replies: [{ method: 'sentenceState', args: [text, false, error.message] }] };
        } finally { db.close(); }
      }
      case 'v4': {
        if (GAME_ACTIONS.has(message.action)) return { replies: [{ method: 'v4Deliver', args: [message.id, null, 'LIBRARY_HOST'] }] };
        /* 做卡走词典页同一条路（Reader.v4 的 args.dictionary）：例句是书里这一句，不取游戏画面和游戏语音 */
        if (message.action === 'anki') {
          const args = message.args || {};
          message = { ...message, args: { ...args, dictionary: true, sentence: String(args.text || sentence).slice(0, 1000), translation, ...this.book(context) } };
        }
        break;
      }
    }
    return this.reader.message(message);
  }
}

module.exports = { LibraryReader, MESSAGES, GAME_ACTIONS };
