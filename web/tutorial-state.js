/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 tutorial progress in the main window: learned topics, the step each topic was last open at, the pages that already asked
   「要不要看 30 秒引导」 and whether those questions are off. Kept by the local service (services/tutorial-progress.cjs, its own file);
   a copy in memory answers at once. Every change is one operation so two pages never overwrite each other.
   A topic learned for the first time ever (taking 我学会了 back and learning it again does not count) raises window event 'megulit-tutorial-done' {id, first:true, at}: the hook for the level system's
   「首次」 rewards (no experience is counted here). */

/* changes: how many were made here; saving: the last save, the next one waits for it so the service applies them in the order they were made */
let changes = 0, saving = Promise.resolve();
let api = null, state = { v: 1, done: {}, ever: {}, step: {}, asked: {}, quiet: false }, loading = null;
const listeners = new Set();
const tell = () => listeners.forEach(fn => { try { fn(state); } catch {} });

export function bindTutorialState(call) { api = call; }
export const tutorialState = () => state;
export const isLearned = id => !!state.done[id];
export const onTutorialState = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export function loadTutorialState(force = false) {
  if (loading && !force) return loading;
  const at = changes;
  /* an answer read before a change made here does not know of that change */
  loading = Promise.resolve(api?.('tutorial_state')).then(s => { if (at === changes && s && typeof s === 'object' && s.done) { state = s; tell(); } return state; }).catch(() => state);
  return loading;
}

/* apply one change locally at once (the screen answers without waiting), then in the service, which has the last word */
function local(change) {
  const s = { ...state, done: { ...state.done }, ever: { ...state.ever }, step: { ...state.step }, asked: { ...state.asked } }, id = String(change.id || '');
  let first = false;
  if (change.op === 'done') { first = !s.ever[id]; if (!s.done[id]) s.done[id] = Date.now(); if (first) s.ever[id] = s.done[id]; }
  else if (change.op === 'undone') delete s.done[id];
  else if (change.op === 'step') s.step[id] = change.index;
  else if (change.op === 'asked') s.asked[id] = 1;
  else if (change.op === 'quiet') s.quiet = change.value === true;
  state = s;
  return first;
}

export async function changeTutorial(change) {
  const guess = local(change), mine = ++changes, before = saving;
  let saved;
  saving = new Promise(resolve => { saved = resolve; });
  tell();
  let first = guess;
  try {
    await before;
    const r = await api?.('tutorial_save', { change });
    /* the answer to an earlier click must not undo a later one on screen: only the last change's answer is shown */
    if (r?.state?.done) { first = r.first === true; if (mine === changes) { state = r.state; tell(); } }
  } catch { /* offline service: the copy in memory stays for this session */ }
  finally { saved(); }
  if (change.op === 'done' && first) globalThis.dispatchEvent?.(new CustomEvent('megulit-tutorial-done', { detail: { id: change.id, first: true, at: state.ever?.[change.id] || Date.now() } }));
  return { state, first };
}
