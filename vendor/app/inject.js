(function install() {
  'use strict';
  if (!document.documentElement) {
    document.addEventListener('DOMContentLoaded', install, { once: true });
    return;
  }
  if (window.__megulitChinese) return;
  const bridge = window.__megulitChinese = { current: '', serial: 0, timer: null };
  bridge.refresh = () => { if(bridge.refreshPageTranslations?.())return;bridge.current = ''; bridge.serial++; clearTimeout(bridge.timer); schedule(); };
  bridge.sourceText = '';
  let row, output, parent;
  let translationVisible = true;
  bridge.isTranslationVisible = () => translationVisible;
  bridge.setTranslationVisible = value => {
    if (translationVisible === !!value) return;
    translationVisible = !!value;
    bridge.refresh();
    if (output) output.hidden = !enabled || !translationVisible;
    try { window.__megulitTranslateRequest(JSON.stringify({ id: bridge.serial, disabled: !translationVisible })); } catch {}
  };
  let enabled = localStorage.getItem('megulit-chinese-enabled') !== 'false';
  bridge.isEnabled = () => enabled;
  bridge.setEnabled = value => {
    const next = !!value;
    if (next === enabled) return;
    enabled = next;
    localStorage.setItem('megulit-chinese-enabled', String(enabled));
    bridge.current = '';
    bridge.serial++;
    clearTimeout(bridge.timer);
    try { window.__megulitTranslateRequest(JSON.stringify({ id: bridge.serial, disabled: !enabled })); } catch {}
    if(bridge.refreshPageTranslations?.())return;
    if (output) { output.hidden = !enabled || !translationVisible; setText(enabled && !bridge.quietTranslation ? '等待翻译…' : ''); }
    schedule();
  };
  const style = document.createElement('style');
  style.textContent = `
    .sentence-window.megulit-cn-active { flex-direction:column!important; justify-content:flex-start!important; overflow-y:auto; }
    .megulit-cn-row { width:100%; box-sizing:border-box; margin-top:6px; padding:0; background:transparent; border:0; color:var(--theme-textSecondary,#c6c6d2); font-family:'Microsoft YaHei','Noto Sans SC',sans-serif; font-size:18px; line-height:1.6; flex-shrink:0; }
    .megulit-cn-row { text-align:left!important; align-self:stretch; }
    .megulit-cn-output { white-space:pre-wrap; overflow-wrap:anywhere; user-select:text; text-align:left!important; text-align-last:left!important; }
    body.mini-mode .megulit-cn-row { font-size:16px; }
    [data-megulit-transparent], [data-megulit-transparent]::before, [data-megulit-transparent]::after {
      background:transparent!important; background-image:none!important; border-color:transparent!important;
      box-shadow:none!important; backdrop-filter:none!important; -webkit-backdrop-filter:none!important;
    }
    [data-megulit-transparent] .sentence-text, [data-megulit-transparent] .megulit-cn-output { text-shadow:0 1px 3px #000c; }
  `;
  (document.head || document.documentElement).appendChild(style);
  function setText(text, error = false, animate = false) {
    if (!output) return;
    output.dataset.state = error ? 'error' : 'ready';
    if (output.textContent === text) return;
    if (animate && window.MeguLitTypewriter) window.MeguLitTypewriter.text(output, text);
    else { window.MeguLitTypewriter?.stop(output); delete output.dataset.megulitTyping; output.textContent = text; }
    output.style.opacity = error ? '.7' : '1';
  }
  function ensureRow(sentence) {
    const nextParent = sentence.closest('.sentence-window');
    if (!nextParent) return false;
    if (parent !== nextParent || !row?.isConnected) {
      if (output) window.MeguLitTypewriter?.stop(output);
      row?.remove();
      parent = nextParent;
      parent.classList.add('megulit-cn-active');
      row = document.createElement('div');
      row.className = 'megulit-cn-row';
      output = document.createElement('div');
      output.className = 'megulit-cn-output';
      output.hidden = !enabled || !translationVisible;
      output.setAttribute('aria-live', 'polite');
      row.append(output);
      sentence.insertAdjacentElement('afterend', row);
      bridge.current = '';
      bridge.applyAppearance?.();
    }
    return true;
  }
  function read() {
    if(bridge.pageTranslationActive?.())return;
    const sentence = document.querySelector('.sentence-text');
    if (!sentence) {
      if (bridge.sourceText) { bridge.sourceText = ''; bridge.onSourceText?.(''); }
      if (output) window.MeguLitTypewriter?.stop(output);
      row?.remove();
      parent?.classList.remove('megulit-cn-active');
      row = output = parent = null;
      bridge.applyTransparency?.();
      bridge.current = '';
      bridge.serial++;
      return;
    }
    if (!ensureRow(sentence)) return;
    const chars = sentence.querySelectorAll('.char-token');
    const text = (chars.length ? Array.from(chars, c => c.textContent).join('') : sentence.textContent).trim();
    if (text !== bridge.sourceText) { bridge.sourceText = text; bridge.onSourceText?.(text); }
    if (!enabled || !translationVisible || !text || text === bridge.current) return;
    bridge.current = text;
    const id = ++bridge.serial;
    bridge.lastTranslationError = '';
    setText(bridge.quietTranslation ? '' : '翻译中…');
    output.dataset.state = 'pending';
    try {
      window.__megulitTranslateRequest(JSON.stringify({ id, text, options: bridge.options?.() || {} }));
    } catch {
      setText('翻译组件未连接，请通过中文启动器重新打开 ToMe', true);
    }
  }
  function schedule() {
    if(bridge.pageTranslationActive?.())return;
    // Source masking is local and latency-sensitive; translation keeps its debounce.
    const sentence = document.querySelector('.sentence-text');
    const chars = sentence?.querySelectorAll('.char-token');
    const text = sentence ? (chars?.length ? Array.from(chars,c=>c.textContent).join('') : sentence.textContent).trim() : '';
    if(text !== bridge.sourceText){bridge.sourceText=text;bridge.onSourceText?.(text);}
    clearTimeout(bridge.timer);
    bridge.timer = setTimeout(read, 220);
  }
  bridge.deliver = (id, text, error, message = '') => {
    if(bridge.deliverPageTranslation?.(id,text,error,message))return;
    if (id !== bridge.serial || !enabled || !translationVisible || !output?.isConnected) return;
    bridge.lastTranslationError = error ? message || '暂时无法翻译，请检查网络' : '';
    setText(error ? bridge.quietTranslation ? '翻译暂不可用 · Alt+T' : message || '暂时无法翻译，请检查网络，按 Alt+T 打开设置重试' : text, !!error, !error);
    bridge.alignText?.();
  };
  const observer = new MutationObserver(records => {
    if(records.some(record=>{const target=record.target.nodeType===3?record.target.parentElement:record.target;if(target?.closest?.('.sentence-text'))return true;return [...record.addedNodes,...record.removedNodes].some(n=>n.nodeType===1&&(n.matches?.('.sentence-text,.sentence-window')||n.querySelector?.('.sentence-text')));} ))schedule();
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true });
  schedule();
})();
