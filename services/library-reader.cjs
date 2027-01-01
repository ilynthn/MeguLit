// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 文库、漫画、日报里的点读宿主（web/reader/library.html）。
   点读框、胶囊和 Alt+T 面板与游戏阅读层是同一套页面模块，查词、解释、选区翻译、Anki 也走 Reader 的同一段处理；
   这里只是换了宿主：没有游戏进程，不受「仅文库」开关影响，凡是会动游戏、钩子、窗口的消息一律不放行。
   译文显示、注音这类 gal 设置在游戏里是按游戏存的，文库没有游戏，单独存一份（library-reader-preferences.json）。 */
const fs = require('node:fs'), path = require('node:path');
const { readJSON, openStore } = require('./store.cjs');
const learning = require('./study-learning.cjs'), { base, language: tagOf } = require('../core/study-languages.cjs');

/* 放行的消息：只读或只写学习数据与用户自己的设置 */
const MESSAGES = new Set(['learningRequest', 'learningSettings', 'learningInstall', 'lookupExplain', 'lookupTranslate', 'lookupCancel',
  'lookupConfigure', 'lookupViewed', 'loadPreferences', 'loadGalPreferences', 'galConfigure', 'galPreview', 'configure', 'keyStatus',
  'dictStatus', 'dictCheck', 'dictRepair', 'galReadings', 'nativeSettings', 'sentenceSave', 'sentenceDelete', 'sentenceState', 'v4', 'readingOpened']);
/* v4 里要游戏画面、游戏窗口或引擎组件的动作 */
/* 查词、分词：按位置查、按选区查、整句扫描 */
const LOOKUPS = new Set(['tokenize_text', 'lookup_exact', 'lookup_at_position', 'scan_sentence']);
const GAME_ACTIONS = new Set(['markSentence', 'gameFrame', 'ankiScreenshot', 'ankiVoice', 'calibrate',
  'localeStatus', 'localeInstall']);

/* 看影视时按作品存的字幕样式：和游戏里「保存本作品设置」同一套（core/game-style-sync.cjs），键由作品编号算出 */
const STYLES = new Set(['videoStyle', 'gameStyleConfirm', 'gameStyleUpdate', 'gameStyleImportList', 'gameStyleImportPreview']);

/* 影视字幕自己的默认字样：1080p 下 48 像素，注音是字的四成（游戏里是 .55），日文用 BIZ UDPGothic，纯白。
   给游戏设的那份通用字样（字体、字号、颜色、渐变、描边、注音）是照着游戏画面调的，不带到影视里；在影视里改过的按作品存着，照用。
   以前给某一部存样式时会把没动过的注音大小、字体、颜色一起抄进去，那份抄来的默认值不算调过；subtitle 标着哪些是按现在这样存的 */
const SUBTITLE = { japaneseSize: 32, rubyScale: 0.42, japaneseFont: 'bizUDPGothic', japaneseFontSource: 'user', textColor: '#ffffff' };
const LOOK = /font|bold|size|colou?r|gradient|outline|shadow|scale|offset|spacing|lineHeight/i;
const untouched = (values, key) => { const { defaults } = require('../core/game-style.js'); return String(values[key]).toLowerCase() === String(defaults[key]) && !(key === 'japaneseFont' && values.japaneseFontSource === 'user'); };
function subtitleBase(base) {
  const own = { ...require('../core/game-style.js').defaults, ...require('../core/text-defaults.cjs').BUILTIN, ...SUBTITLE };
  return Object.fromEntries(Object.entries({ ...base, ...SUBTITLE }).map(([key, value]) => [key, LOOK.test(key) && key in own ? own[key] : value]));
}
function subtitleEntries(profiles) {
  return Object.fromEntries(Object.entries(profiles).map(([key, entry]) => {
    if (entry.subtitle) return [key, entry];
    const prefs = { ...entry.prefs }; for (const key of ['rubyScale', 'japaneseFont', 'textColor']) if (key in prefs && untouched(prefs, key)) delete prefs[key];
    return [key, { ...entry, prefs, subtitle: 1 }];
  }));
}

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
    this.reader.invoke = (command, args = {}) => LOOKUPS.has(command) ? this.lookup(command, args, '', args.studyLanguage) : invoke(command, args);
    this.file = path.join(runtime.folder, 'library-reader-preferences.json');
    /* 点读框刚给出的选区翻译：整句被选中时，收藏句子和做卡用它当这一句的译文 */
    this.translated = null;
    this.styles = null;
  }

  /* 影视的一部作品的样式：没单独存过就是影视自己的默认字样（subtitleBase），别的习惯（注音开不开这些）照用户的通用设置 */
  style(message, context) {
    const replies = [], { GameStyleSync } = require('../core/game-style-sync.cjs');
    this.styles ??= new GameStyleSync({ config: this.runtime.folder, styles: 'video' }, () => {});
    const sync = this.styles, key = require('node:crypto').createHash('sha256').update('video:' + String(context.videoId)).digest('hex');
    sync.emit = status => replies.push({ method: 'gameStyleStatus', args: [status] });
    /* 设置页里改过通用设置：每次都从文件重新读 */
    sync.reloadProfiles(); sync.profiles = subtitleEntries(sync.profiles);
    sync.base = () => subtitleBase(Object.getPrototypeOf(sync).base.call(sync));
    if (message.type === 'videoStyle') sync.profileKey = null;
    sync.configure({}, { gameStyleKey: key, gameTitle: String(message.title || context.title || sync.gameName || '').slice(0, 180) });
    const part = ['text', 'position', 'capsule'].includes(message.part) ? message.part : 'all';
    if (message.type === 'gameStyleConfirm') sync.saveProfile(message.prefs, part, message.key, undefined, message.saveId);
    if (message.type === 'gameStyleUpdate') sync.updateProfile(message.prefs || {});
    const saved = sync.profiles[message.key || key]; if (saved && !saved.subtitle) { saved.subtitle = 1; sync.writeProfiles(sync.profiles); }
    if (message.type === 'gameStyleImportList') sync.status('importList', { gameStyleImportList: sync.savedWorks() });
    if (message.type === 'gameStyleImportPreview') { const found = sync.importFrom(String(message.source || ''), 'text'); sync.status('importPreview', { gameStyleImportPart: 'text', gameStyleImportSource: String(message.source || ''), gameStyleImportPrefs: found?.prefs || null, gameStyleImportMap: null }); }
    return { replies };
  }

  /* study：这句是什么语言（看外语影视时播放页给的）。英语、韩语、中文走学习模式同一套分词和词典，日语照旧 */
  lookup(command, args, language, study) {
    if (typeof args?.text !== 'string' || args.text.length > 4000) throw Error('INVALID_READER_TEXT');
    if (study) return learning.service(this.runtime, this.runtime.root).request(command, args, study, language || this.reader.prefs().learnerLanguage || 'zh', command === 'tokenize_text' ? undefined : this.reader.uiLanguage());
    return this.runtime.learning().request(command, args, language || this.reader.prefs().learnerLanguage || 'zh', { names: false });
  }

  /* 这句话的译文：阅读页给的（日中对照的那一行），或者点读框刚翻出来的整句 */
  translationOf(text, given) {
    const flat = value => String(value || '').replace(/\s+/g, '');
    return String(given || (this.translated && flat(this.translated.source) === flat(text) ? this.translated.text : '')).slice(0, 1000);
  }

  preferences() { return require('../core/game-style.js').clean(readJSON(this.file) || {}); }

  /* 这本书（或这篇文章、这部视频）和这句话：记查词、做卡时的出处 */
  book(context) {
    const id = context?.bookId || context?.videoId;
    if (!id) return {};
    const db = openStore(this.runtime.root);
    try { return require('./learning-books.cjs').source(db, String(id)); } finally { db.close(); }
  }

  /* 做卡的出处：书架上的书；别的页面（日报、网文对照、看视频）自己在 context.source 里说 {kind,workId,title} */
  cardSource(context) {
    if (!context?.bookId) return context?.source || { kind: 'other' };
    const db = openStore(this.runtime.root);
    try { return require('./learning-books.cjs').cardSource(db, this.runtime.root, String(context.bookId)) || { kind: 'other' }; } finally { db.close(); }
  }

  /* 看视频时做卡：出处写播放页上显示的那个名字（还没名字的就空着），带上播放页刚录下的这一句原声和截图（没录到就是 null，照旧用合成语音） */
  async video(context) {
    if (!context?.videoId) return {};
    const video = require('./video/index.cjs'), db = openStore(this.runtime.root);
    let source;
    try { source = video.source(db, String(context.videoId), String(context.episode || ''), Number(context.time)); } finally { db.close(); }
    if (!source) return {};
    /* 卡组和标签按作品名起、起了就一直用：「未命名视频」不当名字 */
    if (context.name === '') source.title = '';
    const study = this.study(context) || 'ja';
    return { source, language: study, assistLanguage: tagOf(context.assistLanguage), bookTitle: typeof context.name === 'string' ? context.name.slice(0, 200) : source.title, captured: context.clip ? await video.captured(this.runtime.root, context.clip) : null };
  }

  /* 正在看的是哪种外语；日语是空的 */
  study(context) { const tag = tagOf(context?.studyLanguage); return tag && base(tag) !== 'ja' ? tag : ''; }

  async message(message, context = {}) {
    if (message && STYLES.has(message.type)) return context?.videoId ? this.style(message, context) : { replies: [] };
    if (!message || typeof message !== 'object' || !MESSAGES.has(message.type)) return { replies: [] };
    const sentence = String(context.sentence || '').slice(0, 1000), translation = String(context.translation || '').slice(0, 1000);
    switch (message.type) {
      case 'learningRequest': {
        /* Reader 里这条消息带 names:true；UniDic 的后处理（r.result）不涉及游戏人名，照旧交给 Reader */
        if (message.engine === 'unidic' && message.result && !this.study(context)) break;
        try { return { replies: [{ method: 'learningDeliver', args: [message.id, await this.lookup(message.command, message.args, message.language, this.study(context)), ''] }] }; }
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
        /* 影视里字的样子按作品存（上面 style），这里只收别的几项 */
        if (context?.videoId) for (const key of Object.keys(require('../core/game-profile.js').pick(message.settings))) delete message.settings[key];
        atomic(this.file, require('../core/game-style.js').clean({ ...this.preferences(), ...message.settings }));
        return { replies: [] };
      case 'galPreview':
        return { replies: [] };
      case 'lookupViewed': {
        const surface = typeof message.surface === 'string' ? message.surface.trim() : '';
        if (!surface || surface.length > 100 || typeof message.operationId !== 'string' || !/^[a-z0-9-]{8,100}$/i.test(message.operationId)) throw Error('INVALID_LOOKUP');
        const db = openStore(this.runtime.root);
        try {
          const book = require('./learning-books.cjs').source(db, String(context.bookId || context.videoId || ''));
          require('./unknown-words.cjs').recordLookupInStore(db, this.runtime.root, { ...book, surface, studyLanguage: context.studyLanguage, operationId: message.operationId, sentence: book.bookId ? sentence : '' });
        } finally { db.close(); }
        return { replies: [] };
      }
      /* 收藏句子：和游戏里同一张表（学习 → 句子），出处记这本书；日报没有书，就不带出处 */
      case 'sentenceSave': case 'sentenceDelete': case 'sentenceState': {
        const text = String(message.text || ''), lib = require('./saved-sentences.cjs'), db = openStore(this.runtime.root);
        try {
          const book = require('./learning-books.cjs').source(db, String(context.bookId || context.videoId || ''));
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
        const args = { ...message.args, ...(this.study(context) ? { studyLanguage: this.study(context) } : {}) };
        if (message.action === 'anki') {
          const line = String(args.text || sentence).slice(0, 1000);
          const { captured: _, ...safe } = args;
          message = { ...message, args: { ...safe, dictionary: true, sentence: line, translation: this.translationOf(line, translation), ...this.book(context), ...(context.videoId ? await this.video(context) : { source: this.cardSource(context) }) } };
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
