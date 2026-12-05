// SPDX-License-Identifier: GPL-3.0-or-later
// Shared by the release CLI and the mirror Worker. Bytes here are handed to HTTP.
// Only a successful UploadPart or a verified GitHub asset counts as remotely committed.
export const PART_SIZE = 8 * 1024 * 1024;
export const IDLE_MS = 30_000;
export const LIMIT_MS = 15 * 60_000;

export function httpError(status, message = 'HTTP ' + status) {
  return Object.assign(new Error(message), { status });
}

export async function readJson(response) {
  if (!response.ok) {
    const detail = response.headers.get('x-megulit-release-error');
    await response.body?.cancel();
    throw httpError(response.status, 'HTTP ' + response.status + (detail ? ' (' + detail + ')' : ''));
  }
  return response.status === 204 ? null : response.json();
}

export function matchesAsset(asset, file) {
  return asset?.state === 'uploaded' && asset.size === file.size && asset.digest === 'sha256:' + file.sha256;
}

export async function sendStream(url, { body, size, method = 'POST', headers, progress,
  idleMs = IDLE_MS, limitMs = LIMIT_MS, reportMs = 5000, signal, fetchImpl = fetch }) {
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  let sent = 0, lastBytes = 0, phase = 'connecting';
  const started = Date.now();
  let lastWrite = started, lastReport = started;
  function report() {
    const now = Date.now();
    progress({ phase, sent, size, speed: Math.round((sent - lastBytes) * 1000 / Math.max(1, now - lastReport)) });
    lastBytes = sent;
    lastReport = now;
  }
  report();
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastWrite >= idleMs || now - started >= limitMs) {
      const reason = now - lastWrite >= idleMs ? 'no progress for ' + idleMs + ' ms' : 'deadline of ' + limitMs + ' ms';
      controller.abort(new Error(reason + ' (' + phase + ', ' + sent + '/' + size + ' bytes)'));
    } else if (now - lastReport >= reportMs) report();
  }, Math.min(1000, reportMs, idleMs));
  // workerd derives Content-Length from the stream itself. Keep backpressure on both HTTP legs.
  const wire = typeof FixedLengthStream === 'function' ? new FixedLengthStream(size) : new TransformStream();
  const writer = wire.writable.getWriter();
  try {
    const piping = body.pipeTo(new WritableStream({
      async write(chunk) {
        await writer.write(chunk);
        sent += chunk.byteLength;
        phase = 'sending';
        lastWrite = Date.now();
      },
      close: () => writer.close(),
      abort: reason => writer.abort(reason),
    }), { signal: controller.signal }).then(() => {
      lastWrite = Date.now();
      phase = 'waiting for response';
      report();
    });
    const posting = fetchImpl(url, { method, headers: { ...headers, 'content-length': String(size) },
      body: wire.readable, duplex: 'half', redirect: 'manual', signal: controller.signal }).then(readJson);
    const [, data] = await Promise.all([piping, posting]);
    return data;
  } catch (error) {
    throw controller.signal.aborted ? controller.signal.reason : error;
  } finally {
    clearInterval(timer);
    signal?.removeEventListener('abort', cancel);
    controller.abort();
    if (!wire.readable.locked) await wire.readable.cancel().catch(() => {});
  }
}
