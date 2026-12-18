// SPDX-License-Identifier: GPL-3.0-or-later

/* 游戏详情页的「游戏档案」：角色表和术语表，用户可以看、改、加备注、删除（删掉的能恢复）。
   数据和改动都走 game_memory_get / game_memory_edit（services/game-memory-api.cjs），这里只管显示和交互。
   用户改过的字段标出来（金色「已改」），每个改过的字段旁有「恢复自动」；档案还没生成时说清楚什么时候会有（开始游戏约半分钟后才整理，2026-12-16 前写「正在从剧本生成…」配转圈，没开游戏时永远停在那），并每几秒问一次。 */

const copy = {
  zh: {
    title: '游戏档案', characters: '角色', terms: '术语', add: '添加', addCharacter: '添加角色', addTerm: '添加术语', edit: '编辑', remove: '删除', restore: '恢复',
    save: '保存', cancel: '取消', deleted: n => `已删除 ${n}`, hideDeleted: '收起已删除', empty: '还没有条目', generating: '还没有档案',
    generatingSub: '开始游戏约半分钟后，会从剧本里整理出人物和专有名词，整理好就出现在这里。也可以先自己添加。', unreadable: '档案读不了：文件损坏，或是更新版本写的。暂时不能编辑，原文件不会被改动。',
    edited: '已改', auto: '恢复自动', autoValue: v => '自动值：' + v, updated: t => '更新于 ' + t, loading: '读取中…', loadFailed: '暂时读不到档案，稍后自动重试…',
    name: '名字', reading: '读音', zh: '译名', aliases: '别名', gender: '性别', firstPerson: '自称', calls: '称呼', tics: '口癖', style: '说话风格', note: '备注',
    ja: '原词', kind: '类别', callWho: '对谁', callAs: '称为', addCall: '加一条称呼', genders: { '': '未标', f: '女', m: '男', x: '其他' },
    kinds: { '': '未分类', name: '人名', place: '地名', item: '物品', term: '术语', org: '组织', reading: '读法' }, listHint: '用逗号分隔，最多 12 项',
    firstSeen: s => `首见 ${s}`, count: n => `出现 ${n} 次`,
    errors: { GAME_MEMORY_NAME: '名字不能是空的', GAME_MEMORY_VALUE: '内容太长、类型不对或有空项', GAME_MEMORY_UNREADABLE: '档案读不了，不能编辑', GAME_MEMORY_ENTRY: '条目不在了，已刷新', GAME_MEMORY_FIELD: '这个字段不能改', GAME_MEMORY_ID: '这部游戏没有档案', other: '保存失败，稍后再试' }
  },
  en: {
    title: 'Game profile', characters: 'Characters', terms: 'Terms', add: 'Add', addCharacter: 'Add character', addTerm: 'Add term', edit: 'Edit', remove: 'Delete', restore: 'Restore',
    save: 'Save', cancel: 'Cancel', deleted: n => `Deleted ${n}`, hideDeleted: 'Hide deleted', empty: 'Nothing here yet', generating: 'No profile yet',
    generatingSub: 'About half a minute after the game starts, the characters and proper nouns are gathered from the script and appear here. You can also add them yourself.', unreadable: 'The profile cannot be read: the file is damaged or was written by a newer version. Editing is off and the file is left untouched.',
    edited: 'edited', auto: 'Reset to auto', autoValue: v => 'Auto value: ' + v, updated: t => 'Updated ' + t, loading: 'Loading…', loadFailed: 'Cannot read the profile right now; retrying…',
    name: 'Name', reading: 'Reading', zh: 'Chinese name', aliases: 'Aliases', gender: 'Gender', firstPerson: 'Calls self', calls: 'Forms of address', tics: 'Verbal tics', style: 'Speech style', note: 'Note',
    ja: 'Original', kind: 'Kind', callWho: 'To', callAs: 'Calls them', addCall: 'Add a form of address', genders: { '': 'Unset', f: 'Female', m: 'Male', x: 'Other' },
    kinds: { '': 'Uncategorised', name: 'Name', place: 'Place', item: 'Item', term: 'Term', org: 'Organisation', reading: 'Reading' }, listHint: 'Separate with commas, up to 12',
    firstSeen: s => `First seen ${s}`, count: n => `${n} times`,
    errors: { GAME_MEMORY_NAME: 'The name cannot be empty', GAME_MEMORY_VALUE: 'Too long, wrong type or an empty item', GAME_MEMORY_UNREADABLE: 'The profile cannot be read, so it cannot be edited', GAME_MEMORY_ENTRY: 'That entry is gone; refreshed', GAME_MEMORY_FIELD: 'This field cannot be edited', GAME_MEMORY_ID: 'This game has no profile', other: 'Could not save, try again later' }
  },
  ja: {
    title: 'ゲームのプロフィール', characters: '登場人物', terms: '用語', add: '追加', addCharacter: '人物を追加', addTerm: '用語を追加', edit: '編集', remove: '削除', restore: '元に戻す',
    save: '保存', cancel: 'キャンセル', deleted: n => `削除済み ${n}`, hideDeleted: '削除済みを隠す', empty: 'まだ項目がありません', generating: 'まだプロフィールがありません',
    generatingSub: 'ゲームを始めて30秒ほどで、シナリオから人物と固有名詞をまとめてここに表示します。自分で追加することもできます。', unreadable: 'プロフィールを読めません。ファイルが壊れているか、新しい版で書かれています。編集はできず、ファイルも変更しません。',
    edited: '編集済み', auto: '自動に戻す', autoValue: v => '自動値：' + v, updated: t => '更新 ' + t, loading: '読み込み中…', loadFailed: 'プロフィールを読めません。自動で再試行します…',
    name: '名前', reading: '読み', zh: '中国語名', aliases: '別名', gender: '性別', firstPerson: '一人称', calls: '呼び方', tics: '口癖', style: '話し方', note: 'メモ',
    ja: '原語', kind: '種類', callWho: '相手', callAs: '呼び名', addCall: '呼び方を追加', genders: { '': '未設定', f: '女性', m: '男性', x: 'その他' },
    kinds: { '': '未分類', name: '人名', place: '地名', item: 'アイテム', term: '用語', org: '組織', reading: '読み方' }, listHint: 'カンマ区切り、最大 12 項目',
    firstSeen: s => `初出 ${s}`, count: n => `${n} 回`,
    errors: { GAME_MEMORY_NAME: '名前を空にできません', GAME_MEMORY_VALUE: '長すぎる、型が違う、または空の項目があります', GAME_MEMORY_UNREADABLE: 'プロフィールを読めないため編集できません', GAME_MEMORY_ENTRY: '項目が見つかりません。更新しました', GAME_MEMORY_FIELD: 'この項目は編集できません', GAME_MEMORY_ID: 'このゲームにはプロフィールがありません', other: '保存できませんでした。後でもう一度お試しください' }
  }
};

const CHARACTER_FIELDS = ['name', 'reading', 'zh', 'aliases', 'gender', 'firstPerson', 'calls', 'tics', 'style', 'note'];
const TERM_FIELDS = ['ja', 'reading', 'zh', 'kind', 'note'];
const LISTS = new Set(['aliases', 'firstPerson', 'tics']);

const STYLE = `
.ga{display:grid;gap:18px;padding:6px 0 48px}
.ga-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
.ga-head h2{margin:0;font:600 24px/1.3 var(--t-serif,serif);letter-spacing:.03em}
.ga-head small{color:var(--muted,rgba(243,243,245,.55));font-size:12px}
.ga-tabs{display:inline-flex;gap:3px;padding:3px;border-radius:12px;background:rgba(255,255,255,.06)}
.ga-tabs button{padding:7px 16px;border-radius:9px;font-size:13px}.ga-tabs button[aria-pressed="true"]{background:rgba(237,181,110,.18);color:#f3d9a8}
.ga-tools{margin-left:auto;display:flex;gap:8px}
.ga-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.ga-card,.ga-row{position:relative;border:1px solid rgba(237,181,110,.14);border-radius:18px;background:linear-gradient(180deg,rgba(255,232,206,.055),rgba(255,232,206,.02));box-shadow:0 18px 40px #0004,inset 0 1px 0 rgba(255,255,255,.04)}
.ga-card{padding:18px 20px;display:grid;gap:10px;align-content:start}
.ga-card[data-deleted]{opacity:.62}
.ga-name{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}.ga-name b{font:600 21px/1.3 var(--t-serif,serif)}.ga-name span{color:var(--muted,rgba(243,243,245,.6));font-size:13px}
.ga-line{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:baseline;font-size:13px;line-height:1.7}
.ga-line>em{font-style:normal;font-size:11px;letter-spacing:.14em;color:var(--g-gold,#edb56e);opacity:.85;min-width:3.2em}
.ga-chip{padding:2px 10px;border-radius:99px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.08);font-size:12.5px}
.ga-chip[data-edited],.ga-mark{border-color:rgba(237,181,110,.5);background:rgba(237,181,110,.14);color:#f3d9a8}
.ga-mark{display:inline-block;padding:0 7px;border-radius:99px;border:1px solid;font-size:10.5px;line-height:1.7;letter-spacing:.06em}
.ga-note{margin:0;font-size:12.5px;line-height:1.75;color:var(--muted,rgba(243,243,245,.7));white-space:pre-wrap}
.ga-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:2px}
.ga-actions button,.ga-tools button{padding:6px 14px;border-radius:10px;font-size:12.5px;background:rgba(255,255,255,.07)}
.ga-actions button:hover,.ga-tools button:hover{background:rgba(237,181,110,.16)}.ga-actions .ga-primary{background:rgba(168,35,47,.8)}
.ga-form{display:grid;gap:10px}.ga-card.ga-form{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}.ga-grid>.ga-form{grid-column:1/-1}.ga-card.ga-form>.ga-actions,.ga-card.ga-form>.ga-field:has(textarea),.ga-card.ga-form>.ga-field:has([data-calls]){grid-column:1/-1}.ga-field{display:grid;gap:4px;font-size:12px;color:var(--muted,rgba(243,243,245,.7))}
.ga-field>span{display:flex;gap:8px;align-items:center}.ga-field button.ga-reset{font-size:11px;color:var(--g-gold,#edb56e);padding:0}
.ga-field input,.ga-field textarea,.ga-field select{width:100%;box-sizing:border-box;padding:8px 12px;border-radius:10px;border:1px solid rgba(237,181,110,.18);background:rgba(8,5,6,.55);color:var(--text,#f3f3f5);font-size:13px}
.ga-field input:focus,.ga-field textarea:focus,.ga-field select:focus{outline:0;border-color:rgba(237,181,110,.55)}
.ga-field small{font-size:11px;opacity:.7}.ga-calls{display:grid;gap:6px}.ga-call{display:grid;grid-template-columns:1fr 1fr auto;gap:6px}
.ga-rows{display:grid;gap:8px}.ga-row{display:grid;grid-template-columns:minmax(120px,1.1fr) minmax(90px,.8fr) minmax(120px,1fr) minmax(70px,.5fr) minmax(0,1.6fr) auto;gap:10px;align-items:center;padding:12px 16px;font-size:13px}
.ga-row b{font:600 16px var(--t-serif,serif)}.ga-row[data-deleted]{opacity:.62}.ga-row.ga-form{grid-template-columns:repeat(2,minmax(0,1fr))}
.ga-banner{padding:14px 0 6px}.ga-empty{padding:42px 0;text-align:center;color:var(--muted,rgba(243,243,245,.6));line-height:1.9}
.ga-spin{display:inline-block;width:14px;height:14px;margin-right:8px;vertical-align:-2px;border:2px solid rgba(237,181,110,.3);border-top-color:#edb56e;border-radius:50%;animation:ga-spin 1s linear infinite}
@keyframes ga-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.ga-spin{animation:none}}
@media(max-width:900px){.ga-grid{grid-template-columns:1fr}.ga-row{grid-template-columns:1fr 1fr}}
`;

function ensureStyle() {
  if (document.querySelector('style[data-game-archive]')) return;
  const style = document.createElement('style');
  style.dataset.gameArchive = '';
  style.textContent = STYLE;
  document.head.append(style);
}

const POLL_MS = 5000;

/* labels: 书本档案（web/book-archive.js）换掉标题和「正在从剧本生成」之类只属于游戏的说法，其余照用。
   errors 按条合并：只换几条错误文案时，其余错误码照样有文字（整个盖掉会让保存失败弹出 undefined） */
export function archiveText(locale = 'zh', labels = {}) {
  const base = copy[locale] || copy.zh;
  return { ...base, ...labels, errors: { ...base.errors, ...labels.errors } };
}

export function mountArchive(target, { api, gameId, locale = 'zh', esc, toast, pollMs = POLL_MS, labels = {} }) {
  ensureStyle();
  const t = archiveText(locale, labels);
  let alive = true, state = null, kind = 'characters', showDeleted = false, editing = null, timer = 0, busy = false, polls = 0;
  const fields = () => kind === 'characters' ? CHARACTER_FIELDS : TERM_FIELDS;
  const list = () => kind === 'characters' ? state.characters : state.terms;
  const idOf = entry => entry.id;
  const nameOf = entry => kind === 'characters' ? entry.name : entry.ja;
  const valueText = (key, value) => Array.isArray(value) ? value.join('、') : key === 'calls' ? Object.entries(value || {}).map(([who, as]) => `${who}→${as}`).join('、') : String(value ?? '');
  const edited = (entry, key) => (entry.changed || []).includes(key);
  const when = ms => { try { return new Date(ms).toLocaleString(locale === 'zh' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  const place = place => place ? [place.scene, place.line].filter(v => v !== undefined && v !== null && v !== '').join(' · ') : '';

  async function load() {
    let failed = false;
    try {
      state = await api('game_memory_get', { id: gameId });
    } catch { failed = true; if (!state) state = { state: 'error', characters: [], terms: [], deleted: { characters: [], terms: [] } }; }
    if (!alive) return;
    /* an open form is never rebuilt under the user's hands; the list catches up when it closes */
    if (editing === null) paint();
    clearTimeout(timer);
    polls++;
    if (failed || state.state === 'missing') timer = setTimeout(load, polls > 12 ? pollMs * 6 : pollMs);
  }

  async function edit(entryId, changes, extra = {}) {
    if (busy) return null;
    busy = true;
    try {
      const result = await api('game_memory_edit', { id: gameId, kind, ...(entryId ? { entry: entryId } : {}), changes, ...extra });
      state = result;
      return result;
    } catch (error) {
      const code = String(error?.message || error);
      toast?.(t.errors[code] || t.errors.other);
      if (code === 'GAME_MEMORY_ENTRY') await load();
      return null;
    } finally { busy = false; }
  }

  const chips = (key, values, entry) => (values || []).map(v => `<span class="ga-chip"${edited(entry, key) ? ' data-edited' : ''}>${esc(v)}</span>`).join('');
  const mark = (entry, key) => edited(entry, key) ? `<span class="ga-mark">${esc(t.edited)}</span>` : '';

  function characterCard(entry, deleted) {
    const calls = Object.entries(entry.calls || {});
    return `<article class="ga-card" data-entry="${esc(idOf(entry))}"${deleted ? ' data-deleted' : ''}>
      <div class="ga-name"><b>${esc(entry.name)}</b>${mark(entry, 'name')}<span>${esc(entry.reading || '')}${edited(entry, 'reading') ? ' ' + mark(entry, 'reading') : ''}</span>${entry.zh ? `<span>· ${esc(entry.zh)}</span>${mark(entry, 'zh')}` : ''}</div>
      ${entry.aliases?.length ? `<div class="ga-line"><em>${esc(t.aliases)}</em>${chips('aliases', entry.aliases, entry)}</div>` : ''}
      ${entry.gender ? `<div class="ga-line"><em>${esc(t.gender)}</em><span class="ga-chip"${edited(entry, 'gender') ? ' data-edited' : ''}>${esc(t.genders[entry.gender] || '')}</span></div>` : ''}
      ${entry.firstPerson?.length ? `<div class="ga-line"><em>${esc(t.firstPerson)}</em>${chips('firstPerson', entry.firstPerson, entry)}</div>` : ''}
      ${calls.length ? `<div class="ga-line"><em>${esc(t.calls)}</em>${calls.map(([who, as]) => `<span class="ga-chip"${edited(entry, 'calls') ? ' data-edited' : ''}>${esc(who)} → ${esc(as)}</span>`).join('')}</div>` : ''}
      ${entry.tics?.length ? `<div class="ga-line"><em>${esc(t.tics)}</em>${chips('tics', entry.tics, entry)}</div>` : ''}
      ${entry.style ? `<div class="ga-line"><em>${esc(t.style)}</em><span>${esc(entry.style)}</span>${mark(entry, 'style')}</div>` : ''}
      ${entry.note ? `<p class="ga-note">${esc(entry.note)} ${mark(entry, 'note')}</p>` : ''}
      <div class="ga-line">${entry.lines ? `<span class="ga-note">${esc(t.count(entry.lines))}</span>` : ''}${place(entry.firstSeen) ? `<span class="ga-note">${esc(t.firstSeen(place(entry.firstSeen)))}</span>` : ''}</div>
      <div class="ga-actions">${deleted ? `<button type="button" data-restore="${esc(idOf(entry))}">${esc(t.restore)}</button>` : `<button type="button" data-edit="${esc(idOf(entry))}">${esc(t.edit)}</button><button type="button" data-remove="${esc(idOf(entry))}">${esc(t.remove)}</button>`}</div>
    </article>`;
  }

  function termRow(entry, deleted) {
    return `<div class="ga-row" data-entry="${esc(idOf(entry))}"${deleted ? ' data-deleted' : ''}>
      <b>${esc(entry.ja)}</b><span>${esc(entry.reading || '')}</span><span>${esc(entry.zh || '')}${edited(entry, 'zh') ? ' ' + mark(entry, 'zh') : ''}</span>
      <span class="ga-chip"${edited(entry, 'kind') ? ' data-edited' : ''}>${esc(t.kinds[entry.kind] ?? entry.kind)}</span>
      <span class="ga-note">${esc(entry.note || '')}${edited(entry, 'note') ? ' ' + mark(entry, 'note') : ''}</span>
      <span class="ga-actions">${deleted ? `<button type="button" data-restore="${esc(idOf(entry))}">${esc(t.restore)}</button>` : `<button type="button" data-edit="${esc(idOf(entry))}">${esc(t.edit)}</button><button type="button" data-remove="${esc(idOf(entry))}">${esc(t.remove)}</button>`}</span>
    </div>`;
  }

  function input(key, entry) {
    const value = entry ? entry[key] : key === 'calls' ? {} : LISTS.has(key) ? [] : '';
    const label = t[key] || key;
    const reset = entry && edited(entry, key) ? `<button type="button" class="ga-reset" data-reset="${key}" title="${esc(t.autoValue(valueText(key, entry.auto?.[key])))}">${esc(t.auto)}</button>` : '';
    const head = `<span>${esc(label)}${edited(entry || {}, key) ? ` <b class="ga-mark">${esc(t.edited)}</b>` : ''}${reset}</span>`;
    if (key === 'gender') return `<label class="ga-field">${head}<select name="gender">${Object.entries(t.genders).map(([v, name]) => `<option value="${v}"${v === value ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
    if (key === 'kind') return `<label class="ga-field">${head}<select name="kind">${Object.entries(t.kinds).map(([v, name]) => `<option value="${v}"${v === value ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
    if (key === 'style' || key === 'note') return `<label class="ga-field">${head}<textarea name="${key}" rows="3" maxlength="400">${esc(value)}</textarea></label>`;
    if (key === 'calls') {
      const rows = Object.entries(value);
      return `<div class="ga-field">${head}<div class="ga-calls" data-calls>${rows.map(([who, as]) => callRow(who, as)).join('')}</div><button type="button" class="ga-reset" data-add-call>＋ ${esc(t.addCall)}</button></div>`;
    }
    if (LISTS.has(key)) return `<label class="ga-field">${head}<input name="${key}" value="${esc((value || []).join('、'))}" autocomplete="off"><small>${esc(t.listHint)}</small></label>`;
    return `<label class="ga-field">${head}<input name="${key}" value="${esc(value)}" maxlength="120" autocomplete="off"></label>`;
  }
  const callRow = (who = '', as = '') => `<div class="ga-call"><input data-call-who placeholder="${esc(t.callWho)}" value="${esc(who)}" maxlength="60"><input data-call-as placeholder="${esc(t.callAs)}" value="${esc(as)}" maxlength="60"><button type="button" data-drop-call aria-label="${esc(t.remove)}">×</button></div>`;

  function form(entry) {
    const body = fields().map(key => input(key, entry)).join('');
    const actions = `<div class="ga-actions"><button type="button" data-cancel>${esc(t.cancel)}</button><button type="button" class="ga-primary" data-save>${esc(t.save)}</button></div>`;
    return kind === 'characters'
      ? `<article class="ga-card ga-form" data-form="${esc(entry ? idOf(entry) : '')}">${body}${actions}</article>`
      : `<div class="ga-row ga-form" data-form="${esc(entry ? idOf(entry) : '')}">${body}<div style="grid-column:1/-1">${actions}</div></div>`;
  }

  const readList = value => value.split(/[,，、]/).map(v => v.trim()).filter(Boolean);
  function collect(root, entry) {
    const changes = {};
    for (const key of fields()) {
      if (root._resets?.has(key)) { changes[key] = null; continue; }
      let next;
      if (key === 'calls') {
        next = {};
        for (const row of root.querySelectorAll('.ga-call')) {
          const who = row.querySelector('[data-call-who]').value.trim(), as = row.querySelector('[data-call-as]').value.trim();
          if (who && as) next[who] = as;
        }
      } else {
        const element = root.querySelector(`[name="${key}"]`);
        /* a list the user did not touch is not re-split: an item with a comma in it stays whole */
        if (LISTS.has(key) && entry && element.value === (entry[key] || []).join('、')) continue;
        next = LISTS.has(key) ? readList(element.value) : element.value.trim();
      }
      const before = entry ? entry[key] : key === 'calls' ? {} : LISTS.has(key) ? [] : '';
      if (JSON.stringify(next) !== JSON.stringify(before ?? (typeof next === 'object' ? (Array.isArray(next) ? [] : {}) : ''))) changes[key] = next;
      else if (!entry && (key === 'name' || key === 'ja')) changes[key] = next;
    }
    return changes;
  }

  function paint() {
    if (!alive) return;
    if (!state) { target.innerHTML = `<section class="ga"><p class="ga-empty">${esc(t.loading)}</p></section>`; return; }
    /* 标签「游戏档案」已经选中，这里不再重复标题，只留更新时间 */
    const header = state.updatedAt ? `<div class="ga-head"><small>${esc(t.updated(when(state.updatedAt)))}</small></div>` : '';
    if (state.state === 'error') {
      target.innerHTML = `<section class="ga">${header}<p class="ga-empty" role="status">${esc(t.loadFailed)}</p></section>`;
      return;
    }
    if (state.state === 'unreadable') {
      target.innerHTML = `<section class="ga">${header}<p class="ga-empty" role="alert">${esc(t.unreadable)}</p></section>`;
      return;
    }
    const gone = state.deleted?.[kind] || [];
    const entries = list();
    const goneEntries = gone.map(item => ({ id: item.id, ...(kind === 'characters' ? { name: item.name, aliases: [], firstPerson: [], tics: [], calls: {}, changed: [] } : { ja: item.ja, changed: [] }) }));
    const render = (entry, deleted) => kind === 'characters' ? characterCard(entry, deleted) : termRow(entry, deleted);
    const holder = kind === 'characters' ? 'ga-grid' : 'ga-rows';
    target.innerHTML = `<section class="ga">${header.replace('</div>', `<div class="ga-tabs" role="group">${['characters', 'terms'].map(k => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${esc(t[k])}</button>`).join('')}</div>
      <div class="ga-tools"><button type="button" data-add>＋ ${esc(kind === 'characters' ? t.addCharacter : t.addTerm)}</button>${gone.length ? `<button type="button" data-toggle-deleted>${esc(showDeleted ? t.hideDeleted : t.deleted(gone.length))}</button>` : ''}</div></div>`)}
      ${state.state === 'missing' ? `<p class="ga-empty ga-banner" role="status">${esc(t.generating)}<br><small>${esc(t.generatingSub)}</small></p>` : ''}
      <div data-new></div>
      ${entries.length || editing === '' ? `<div class="${holder}">${entries.map(entry => editing === idOf(entry) ? form(entry) : render(entry, false)).join('')}</div>` : state.state === 'missing' ? '' : `<p class="ga-empty">${esc(t.empty)}</p>`}
      ${showDeleted && gone.length ? `<div class="${holder}">${goneEntries.map(entry => render(entry, true)).join('')}</div>` : ''}</section>`;
    if (editing === '') target.querySelector('[data-new]').innerHTML = form(null);
  }

  target.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || !alive) return;
    const entryOf = id => list().find(entry => idOf(entry) === id);
    if (button.dataset.kind) { kind = button.dataset.kind; editing = null; showDeleted = false; paint(); return; }
    if (button.hasAttribute('data-add')) { editing = ''; paint(); target.querySelector('[data-form] input')?.focus(); return; }
    if (button.hasAttribute('data-toggle-deleted')) { showDeleted = !showDeleted; paint(); return; }
    if (button.dataset.edit) { editing = button.dataset.edit; paint(); target.querySelector('[data-form] input')?.focus(); return; }
    if (button.hasAttribute('data-cancel')) { editing = null; paint(); return; }
    if (button.hasAttribute('data-add-call')) { button.previousElementSibling.insertAdjacentHTML('beforeend', callRow()); return; }
    if (button.hasAttribute('data-drop-call')) { button.closest('.ga-call').remove(); return; }
    if (button.dataset.remove) { if (await edit(button.dataset.remove, { deleted: true })) paint(); return; }
    if (button.dataset.restore) { if (await edit(button.dataset.restore, { deleted: null })) paint(); return; }
    if (button.dataset.reset) {
      /* put the automatic value back in the form; it is saved with the rest, nothing else typed is lost */
      const key = button.dataset.reset, root = button.closest('[data-form]'), entry = entryOf(root.dataset.form), auto = entry?.auto?.[key];
      root._resets ??= new Set();
      root._resets.add(key);
      if (key === 'calls') root.querySelector('[data-calls]').innerHTML = Object.entries(auto || {}).map(([who, as]) => callRow(who, as)).join('');
      else {
        const element = root.querySelector(`[name="${key}"]`);
        element.value = LISTS.has(key) ? (auto || []).join('、') : String(auto ?? '');
      }
      button.remove();
      return;
    }
    if (button.hasAttribute('data-save')) {
      const root = button.closest('[data-form]'), entry = root.dataset.form ? entryOf(root.dataset.form) : null;
      const changes = collect(root, entry);
      if (entry && !Object.keys(changes).length) { editing = null; paint(); return; }
      const result = await edit(entry?.id, changes);
      if (result) { editing = null; paint(); }
    }
  };

  paint();
  load();
  return () => { alive = false; clearTimeout(timer); target.onclick = null; };
}
