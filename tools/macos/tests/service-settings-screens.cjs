// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

async function capture(repo, out) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-settings-screens-'));
  process.env.MEGULIT_ROOT = root;
  process.env.MEGULIT_WORK = root;
  process.env.MEGULIT_RELAY_BASE = 'off';
  const previousHome = process.env.HOME;
  const {startEdge, startWeb} = require(path.join(repo, 'validation/library-views-perf.cjs'));
  const {Settings} = require(path.join(repo, 'services/settings.cjs'));
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  let settings;
  try {
    Object.defineProperty(process, 'platform', {...platform, value:'darwin'});
    process.env.HOME = root;
    settings = new Settings(root).get();
  } finally {
    Object.defineProperty(process, 'platform', platform);
    if (previousHome === undefined) delete process.env.HOME; else process.env.HOME = previousHome;
  }
  const web = await startWeb();
  let edge;
  try {
    fs.mkdirSync(out, {recursive:true});
    edge = await startEdge(path.join(root, 'edge'));
    const origin = 'http://127.0.0.1:' + web.address().port;
    const styles = [...fs.readFileSync(path.join(repo,'web/index.html'),'utf8')
      .matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
    for (const section of ['anki', 'translation']) {
      await edge.send('Page.navigate', {url:origin + '/settings.js'});
      await edge.evaluate(`(async () => {
        document.documentElement.lang = 'zh-CN';
        document.body.innerHTML = '<main></main>';
        await Promise.all(${JSON.stringify(styles)}.map(href => new Promise(resolve => {
          const link = document.createElement('link');
          link.rel = 'stylesheet'; link.href = '/' + href;
          link.onload = resolve; link.onerror = resolve; document.head.append(link);
        })));
        const data = ${JSON.stringify(settings)};
        data.values.translation.provider = 'llamacpp';
        const api = async action => {
          if(action === 'settings_get') return data;
          if(action === 'anki_connect_status') return {macHost:true,installed:false};
          if(action === 'model_status') return {models:[],runtime:{external:true,installed:false,version:''}};
          if(action === 'local_models') return {managed:false,reachable:true,models:['fixture'],loaded:'fixture'};
          return {};
        };
        const {renderSettings} = await import('/settings.js');
        await renderSettings({main:document.querySelector('main'), section:${JSON.stringify(section)},
          api, invoke:async (_, args) => api(args.request.action), locale:'zh',
          text:{settings:'设置'}, esc:String, toast:()=>{}, heading:()=>'<div class="page-tools"></div>',
          isCurrent:()=>true, onSaved:async()=>{}});
        /* the local model step (web/local-model-picker.js) is drawn once its module has loaded, after renderSettings returns */
        const selector = ${JSON.stringify(section === 'anki' ? '.anki-tools' : '.local-hint')}, deadline = Date.now() + 10000;
        let element;
        while (!(element = document.querySelector(selector))) {
          if (Date.now() > deadline) throw new Error(selector + ' was not drawn');
          await new Promise(r => setTimeout(r, 50));
        }
        element.scrollIntoView({block:'center'});
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      })()`);
      const screenshot = await edge.send('Page.captureScreenshot', {format:'png'});
      fs.writeFileSync(path.join(out, section + '.png'), Buffer.from(screenshot.data, 'base64'));
    }
  } finally {
    await edge?.stop();
    web.close();
    await fs.promises.rm(root, {recursive:true,force:true,maxRetries:10,retryDelay:300});
  }
}
capture(path.resolve(process.argv[2]), path.resolve(process.argv[3])).catch(e => { console.error(e); process.exitCode = 1; });
