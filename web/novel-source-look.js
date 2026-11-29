// SPDX-License-Identifier: GPL-3.0-or-later

/* 书源设置页的外观：只加类、不改里面表单的字段名和 data 钩子。
   data-look="cards"（默认）：每个书源一张玻璃卡片，状态用小药丸；"rows"：一张面板里的紧凑行。 */
const LOOKS = ['cards', 'rows'];
export const sourceLook = () => {
  try { const value = localStorage.getItem('megulit-source-look'); if (LOOKS.includes(value)) return value; } catch { /* 读不到就用默认 */ }
  return 'cards';
};

const STYLE = `
.settings-content:has(.ns){max-width:1000px}
.settings-content .ns{display:grid;gap:22px;padding:4px 0 56px}
.settings-content .ns .ns-title{margin:0;font:600 26px/1.3 var(--t-serif,serif);letter-spacing:.03em;color:var(--text)}
.settings-content .ns .ns-card,.settings-content .ns>section>.ns-card,.settings-content .ns [data-web-sources-host]>.ns-card{position:relative;margin:0;background:linear-gradient(180deg,rgba(255,232,206,.055),rgba(255,232,206,.02));border:1px solid rgba(237,181,110,.15);border-radius:20px;padding:22px 24px 24px;box-shadow:0 22px 48px #0005,inset 0 1px 0 rgba(255,255,255,.045)}
.settings-content .ns .ns-card-title,.settings-content .ns h3.ns-title{padding:0!important;min-height:0!important;display:flex;align-items:center;gap:10px;margin:0 0 6px;font:600 12px/1 var(--ui-font,inherit);letter-spacing:.2em;color:var(--g-gold,#edb56e)}
.settings-content .ns .ns-card-title::before,.settings-content .ns h3.ns-title::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor;box-shadow:0 0 10px currentColor}
.settings-content .ns h3.ns-title{margin:10px 0 -10px!important}
.settings-content .ns .nw-hint{margin:0 0 18px;font-size:13px;line-height:1.8;color:var(--muted)}
.settings-content .ns [data-web-sources]{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.settings-content .ns [data-web-sources]>.ns-card-title,.settings-content .ns [data-web-sources]>.nw-hint{grid-column:1/-1}
.settings-content .ns .ns-row{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-content:start;padding:10px 0;margin:0;border:0}
.settings-content .ns [data-website-form] .ns-row{padding:0;gap:6px}
.settings-content .ns .nw-source{position:relative;display:grid;grid-template-columns:48px minmax(0,1fr);grid-template-areas:"badge text" "badge actions";gap:2px 16px;align-items:start;padding:18px 18px 16px;border:1px solid rgba(237,181,110,.13);border-radius:16px;background:rgba(10,7,8,.34);transition:border-color .25s,background .25s,transform .25s}
.settings-content .ns .nw-source:hover{border-color:rgba(237,181,110,.34);background:rgba(18,11,12,.5);transform:translateY(-1px)}
.settings-content .ns .nw-badge{grid-area:badge;display:grid;place-items:center;width:48px;height:48px;border-radius:14px;font:600 22px var(--t-serif,serif);color:#f3d9a8;background:radial-gradient(circle at 30% 25%,rgba(237,181,110,.34),rgba(122,31,44,.55));border:1px solid rgba(237,181,110,.3);box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 8px 18px #0006}
.settings-content .ns .nw-source-text{grid-area:text;min-width:0;display:block}
.settings-content .ns .nw-source-text .ns-label{display:block;font:600 17px/1.4 var(--t-serif,serif);color:var(--text)}
.settings-content .ns .nw-source-text .ns-help{margin:6px 0 0;font-size:12.5px;line-height:1.75;color:var(--muted)}
.settings-content .ns .nw-chips{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0}
.settings-content .ns .nw-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 8px;border-radius:99px;font-size:11.5px;line-height:1.6;color:var(--muted);background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.07)}
.settings-content .ns .nw-chip::before{content:"";width:6px;height:6px;border-radius:50%;background:#7b7378}
.settings-content .ns .nw-chip[data-ok="1"]{color:#a9dcc3;border-color:rgba(143,209,180,.3);background:rgba(143,209,180,.08)}.ns .nw-chip[data-ok="1"]::before{background:#8fd1b4;box-shadow:0 0 8px #8fd1b4aa}
.settings-content .ns .nw-status{margin:10px 0 0}.ns .nw-status:empty{display:none}
.settings-content .ns .nw-source-actions{grid-area:actions;display:flex;align-items:center;justify-content:space-between;gap:12px;margin:14px 0 0;padding-top:14px;border-top:1px solid rgba(237,181,110,.1)}
.settings-content .ns .nw-source-actions label{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--text)}
.settings-content .ns .nw-source-actions .secondary{padding:7px 16px;font-size:12.5px}
.settings-content .ns [data-source-config],.settings-content .ns [data-source-account]{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 28px}
.settings-content .ns [data-website-form]{display:grid!important;grid-template-columns:1.1fr 1.7fr .9fr auto;gap:12px;align-items:end}
.settings-content .ns .ns-label{font:600 14px/1.4 var(--t-serif,serif);color:var(--text)}
.settings-content .ns [data-website-form] .ns-label{font:500 12px/1.4 var(--ui-font,inherit);color:var(--muted)}
.settings-content .ns .ns-help{margin:0;font-size:12px;line-height:1.7;color:var(--muted)}
.settings-content .ns .nw-field{gap:4px}
.settings-content .ns input:not([type=checkbox]),.settings-content .ns select{width:100%;box-sizing:border-box;padding:10px 14px;border-radius:12px;border:1px solid rgba(237,181,110,.16);background:rgba(8,5,6,.55);color:var(--text);font-size:13px;transition:border-color .2s,box-shadow .2s}
.settings-content .ns input:focus,.settings-content .ns select:focus{outline:0;border-color:rgba(237,181,110,.55);box-shadow:0 0 0 3px rgba(237,181,110,.12)}
.settings-content .ns [data-source-config]>button[type=submit]{grid-column:1/-1;justify-self:start;margin-top:8px}
.settings-content .ns [data-website-form]>button{margin:0!important;white-space:nowrap}
.settings-content .ns [data-website-form] [data-website-list]{grid-column:1/-1}.ns [data-website-form]>.secondary{align-self:end}
.settings-content .ns .nv-website-settings-row{margin:6px 0 0;border:1px solid rgba(237,181,110,.13);border-radius:14px;background:rgba(10,7,8,.34);padding:0 16px}
.settings-content .ns .nv-website-settings-row summary{cursor:pointer;padding:14px 0;font:600 15px var(--t-serif,serif);list-style:none}.ns .nv-website-settings-row summary::-webkit-details-marker{display:none}
.settings-content .ns[data-look=rows] [data-web-sources]{grid-template-columns:1fr;gap:0}
.settings-content .ns[data-look=rows] .nw-source{grid-template-columns:36px minmax(0,1fr) auto;grid-template-areas:"badge text actions";align-items:center;border:0;border-top:1px solid rgba(237,181,110,.1);border-radius:0;background:none;padding:16px 4px;transform:none}
.settings-content .ns[data-look=rows] .nw-source:hover{background:rgba(255,232,206,.03);transform:none}
.settings-content .ns[data-look=rows] .nw-badge{width:36px;height:36px;border-radius:50%;font-size:16px}
.settings-content .ns[data-look=rows] .nw-source-actions{margin:0;padding:0;border:0;flex-direction:row-reverse}
@media(max-width:860px){.ns [data-web-sources],.settings-content .ns [data-source-config],.settings-content .ns [data-source-account]{grid-template-columns:1fr}.ns [data-website-form]{grid-template-columns:1fr 1fr}}
`;
export function styleSourceSettings(host) {
  host.classList.add('ns');
  host.dataset.look = sourceLook();
  if (document.querySelector('style[data-novel-source-look]')) return;
  const style = document.createElement('style');
  style.dataset.novelSourceLook = '';
  style.textContent = STYLE;
  document.head.append(style);
}
