// SPDX-License-Identifier: GPL-3.0-or-later
import { hostedLabels } from './novel-hosted.js';

export function folderControls(host, { api, invoke, locale, toast }) {
  const w = hostedLabels(locale);
  const prefs = operation => api('novel_import_folders', operation);
  async function pick() {
    const config = await prefs({ operation: 'list' });
    const values = await invoke('pick_directories', { multiple: false, initial: config.lastDirectory || null });
    return values?.[0];
  }
  async function render() {
    const config = await prefs({ operation: 'list' });
    if (!host.isConnected) return;
    host.replaceChildren();
    if (config.lastDirectory) {
      const last = document.createElement('small');
      last.textContent = w.lastFolder + ' · ' + config.lastDirectory; host.append(last);
    }
    const watch = document.createElement('button');
    watch.type = 'button'; watch.className = 'nv-ghost'; watch.textContent = w.watch;
    watch.onclick = async () => {
      try { const folder = await pick(); if (folder) { await prefs({ operation: 'watch', folder }); await render(); } }
      catch { toast(w.folderError); }
    };
    host.append(watch);
    for (const folder of config.watched || []) {
      const row = document.createElement('div'), button = document.createElement('button');
      button.type = 'button'; button.className = 'nv-ghost'; button.textContent = w.unwatch;
      button.onclick = async () => {
        try { await prefs({ operation: 'unwatch', folder }); await render(); } catch { toast(w.folderError); }
      };
      row.append(document.createTextNode(folder + ' '), button); host.append(row);
    }
  }
  void render().catch(() => {});
  return { pick, render };
}

export function shelfEvents({ page, invoke, onDrop, onUpdate, canDrop }) {
  const controller = new AbortController();
  const signal = controller.signal;
  const internals = window.__TAURI_INTERNALS__;
  const target = { kind: 'WebviewWindow', label: 'main' };
  async function listen(event, fn) {
    if (!internals?.transformCallback) return;
    const handler = internals.transformCallback(response => { if (!signal.aborted) fn(response.payload); });
    const eventId = await invoke('plugin:event|listen', { event, target, handler });
    const remove = () => {
      window.__TAURI_EVENT_PLUGIN_INTERNALS__?.unregisterListener?.(event, eventId);
      void invoke('plugin:event|unlisten', { event, eventId }).catch(() => {});
    };
    if (signal.aborted) remove(); else signal.addEventListener('abort', remove, { once: true });
  }
  void listen('novel-shelf-updated', onUpdate).catch(() => {});
  void listen('tauri://drag-drop', payload => { if (canDrop() && payload?.paths?.length) void onDrop(payload.paths); }).catch(() => {});
  page.addEventListener('dragover', e => { if (canDrop() && e.dataTransfer?.types.includes('Files')) e.preventDefault(); }, { signal });
  page.addEventListener('drop', e => {
    if (!canDrop() || !e.dataTransfer?.files.length) return;
    e.preventDefault();
    const paths = Array.from(e.dataTransfer.files, f => f.path).filter(Boolean);
    if (paths.length) void onDrop(paths);
  }, { signal });
  return () => controller.abort();
}
