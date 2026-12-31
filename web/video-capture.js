// SPDX-License-Identifier: GPL-3.0-or-later
/* 做卡用的这一句原声和截图。点词时在后台另开一个不出声的播放器，从句首放到句尾，把声音录成 wav；画面取正停着的那一帧。
   录好了交给服务（services/video/gateway.cjs 的 clip），做卡时服务去取；录不到就交一份空的，服务照旧用合成语音。 */
import { attach } from './video-source.js';

const RATE = 24000, LONGEST = 20;

export function wav(chunks, rate = RATE) {
  const length = chunks.reduce((sum, one) => sum + one.length, 0), out = new DataView(new ArrayBuffer(44 + length * 2));
  const word = (at, text) => { for (let i = 0; i < text.length; i++) out.setUint8(at + i, text.charCodeAt(i)); };
  word(0, 'RIFF'); out.setUint32(4, 36 + length * 2, true); word(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); word(36, 'data'); out.setUint32(40, length * 2, true);
  let at = 44;
  for (const chunk of chunks) for (const value of chunk) { out.setInt16(at, Math.max(-1, Math.min(1, value)) * 32767, true); at += 2; }
  return out.buffer;
}
export async function frame(video, width, quality = 0.85) {
  if (!video.videoWidth) return null;
  const canvas = document.createElement('canvas'), scale = Math.min(1, width / video.videoWidth);
  canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', quality));
}
async function record(source, start, end, signal) {
  const media = document.createElement('video'), sound = new AudioContext({ sampleRate: RATE }), chunks = [];
  let attached = null;
  try {
    await sound.audioWorklet.addModule(new URL('./video-tap-worklet.js', import.meta.url));
    const tap = new AudioWorkletNode(sound, 'megulit-tap', { numberOfOutputs: 1 });
    media.preload = 'auto'; media.playsInline = true;
    sound.createMediaElementSource(media).connect(tap);
    /* 不接到喇叭：tap 不输出声音，只是让这一路一直在走 */
    tap.connect(sound.destination);
    const failed = new Promise((_, reject) => { signal.addEventListener('abort', () => reject(Error('stopped')), { once: true }); setTimeout(() => reject(Error('timeout')), (end - start) * 1000 + 12000); });
    failed.catch(() => {});
    const until = name => Promise.race([failed, new Promise(done => media.addEventListener(name, done, { once: true }))]);
    const broken = new Promise((_, reject) => { attach(media, source, { start, onError: () => reject(Error('media')) }).then(one => { attached = one; if (signal.aborted) one.detach(); }, reject); });
    broken.catch(() => {});
    await Promise.race([broken, (async () => { while (media.readyState < 3 || media.seeking || Math.abs(media.currentTime - start) > 0.5) await Promise.race([failed, new Promise(done => setTimeout(done, 40))]); })()]);
    tap.port.onmessage = event => chunks.push(event.data);
    await sound.resume(); await media.play();
    while (media.currentTime < end && !media.ended) await Promise.race([until('timeupdate'), new Promise(done => setTimeout(done, 60))]);
    return chunks.some(one => one.some(value => value)) ? wav(chunks) : null;
  } finally { media.pause(); attached?.detach(); void sound.close(); }
}

/* id 由播放页定，随点读一起交给服务；source() 给录音用的地址 */
export async function capture({ api, id, video, source, start, end, signal }) {
  const [{ url }, picture] = await Promise.all([api('video_clip', { id }), frame(video, 1280).catch(() => null)]);
  let audio = null;
  if (end > start) audio = await Promise.resolve(source()).then(one => record(one, Math.max(0, start - 0.15), Math.min(end + 0.2, start + LONGEST), signal)).catch(() => null);
  const image = picture ? await picture.arrayBuffer() : new ArrayBuffer(0), length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, image.byteLength, true);
  await fetch(url, { method: 'POST', body: new Blob([length, image, audio || new ArrayBuffer(0)]) });
}
