// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { singleResult } = require('./translation-format.cjs');

// Dialogue expires on the next line. A page and a set of choices can have
// several valid rows at once, so keep those, with a bound on background work.
class LocalQueue {
  jobs = new Map();
  running = false;

  cancelStale(clear = false) {
    for (const [key, job] of this.jobs) {
      if (!clear) {
        job.consumers = job.consumers.filter(c => c.current());
        if (job.consumers.length) continue;
      }
      this.jobs.delete(key);
      job.controller.abort(new Error('Superseded sentence'));
      job.reject(job.controller.signal.reason);
    }
  }
  submit(key, current, foreground, run) {
    this.cancelStale();
    if (!current()) return Promise.reject(new Error('Superseded sentence'));
    const same = this.jobs.get(key);
    if (same) {
      same.consumers.push({ current, foreground });
      return same.promise;
    }
    if (this.jobs.size >= 16) {
      const last = [...this.jobs.values()].reverse().find(j => !j.started && !j.foreground?.());
      if (!foreground?.() || !last) return Promise.reject(new Error('Local translation queue full'));
      this.jobs.delete(last.key);
      last.reject(new Error('Superseded sentence'));
    }
    // Dialogue, choices and backlog can share a cache key but expire independently.
    const job = {
      ...Promise.withResolvers(), key, run, controller:new AbortController(),
      consumers:[{ current, foreground }],
      current:() => job.consumers.some(c => c.current()),
      foreground:() => job.consumers.some(c => c.foreground?.() && c.current()),
    };
    this.jobs.set(key, job);
    this.drain();
    return job.promise;
  }
  async drain() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.jobs.size) {
        const job = [...this.jobs.values()].find(j => j.foreground?.()) || this.jobs.values().next().value;
        job.started = true;
        try { job.resolve(await job.run(job.controller.signal, job.current)); }
        catch (error) { job.reject(error); }
        finally { if (this.jobs.get(job.key) === job) this.jobs.delete(job.key); }
      }
    } finally { this.running = false; }
  }
}

// Ignore short stammers, laughter and punctuation. Latin token loops can
// also start in the middle of an unbroken word, e.g. "engfoengengeng".
function invalidGeneration(text, source = '', totalLength = text?.length) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\ufffd')) return true;
  const loop = /[a-z]{5}([a-z]{3,12})\1{2}/i.test(text) ||
    (text.length >= 18 && /([\p{L}\p{N}].{2,31}?)\1{5}|([\p{L}\p{N}].)\2{8}/iu.test(text.replace(/\s+/g, '')));
  if (!loop) return false;
  // A repeated line can legitimately translate to a repeated phrase of a
  // different length. Compare the whole output, even when scanning a stream tail.
  const original = source.replace(/\s+/g, '');
  return totalLength > original.length * 4 || !/([\p{L}\p{N}].{0,31}?)\1{2}/iu.test(original);
}

function configure(payload, text, provider) {
  payload.stream = true;
  payload.frequency_penalty ??= 0.2;
  // General-purpose servers can charge reasoning tokens to the same budget.
  const min = provider === 'sakura' || provider === 'llamacpp' ? 128 : 512;
  payload.max_tokens = Math.min(payload.max_tokens, Math.max(min, text.length * 4 + 32));
}

// Some OpenAI-compatible servers ignore stream and answer with one JSON object.
// Never publish a partial response. Leaving the async iterator cancels the
// fetch body, including when a model is still emitting a repeated phrase.
async function readCompletion(response, contentText, source) {
  if (!response.headers?.get?.('content-type')?.includes('text/event-stream')) {
    const body = await response.json(), choice = singleResult(body?.choices);
    if (body?.error || (choice?.finish_reason !== undefined && choice.finish_reason !== 'stop') ||
        invalidGeneration(contentText(choice?.message?.content), source)) throw Error('Invalid local translation');
    return body;
  }
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let buffer = '', content = '', usage, finished = false;
  for await (const bytes of response.body) {
    buffer += decoder.decode(bytes, {stream:true});
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') {
        if (!finished || invalidGeneration(content, source)) throw Error('Incomplete local translation');
        return { choices:[{ message:{ content } }], usage };
      }
      const chunk = JSON.parse(data);
      if (chunk.error) throw Error('Local generation failed');
      if (chunk.usage) usage = chunk.usage;
      if (chunk.choices?.length === 0 && chunk.usage) continue;
      const choice = singleResult(chunk.choices);
      if (!choice || finished || (choice.finish_reason != null && choice.finish_reason !== 'stop'))
        throw Error('Incomplete local translation');
      const piece = contentText(choice.delta?.content);
      if (piece) {
        // Six 32-character units can straddle two network reads.
        const window = content.slice(-192) + piece;
        if (window.trim() && invalidGeneration(window, source, content.length + piece.length))
          throw Error('Invalid local translation');
        content += piece;
      }
      finished = choice.finish_reason === 'stop';
    }
  }
  throw Error('Incomplete local translation');
}

module.exports = { LocalQueue, configure, readCompletion, invalidGeneration };
