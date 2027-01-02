// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 影视字幕换句时一次显示齐：原文看得见的第一帧，注音（外语是音标）已经在上面，译文早就有的也在，位置和大小也已经是最后的样子。
   真实播放页里逐帧记录。分词每次要 80 毫秒，和真的差不多。没装 Edge 时跳过。 */
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { stage, hasEdge, sleep, V, LAYER } = require('./helpers/video-stage.cjs');
const skip = !hasEdge && '没装 Edge';
const WORDS = ['駅', '朝', '海', '山', '雨', '夜', '道', '花', '空', '店', '森', '冬'], KANA = ['えき', 'あさ', 'うみ', 'やま', 'あめ', 'よる', 'みち', 'はな', 'そら', 'みせ', 'もり', 'ふゆ'], CN = ['车站', '早晨', '海', '山', '雨', '夜晚', '路', '花', '天空', '店', '森林', '冬天'];
const at = index => ({ start: 1 + index * 1.5, end: 2.45 + index * 1.5 });
const JA = WORDS.map((word, index) => ({ ...at(index), text: index % 3 ? word + 'が見えてきたね' : word + 'が見えてきたから\nもう少しだけ歩こうか' }));
const ZH = CN.map((word, index) => ({ ...at(index), text: '看得到' + word + '了' })), EN = CN.map((_, index) => ({ ...at(index), text: 'Window number ' + 'abcdefghijkl'[index] }));
const SAID = new Map(JA.map((line, index) => [line.text.replace(/\s/g, ''), ZH[index].text]));
let video, slow = 80, serve = null; const asked = [];
const tokens = async text => {
  await sleep(slow);
  if (/^Window/.test(text)) return [{ surface: 'Window', reading: 'ˈwɪndoʊ', start: 0, end: 6, studyLanguage: 'en' }];
  return WORDS.flatMap((word, index) => text.includes(word) ? [{ surface: word, reading: KANA[index], dictionaryForm: word, partOfSpeech: '' }] : []);
};
before(async () => { if (hasEdge) video = await stage({ films: { ...Object.fromEntries(['/two', '/jump', '/slow', '/gap', '/once', '/late'].map(name => [name, [['ja', JA], ['zh', ZH]]])), '/one': ['ja', JA], '/en': [['en', EN], ['zh', ZH]] }, tokens, serve: (...given) => serve?.(...given), translate: async text => { asked.push(text); await sleep(300); return SAID.get(text.replace(/\s/g, '')) || ''; } }); });
after(() => video?.stop());

/* 每画一帧记一次：哪一句、这一帧原文、注音、译文各有多实、字在哪里多大 */
const record = () => video.evaluate(`(()=>{const seen=window.__seen=[],my=window.__run=(window.__run||0)+1;(function look(){if(window.__run!==my)return;const doc=${LAYER},win=doc?.defaultView,solid=n=>{let o=1;for(let x=n;x&&x.nodeType===1;x=x.parentElement){const s=win.getComputedStyle(x);if(s.display==='none'||s.visibility==='hidden')return 0;o*=Number(s.opacity)}return o};
  const s=doc?.querySelector('.megulit-hook-reader .sentence-text'),chars=s?[...s.querySelectorAll('.char-token')].filter(x=>x.textContent.trim()):[],ink=chars.length?solid(chars[0]):0;
  if(ink>0){const r=s.querySelector('[data-megulit-reading]'),c=doc.querySelector('.megulit-hook-reader .megulit-cn-output'),b=chars[0].getBoundingClientRect(),z=chars.at(-1).getBoundingClientRect(),cb=c?.getBoundingClientRect();
    seen.push({text:chars.map(x=>x.textContent).join(''),ink,ruby:r?solid(r)*Number(win.getComputedStyle(r,'::before').opacity):0,lift:r?Math.round(parseFloat(win.getComputedStyle(r,'::before').top)*2)/2:null,cn:c?.textContent?solid(c):0,said:c?.textContent||'',place:[b.left,b.top,z.bottom,b.height].map(Math.round).join(),under:c?.textContent?[cb.left,cb.top,cb.height].map(Math.round).join():''})}
  else seen.push(null);requestAnimationFrame(look)})()})()`);
/* 连着出现的同一句合成一段 */
async function lines() { const list = []; let last = null; for (const one of await video.evaluate('window.__seen')) { if (!one) { last = null; continue; } if (!last || last[0].text !== one.text) list.push(last = []); last.push(one); } return list; }
async function play(name, count) { await video.open(name); await record(); await video.until(`${V}.currentTime>${1.3 + count * 1.5}`, '放过 ' + count + ' 句', 60000); return (await lines()).slice(0, count); }
function whole(list, { translated = true } = {}) {
  for (const frames of list) { const [first] = frames, end = frames.at(-1), told = `「${end.text}」第一帧 ${JSON.stringify(first)}，后来 ${JSON.stringify(end)}`, late = frames.findIndex(one => one.ruby > 0.95);
    assert.ok(end.ruby > 0.95, '没有注音：' + told); assert.ok(first.ruby >= first.ink - 0.01, `注音晚了 ${late} 帧：` + told);
    if (translated) assert.ok(first.cn > 0.95 && first.said === end.said, `译文晚了 ${frames.findIndex(one => one.cn > 0.95)} 帧：` + told);
    if (translated) assert.ok(frames.every(one => one.cn > 0.95 && one.ruby > 0.95), `显示着的时候闪过（${frames.filter(one => one.cn <= 0.95 || one.ruby <= 0.95).length} 帧）：` + told);
    assert.equal(first.place, end.place, '字挪过或变过大小：' + told); assert.equal(first.lift, end.lift, '注音挪过：' + told); if (translated) assert.equal(first.under, end.under, '译文挪过：' + told); }
}

test('日语连着十句：原文、注音、中文字幕同一帧出现', { skip, timeout: 120000 }, async () => { const list = await play('/two', 10); assert.equal(list.length, 10); whole(list); await video.close(); });

test('机器翻译提前翻好，译文也在第一帧；提前的只有后面三句', { skip, timeout: 120000 }, async () => {
  asked.length = 0; const list = await play('/one', 6); assert.equal(list.length, 6); whole(list.slice(1)); whole(list.slice(0, 1), { translated: false });
  assert.equal(new Set(asked).size, asked.length, '同一句翻了两遍：' + asked); assert.ok(asked.length <= 10, '翻得太多：' + asked.length); await video.close();
});

test('跳到别处、分词很慢：绝不先出字再蹦注音', { skip, timeout: 120000 }, async () => {
  await video.open('/jump'); slow = 250; await record();
  /* 字幕那一层准备好以后再跳：慢的电脑上画面先放起来，那一层晚好几秒，跳过去的那一句早放完了 */
  await video.until(`!!${LAYER}?.querySelector('.megulit-hook-reader .sentence-text')?.textContent.trim()`, '第一次出字幕');
  const jump = line => video.evaluate(`(()=>{const s=document.querySelector('.vp-seek');s.value=${at(line).start + 0.1}/${V}.duration*Number(s.max);s.dispatchEvent(new Event('change'))})()`), said = line => video.until(`${LAYER}.querySelector('.megulit-hook-reader .sentence-text')?.textContent.includes(${JSON.stringify(WORDS[line])})`, WORDS[line]), bareOne = line => video.until(`${LAYER}.body.classList.contains('is-unread')&&${LAYER}.querySelector('.megulit-hook-reader .sentence-text')?.textContent.includes(${JSON.stringify(WORDS[line])})`, '没等到注音的「' + WORDS[line] + '」');
  await jump(7); await said(7); await sleep(1000); whole((await lines()).filter(one => one[0].text.includes(WORDS[7])));
  /* 刚准备好时眼前几句、平常后面三句都提前分词，所以等第一句出来再跳到更远的。等不到的：先出字，放着的时候一直没有注音；停下来才有 */
  slow = 1000; await video.close(); await video.open('/slow'); await record(); await said(0); await jump(5); await bareOne(5); await sleep(1200); await video.evaluate('window.__run++');
  const bare = (await lines()).filter(one => one[0].ruby === 0); assert.ok(bare.length, '有先出字的'); for (const one of bare) assert.ok(one.every(frame => frame.ruby === 0), '放着的时候注音蹦出来了：' + one[0].text);
  await jump(11); await bareOne(11); await video.evaluate(`${V}.pause()`); await sleep(1100); await record(); await sleep(100); assert.ok((await lines()).at(-1)?.at(-1).ruby > 0.95, '停下来要看得到注音');
  slow = 80; await video.close();
});

/* 画面先给到某一句字幕跟前就停住，播放器来问过字幕、拿到 answered 认的那种回答以后马上接着给：下一次来问最赶不上的时候。等不到那种回答的，wait 毫秒以后接着给 */
function heldAt(line, answered, wait = 20000) {
  const call = video.service.call; let go; const gone = new Promise(done => { go = done; }), timer = setTimeout(go, wait);
  let held = false, open = false; void gone.then(() => { open = true; });
  video.service.call = async (request, ms) => { const reply = await call(request, ms); if (held && request.action === 'video_cues' && answered(reply?.tracks)) go(); return reply; };
  serve = (req, res, data, from, to) => {
    if (open || !/-$/.test(req.headers.range || '')) return false;
    const cut = data.indexOf(Buffer.from(line.text)) - 12; held = true; if (from < cut) res.write(data.subarray(from, cut)); void gone.then(() => res.end(data.subarray(Math.max(from, cut), to + 1))); return true;
  };
  return { gone, held: () => held, stop() { clearTimeout(timer); go(); serve = null; video.service.call = call; } };
}

test('原文和译文的字幕没有一起到：也不先出原文再蹦译文', { skip, timeout: 60000 }, async () => {
  const film = heldAt(ZH[0], tracks => tracks?.study?.cues.length && !tracks.assist?.cues.length, 2500);
  try { await video.open('/gap'); await record(); await film.gone; assert.ok(film.held()); await video.until(`${V}.currentTime>3.2`, '放过两句'); } finally { film.stop(); }
  const list = (await lines()).slice(0, 2); assert.equal(list.length, 2); whole(list); await video.close();
});

/* 谁先到由测试定：样式到了，跳过去，那一句的分词到了，最后字体才到。放得很慢，机器再慢这一句也还没放完 */
test('字幕层刚准备好就跳过去、字体最后才到：那一句只画一次，显示着的时候不闪也不挪', { skip, timeout: 60000 }, async () => {
  const call = video.service.call, keep = rate => video.evaluate(`localStorage.setItem('megulit-video',JSON.stringify({...JSON.parse(localStorage.getItem('megulit-video')||'{}'),rate:${rate}}))`);
  let style, split; const styling = new Promise(done => { style = done; }), words = new Promise(done => { split = done; });
  video.service.call = async (request, ms) => {
    if (request.message?.type === 'videoStyle') await styling;
    const reply = await call(request, ms);
    if (request.message?.args?.text?.includes(WORDS[7])) split();
    return reply;
  };
  slow = 500; await keep(0.25);
  try {
    await video.evaluate("window.__fonts=new Promise(done=>{window.__fontsCome=done});addEventListener('megulit-lookup-host',()=>{document.querySelector('iframe.mg-lookup-host').contentWindow.__megulitLibraryHost.video.faces=window.__fonts},{capture:true,once:true})");
    await video.open('/once'); await record(); style(); await sleep(150);
    await video.evaluate(`(()=>{const s=document.querySelector('.vp-seek');s.value=${at(7).start + 0.1}/${V}.duration*Number(s.max);s.dispatchEvent(new Event('change'))})()`);
    await words; await sleep(100); await video.evaluate('window.__fontsCome()');
    await video.until(`!${V}.seeking&&${V}.currentTime>${at(7).end + 0.03}`, '放过这一句');
    const list = (await lines()).filter(one => one[0].text.includes(WORDS[7])); assert.equal(list.length, 1, '「' + WORDS[7] + '」出来了几次'); whole(list);
  } finally { slow = 80; style(); await keep(1); video.service.call = call; }
  await video.close();
});

test('刚跳过去字幕才取到：不到一秒的一句也要出来', { skip, timeout: 60000 }, async () => {
  const film = heldAt(JA[0], tracks => !tracks?.study?.cues.length);
  try {
    await video.open('/late'); await film.gone; assert.ok(film.held()); await record();
    await video.evaluate(`(()=>{const s=document.querySelector('.vp-seek');s.value=${at(7).start + 0.65}/${V}.duration*Number(s.max);s.dispatchEvent(new Event('change'))})()`);
    await video.until(`!${V}.seeking&&${V}.currentTime>${at(8).start + 0.3}`, '放过这一句');
  } finally { film.stop(); }
  const list = (await lines()).filter(one => one[0].text.includes(WORDS[7])); assert.equal(list.length, 1, '「' + WORDS[7] + '」没有出来'); whole(list); await video.close();
});

test('英语打开音标：原文、音标、译文同一帧出现', { skip, timeout: 120000 }, async () => {
  await video.evaluate("localStorage.setItem('megulit-video',JSON.stringify({...JSON.parse(localStorage.getItem('megulit-video')||'{}'),phonetics:true}))");
  const list = await play('/en', 6); assert.equal(list.length, 6); whole(list); await video.close();
});

test('一点开日语片就叫醒分词组件；看外语片的、没装组件的不叫（叫了会去下载）', () => {
  const { DatabaseSync } = require('node:sqlite'), host = require('../services/video/index.cjs'), store = require('../services/video/store.cjs'), db = store.ensure(new DatabaseSync(':memory:'));
  const add = (id, study) => db.prepare("INSERT INTO video_works(id,source,ref,title,study,added_at) VALUES(?,'local','{}',?,?,1)").run(id, id, study), calls = [];
  const words = installed => () => ({ installed: () => installed, ready: async () => { calls.push('醒'); throw Error('起不来也不影响播放'); } });
  add('new', ''); host.wake(db, 'new', words(true)); assert.equal(calls.length, 1, '没看过别的：当日语');
  host.wake(db, 'new', words(false)); assert.equal(calls.length, 1, '没装');
  add('en', 'en'); host.wake(db, 'en', words(true)); assert.equal(calls.length, 1, '英语片');
  add('ja', 'ja'); host.wake(db, 'ja', words(true)); assert.equal(calls.length, 2, '日语片');
  host.wake(db, '没有这部', words(true)); assert.equal(calls.length, 2); db.close();
});
