// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文对照的「导入汉化」（2026-12-08 店主：「要能够识别各种汉化过的格式啊，可以让用户自己导入，然后我们来做完美匹配」）。
   用户选自己手头的汉化文件或文件夹，服务（services/novel/translation-import.cjs）读出章节存在本机，
   这部作品就用这份汉化按话配、逐句对齐。这里只管界面：配对卡上的入口、导入结果、每话对不对得上、「检查全部」。
   汉化只留在这台电脑上，这里和服务都不把它发到任何地方。 */

const messages = {
  zh: {
    entry: '导入汉化',
    help: '用自己手头的汉化来对照：TXT、EPUB、DOCX、HTML / MHTML（网页另存）、Markdown 都认。整本一个文件，或者一话一个文件放在文件夹、压缩包里，都行。汉化只存在这台电脑上，不会上传。',
    file: '选文件', folder: '选文件夹', readerFile: '导入汉化文件', readerFolder: '导入汉化文件夹',
    dialog: '选择汉化文件（TXT / EPUB / DOCX / HTML / MHTML / Markdown / ZIP）',
    reading: '正在读取汉化…', imported: '导入的汉化', again: '重新导入', remove: '移除', removed: '已移除导入的汉化，你的原文件没有动。',
    summary: (chapters, files) => `${chapters} 话 · ${files} 个文件`,
    mapped: (paired, total) => `原文 ${total} 话，按话名配上 ${paired} 话；其余的读到时按正文找`,
    done: (title, chapters) => `已导入《${title}》，共 ${chapters} 话`,
    nothing: '没有读出正文。', skipped: count => `${count} 个文件没有读：`,
    reasons: { format: '不认识的格式', empty: '没有正文', missing: '找不到', damaged: '文件损坏', locked: '有密码', large: '太大' },
    failed: '导入没成功，请换一个文件再试。', unavailable: '这里选不了文件，请在 MeguLit 桌面版里导入。',
    check: '检查全部', stop: '停止', checkHelp: '一话一话取原文和汉化逐句比对，对不上的话会标出来。',
    checking: (done, total) => `正在检查 ${done} / ${total} 话…`,
    checked: (good, bad, none) => [bad ? `检查了 ${good + bad} 话：${good} 话逐句对上，${bad} 话对不上` : good ? `检查了 ${good} 话，全部逐句对上` : '',
      none ? `${none} 话在汉化里没找到` : ''].filter(Boolean).join('；') || '还没有检查过',
    checkFailed: '检查中断了：原文没取到。',
    good: '逐句对上了', bad: '对不上',
    why: (ja, zh) => `这一话的汉化和原文差得太多：原文只有 ${ja}% 找到了对应的译文，汉化只有 ${zh}% 用得上。多半不是同一个版本，或者有大段增删。读这一话时不用这份汉化。`,
    part: ja => `汉化只有这一话的一部分：原文只有 ${ja}% 找到了对应的译文，汉化本身都对得上。多半是这一话没有导全。读这一话时不用这份汉化。`,
  },
  ja: {
    entry: '翻訳を取り込む',
    help: '手元の中国語訳で対照できます。TXT、EPUB、DOCX、HTML / MHTML（保存したページ）、Markdown に対応。一冊まるごとの 1 ファイルでも、1 話 1 ファイルのフォルダーや ZIP でもかまいません。翻訳はこのパソコンにだけ保存され、アップロードされません。',
    file: 'ファイルを選ぶ', folder: 'フォルダーを選ぶ', readerFile: '翻訳ファイルを取り込む', readerFolder: '翻訳フォルダーを取り込む',
    dialog: '翻訳ファイルを選択（TXT / EPUB / DOCX / HTML / MHTML / Markdown / ZIP）',
    reading: '翻訳を読み込んでいます…', imported: '取り込んだ翻訳', again: '取り込み直す', remove: '削除', removed: '取り込んだ翻訳を削除しました。元のファイルはそのままです。',
    summary: (chapters, files) => `${chapters} 話 · ${files} ファイル`,
    mapped: (paired, total) => `原文 ${total} 話のうち ${paired} 話を題名で対応付けました。残りは読むときに本文で探します`,
    done: (title, chapters) => `『${title}』を取り込みました（${chapters} 話）`,
    nothing: '本文を読み取れませんでした。', skipped: count => `${count} ファイルは読み込めませんでした：`,
    reasons: { format: '未対応の形式', empty: '本文なし', missing: '見つかりません', damaged: '破損', locked: 'パスワード付き', large: '大きすぎます' },
    failed: '取り込めませんでした。別のファイルで試してください。', unavailable: 'ここではファイルを選べません。MeguLit デスクトップ版で取り込んでください。',
    check: 'すべて確認', stop: '中止', checkHelp: '1 話ずつ原文と翻訳を文ごとに照合し、対応しない話に印を付けます。',
    checking: (done, total) => `確認中 ${done} / ${total} 話…`,
    checked: (good, bad, none) => [bad ? `${good + bad} 話を確認：${good} 話は文ごとに対応、${bad} 話は対応しません` : good ? `${good} 話を確認、すべて文ごとに対応しています` : '',
      none ? `${none} 話は翻訳に見つかりません` : ''].filter(Boolean).join('、') || 'まだ確認していません',
    checkFailed: '確認を中断しました：原文を取得できませんでした。',
    good: '文ごとに対応', bad: '対応しません',
    why: (ja, zh) => `この話は翻訳と原文の違いが大きすぎます：原文の ${ja}% にしか訳文が見つからず、翻訳の ${zh}% しか使えません。版が違うか、大きな加筆・削除があるようです。この話ではこの翻訳を使いません。`,
    part: ja => `翻訳はこの話の一部しかありません：原文の ${ja}% にしか訳文が見つかりませんが、翻訳そのものは対応しています。この話の取り込みが足りないようです。この話ではこの翻訳を使いません。`,
  },
  en: {
    entry: 'Import a translation',
    help: 'Read alongside a Chinese translation you already have: TXT, EPUB, DOCX, HTML / MHTML (saved pages) and Markdown are recognised. One file for the whole book, or one file per episode in a folder or ZIP, both work. The translation stays on this computer and is never uploaded.',
    file: 'Choose a file', folder: 'Choose a folder', readerFile: 'Import translation file', readerFolder: 'Import translation folder',
    dialog: 'Choose a translation file (TXT / EPUB / DOCX / HTML / MHTML / Markdown / ZIP)',
    reading: 'Reading the translation…', imported: 'Imported translation', again: 'Import again', remove: 'Remove', removed: 'Imported translation removed. Your original files were not touched.',
    summary: (chapters, files) => `${chapters} episodes · ${files} ${files === 1 ? 'file' : 'files'}`,
    mapped: (paired, total) => `${paired} of ${total} episodes paired by title; the rest are found by their text when you read them`,
    done: (title, chapters) => `Imported “${title}”: ${chapters} episodes`,
    nothing: 'No text could be read.', skipped: count => `${count} ${count === 1 ? 'file was' : 'files were'} not read: `,
    reasons: { format: 'unknown format', empty: 'no text', missing: 'not found', damaged: 'damaged', locked: 'password protected', large: 'too large' },
    failed: 'The import did not work. Try another file.', unavailable: 'Files cannot be chosen here. Import in the MeguLit desktop app.',
    check: 'Check all', stop: 'Stop', checkHelp: 'Compares every episode with its translation sentence by sentence and marks the ones that do not line up.',
    checking: (done, total) => `Checking ${done} / ${total} episodes…`,
    checked: (good, bad, none) => [bad ? `${good + bad} episodes checked: ${good} line up sentence by sentence, ${bad} ${bad === 1 ? 'does' : 'do'} not` : good ? `${good} episodes checked, all line up sentence by sentence` : '',
      none ? `${none} not found in the translation` : ''].filter(Boolean).join('; ') || 'Not checked yet',
    checkFailed: 'The check stopped: the original could not be fetched.',
    good: 'Lines up sentence by sentence', bad: 'Does not line up',
    why: (ja, zh) => `This episode differs too much from the original: only ${ja}% of the original found a matching translation and only ${zh}% of the translation is usable. It is probably another edition, or has large additions or cuts. This translation is not used for this episode.`,
    part: ja => `The translation covers only part of this episode: only ${ja}% of the original found a matching translation, while the translation itself lines up. The episode was probably not imported in full. This translation is not used for this episode.`,
  },
};
export const importMessages = locale => messages[locale] || messages.zh;
export const isImported = work => work?.zh?.source === 'import';

const STYLE = `
.nw-pair > .nw-import, .nw-pair > .nw-import-status, .nw-pair > .nw-import-foot { grid-column: 1 / -1; }
.nw-import .nw-pair-row { justify-content: flex-start; }
.nw-import-status { margin: 0; color: var(--muted, #a59ba1); font-size: 12.5px; line-height: 1.7; white-space: pre-line; }
.nw-import-status[data-tone="bad"] { color: var(--accent-light, #e9a3ad); }
.nw-import-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px 18px; }
.nw-page .nw-import-foot .nw-link { color: var(--muted, #a59ba1); font-size: 12.5px; }
.nw-page .nw-import-foot .nw-link:hover { color: var(--text, #f3f3f5); }
.nw-fit { margin-inline-start: 8px; color: var(--muted, #a59ba1); font-size: 12px; }
.nw-fit[data-fit="yes"] { color: #a9dcc3; }
.nw-page .nw-chip[data-tone="warn"] { margin-inline-start: 8px; border-color: rgba(233, 163, 173, .4); color: var(--accent-light, #e9a3ad); background: rgba(233, 163, 173, .08); cursor: help; }
`;
function ensureStyle() {
  if (document.querySelector('style[data-novel-web-import]')) return;
  const style = document.createElement('style');
  style.dataset.novelWebImport = '';
  style.textContent = STYLE;
  document.head.append(style);
}

const percent = value => Math.round((Number(value) || 0) * 100);

/* ctx: { api, invoke, locale, esc, toast, alive(), work(), host()（作品页所在的元素）, note(index)（目录里一话右边那一格的 HTML）,
   onChanged()（导入 / 移除之后重新取作品） } */
export function createImporter(ctx) {
  const { api, invoke, esc, toast } = ctx;
  const m = importMessages(ctx.locale);
  ensureStyle();
  let busy = false;
  /* 「检查全部」的进度：{ id, done, total, failed? }；run 换了就是被停止或换了作品 */
  let checking = null;
  let run = 0;

  /* 「导入汉化」入口：折叠着，展开是说明和两个按钮（一个文件 / 一个文件夹） */
  const entry = () => `<details class="nw-manual nw-import"><summary>${esc(m.entry)}</summary>
    <p class="nw-muted">${esc(m.help)}</p>
    <div class="nw-pair-row"><button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-import="file">${esc(m.file)}</button>
      <button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-import="folder">${esc(m.folder)}</button></div></details>`;

  function tally(work) {
    const counts = { good: 0, bad: 0, none: 0 };
    for (const chapter of work.ja.chapters) {
      const verdict = work.judged?.[chapter.id];
      if (verdict === true) counts.good++;
      else if (verdict === false) counts.bad++;
      else if (work.absent?.[chapter.id]) counts.none++;
    }
    return counts;
  }
  function statusText(work) {
    if (checking?.id === work.ja.id && !checking.failed) return m.checking(checking.done, checking.total);
    const counts = tally(work);
    return (checking?.failed ? m.checkFailed + '\n' : '') + m.checked(counts.good, counts.bad, counts.none);
  }
  /* 配对卡（已经导入了汉化） */
  function panel() {
    const work = ctx.work();
    const paired = (work.chapters || []).filter(match => match && match.zh !== null).length;
    const running = checking?.id === work.ja.id && !checking.failed;
    return `<section class="nw-pair" data-paired data-imported><span class="nw-chip" data-tone="gold">${esc(m.imported)}</span>
      <div class="nw-pair-title"><b>${esc(work.zh.title)}</b><small>${esc(m.summary(work.zh.chapters.length, work.zh.files?.length || 1))} · ${esc(m.mapped(paired, work.ja.chapters.length))}</small></div>
      <button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-check title="${esc(m.checkHelp)}">${esc(running ? m.stop : m.check)}</button>
      <p class="nw-import-status" role="status" data-nw-import-status ${tally(work).bad ? 'data-tone="bad"' : ''}>${esc(statusText(work))}</p>
      <div class="nw-import-foot"><button type="button" class="nw-link" data-nw-import="file">${esc(m.again)}</button>
        <button type="button" class="nw-link" data-nw-import="folder">${esc(m.folder)}</button>
        <button type="button" class="nw-link" data-nw-import-remove>${esc(m.remove)}</button></div></section>`;
  }
  /* 目录里一话后面的标记：逐句对上了是个小勾；对不上是个标签，悬停说明差在哪 */
  function mark(index) {
    const work = ctx.work();
    const chapter = work?.ja.chapters[index];
    const verdict = chapter ? work.judged?.[chapter.id] : undefined;
    if (verdict === true) return `<span class="nw-fit" data-fit="yes" title="${esc(m.good)}" aria-label="${esc(m.good)}">✓</span>`;
    if (verdict !== false) return '';
    const share = work.coverage?.[chapter.id] || [0, 0];
    /* 汉化本身都对得上、只是原文大半没有译文：是这一话没导全，不是版本不同 */
    const reason = share[1] >= 0.9 && share[0] < 0.8 ? m.part(percent(share[0])) : m.why(percent(share[0]), percent(share[1]));
    return `<span class="nw-chip" data-tone="warn" data-fit="no" title="${esc(reason)}">${esc(m.bad)}</span>`;
  }

  /* 检查一话一话地出结果：只改配对卡上的进度和那一话的标记，不重画整页（页面不跳，封面不闪） */
  function refresh(index) {
    const work = ctx.work();
    const root = ctx.host();
    if (!work || !root?.querySelector('[data-imported]')) return;
    const status = root.querySelector('[data-nw-import-status]');
    status.textContent = statusText(work);
    status.toggleAttribute('data-tone', tally(work).bad > 0);
    if (tally(work).bad) status.dataset.tone = 'bad';
    root.querySelector('[data-nw-check]').textContent = checking?.id === work.ja.id && !checking.failed ? m.stop : m.check;
    const cell = Number.isInteger(index) ? root.querySelector(`.nw-toc [data-nw-read="${index}"] .nw-toc-zh`) : null;
    if (cell) cell.innerHTML = ctx.note(index);
  }

  /* 读了一话或检查了一话：记到作品上，目录和配对卡跟着变 */
  function judge(index, verdict) {
    const work = ctx.work();
    const chapter = work?.ja.chapters[index];
    if (!chapter || !verdict) return;
    if (verdict.perfect === null || verdict.reason === 'none') { (work.absent ||= {})[chapter.id] = true; return; }
    /* 汉化没取全、没筛过：这一次不能下结论 */
    if (verdict.reason === 'truncated' || verdict.reason === 'unfiltered') return;
    (work.judged ||= {})[chapter.id] = Boolean(verdict.perfect);
    (work.coverage ||= {})[chapter.id] = [verdict.coverage?.ja || 0, verdict.coverage?.zh || 0];
    const votes = Object.values(work.judged);
    work.perfect = votes.filter(Boolean).length * 2 >= votes.length;
  }

  const report = result => {
    const skipped = (result.skipped || []).map(item => `${item.name}（${m.reasons[item.reason] || m.reasons.damaged}）`);
    return [result.imported ? m.done(result.title, result.chapters) : m.nothing, skipped.length ? m.skipped(skipped.length) + skipped.slice(0, 6).join('、') : ''].filter(Boolean).join('\n');
  };
  async function pick(kind) {
    if (busy) return;
    const work = ctx.work();
    if (!work?.ja?.id) return;
    if (!invoke) { toast(m.unavailable); return; }
    let paths = [];
    try {
      if (kind === 'folder') paths = await invoke('pick_directories', { multiple: false, initial: null });
      else { const file = await invoke('pick_patch_file', { title: m.dialog }); paths = file ? [file] : []; }
    } catch { paths = []; }
    if (!paths?.length || !ctx.alive() || ctx.work()?.ja.id !== work.ja.id) return;
    busy = true;
    stop();
    toast(m.reading);
    try {
      const result = await api('novel_web_import', { id: work.ja.id, paths });
      if (!ctx.alive()) return;
      toast(report(result));
      if (result.imported) await ctx.onChanged();
    } catch { if (ctx.alive()) toast(m.failed); }
    finally { busy = false; }
  }
  async function remove() {
    if (busy) return;
    const work = ctx.work();
    busy = true;
    stop();
    try {
      await api('novel_web_import_remove', { id: work.ja.id });
      if (!ctx.alive()) return;
      toast(m.removed);
      await ctx.onChanged();
    } catch { if (ctx.alive()) toast(m.failed); }
    finally { busy = false; }
  }

  /* 检查用自己的阅读页号：停止、换作品、关页面时告诉服务，正在对齐的那一话也停掉（novel_web_cancel） */
  const reader = 'nw-check-' + Math.random().toString(36).slice(2, 10);
  function stop() {
    if (checking) api('novel_web_cancel', { reader }).catch(() => {});
    run++;
    checking = null;
  }
  /* 检查全部：没判定过的话一话一话问服务（novel_web_check），原文取过的有缓存，站点那边服务自己会隔开请求 */
  async function checkAll() {
    const work = ctx.work();
    if (!isImported(work)) return;
    if (checking?.id === work.ja.id && !checking.failed) { stop(); refresh(); return; }
    const ticket = ++run;
    const todo = work.ja.chapters.map((chapter, index) => ({ chapter, index, match: work.chapters?.[index] }))
      .filter(item => work.judged?.[item.chapter.id] === undefined && !work.absent?.[item.chapter.id] && !(item.match?.manual && item.match.zh === null));
    checking = { id: work.ja.id, done: 0, total: todo.length };
    refresh();
    for (const item of todo) {
      const zhChapter = item.match && item.match.zh !== null ? work.zh.chapters[item.match.zh] : null;
      const result = await api('novel_web_check', { reader, id: work.ja.id, chapter: item.chapter.id, zh: work.zh.id,
        candidates: item.match?.candidates, zhChapter: zhChapter?.id }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
      if (ticket !== run || !ctx.alive() || ctx.work() !== work) return;
      if (result.error) { checking.failed = true; break; }
      if (item.match && !item.match.manual && Number.isInteger(result.zhIndex)) item.match.zh = result.zhIndex;
      judge(item.index, result);
      checking.done++;
      refresh(item.index);
    }
    if (!checking.failed) checking = null;
    refresh();
  }

  /* 作品页上的点击；是自己的按钮就处理掉并返回 true */
  function click(target) {
    if (target.dataset.nwImport) { pick(target.dataset.nwImport); return true; }
    if (target.matches('[data-nw-import-remove]')) { remove(); return true; }
    if (target.matches('[data-nw-check]')) { checkAll(); return true; }
    return false;
  }

  return { m, entry, panel, mark, judge, pick, click, stop };
}
