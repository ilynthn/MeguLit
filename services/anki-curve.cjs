// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 记忆曲线：Anki 自带的 FSRS。AnkiConnect 碰不到这个开关，所以放一个小插件进去（core/anki-curve-addon.py）。
   - 默认开，但开关管的是用户的整个 Anki：页面上说明过、用户点了「好」或者开始背词（set）之后，才放插件、换开关。
   - 换之前先记下每个 Anki 用户原来是开是关；已经开着的不写。
   - 关过一次就一直是关的，在 Anki 里自己关掉也算。
   - Anki 重启才会载入插件，在那之前 live 是 false，页面不说已经生效。
   - 只换开关，不重新安排卡片：到期日和复习历史不变。 */
const fs = require('node:fs'), path = require('node:path');
const { Anki } = require('../core/anki.cjs'), { cleanV4 } = require('../core/v4-config.cjs');
const KEY = 'anki-curve', NAME = 'megulit_curve', SOURCE = path.join(__dirname, '..', 'core', 'anki-curve-addon.py');
const MANIFEST = JSON.stringify({ package: NAME, name: 'MeguLit 记忆曲线' }) + '\n';

class AnkiCurve {
  constructor({ db, config = {}, anki = new Anki() }) { this.db = db; this.config = cleanV4(config); this.anki = anki; }
  call(action, params = {}, options) { return this.anki.call(this.config, action, params, options); }
  get() { try { return JSON.parse(this.db.prepare('SELECT value FROM meta WHERE key=?').get(KEY)?.value || 'null') || {}; } catch { return {}; } }
  save(change) { const next = { ...this.get(), ...change }; this.db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(KEY, JSON.stringify(next)); return next; }
  remember(profile, value) { const { profiles = {} } = this.get(); this.save({ profiles: { ...profiles, [profile]: value } }); }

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
  async live(on) {
    try { return await this.call('megulitCurve', on === undefined ? {} : { on }, { timeout: on === undefined ? 15000 : 120000 }); }
    catch (error) { if (/unsupported action|ANKI_UNSUPPORTED/i.test(error.message)) return null; throw error; }
  }

  async status() {
    const profile = String(await this.call('getActiveProfile') || ''), folder = profile && await this.folder();
    if (!folder) return { available: false };
    const installed = !!this.read(folder, '__init__.py');
    let state = this.get(), live = installed ? await this.live() : null, failed = false;
    if (live && !live.supported) return { available: false };
    if (live) {
      const known = state.profiles?.[profile];
      if (live.on) { if (!known) this.remember(profile, { original: true, done: true }); else if (!known.done) this.remember(profile, { ...known, done: true }); }
      else if (known?.done && state.want !== false) state = this.save({ want: false });
      else if (state.agreed && state.want !== false) {
        this.remember(profile, { original: false, done: false });
        try { live = await this.live(true); } catch { failed = true; }
        if (live?.on) this.remember(profile, { original: false, done: true }); else failed = true;
      }
    }
    const want = state.want !== false, on = live ? live.on || want && !failed : want;
    let disabled = false;
    if (installed && !live) try { disabled = JSON.parse(this.read(folder, 'meta.json')).disabled === true; } catch {}
    return { available: true, on: on && !disabled, live: !!live?.on, ask: want && !state.agreed && !live?.on, waiting: want && !!state.agreed && !live && !disabled, failed, disabled };
  }
  async set(on) {
    const profile = String(await this.call('getActiveProfile') || ''), folder = await this.folder();
    if (!profile || !folder) throw Error('ANKI_UNAVAILABLE');
    if (on) {
      this.install(folder);
      const { [profile]: _, ...profiles } = this.get().profiles || {};
      this.save({ want: true, agreed: true, profiles });
    } else {
      const now = this.read(folder, '__init__.py') ? await this.live() : null;
      if (now?.on && (await this.live(false))?.on !== false) throw Error('ANKI_FAILED');
      this.save({ want: false, agreed: true });
    }
    return this.status();
  }
}
module.exports = { AnkiCurve, NAME };
