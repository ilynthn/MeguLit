// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const net = require('node:net');
const {createHmac, timingSafeEqual} = require('node:crypto');

// Frames are JSON lines. A malformed or oversized frame terminates the session.
// Enforce the limit on bytes before decoding, including for an unterminated line.
async function* lines(stream, {skipOversize = false} = {}) {
  let pending = Buffer.alloc(0);
  let dropping = false;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let start = 0;
    while (start < bytes.length) {
      const end = bytes.indexOf(10, start);
      const part = bytes.subarray(start, end < 0 ? undefined : end);
      if (pending.length + part.length > 65536) {
        if (!skipOversize) throw Error('READER_FRAME_SIZE');
        dropping = true;
      }
      if (!dropping) pending = Buffer.concat([pending, part]);
      if (end < 0) break;
      if (!dropping) yield pending.toString('utf8').trimEnd();
      pending = Buffer.alloc(0);
      dropping = false;
      start = end + 1;
    }
  }
  if (pending.length) throw Error('READER_INCOMPLETE_FRAME');
}

function proof(key, role) {
  return createHmac('sha256', Buffer.from(key, 'hex')).update('MeguLit reader/1 ' + role).digest('hex');
}
function authentic(value, expected) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) &&
    timingSafeEqual(Buffer.from(value, 'hex'), Buffer.from(expected, 'hex'));
}
function targetMatches(value, target) {
  return !!value && value.owner === target?.owner && value.windowID === target?.windowID &&
    Number.isSafeInteger(value.owner) && value.owner > 0 && value.owner <= 0x7fffffff &&
    Number.isSafeInteger(value.windowID) && value.windowID > 0 && value.windowID <= 0xffffffff;
}
function grantFor(encoded, target) {
  if (!encoded) return null;
  let value;
  try { value = JSON.parse(encoded); } catch { return null; }
  if (!targetMatches(value, target) || value.version !== 1 || !Number.isInteger(value.port) ||
      value.port < 1 || value.port > 65535 || !/^[0-9a-f]{64}$/.test(value.key)) return null;
  return value;
}

// HookBridge also emits status, diagnostics and control-related messages. Only
// selected live dialogue can reach the reading pipeline over this transport.
function dialogue(record) {
  if (record?.type !== 'hookSource' || record.hookActive !== true ||
      (record.origin !== undefined && record.origin !== 'live') ||
      typeof record.text !== 'string' || !record.text.trim() || record.text.length > 4000) return null;
  return {type:'hookSource', hookActive:true, origin:'live', text:record.text};
}

function receive(grant, onSource, onEnd) {
  const socket = net.createConnection({host:'127.0.0.1', port:grant.port});
  const deadline = setTimeout(() => socket.destroy(), 5000);
  const finished = (async () => {
    let paired = false;
    socket.write(proof(grant.key, 'reader') + '\n');
    for await (const line of lines(socket)) {
      if (!paired) {
        if (!authentic(line, proof(grant.key, 'source'))) throw Error('READER_SOURCE_AUTH');
        clearTimeout(deadline);
        paired = true;
        continue;
      }
      const record = dialogue(JSON.parse(line));
      if (record) onSource(record);
    }
  })().catch(() => {}).finally(() => {
    clearTimeout(deadline);
    socket.destroy();
    onEnd();
  });
  return {close:() => socket.destroy(), finished};
}

function bind(runtime, target, encoded) {
  const previous = runtime.macTextSession;
  if (previous && targetMatches(previous.target, target)) {
    if (previous.lastPayload) runtime.emit('macos-reader-source', {target, payload:previous.lastPayload});
    return {windowReady:true, attached:false, sourceRequested:true};
  }
  previous?.close();
  const grant = grantFor(encoded, target);
  if (!grant || runtime.macTextGrantUsed || runtime.libraryOnly()) return {windowReady:true, attached:false};
  runtime.macTextGrantUsed = true;
  const {HookNative} = require('../../core/hook-native.cjs');
  const session = {target};
  runtime.macTextSession = session;
  const emit = payload => {
    if (runtime.macTextSession !== session || runtime.libraryOnly()) return;
    // Rust compares the tuple again on the AppKit main thread before delivering.
    if (typeof payload.hookSource === 'string') {
      if (runtime.reader) runtime.reader.lastLine = payload.hookSource;
      session.lastPayload = {...payload, processAttached:false};
      runtime.emit('macos-reader-source', {target, payload:session.lastPayload});
    }
  };
  const hooks = new HookNative(require('node:path').join(runtime.root, 'native'), emit, () => {
    throw Error('READER_SOURCE_ONLY');
  });
  const connection = receive(grant, record => hooks.sourcePage(record, ''), () => session.close());
  session.close = () => {
    if (runtime.macTextSession !== session) return;
    runtime.macTextSession = null;
    connection.close();
    void hooks.stop().catch(() => {});
    if (runtime.reader) runtime.reader.lastLine = '';
    runtime.emit('macos-reader-source', {target, payload:{hookSource:null, hookActive:false, receivedText:false}});
  };
  return {windowReady:true, attached:false, sourceRequested:true};
}

module.exports = {authentic, bind, dialogue, grantFor, lines, proof, receive, targetMatches};
