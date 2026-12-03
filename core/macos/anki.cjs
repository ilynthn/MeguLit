// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const open = promisify(require('node:child_process').execFile);
const { AnkiProcess, ankiConnectInstalled } = require('../anki-process.cjs');

function findApp(configured, env = process.env, exists = fs.existsSync) {
  return [configured, '/Applications/Anki.app', env.HOME && path.join(env.HOME, 'Applications', 'Anki.app')]
    .find(app => app && exists(path.join(app, 'Contents', 'Info.plist'))) || '';
}

// LaunchServices can hand the request to an already running Anki. A successful open
// never grants ownership of its process or collection.
class MacAnkiProcess extends AnkiProcess {
  constructor(options = {}) {
    super(options);
    this.launch = options.launch || ((app, background) => open('/usr/bin/open', [...(background ? ['-g', '-j'] : []), '-a', app]));
  }
  find() { return findApp(this.config().ankiPath); }

  start() {
    if (this.starting) return this.starting;
    const generation = ++this.startGen;
    const task = this.connect(generation).finally(() => {
      if (this.starting === task) this.starting = null;
    });
    this.starting = task;
    return task;
  }
  async connect(generation) {
    const check = () => { if (generation !== this.startGen) throw Error('ANKI_OFFLINE'); };
    const online = await this.online();
    check();
    if (online) return {running:true, started:false};
    const app = this.find();
    if (!app) throw Error('ANKI_MAC_SETUP');
    if (ankiConnectInstalled() === false) throw Error('ANKI_CONNECT_MISSING');
    await this.launch(app, true);
    const deadline = this.now() + 10000;
    do {
      check();
      if (await this.online()) return {running:true, started:false};
      await this.wait(500);
    } while (this.now() < deadline);
    throw Error('ANKI_RECONNECT_TIMEOUT');
  }
  async reconnect() { await this.start(); return {connected:true, started:false}; }
  async repair() { await this.start(); return {running:true, repaired:false}; }
  async show() {
    const app = this.find();
    if (!app) throw Error('ANKI_MAC_SETUP');
    await this.launch(app, false);
    return 1;
  }
  async hide() { return 0; }
}

module.exports = { MacAnkiProcess, findApp };
