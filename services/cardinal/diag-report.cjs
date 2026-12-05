// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// TEMPORARY (CI diagnosis of replay sampling gaps): turns the raw timing records of one replay into text lines.
// All times are printed relative to the replay clock origin (ms).
function report(diag, {top = 3, over = 150} = {}) {
 const lines = [], o = diag.origin, r = n => Math.round((n - o) * 10) / 10, f = n => Math.round(n * 10) / 10;
 const probes = (diag.probes || []).map(([sent, got, pageStart, pageMs, delivered, bytes]) => ({sent, got, pageStart, pageMs, delivered, bytes}));
 if (!probes.length) return ['diag: no probes'];
 const page = diag.page || {tasks:[], frames:[], origin:0}, po = page.origin;
 const tasks = (page.tasks || []).map(([s, d]) => ({s:po + s, d}));
 const frames = (page.frames || []).map(x => ({...x, s:po + x.s}));
 // clock check: page-side end of a probe can never be after the driver received it
 const slack = probes.filter(p => p.pageStart).map(p => p.got - (p.pageStart + p.pageMs)).sort((a, b) => a - b);
 lines.push('diag: probes ' + probes.length + ', reply minus page end: min ' + f(slack[0]) + ' p50 ' + f(slack[slack.length >> 1]) + ' max ' + f(slack.at(-1)) +
  ' ms; probe page time p50 ' + f(probes.map(p => p.pageMs || 0).sort((a, b) => a - b)[probes.length >> 1]) + ' max ' + f(Math.max(...probes.map(p => p.pageMs || 0))) +
  ' ms; driver cpu user ' + Math.round((diag.cpu?.user || 0) / 1000) + ' sys ' + Math.round((diag.cpu?.system || 0) / 1000) + ' ms; long tasks ' + tasks.length + ', long frames ' + frames.length);
 const gaps = probes.map((p, i) => ({i, gap:p.got - (i ? probes[i - 1].got : o), from:i ? probes[i - 1].got : o, to:p.got, p}));
 const picked = [...gaps].sort((a, b) => b.gap - a.gap).slice(0, top).concat(gaps.filter(g => g.gap > over)).filter((g, i, a) => a.indexOf(g) === i).sort((a, b) => a.i - b.i);
 let samples = null, nodes = null;
 if (diag.profile) {
  nodes = new Map(diag.profile.nodes.map(n => [n.id, n]));
  for (const n of diag.profile.nodes) for (const c of n.children || []) nodes.get(c).parent = n.id;
  // profile.startTime is in the renderer's tick clock (µs); diag.profileAt was read right after Profiler.start
  let t = diag.profile.startTime; const shift = diag.profileAt - diag.profile.startTime / 1000;
  samples = diag.profile.samples.map((id, i) => { t += diag.profile.timeDeltas[i]; return {at:t / 1000 + shift, id}; });
 }
 const name = n => (n.callFrame.functionName || '(anonymous)') + ' ' + String(n.callFrame.url).split('/').slice(-1)[0] + ':' + (n.callFrame.lineNumber + 1);
 for (const g of picked) {
  const a = g.from - 20, b = g.to + 5, inside = (s, d = 0) => s + d >= a && s <= b;
  lines.push('diag gap ' + f(g.gap) + ' ms: previous reply ' + r(g.from) + ', request sent ' + r(g.p.sent) + ', page ran probe ' + (g.p.pageStart ? r(g.p.pageStart) + ' for ' + f(g.p.pageMs) + ' ms' : 'no value') +
   ', reply ' + r(g.to) + ', delivered to driver ' + r(g.p.delivered) + ', ' + g.p.bytes + ' bytes');
  for (const m of (diag.marks || []).filter(m => inside(m[0]))) lines.push('  step ' + m[1] + ' ' + m[2] + ' @' + r(m[0]));
  for (const t of tasks.filter(t => inside(t.s, t.d))) lines.push('  page long task @' + r(t.s) + ' ' + f(t.d) + ' ms');
  for (const x of frames.filter(x => inside(x.s, x.d))) {
   lines.push('  page long frame @' + r(x.s) + ' ' + f(x.d) + ' ms (blocking ' + f(x.block) + ', render +' + f(x.render ? x.render + po - x.s : -1) + ', style/layout +' + f(x.layout ? x.layout + po - x.s : -1) + ')');
   for (const sc of x.scripts) lines.push('    script @' + r(po + sc.s) + ' ' + f(sc.d) + ' ms forced layout ' + f(sc.fl) + ' ms: ' + sc.t + ' ' + sc.i + ' ' + sc.f + ' ' + sc.u + ':' + sc.c);
  }
  for (const c of (diag.calls || []).filter(c => inside(c[0], c[1]))) lines.push('  service ' + c[2] + ' @' + r(c[0]) + ' ' + f(c[1]) + ' ms');
  for (const e of (diag.events || []).filter(e => inside(e[0]))) lines.push('  reader-event @' + r(e[0]) + ' ' + e[1] + ' ' + e[2] + ' bytes');
  for (const x of (diag.fetch || []).filter(x => inside(x[0], x[1]))) lines.push('  fetch @' + r(x[0]) + ' ' + f(x[1]) + ' ms ' + x[3] + ' bytes ' + x[2]);
  for (const s of (diag.stalls || []).filter(s => inside(s[0], s[1]))) lines.push('  driver thread stall @' + r(s[0]) + ' ' + f(s[1]) + ' ms');
  if (samples) {
   // time per sample = the delta to the next sample; inclusive = every distinct function on the stack
   const self = new Map(), incl = new Map(), stacks = new Map(); let total = 0;
   for (const [i, s] of samples.entries()) {
    if (s.at < g.from || s.at > g.to) continue; const ms = Math.min(20, (samples[i + 1]?.at ?? s.at) - s.at); total += ms;
    const node = nodes.get(s.id); self.set(name(node), (self.get(name(node)) || 0) + ms);
    const stack = []; for (let x = node; x; x = nodes.get(x.parent)) if (x.callFrame.functionName !== '(root)') stack.push(name(x));
    for (const k of new Set(stack)) incl.set(k, (incl.get(k) || 0) + ms);
    const key = stack.slice(0, 16).join(' < '); stacks.set(key, (stacks.get(key) || 0) + ms);
   }
   lines.push('  profile in gap: ' + f(total) + ' ms sampled');
   for (const [k, v] of [...incl].sort((a, b) => b[1] - a[1]).slice(0, 40)) if (v >= 2) lines.push('    incl ' + f(v) + ' self ' + f(self.get(k) || 0) + ' ' + k);
   for (const [k, v] of [...stacks].sort((a, b) => b[1] - a[1]).slice(0, 10)) if (v >= 2) lines.push('    stack ' + f(v) + ' ' + k.slice(0, 1100));
  }
 }
 return lines;
}
module.exports = {report};
