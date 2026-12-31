// SPDX-License-Identifier: GPL-3.0-or-later
/* 录一句原声：把经过的声音混成单声道交回页面（web/video-capture.js） */
registerProcessor('megulit-tap', class extends AudioWorkletProcessor {
  process([input]) {
    if (input.length) {
      const mono = new Float32Array(input[0].length);
      for (const channel of input) for (let at = 0; at < mono.length; at++) mono[at] += channel[at] / input.length;
      this.port.postMessage(mono, [mono.buffer]);
    }
    return true;
  }
});
