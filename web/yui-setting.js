/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-12 (maintainer: yui自动发送故障类型不用显示 默认开启) 设置 › 账号与联网 › 匿名故障统计: Yui's one switch, now that the feedback
   window no longer has a checkbox. On by default; the choice lives in data/config/yui.json (services/yui.cjs), not in the
   settings form, so the change never reaches the form's autosave. */
const WORDS = {
  zh: { title: '匿名故障统计', label: '匿名故障统计（Yui）', help: '出错时只发送故障类型、出错前的一步、启动后的耗时和一个匿名去重编号，不含游戏名、台词、路径或任何个人信息；同类故障汇总到 GitHub，帮作者更快修好。关掉后不再发送，本机的故障记录仍会写进你自己导出的日志', failed: '没能保存，请稍后再试' },
  ja: { title: '匿名の障害統計', label: '匿名の障害統計（Yui）', help: 'エラー時に、障害の種類・直前の処理・起動からの経過時間・匿名の重複防止 ID だけを送ります。ゲーム名、セリフ、パス、個人情報は含みません。同じ種類の障害は GitHub に集計され、修正が早くなります。オフにすると送信しません。この PC の障害記録は、自分で書き出すログには残ります', failed: '保存できませんでした。あとでもう一度お試しください' },
  en: { title: 'Anonymous failure statistics', label: 'Anonymous failure statistics (Yui)', help: 'When something fails, only the failure type, the step before it, the time since start and an anonymous report ID are sent; no game titles, lines, paths or personal data. Failures of one kind are summed up on GitHub so they get fixed sooner. Turned off, nothing is sent; this PC still keeps its failure records for the logs you export yourself', failed: 'Could not save; please try again later' },
};
export const yuiSettingWords = locale => WORDS[locale] || WORDS.zh;
export function mountYuiSetting({ form, api, locale = 'zh', esc, toast }) {
  const w = yuiSettingWords(locale), panel = document.createElement('section');
  panel.className = 'panel';
  panel.dataset.yuiSetting = '';
  panel.innerHTML = `<h3 class="panel-title">${esc(w.title)}</h3><label class="settings-row"><span class="setting-description"><span class="settings-label">${esc(w.label)}</span><small class="settings-help">${esc(w.help)}</small></span><input class="switch" type="checkbox" data-yui-switch disabled aria-label="${esc(w.label)}"></label>`;
  const anchor = form.querySelector('.settings-page');
  if (anchor) anchor.before(panel); else form.append(panel);
  const toggle = panel.querySelector('[data-yui-switch]');
  toggle.checked = true;
  api('yui_consent').then(state => { if (!panel.isConnected) return; toggle.checked = state?.enabled !== false; toggle.disabled = false; }).catch(() => { toggle.disabled = false; });
  toggle.addEventListener('change', async event => {
    event.stopPropagation();
    const enabled = toggle.checked;
    toggle.disabled = true;
    try { await api('yui_consent_set', { enabled }); } catch { toggle.checked = !enabled; toast?.(w.failed); } finally { toggle.disabled = false; }
  });
  return panel;
}
