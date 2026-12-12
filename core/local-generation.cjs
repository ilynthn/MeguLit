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
      if (!clear && job.current()) continue;
      this.jobs.delete(key);
      job.controller.abort(new Error('Superseded sentence'));
      job.reject(job.controller.signal.reason);
    }
  }
  submit(key, current, foreground, run) {
    this.cancelStale();
    if (!current()) return Promise.reject(new Error('Superseded sentence'));
    const same = this.jobs.get(key);
    if (same) return same.promise;
    if (this.jobs.size >= 16) {
      const last = [...this.jobs.values()].reverse().find(j => !j.started && !j.foreground?.());
      if (!foreground?.() || !last) return Promise.reject(new Error('Local translation queue full'));
      this.jobs.delete(last.key);
      last.reject(new Error('Superseded sentence'));
    }
    const job = { ...Promise.withResolvers(), key, current, foreground, run, controller:new AbortController() };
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
        try { job.resolve(await job.run(job.controller.signal)); }
        catch (error) { job.reject(error); }
        finally { if (this.jobs.get(job.key) === job) this.jobs.delete(job.key); }
      }
    } finally { this.running = false; }
  }
}

// Ignore short stammers, laughter and punctuation. Latin token loops can
// also start in the middle of an unbroken word, e.g. "engfoengengeng".
function invalidGeneration(text) {
  if (typeof text !== 'string' || !text.trim() || text.includes('\ufffd')) return true;
  if (/[a-z]{5}([a-z]{3,12})\1{2}/i.test(text)) return true;
  if (text.length < 18) return false;
  return /([\p{L}\p{N}].{2,31}?)\1{5}|([\p{L}\p{N}].)\2{8}/iu.test(text.replace(/\s+/g, ''));
}

function configure(payload, text) {
  payload.stream = true;
  payload.frequency_penalty ??= 0.2;
  payload.max_tokens = Math.min(payload.max_tokens, Math.max(128, text.length * 4 + 32));
}

// Some OpenAI-compatible servers ignore stream and answer with one JSON object.
// Never publish a partial response. Leaving the async iterator cancels the
// fetch body, including when a model is still emitting a repeated phrase.
async function readCompletion(response, contentText) {
  if (!response.headers?.get?.('content-type')?.includes('text/event-stream')) {
    const body = await response.json(), choice = singleResult(body?.choices);
    if (body?.error || (choice?.finish_reason !== undefined && choice.finish_reason !== 'stop') ||
        invalidGeneration(contentText(choice?.message?.content))) throw Error('Invalid local translation');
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
        if (!finished || invalidGeneration(content)) throw Error('Incomplete local translation');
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
        if (window.trim() && invalidGeneration(window))
          throw Error('Invalid local translation');
        content += piece;
      }
      finished = choice.finish_reason === 'stop';
    }
  }
  throw Error('Incomplete local translation');
}

module.exports = { LocalQueue, configure, readCompletion, invalidGeneration };
