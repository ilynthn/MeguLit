// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 系统 tar 只收 ANSI 参数：只有代码页表示不了的路径才换成 ASCII 别名，别名建不了时报明确的原因码，不整包复制 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const archive = require('../core/system-archive.cjs');
const { reasonOf } = require('../services/novel/source/failure.cjs');
const FIX = path.join(__dirname, 'fixtures/novel-web');
const windows = process.platform === 'win32';

function folder(t) {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'system-archive-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('代码页表示得了的路径原样交给 tar，不建别名（936 下的中文 NAS 路径照旧能用）', { skip: !windows }, async t => {
  /* é 在 GBK 和 Windows-1252 里都有：CI 和中文系统都算「表示得了」 */
  const file = path.join(folder(t), 'café.7z');
  fs.copyFileSync(path.join(FIX, 'pages.7z'), file);
  const made = t.mock.method(fsp, 'mkdtemp');
  assert.match(await archive.inventory(file), /10\.png/);
  assert.equal(made.mock.callCount(), 0);
});

test('名字表示不了又建不了硬链接（跨卷、网络位置）时报 IMPORT_ARCHIVE_PATH，不复制整个压缩包', { skip: !windows }, async t => {
  const file = path.join(folder(t), '本한♡.7z');
  fs.copyFileSync(path.join(FIX, 'pages.7z'), file);
  t.mock.method(fsp, 'link', async () => { throw Object.assign(Error('cross-device link'), { code: 'EXDEV' }); });
  const copied = t.mock.method(fsp, 'copyFile');
  await assert.rejects(archive.inventory(file), /^Error: IMPORT_ARCHIVE_PATH$/);
  assert.equal(copied.mock.callCount(), 0);
  assert.equal(reasonOf(Error('IMPORT_ARCHIVE_PATH')), 'file_path');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['本한♡.7z'], '没有留下临时链接');
});

test('本地压缩包超时是「太大」，不是网络问题；文件太大有自己的原因', async t => {
  const file = path.join(folder(t), 'pages.7z');
  fs.copyFileSync(path.join(FIX, 'pages.7z'), file);
  const signal = AbortSignal.timeout(0);
  await new Promise(resolve => setTimeout(resolve, 5));
  const error = await archive.inventory(file, signal).then(() => null, error => error);
  assert.equal(error?.message, 'IMPORT_EXTRACT_TIMEOUT');
  assert.equal(reasonOf(error), 'too_large');
  assert.equal(reasonOf(Object.assign(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))), 'network', '联网请求的超时仍是网络问题');
  assert.equal(reasonOf(Error('NOVEL_FILE_TOO_LARGE')), 'too_large');
});
