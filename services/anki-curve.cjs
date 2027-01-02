// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 记忆曲线：Anki 自带的 FSRS。AnkiConnect 碰不到这个开关，所以放一个小插件进去（core/anki-curve-addon.py）。
   - 默认开，但开关管的是用户的整个 Anki：页面上说明过、用户点了「好」（set）之后，才放插件、换开关。没点就照旧背。
   - 点没点「好」、开还是关，每个 Anki 用户各记各的。
   - 一次只做一件（line）：页面在读的时候用户关掉，读的那边不会再把它打开。
   - 换之前先记下每个 Anki 用户原来是开是关；已经开着的不写。
   - 关过一次就一直是关的，在 Anki 里自己关掉也算。
   - Anki 重启才会载入插件，在那之前 live 是 false，页面不说已经生效。
   - 只换开关，不重新安排卡片：到期日和复习历史不变。
   - MeguLit 自己的牌组另用一份选项（从原来那份原样复制），参数由 Anki 按用户的复习记录算；用户自己的牌组和选项不写。
     每副牌组原来用哪份，写之前先记下，关掉时放回去。用户在 Anki 里又另外换过的不动。
   - 记录满 FIRST 次才算：Anki 自己最初也要 400 次才肯算，再少，算出来的和默认的差别多半是碰巧。
     之后记录翻一倍再算：误差大约按次数的平方根变小，翻倍才有看得出的变化；Anki 自己的说明也说隔几个月一次就够。
   - 只在打开背词页时问一次，在另一个线程里算，算好了等下一次问再写；Anki 正在背卡时什么都不动。 */
const fs = require('node:fs'), path = require('node:path');
const { Anki } = require('../core/anki.cjs'), { deckLanguages } = require('../core/anki-deck.cjs'), { legacyNamespace } = require('../web/legacy-data.js'), { cleanV4 } = require('../core/v4-config.cjs');
const FIRST = 400;
const KEY = 'anki-curve', NAME = 'megulit_curve', SOURCE = path.join(__dirname, '..', 'core', 'anki-curve-addon.py');
/* 每次请求都新建一个 AnkiCurve，所以排队的放在外面 */
let line = Promise.resolve();
const inLine = run => { const mine = line.then(run); line = mine.catch(() => {}); return mine; };
const MANIFEST = JSON.stringify({ package: NAME, name: 'MeguLit 记忆曲线' }) + '\n';

class AnkiCurve {
  constructor({ db, config = {}, anki = new Anki() }) { this.db = db; this.config = cleanV4(config); this.anki = anki; }
  call(action, params = {}, options) { return this.anki.call(this.config, action, params, options); }
  get() { try { return JSON.parse(this.db.prepare('SELECT value FROM meta WHERE key=?').get(KEY)?.value || 'null') || {}; } catch { return {}; } }
  save(change) { const next = { ...this.get(), ...change }; this.db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(KEY, JSON.stringify(next)); return next; }
  remember(profile, value) { const { profiles = {} } = this.get(); this.save({ profiles: { ...profiles, [profile]: value } }); }
  /* 这个用户点没点过「好」（agreed），要开还是要关（want，没选过就是开） */
  choice(profile) { return this.get().choices?.[profile] || {}; }
  choose(profile, change) { const { choices = {} } = this.get(), next = { ...choices[profile], ...change }; this.save({ choices: { ...choices, [profile]: next } }); return next; }
  /* 每个 Anki 用户一份：decks 牌组 → 原来的选项，moving 记下了还没换好的，reviews 上次算的时候有多少次复习 */
  ours(profile) { return { decks: {}, moving: [], reviews: 0, ...this.get().ours?.[profile] }; }
  keep(profile, value) { const { ours = {} } = this.get(); this.save({ ours: { ...ours, [profile]: value } }); }

  /* 现在开着的这个 Anki 的插件文件夹：<Anki 的文件夹>/addons21，用户换过位置也对 */
  async folder() {
    const media = await this.call('getMediaDirPath'), base = path.join(path.dirname(path.dirname(String(media || ''))), 'addons21');
    return media && fs.statSync(base, { throwIfNoEntry: false })?.isDirectory() ? path.join(base, NAME) : '';
  }
  read(folder, file) { try { return fs.readFileSync(path.join(folder, file), 'utf8'); } catch { return ''; } }
  install(folder) {
    for (const [file, text] of [['manifest.json', MANIFEST], ['__init__.py', fs.readFileSync(SOURCE, 'utf8')]]) {
      if (this.read(folder, file) === text) continue;
      fs.mkdirSync(folder, { recursive: true });
      const target = path.join(folder, file);
      fs.writeFileSync(target + '.new', text); fs.renameSync(target + '.new', target);
    }
  }
  /* 插件没载入时是 null */
  async live(profile, on) {
    try { return await this.call('megulitCurve', { profile, ...(on !== undefined && { on }) }, { timeout: on === undefined ? 15000 : 120000 }); }
    catch (error) { if (/unsupported action|ANKI_UNSUPPORTED/i.test(error.message)) return null; throw error; }
  }

  /* MeguLit 自己的牌组：新出现的换到单独那份选项，记录够了就算参数 */
  async own(profile) {
    const tops = Object.keys(deckLanguages(this.config, await this.call('deckNames'))), { ankiModel } = this.config;
    const mine = ['tag:megulit*', `tag:${legacyNamespace}*`, `note:"${ankiModel.replace(/([\\"*_:])/g, '\\$1')}"`].join(' or ');
    const ask = async more => {
      const { decks, moving, reviews } = this.ours(profile);
      const now = await this.call('megulitCurveOwn', { profile, tops, mine, known: Object.keys(decks).filter(id => !moving.includes(id)), fit: Math.max(FIRST, reviews * 2), ...more }, { timeout: 120000 });
      if (!now.busy) this.keep(profile, { ...this.ours(profile), personal: now.personal, ...(now.fitted && { reviews: now.fitted }) });
      return now;
    };
    let now = await ask();
    const found = now.found || {}, ids = Object.keys(found);
    if (ids.length) {
      const before = this.ours(profile);
      this.keep(profile, { ...before, decks: { ...found, ...before.decks }, moving: ids });
      const { decks } = this.ours(profile);
      now = await ask({ move: Object.fromEntries(ids.map(id => [id, decks[id]])) });
      if (!now.busy) this.keep(profile, { ...this.ours(profile), moving: [] });
    }
    return !!now.working;
  }
  async back(profile) {
    const { decks, reviews } = this.ours(profile);
    if (!Object.keys(decks).length) return;
    const now = await this.call('megulitCurveOwn', { profile, back: decks }, { timeout: 120000 });
    if (!now.busy) this.keep(profile, { decks: {}, moving: [], reviews });
  }

  status() { return inLine(() => this.look()); }
  set(on) { return inLine(() => this.turn(on)); }
  async look() {
    const profile = String(await this.call('getActiveProfile') || ''), folder = profile && await this.folder();
    if (!folder) return { available: false };
    const installed = !!this.read(folder, '__init__.py');
    let state = this.choice(profile), working = false, live = installed ? await this.live(profile) : null, failed = false;
    if (live && !live.supported) return { available: false };
    if (live) {
      const known = this.get().profiles?.[profile];
      if (live.on) { if (!known) this.remember(profile, { original: true, done: true }); else if (!known.done) this.remember(profile, { ...known, done: true }); }
      else if (known?.done && state.want !== false) state = this.choose(profile, { want: false });
      else if (state.agreed && state.want !== false) {
        this.remember(profile, { original: false, done: false });
        try { live = await this.live(profile, true); } catch { failed = true; }
        if (live?.on) this.remember(profile, { original: false, done: true }); else failed = true;
      }
    }
    if (installed && state.agreed && state.want !== false) this.install(folder);
    /* 开关和牌组各管各的：牌组这边没成，记下的还在，下次打开再接着做 */
    if (live && state.agreed) try { if (state.want === false) await this.back(profile); else if (live.on) working = await this.own(profile); } catch (error) { console.error('[anki-curve]', error.message); }
    const want = state.want !== false, on = live ? live.on || want && !failed : want;
    let disabled = false;
    if (installed && !live) try { disabled = JSON.parse(this.read(folder, 'meta.json')).disabled === true; } catch {}
    return { available: true, on: on && !disabled, live: !!live?.on, ask: want && !state.agreed && !live?.on, waiting: want && !!state.agreed && !live && !disabled, failed, disabled, personal: !!this.ours(profile).personal, working };
  }
  async turn(on) {
    const profile = String(await this.call('getActiveProfile') || ''), folder = await this.folder();
    if (!profile || !folder) throw Error('ANKI_UNAVAILABLE');
    if (on) {
      const { profiles: { [profile]: _, ...profiles } = {}, places = [] } = this.get();
      this.save({ places: [...new Set([...places, folder])] });
      this.install(folder);
      this.save({ profiles }); this.choose(profile, { want: true, agreed: true });
    } else {
      const now = this.read(folder, '__init__.py') ? await this.live(profile) : null;
      if (now?.on && (await this.live(profile, false))?.on !== false) throw Error('ANKI_FAILED');
      this.choose(profile, { want: false, agreed: true });
    }
    return this.look();
  }
}
/* 卸载 MeguLit 时要删的插件文件夹（services/uninstall.cjs）：记下的位置和 Anki 默认的位置，只认我们自己写的那个 */
function installed(appData, places = []) {
  const all = [...places, appData && path.join(appData, 'Anki2', 'addons21', NAME)].filter(Boolean).map(one => path.resolve(String(one)));
  return [...new Map(all.map(one => [one.toLowerCase(), one])).values()].filter(one => {
    if (path.basename(one) !== NAME || path.basename(path.dirname(one)) !== 'addons21') return false;
    try { return JSON.parse(fs.readFileSync(path.join(one, 'manifest.json'), 'utf8')).package === NAME; } catch { return false; }
  });
}
module.exports = { AnkiCurve, NAME, KEY, installed };
