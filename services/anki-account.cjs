// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Anki 里的用户（profile）和 AnkiWeb 同步。AnkiConnect 能列出、切换用户，能同步，没有登录的接口：要登录，或者同步时要选留哪一边，
   都打开 Anki 自己的窗口由用户来。这里不收密码，也不读 Anki 存登录信息的文件；登录着没有，只按上一次同步的结果说。 */
const fs = require('node:fs'), path = require('node:path');
const { counts, problem } = require('./anki-package.cjs');

const SYNC_MS = 10 * 60000, SWITCH_MS = 90000, LARGEST = 400 << 20, AUTO_GAP = 120000;
const safe = name => encodeURIComponent(name).replace(/[*.]/g, one => '%' + one.charCodeAt(0).toString(16)).slice(0, 120);
const sizes = file => ['', '-wal'].map(end => { try { const one = fs.statSync(file + end); return one.size + ':' + one.mtimeMs; } catch { return ''; } }).join('|');
let running = null, lastAuto = 0;

class AnkiAccount {
  constructor({ root, config, anki, runner, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now }) { Object.assign(this, { root, config, anki, runner, wait, now }); }
  call(action, params, options) { return this.anki.call(this.config, action, params, options); }
  get stateFile() { return path.join(this.root, 'data', 'config', 'anki-account.json'); }
  readState() { try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')) || {}; } catch { return {}; } }
  saveState(profile, values) {
    const state = this.readState();
    state[profile] = { ...state[profile], ...values };
    fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
    fs.writeFileSync(this.stateFile + '.new', JSON.stringify(state));
    fs.renameSync(this.stateFile + '.new', this.stateFile);
  }
  /* 现在打开着的用户和他的收藏文件；Anki 停在选用户的窗口时是 null */
  async current() {
    const profile = await this.call('getActiveProfile');
    if (!profile) return null;
    let media;
    try { media = await this.call('getMediaDirPath'); } catch (error) { if (error.busy || /NoneType/.test(error.message)) return null; throw error; }
    return { profile, collection: path.join(path.dirname(media), 'collection.anki2') };
  }
  /* Anki 开着时照样能抄：它一直占着文件，但不锁读。抄的前后文件没变、抄出来的打得开，才算数 */
  async copy(collection, target) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const before = sizes(collection);
      for (const end of ['', '-wal', '-shm']) fs.rmSync(target + end, { force: true });
      await fs.promises.copyFile(collection, target);
      if (fs.existsSync(collection + '-wal')) await fs.promises.copyFile(collection + '-wal', target + '-wal');
      if (sizes(collection) === before) try { return counts(target); } catch {}
      await this.wait(400);
    }
    throw problem('ANKI_BACKUP_FAILED');
  }
  async syncedAt(collection) {
    const key = sizes(collection);
    if (AnkiAccount.seen?.key === key && AnkiAccount.seen.collection === collection) return AnkiAccount.seen.at;
    let size = 0;
    for (const end of ['', '-wal']) try { size += fs.statSync(collection + end).size; } catch {}
    if (size > LARGEST) return null;
    const folder = path.join(this.root, 'data', 'cache'), copy = path.join(folder, `anki-read-${process.pid}-${this.now()}.anki2`);
    fs.mkdirSync(folder, { recursive: true });
    try { const at = (await this.copy(collection, copy)).syncedAt; AnkiAccount.seen = { key, collection, at }; return at; }
    catch { return null; } finally { for (const end of ['', '-wal', '-shm']) fs.rmSync(copy + end, { force: true }); }
  }
  async status() {
    let profiles;
    try { profiles = await this.call('getProfiles'); } catch { return { connected: false }; }
    const ours = !!(this.runner?.started && !this.runner.handedOver), base = { connected: true, profiles, ours, shown: ours && !this.runner.hidden, syncing: !!running };
    const open = await this.current().catch(() => null);
    if (!open) return { ...base, profile: '' };
    const kept = this.readState()[open.profile] || {}, read = await this.syncedAt(open.collection);
    return { ...base, profile: open.profile, syncedAt: read ?? kept.at ?? null, login: kept.login || '', problem: kept.problem || '' };
  }
  async switch(profile) {
    if (!(await this.call('getProfiles')).includes(profile)) throw problem('ANKI_PROFILE_MISSING');
    if ((await this.current())?.profile === profile) return { profile };
    await this.call('loadProfile', { name: profile });
    const end = this.now() + SWITCH_MS;
    while (this.now() < end) {
      await this.wait(500);
      const open = await this.current().catch(() => null);
      if (open?.profile === profile) { await this.runner?.rehide?.(); return { profile }; }
    }
    await this.runner?.rehide?.();
    throw problem('ANKI_SWITCH_TIMEOUT');
  }
  /* 结果：ok；login 没登录或登录过期；choose 两边差太多，Anki 要用户选留哪一边；failed 其他（没网、服务器忙） */
  async sync() {
    if (running) return running;
    running = (async () => {
      const open = await this.current();
      if (!open) throw problem('ANKI_PROFILE_NEEDED');
      try {
        await this.call('sync', {}, { timeout: SYNC_MS });
        this.saveState(open.profile, { login: 'in', problem: '', at: this.now() });
        return { result: 'ok' };
      } catch (error) {
        const text = String(error.message), result = /auth not configured/i.test(text) ? 'login' : /Sync status \d/i.test(text) ? 'choose' : 'failed';
        this.saveState(open.profile, { problem: result, ...(result === 'login' ? { login: 'out' } : result === 'choose' ? { login: 'in' } : {}) });
        return { result };
      } finally { await this.runner?.rehide?.(); }
    })().finally(() => { running = null; });
    return running;
  }
  /* 复习完一轮：只在上次没出问题时同步，绝不打开窗口 */
  async auto() {
    if (!this.config.ankiWebAutoSync || running || this.now() - lastAuto < AUTO_GAP) return null;
    const open = await this.current().catch(() => null);
    if (!open || ['login', 'choose'].includes(this.readState()[open.profile]?.problem)) return null;
    lastAuto = this.now();
    return this.sync();
  }
}
module.exports = { AnkiAccount, safe };
