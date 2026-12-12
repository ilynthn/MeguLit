// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 翻译 → 连接设置 in a narrow window. The API 地址 / 模型名称 rows and the 「API 密钥」 panel kept the wide two-column layout
   whatever the width: at a 900 px window the key's title and note had a 169 px column beside a 300 px input group, and at 760 px
   that column was 39 px (「API / 密 / 钥」 one character a line, the note ten lines tall) while the 地址 row's note stuck out of the
   card on both sides. The real web/ UI in headless Edge, dark and light: below the card's two-column width every part of the card
   stays inside it, nothing overlaps, the key input takes the card's width with 保存密钥 beside it at its full size; at 1280 the
   card looks as it did (title and note on the left, input and button on the right). */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openAppPage}=require('./helpers/edge-page-ready.cjs');
const {startEdge,startService,startWeb}=require('./library-views-perf.cjs');

const hasEdge=[process.env.MEGULIT_EDGE,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file=>file&&fs.existsSync(file));

/* the boxes of what the connection card shows, read after the window is resized */
const MEASURE=`(()=>{const c=document.querySelector('.tr-conn'),kp=c.querySelector('.key-panel');
 const box=e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width,h:r.height,sw:e.scrollWidth,cw:e.clientWidth};};
 const shown=e=>e.checkVisibility()&&e.getBoundingClientRect().width>0;
 const part=(name,e)=>e&&shown(e)?{name,...box(e)}:null;
 const rows=[...c.querySelectorAll(':scope>.settings-row')].filter(shown).map(row=>{const key=row.querySelector('[name]')?.name||'row';
  return [part(key+' label',row.querySelector('.setting-description h3,.setting-description label,.setting-description>:first-child')),part(key+' note',row.querySelector('.setting-description>.settings-help')),
   part(key+' control',row.querySelector('input:not([type=hidden]),.select-trigger,select'))].filter(Boolean);});
 const key={title:part('key title',kp.querySelector('.panel-title')),note:part('key note',kp.querySelector(':scope>.settings-help')),how:part('key how',kp.querySelector(':scope>.tr-key-how')),
  input:part('key input',kp.querySelector('#translation-key')),button:part('key button',kp.querySelector('.input-group button')),state:part('key state',kp.querySelector(':scope>.tr-key-state')),group:part('key group',kp.querySelector('.input-group'))};
 return {conn:box(c),panel:box(kp),rows,key};})()`;

const inside=(outer,inner)=>inner.l>=outer.l-1&&inner.r<=outer.r+1;
const overlap=(a,b)=>a.l<b.r-1&&b.l<a.r-1&&a.t<b.b-1&&b.t<a.b-1;

test('the connection card and its API key panel fit a narrow settings window',{skip:!hasEdge,timeout:300000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-key-narrow-'));process.env.MEGULIT_WORK=root;
 fs.mkdirSync(path.join(root,'data'),{recursive:true});fs.writeFileSync(path.join(root,'data','preferences.json'),JSON.stringify({language:'zh'}));
 const service=startService(root);let server,browser;
 t.after(async()=>{await browser?.stop();server?.close();await service.stop();await fs.promises.rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:150});});
 server=await startWeb(service);browser=await startEdge(path.join(root,'edge'));
 await openAppPage(browser,'home',`http://127.0.0.1:${server.address().port}/`);
 await browser.evaluate(`(async()=>{const deadline=Date.now()+60000,sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const wait=async(read,what)=>{let v;while(!(v=read())){if(Date.now()>deadline)throw Error('Timed out waiting for '+what);await sleep(50);}return v;};
  document.querySelectorAll('dialog').forEach(d=>{try{d.close();}catch{}d.remove();});
  await window.__megulitTest.navigate('settings');(await wait(()=>document.querySelector('.settings-nav [data-section="translation"]'),'the translation button')).click();
  await wait(()=>document.querySelector('.tr-conn .key-panel'),'the key panel');await sleep(300);
  /* an engine that needs an address, a model and a key: every row of the card is shown */
  const provider=document.querySelector('[name=provider]');provider.value='openai';provider.dispatchEvent(new Event('change',{bubbles:true}));
  await wait(()=>!document.querySelector('.tr-conn .key-panel').hidden&&document.querySelector('.tr-conn [name=model]')?.closest('.settings-row')?.checkVisibility(),'the openai rows');return 1;})()`);
 const at=async(width,theme)=>{await browser.send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  return browser.evaluate(`(async()=>{document.documentElement.dataset.theme='${theme}';await new Promise(r=>setTimeout(r,400));return ${MEASURE};})()`);};

 for(const theme of ['dark','light']){
  for(const width of [900,760]){
   const m=await at(width,theme),where=`${theme} ${width}px`;
   const parts=[...m.rows.flat(),...Object.values(m.key).filter(Boolean)];
   for(const p of parts)assert.ok(inside(m.conn,p),`${where}: ${p.name} [${Math.round(p.l)}, ${Math.round(p.r)}] stays inside the card [${Math.round(m.conn.l)}, ${Math.round(m.conn.r)}]`);
   for(const p of [m.key.title,m.key.note,...m.rows.flat().filter(p=>/note|label/.test(p.name))])
    assert.ok(p.sw<=p.cw+1,`${where}: ${p.name} is not cut off (${p.sw} > ${p.cw})`);
   /* one line of the title, not one character a line */
   assert.ok(m.key.title.h<=40,`${where}: the key title is one line (${Math.round(m.key.title.h)} px tall)`);
   const keyParts=['title','note','how','group','state'].map(k=>m.key[k]).filter(Boolean);
   for(let i=0;i<keyParts.length;i++)for(let j=i+1;j<keyParts.length;j++)
    assert.ok(!overlap(keyParts[i],keyParts[j]),`${where}: ${keyParts[i].name} and ${keyParts[j].name} do not overlap`);
   for(const row of m.rows)for(let i=0;i<row.length;i++)for(let j=i+1;j<row.length;j++)
    assert.ok(!overlap(row[i],row[j]),`${where}: ${row[i].name} and ${row[j].name} do not overlap`);
   for(const control of m.rows.flat().filter(p=>/control/.test(p.name)))
    assert.ok(control.w>=m.panel.w-2,`${where}: ${control.name} spans the card (${Math.round(control.w)} of ${Math.round(m.panel.w)})`);
   /* the input takes the card's width, the button keeps its size beside it */
   assert.ok(m.key.group.w>=m.panel.w-2,`${where}: the key input group spans the panel (${Math.round(m.key.group.w)} of ${Math.round(m.panel.w)})`);
   assert.ok(m.key.input.w>=m.panel.w*0.55,`${where}: the key input is wide (${Math.round(m.key.input.w)} of ${Math.round(m.panel.w)})`);
   assert.ok(m.key.button.sw<=m.key.button.cw+1&&m.key.button.w>=70,`${where}: 保存密钥 is not squeezed (${Math.round(m.key.button.w)} px)`);
   assert.ok(Math.abs(m.key.button.t-m.key.input.t)<12,`${where}: 保存密钥 stays beside the input`);
  }
  /* a wide window keeps the two columns: title and note on the left, input and button on the right of the same line */
  const wide=await at(1280,theme);
  assert.ok(wide.key.group.l>wide.key.title.r,`${theme} 1280px: the key input sits right of the title`);
  assert.ok(Math.abs(wide.key.group.t-wide.key.title.t)<30,`${theme} 1280px: the key input is on the title's line`);
  assert.ok(Math.abs(wide.key.group.w-300)<2,`${theme} 1280px: the input group keeps its 300 px column (${Math.round(wide.key.group.w)})`);
  for(const row of wide.rows){const label=row.find(p=>/label/.test(p.name)),control=row.find(p=>/control/.test(p.name));
   if(label&&control)assert.ok(control.l>label.r,`${theme} 1280px: ${control.name} stays right of its label`);}
 }
});
