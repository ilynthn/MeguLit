// SPDX-License-Identifier: GPL-3.0-or-later
import { createReadStream } from 'node:fs';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PART_SIZE, IDLE_MS, readJson, sendStream, httpError } from '../site/mirror/src/release-transfer.mjs';

// The async iterator reads on demand and closes the descriptor when HTTP cancels mid-file.
export function fileStream(file, range) {
  return ReadableStream.from(createReadStream(file, range));
}

async function forward(url, { headers, file, releaseId, signal, logProgress, fetchImpl, idleMs = IDLE_MS }) {
  const controller = new AbortController();
  // The Worker sends progress from the upstream POST, including while waiting for its response.
  // Allow it one reporting interval to deliver its own, more precise idle error.
  let lastProgress = Date.now(), lastSent = -1;
  const timer = setInterval(() => {
    if (Date.now() - lastProgress >= idleMs + 5000) controller.abort(new Error('no forwarding progress from R2'));
  }, 1000);
  try {
    const response = await fetchImpl(url + '?action=forward', { method: 'POST', headers,
      body: JSON.stringify({ releaseId, name: file.name, label: file.label }), redirect: 'error',
      signal: AbortSignal.any([signal, controller.signal]) });
    if (!response.ok) await readJson(response);
    let pending = '';
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.error) throw httpError(event.status, 'R2 to GitHub: ' + event.error);
        if (event.asset) return event.asset;
        if (event.progress.sent > lastSent) {
          lastSent = event.progress.sent;
          lastProgress = Date.now();
        }
        logProgress('R2 to GitHub', event.progress);
      }
    }
    throw new Error('R2 forwarding response ended without an asset');
  } finally {
    clearInterval(timer);
    controller.abort();
  }
}

export async function uploadViaR2(file, options) {
  const { releaseId, mirrorToken, signal, fetchImpl, log, logProgress,
    mirror = 'https://dl.megulit.com', checkpointRoot = path.join(os.tmpdir(), 'megulit-release-r2') } = options;
  const url = mirror + '/release-staging/' + file.sha256 + '/' + encodeURIComponent(path.basename(file.path));
  const checkpoint = path.join(checkpointRoot, path.basename(file.path) + '-' + file.sha256 + '.json');
  let state = { parts: [] };
  try { state = JSON.parse(await fs.readFile(checkpoint, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const headers = { authorization: 'Bearer ' + mirrorToken, 'x-release-size': String(file.size) };
  const control = async (action, body) => readJson(await fetchImpl(url + '?action=' + action, {
    method: 'POST', headers, body: body && JSON.stringify(body), redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(options.idleMs ?? IDLE_MS)]),
  }));
  async function save() {
    await fs.mkdir(checkpointRoot, { recursive: true });
    const tmp = checkpoint + '.' + process.pid + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(state), { mode: 0o600 });
    await fs.rename(tmp, checkpoint);
  }
  if (state.uploadId) headers['x-upload-id'] = state.uploadId;
  try {
    const start = await control('start');
    if (!start.complete) {
      if (!start.uploadId) throw new Error('R2 did not return a multipart upload ID');
      if (state.uploadId !== start.uploadId) {
        state = { uploadId: start.uploadId, parts: [] };
        await save();
      }
      headers['x-upload-id'] = state.uploadId;
      const count = Math.ceil(file.size / PART_SIZE);
      log('R2 confirmed ' + Math.min(state.parts.length * PART_SIZE, file.size) + '/' + file.size + ' bytes');
      for (let i = state.parts.length; i < count; i++) {
        const startByte = i * PART_SIZE;
        const size = Math.min(PART_SIZE, file.size - startByte);
        const part = await sendStream(url + '?part=' + (i + 1), { method: 'PUT', headers, size, signal, fetchImpl,
          body: fileStream(file.path, { start: startByte, end: startByte + size - 1 }),
          idleMs: options.idleMs, reportMs: options.reportMs,
          progress: p => logProgress('R2 part ' + (i + 1) + '/' + count, p) });
        if (part.partNumber !== i + 1 || !part.etag) throw new Error('R2 did not confirm part ' + (i + 1));
        state.parts.push(part);
        await save();
        log('R2 confirmed ' + (startByte + size) + '/' + file.size + ' bytes');
      }
      await control('complete', { parts: state.parts });
    } else log('R2 already has ' + file.size + '/' + file.size + ' bytes');
  } catch (error) {
    if (error.status === 410) await fs.rm(checkpoint, { force: true });
    throw error;
  }
  await fs.rm(checkpoint, { force: true });
  delete headers['x-upload-id'];
  return forward(url, { ...options, file, headers });
}
