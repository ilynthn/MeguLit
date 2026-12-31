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
  'dictStatus', 'dictCheck', 'dictRepair', 'galReadings', 'nativeSettings', 'sentenceSave', 'sentenceDelete', 'sentenceState', 'v4', 'readingOpened']);
/* v4 里要游戏画面、游戏窗口或引擎组件的动作 */
/* 查词、分词：按位置查、按选区查、整句扫描 */
const LOOKUPS = new Set(['tokenize_text', 'lookup_exact', 'lookup_at_position', 'scan_sentence']);
const GAME_ACTIONS = new Set(['markSentence', 'gameFrame', 'ankiScreenshot', 'ankiVoice', 'calibrate',
  'localeStatus', 'localeInstall']);

const atomic = (file, value) => { const tmp = file + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(value, null, 2)); fs.renameSync(tmp, file); };

class LibraryReader {
  constructor(runtime) {
    const { Reader } = require('./reader.cjs');
    this.runtime = runtime;
    this.reader = new Reader(runtime);
    this.reader.active = () => true;
    /* 书和新闻里的字不按当前游戏的人名、游戏注音来读。runtime.learning() 是游戏也在用的那一个实例，不能去清它的人名表；
       查词、分词都带 names:false 走同一个实例（learning-native 的 request / tokenize 默认就不带游戏上下文）。
       Reader 自己的 invoke 对这几条命令固定带 names:true（上下文解释也经过它），在这个实例上换掉。 */
    const invoke = this.reader.invoke.bind(this.reader);
    this.reader.invoke = (command, args = {}) => LOOKUPS.has(command) ? this.lookup(command, args) : invoke(command, args);
    this.file = path.join(runtime.folder, 'library-reader-preferences.json');
    /* 点读框刚给出的选区翻译：整句被选中时，收藏句子和做卡用它当这一句的译文 */
    this.translated = null;
  }

  lookup(command, args, language) {
    if (typeof args?.text !== 'string' || args.text.length > 4000) throw Error('INVALID_READER_TEXT');
    return this.runtime.learning().request(command, args, language || this.reader.prefs().learnerLanguage || 'zh', { names: false });
  }

  /* 这句话的译文：阅读页给的（日中对照的那一行），或者点读框刚翻出来的整句 */
  translationOf(text, given) {
    const flat = value => String(value || '').replace(/\s+/g, '');
    return String(given || (this.translated && flat(this.translated.source) === flat(text) ? this.translated.text : '')).slice(0, 1000);
  }

  preferences() { return require('../core/game-style.js').clean(readJSON(this.file) || {}); }

  /* 这本书（或这篇文章）和这句话：记查词、做卡时的出处 */
  book(context) {
    if (!context?.bookId) return {};
    const db = openStore(this.runtime.root);
    try { return require('./learning-books.cjs').source(db, String(context.bookId)); } finally { db.close(); }
  }

  /* 做卡的出处：书架上的书；别的页面（日报、网文对照、看视频）自己在 context.source 里说 {kind,workId,title} */
  cardSource(context) {
    if (!context?.bookId) return context?.source || { kind: 'other' };
    const db = openStore(this.runtime.root);
    try { return require('./learning-books.cjs').cardSource(db, this.runtime.root, String(context.bookId)) || { kind: 'other' }; } finally { db.close(); }
  }

  async message(message, context = {}) {
    if (!message || typeof message !== 'object' || !MESSAGES.has(message.type)) return { replies: [] };
    const sentence = String(context.sentence || '').slice(0, 1000), translation = String(context.translation || '').slice(0, 1000);
    switch (message.type) {
      case 'learningRequest': {
        /* Reader 里这条消息带 names:true；UniDic 的后处理（r.result）不涉及游戏人名，照旧交给 Reader */
        if (message.engine === 'unidic' && message.result) break;
        try { return { replies: [{ method: 'learningDeliver', args: [message.id, await this.lookup(message.command, message.args, message.language), ''] }] }; }
        catch (error) { return { replies: [{ method: 'learningDeliver', args: [message.id, null, error.message] }] }; }
      }
      case 'lookupTranslate': {
        const result = await this.reader.message(message);
        const delivered = result.replies?.find(reply => reply.method === 'lookupDeliver')?.args?.[1];
        const args = message.args || {};
        const source = [...String(args.text || '')].slice(Number(args.start) || 0, Number(args.end) || 0).join('').trim();
        if (delivered?.kind === 'translation' && delivered.text && source) this.translated = { source, text: String(delivered.text) };
        return result;
      }
      case 'readingOpened':
        /* 打开了一本书、一话漫画或一篇日报：和绑定游戏时一样，先把语音引擎和话者模型备好。
           不等它（冷启动要二三十秒），也不向页面报错：没装语音组件时这里什么都不会发生，要读的时候再说原因 */
        this.runtime.services().warmSpeech(this.runtime.config(), 'reading').catch(() => {});
        return { replies: [] };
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
          require('./unknown-words.cjs').recordLookupInStore(db, this.runtime.root, { ...book, surface, studyLanguage: context.studyLanguage, operationId: message.operationId, sentence: book.bookId ? sentence : '' });
        } finally { db.close(); }
        return { replies: [] };
      }
      /* 收藏句子：和游戏里同一张表（学习 → 句子），出处记这本书；日报没有书，就不带出处 */
      case 'sentenceSave': case 'sentenceDelete': case 'sentenceState': {
        const text = String(message.text || ''), lib = require('./saved-sentences.cjs'), db = openStore(this.runtime.root);
        try {
          const book = require('./learning-books.cjs').source(db, String(context.bookId || ''));
          const args = { ...book, studyLanguage: context.studyLanguage, text, translation: this.translationOf(text, message.translation || translation), source: 'manual' };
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
        const args = message.args || {};
        if (message.action === 'anki') {
          const line = String(args.text || sentence).slice(0, 1000);
          message = { ...message, args: { ...args, dictionary: true, sentence: line, translation: this.translationOf(line, translation), ...this.book(context), source: this.cardSource(context) } };
        } else if (['word', 'speak', 'prefetch'].includes(message.action)) {
          /* dictionary:true 在 Reader.v4 里的意思是「不是游戏台词」：读音不套游戏人名和游戏注音，和做卡用同一个读法 */
          message = { ...message, args: { ...args, dictionary: true, sentence: String(args.text || sentence).slice(0, 1000) } };
        }
        break;
      }
    }
    return this.reader.message(message);
  }
}

module.exports = { LibraryReader, MESSAGES, GAME_ACTIONS };
