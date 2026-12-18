// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 分卷下载、解压、入库和清理（2026-12-18 店主：装完要删安装包，分卷也要能下载、安装、删除）。
   下载管理器（services/remote-games/downloads.cjs）从一个共享文件夹连接下合成的小分卷：.part1/.part2.rar、.7z.001/.002、旧式 .rar/.r00。
   7-Zip 换成测试里的假解压：它记下拿到的第一卷和旁边的全部分卷，把各卷按顺序拼起来写成 game.exe。查的是用户看得到的：
   整套分卷都下了、交给解压的是第一卷、作品进了库；装好以后暂存目录连同分卷和 .part/.json 一个不剩；解压失败时分卷都还在，能重试；
   用户自己导入的本地分卷不删。 */
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { RemoteGames } = require('../services/remote-games/index.cjs');
const connections = require('../services/remote-connections.cjs');
const seven = require('../core/seven-zip.cjs');
const { entry } = require('../services/remote-games/paths.cjs');

const crypt = (op, x) => op === 'seal' ? Buffer.from(x).toString('base64') : Buffer.from(x, 'base64').toString();
const SETS = [['Story.part1.rar', 'Story.part2.rar'], ['Story.7z.001', 'Story.7z.002'], ['Story.rar', 'Story.r00']];
const PART = 110000;

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'volumes-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 }));
  return root;
}
async function wait(s) {
  while (s.downloads.running) await s.downloads.running.done;
  return (await s.handle({ operation:'state' })).jobs[0];
}
/* 假 7-Zip：记下第一卷和同目录的分卷，按名字顺序（测试里的名字顺序就是卷序）拼起来 */
function fakeSeven(t, { fail = false } = {}) {
  const seen = [];
  t.mock.method(seven, 'sevenZip', () => 'fake-7z');
  t.mock.method(seven, 'unpack', async (command, archive, output) => {
    const dir = path.dirname(archive), stem = path.basename(archive).replace(/\.(?:part\d+\.rar|7z\.\d+|rar)$/i, '');
    const parts = fs.readdirSync(dir).filter(name => name.startsWith(stem + '.')).sort((a, b) => a.replace(/\.rar$/i, '.r!').localeCompare(b.replace(/\.rar$/i, '.r!')));
    seen.push({ first:path.basename(archive), parts });
    if (fail) throw Object.assign(Error('HOSTED_FORMAT'), { code:'HOSTED_FORMAT' });
    fs.writeFileSync(path.join(output, 'game.exe'), Buffer.concat(parts.map(name => fs.readFileSync(path.join(dir, name)))));
  });
  return seen;
}
/* 一个共享文件夹连接：列目录、按范围读文件，和网盘、NAS 连接一样交给下载管理器 */
function folder(dir) {
  return { async *list(key) { for (const name of fs.readdirSync(dir)) yield entry(key, name, false, fs.statSync(path.join(dir, name)).size); },
    async file(item) {
      const file = path.join(dir, path.basename(item.path)), size = fs.statSync(file).size;
      return { url:'https://nas.invalid' + item.path, size, version:'v1', async fetch(_, { headers }) {
        const range = headers.Range && /^bytes=(\d+)-(\d*)$/.exec(headers.Range), start = range ? Number(range[1]) : 0, end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        return { ok:true, status:range ? 206 : 200, headers:{ 'content-range':'bytes ' + start + '-' + end + '/' + size, 'content-length':end - start + 1 }, body:fs.createReadStream(file, { start, end }) };
      } };
    } };
}
const connect = (root, share) => ({ service:new RemoteGames(root, { crypt, open:() => folder(share) }), libraryId:connections.save(root, { protocol:'webdav', address:'https://nas.invalid/dav/', name:'NAS' }, crypt).id });
function writeSet(dir, names) {
  fs.mkdirSync(dir, { recursive:true });
  names.forEach((name, i) => fs.writeFileSync(path.join(dir, name), Buffer.alloc(PART, i + 1)));
}
const leftovers = dir => fs.readdirSync(dir, { recursive:true }).map(String).filter(name => /\.(?:part\d+\.rar|7z\.\d{3}|rar|r\d{2}|part|json)$/i.test(name));

for (const names of SETS) {
  test('下载分卷 ' + names.join(' + ') + '：整套下载、第一卷交给解压、入库，装好后暂存和分卷一个不剩', async t => {
    const root = temp(t), share = path.join(root, 'share'), seen = fakeSeven(t);
    writeSet(share, names);
    const { service:s, libraryId } = connect(root, share);
    await s.handle({ operation:'install', confirmed:true, libraryId, path:'/' + names[0] });
    const done = await wait(s);
    assert.equal(done.status, 'done', JSON.stringify(done));
    assert.ok(done.gameId, '作品进了库');
    assert.deepEqual(seen.map(x => [x.first, x.parts]), [[names[0], names]], '整套分卷都下了，交给解压的是第一卷');
    assert.equal(fs.statSync(path.join(done.directory, 'game.exe')).size, PART * names.length);
    const games = path.join(root, 'games');
    assert.deepEqual(fs.readdirSync(games), ['Story'], '暂存目录删掉了');
    assert.deepEqual(leftovers(games), [], '分卷和 .part/.json 临时文件一个不剩');
    assert.deepEqual(fs.readdirSync(share).sort(), [...names].sort(), '连接那头的文件不动');
  });
}

test('解压失败：下好的分卷都留着，重试不用重新下', async t => {
  const root = temp(t), share = path.join(root, 'share'), names = SETS[2];
  fakeSeven(t, { fail:true });
  writeSet(share, names);
  const { service:s, libraryId } = connect(root, share);
  await s.handle({ operation:'install', confirmed:true, libraryId, path:'/' + names[0] });
  const failed = await wait(s);
  assert.equal(failed.status, 'error');
  const kept = leftovers(path.join(root, 'games')).map(name => path.basename(name)).filter(name => names.includes(name)).sort();
  assert.deepEqual(kept, [...names].sort(), '失败时分卷都还在');
});

test('用户自己导入的本地分卷装好以后不删', async t => {
  const root = temp(t), mine = path.join(root, 'mine'), names = SETS[2], seen = fakeSeven(t);
  writeSet(mine, names);
  const s = new RemoteGames(root, { crypt });
  await s.handle({ operation:'local_archive', path:path.join(mine, names[1]) });
  const done = await wait(s);
  assert.equal(done.status, 'done', JSON.stringify(done));
  assert.deepEqual(seen.map(x => x.first), [names[0]], '从哪一卷导入都交给第一卷解压');
  assert.deepEqual(fs.readdirSync(mine).sort(), [...names].sort(), '用户的压缩包原样留着');
  assert.deepEqual(leftovers(path.join(root, 'games')), [], '自己的暂存清干净');
});
