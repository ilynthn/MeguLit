// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「添加」窗口选本机的文件和文件夹：服务端认得对不对（services/local-look.cjs）、用原来的动作加进去对不对。
   文件都是临时目录里的假文件，不启动任何程序。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { look, handle, localPath } = require('../services/local-look.cjs');
const store = require('../services/store.cjs');

function place(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-local-add-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  const put = (name, size = 16) => { const file = path.join(root, ...name.split('/')); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof size === 'string' ? size : Buffer.alloc(size, 1)); return file; };
  return { root, put, at: name => path.join(root, ...name.split('/')) };
}
/* 最小的快捷方式：只有一个 Unicode 目标路径 */
function link(target) {
  const wide = Buffer.from(target + '\0', 'utf16le'), info = Buffer.alloc(0x24 + 2), head = Buffer.alloc(0x4c);
  head.writeUInt32LE(0x4c, 0); head.writeUInt32LE(0x82, 0x14);
  info.writeUInt32LE(0x24 + 2 + wide.length + 2, 0); info.writeUInt32LE(0x24, 4); info.writeUInt32LE(1, 8);
  info.writeUInt32LE(0x24, 16); info.writeUInt32LE(0x24 + 1, 24); info.writeUInt32LE(0x26, 28); info.writeUInt32LE(0x26 + wide.length, 32);
  return Buffer.concat([head, info, wide, Buffer.alloc(2)]);
}
const EXE = 300000;
const brief = one => one.kind === 'many' ? one.items.map(brief) : [one.kind, one.name];

test('地址框里粘的本机路径：带引号、file:// 都认，网址和相对路径不算', () => {
  assert.equal(localPath('"D:\\游戏\\サクラの詩\\game.exe"'), 'D:\\游戏\\サクラの詩\\game.exe');
  assert.equal(localPath('  D:/a/b.epub '), 'D:\\a\\b.epub');
  assert.equal(localPath('file:///D:/a%20b/c.mkv'), 'D:\\a b\\c.mkv');
  for (const no of ['https://example.com/a.exe', 'a\\b.exe', '', '\\\\?\\C:\\x']) assert.equal(localPath(no), '', no);
});

test('单个文件各认各的；快捷方式看它指着什么', async t => {
  const { root, put, at } = place(t);
  const exe = put('桜の詩/game.exe', EXE);
  put('桜の詩/启动.bat', '@echo off\r\nstart "" "game.exe"\r\n'); fs.writeFileSync(at('打开.lnk'), link(exe)); fs.writeFileSync(at('目录.lnk'), link(path.dirname(exe)));
  for (const name of ['本.epub', '漫画.cbz', '第1話.mkv', '朗読.m4b', '频道.m3u8', '说明.xyz', 'disc.mds', 'disc.mdf']) put(name);
  const items = await look(root, ['桜の詩/game.exe', '桜の詩/启动.bat', '打开.lnk', '目录.lnk', '本.epub', '漫画.cbz', '第1話.mkv', '朗読.m4b', '频道.m3u8', '说明.xyz', 'disc.mds', 'disc.mdf', '没有.exe'].map(at));
  assert.deepEqual(items.map(brief), [['game', '桜の詩'], ['game', '启动'], ['game', '打开'], ['novel', '本'], ['comic', '漫画'], ['video', '第1話'], ['audiobook', '朗読'], ['list', '频道'], ['none', '说明.xyz'], ['disc', 'disc.mds'], ['none', undefined]],
    '指着文件夹的快捷方式就是那部游戏，和 exe 是同一部，不重复；.mds 和 .mdf 是一张盘');
  assert.deepEqual(items.find(one => one.kind === 'disc').paths.length, 2);
  assert.deepEqual(items.filter(one => one.kind === 'none').map(one => one.reason), ['TYPE', 'MISSING']);
});

test('文件夹：一部游戏找出启动文件；套了一层也找得到；几个一样像的才问', async t => {
  const { root, put, at } = place(t);
  put('恋と選挙/koisen.exe', EXE); put('恋と選挙/unins000.exe', EXE * 2); put('恋と選挙/config.exe', EXE * 2); put('恋と選挙/readme.txt');
  put('外层/JP/main.exe', EXE); put('外层/JP/readme.txt');
  put('两个/alpha.exe', EXE); put('两个/beta.exe', EXE + 10); put('两个/setup.exe', EXE);
  put('空的/a.xyz');
  const [one, nested, two, empty] = await look(root, ['恋と選挙', '外层', '两个', '空的'].map(at));
  assert.deepEqual([one.kind, one.name, one.exe], ['game', '恋と選挙', at('恋と選挙/koisen.exe')]);
  assert.deepEqual([nested.kind, nested.name, nested.exe], ['game', '外层', at('外层/JP/main.exe')]);
  assert.deepEqual([two.kind, two.choices.map(file => path.basename(file)).sort()], ['choice', ['alpha.exe', 'beta.exe']]);
  assert.deepEqual([empty.kind, empty.reason], ['none', 'EMPTY']);
});

test('文件夹：很多部游戏全列出来；旁边的书和视频也在；说明文件不算书', async t => {
  const { root, put, at } = place(t);
  for (const name of ['甲', '乙', '丙']) { put(`游戏/${name}/${name}.exe`, EXE); put(`游戏/${name}/说明.txt`); put(`游戏/${name}/op.mp4`); }
  put('游戏/番剧/第1話.mkv'); put('游戏/番剧/第2話.mkv'); put('游戏/小説.epub'); put('游戏/目录.txt');
  const [all] = await look(root, [at('游戏')]);
  assert.equal(all.kind, 'many');
  assert.deepEqual(brief(all).sort(), [['game', '丙'], ['game', '乙'], ['game', '甲'], ['novel', '小説'], ['video', '番剧']].sort());
});

test('文件夹：视频一个文件夹是一部，写着不同片名的子文件夹是几部；有声书、小说、漫画', async t => {
  const { root, put, at } = place(t);
  for (const n of [1, 2]) { put(`ある番組/第${n}話.mkv`); put(`動画/甲の物語/第${n}話.mkv`); put(`動画/乙の物語/第${n}話.mkv`); put(`多季/Season ${n}/第1話.mkv`); put(`朗読/${n}.mp3`); put(`漫画/第${n}巻/001.jpg`, 64); }
  put('ある番組/cover.txt'); put('小説/上.epub'); put('小説/下.txt', '本文');
  const [one, several, seasons, audio, comics, novels] = await look(root, ['ある番組', '動画', '多季', '朗読', '漫画', '小説'].map(at));
  assert.deepEqual(brief(one), ['video', 'ある番組']); assert.deepEqual(brief(several).sort(), [['video', '乙の物語'], ['video', '甲の物語']]);
  assert.deepEqual(brief(seasons), ['video', '多季']); assert.deepEqual(brief(audio), ['audiobook', '朗読']);
  assert.deepEqual(brief(comics), [['comic', '第1巻'], ['comic', '第2巻']]); assert.deepEqual(brief(novels).sort(), [['novel', '上'], ['novel', '下']]);
});

test('已经在库里的带着 id 回来；用完线程就没了，停下也不留', async t => {
  const { root, put, at } = place(t);
  const exe = put('ゲーム/game.exe', EXE), movie = put('第1話.mkv');
  fs.mkdirSync(at('app/data'), { recursive: true });
  const app = at('app'), db = store.openStore(app);
  t.after(() => { try { db.close(); } catch {} });
  const ask = paths => handle({ paths, view: 'v' }, { db, root: app });
  assert.deepEqual((await ask([at('ゲーム'), movie])).items.map(one => one.have), [undefined, undefined]);
  db.prepare('INSERT INTO games(id,title,executable,source,original) VALUES (?,?,?,?,?)').run('game-1', 'ゲーム', exe, 'manual', '{}');
  const { id } = await require('../services/video/core.cjs').dispatch({ action: 'video_open_local', path: movie }, { db, root: app });
  assert.deepEqual((await ask([at('ゲーム'), movie])).items.map(one => one.have), ['game-1', id]);
  const slow = ask([at('ゲーム')]); await handle({ operation: 'stop', view: 'v' }, { db, root: app });
  await assert.rejects(slow, /LOCAL_LOOK_STOPPED/);
  db.close();
});

test('有声书放得了：m4b 照 mp4 读，mp3 直接交给播放器', async t => {
  const { put } = place(t), { Session } = require('../services/video/session.cjs'), local = require('../services/video/local.cjs');
  const streams = local.play({ path: put('朗読.mp3') }).streams, opened = [];
  const session = new Session({ root: os.tmpdir(), gateway: { open: stream => (opened.push(stream), { ticket: 't', url: 'u', kind: stream.kind, type: stream.type }), close() {} }, streams, external: [], saved: {}, can: {} });
  await session.start(); t.after(() => session.close());
  assert.equal((await session.source()).type, 'audio/mpeg'); assert.equal(opened[0].kind, 'file');
});
