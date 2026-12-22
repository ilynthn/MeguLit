// SPDX-License-Identifier: GPL-3.0-or-later
/* What the user is told about the local lists and reader components the app left out (services/source-config.cjs packProblems):
   the file or the component's folder name and the reason, in words. The game entries (remote-games.js) and the novel and comic
   sources (novel-presets.js) both show this one text. A list problem is {file, error}; a component's error is 'SITE_CODE <reason>'
   with file 'site-code/<folder>' (site-code.cjs), or file 'site-code' when the folder itself could not be read. */
const words = {
  zh:{ lists:'这些本机清单没有载入：', code:'这些读取组件没有启用：', partial:'这些读取组件只用了一部分：', notes:'',
    folders:'读取组件文件夹里的文件夹超过 256 个，排在后面的没有看',
    listFolder:'本机清单文件夹', codeFolder:'读取组件文件夹', open:'（', close:'）', item:'；', group:'。',
    why:{ JSON:'JSON 写法有误', size:'文件超过 512 KB', LIMIT:'超过 64 份的上限', field:f => '这一项不符合要求：' + f, read:'读不出来',
      sign:'没有有效的签名', changed:'文件被改过或不完整', api:'需要另一个版本的 MeguLit', broken:'格式不对',
      SUPERSEDED:'有同名的更新版本，用的是新版', CODE_LIMIT:'超过 16 个组件的上限', DUPLICATE:'有的读取方式前面的组件已经有了，用的是前面那个' } },
  en:{ lists:'These local lists were not loaded: ', code:'These reader components were not enabled: ', partial:'These reader components are only partly used: ', notes:'',
    folders:'The reader components folder holds more than 256 folders; the ones after the first 256 were not looked at',
    listFolder:'the local lists folder', codeFolder:'the reader components folder', open:' (', close:')', item:'; ', group:'. ',
    why:{ JSON:'not valid JSON', size:'larger than 512 KB', LIMIT:'more than the 64-file limit', field:f => 'this entry is not valid: ' + f, read:'it could not be read',
      sign:'no valid signature', changed:'its files were changed or are incomplete', api:'it needs a different MeguLit version', broken:'not in the expected format',
      SUPERSEDED:'a newer version with the same name is used instead', CODE_LIMIT:'more than the 16-component limit', DUPLICATE:'a component listed earlier already reads some of the same sources, so that one is used' } },
  ja:{ lists:'読み込まなかったローカルリスト：', code:'有効にしなかった読み取りコンポーネント：', partial:'一部だけ使っている読み取りコンポーネント：', notes:'',
    folders:'読み取りコンポーネントのフォルダーに 256 個を超えるフォルダーがあるため、後ろのものは見ていません',
    listFolder:'ローカルリストのフォルダー', codeFolder:'読み取りコンポーネントのフォルダー', open:'（', close:'）', item:'；', group:'。',
    why:{ JSON:'JSON の書き方が正しくありません', size:'512 KB を超えています', LIMIT:'64 件の上限を超えています', field:f => 'この項目が正しくありません：' + f, read:'読み込めません',
      sign:'有効な署名がありません', changed:'ファイルが変更されているか欠けています', api:'別のバージョンの MeguLit が必要です', broken:'形式が正しくありません',
      SUPERSEDED:'同じ名前の新しいバージョンを使っています', CODE_LIMIT:'16 個の上限を超えています', DUPLICATE:'同じ読み取り方法を前のコンポーネントがすでに持っているので、そちらを使っています' } }
};

function codeWhy(reason, why) {
  if (/^(UNSIGNED|UNKNOWN_KEY|REVOKED_KEY|BAD_SIGNATURE)$/.test(reason)) return why.sign;
  if (/^(FILE_CHANGED|MISSING_FILE|UNLISTED_FILE|BAD_PATH|OUTSIDE)$/.test(reason)) return why.changed;
  if (reason === 'API_VERSION') return why.api;
  if (reason === 'SUPERSEDED' || reason === 'DUPLICATE') return why[reason];
  if (reason === 'LIMIT') return why.CODE_LIMIT;
  return /^(READ|E[A-Z]+)$/.test(reason) ? why.read : why.broken;
}

function listWhy(error, why) {
  if (error === 'JSON' || error === 'LIMIT') return why[error];
  if (error === 'FORMAT size') return why.size;
  return error.startsWith('FORMAT ') ? why.field(error.slice(7)) : why.read;
}

/* one line for all the problems, '' when there are none */
export function listProblems(problems, locale) {
  const w = words[locale] || words.zh, groups = { lists:[], code:[], partial:[], notes:[] };
  for (const { file = '', error = '' } of problems || []) {
    if (!error.startsWith('SITE_CODE ')) { groups.lists.push((file || w.listFolder) + w.open + listWhy(error, w.why) + w.close); continue; }
    const reason = error.slice(10);
    /* too many folders: the components in the first ones still load, so it is a note about the folder, not a component left out */
    if (reason === 'FOLDERS') { groups.notes.push(w.folders); continue; }
    const name = file.startsWith('site-code/') ? file.slice(10) : w.codeFolder;
    groups[reason === 'DUPLICATE' ? 'partial' : 'code'].push(name + w.open + codeWhy(reason, w.why) + w.close);
  }
  return Object.entries(groups).filter(([, items]) => items.length).map(([key, items]) => w[key] + items.join(w.item)).join(w.group);
}
