// SPDX-License-Identifier: GPL-3.0-or-later
import http from 'node:http';
import https from 'node:https';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Do not consume the body (or report bytes sent) while DNS, TCP or the TLS handshake is pending.
// Each origin can have its own Windows system/PAC proxy. Explicit environment proxies use the global agents.
export function releaseHttp(systemProxies = {}) {
  const agents = new Map();
  return (target, { method = 'GET', headers, body, signal } = {}) => new Promise((resolve, reject) => {
    const url = new URL(target);
    const transport = url.protocol === 'https:' ? https : http;
    const proxy = systemProxies[url.hostname];
    if (proxy && !agents.has(url.origin)) {
      agents.set(url.origin, new transport.Agent({ keepAlive: true, proxyEnv: { HTTP_PROXY: proxy, HTTPS_PROXY: proxy } }));
    }
    const req = transport.request(url, { method, headers, agent: agents.get(url.origin), signal }, res => {
      const empty = res.statusCode === 204 || res.statusCode === 304;
      if (empty) res.resume();
      resolve(new Response(empty ? null : ReadableStream.from(res), { status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject);
    if (!body || typeof body === 'string') { req.end(body); return; }
    req.once('socket', socket => {
      const send = () => {
        if (!req.destroyed) pipeline(Readable.fromWeb(body), req).catch(reject);
      };
      if (socket.connecting || socket.secureConnecting) socket.once(socket.encrypted ? 'secureConnect' : 'connect', send);
      else send();
    });
  });
}
