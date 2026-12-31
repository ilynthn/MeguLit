// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-12 自动获取日文数据 (approved by the maintainer): when this release carries no Japanese script, the 换成日文 window shows a
   card instead of a dead end. One glass window then walks six steps: 找 (each source with its own status) → 选 (candidates, the only
   trusted one preselected) → 下载与校验 (the shared progress row) → 预览 (what changes; saves are never touched) → 备份并部署 →
   结果 (start the game, or undo). When every source fails the window lists the list entries as buttons and offers to ask for
   this work to be added. The service does all of it through jp_fetch_*; this module only asks and draws. */
import { downloadWords, failureBox, openLogExport, progressRow, updateProgressRow, fromJapaneseJob, trackJapanese } from './downloads-panel.js';

const WORDS = {
  zh: { cardTitle:'这个版本里没有日文剧本', auto:'✦ 自动获取日文数据', have:'我手上有日文原版',
    why:{ 'steam-language-pack':'这是 Steam 中文版，日文剧本要另外装语言包。', 'chinese-only':'这是民间汉化包，汉化时日文剧本被替换掉了。', NO_JAPANESE_TEXT:'这份游戏文件里没有日文文本。',
      LIVEMAKER_CHINESE_ONLY:'这是汉化版，日文剧本已经被中文替换掉了。', PAZ_CHINESE_ONLY:'这个发行版只带中文剧本，切换语言拿不到日文。', PAZ_ENGLISH_ONLY:'这个发行版只带英文剧本，切换语言拿不到日文。', PAZ_NO_JAPANESE:'这个发行版的封包里没有日文剧本。', WAD_NO_JAPANESE:'这个发行版只带中文剧本，切换语言拿不到日文。',
      fallback:'MeguLit 可以帮你找这部作品的日文数据，下载、校验后先备份再换上，随时能还原。' },
    title:'换成日文：自动获取日文数据', steps:['找','选','下载与校验','预览','备份并部署','结果'],
    finding:'正在找日文数据…', source:{ local:'本机附近的目录和备份', catalog:'MeguLit 资源清单', agent:'你设置的获取工具', steam:'Steam 语言包', sites:'清单入口里的日文原版', remote:name => `网盘 / NAS：${name}` },
    srcState:{ pending:'查找中', found:n => `找到 ${n} 个`, none:'没有找到', failed:'没能查' }, steamHint:'这是 Steam 的多语言版：在 Steam 里把游戏语言切成日文就行。', steamGo:'在 Steam 里切换',
    pick:'选一个来源', trust:{ high:'可信', unverified:'待校验' }, go:'下载并部署', back:'上一步', cancel:'取消', close:'关闭',
    verifyNote:'下载完会自动校验：文件哈希、解压安全检查，以及解出的剧本里确实是日文、和你的游戏是同一个发行版。不通过就不会部署。',
    preview:p => `将替换 ${p.replace} 个文件、新增 ${p.add} 个${p.remove ? `、移走 ${p.remove} 个` : ''}。`, saves:'存档目录不会动。', backup:size => `先备份到游戏目录里的 .megulit-japanese-import，约占 ${size}。`, deploy:'备份并换成日文',
    deploying:'正在备份并写入…', done:'已换成日文，可以开始玩', launch:'启动游戏', undo:'还原成原来的版本', undone:'已还原', from:src => `已从「${src}」换成日文`,
    noneTitle:'没有自动找到日文数据', noneText:'可以到下面这些入口里搜这部作品的日文原版。下好以后点「我手上有日文原版」选它。', request:'申请收录这部作品的日文数据', requested:'已提交，收录后会出现在资源清单里',
    sitesNote:'这些入口来自本机清单，与 MeguLit 无关。', rolledBack:'部署中途出错，游戏文件已恢复原样。',
    halfTitle:'部署中途出错，没能把文件全部放回去', halfText:'游戏现在一部分换成了日文、一部分还是原样。原来的文件备份在游戏目录的 .megulit-japanese-import 文件夹里，请先别删它，也先别玩这部游戏。关掉游戏和占用这些文件的程序，再点「还原成原来的版本」；还是不行就点顶栏的「遇到问题？点这里反馈」提取日志发给我们。',
    busyTitle:'游戏正在运行，或这部游戏还有别的任务没做完', busyText:'关掉游戏、等任务结束后再部署。游戏文件没有改动。',
    changedTitle:'日文数据在你确认之后有变化，为安全没有部署', changedText:'游戏文件没有改动。请重新查找来源再试。' },
  en: { cardTitle:'This release has no Japanese script', auto:'✦ Get the Japanese data', have:'I have the Japanese original',
    why:{ 'steam-language-pack':'This is the Steam Chinese release; the Japanese script comes as a separate language pack.', 'chinese-only':'This is a fan translation; its Japanese script was replaced.', NO_JAPANESE_TEXT:'These game files contain no Japanese text.',
      LIVEMAKER_CHINESE_ONLY:'This is a fan translation; its Japanese script was replaced.', PAZ_CHINESE_ONLY:'This release only ships the Chinese script; switching languages will not bring Japanese.', PAZ_ENGLISH_ONLY:'This release only ships the English script; switching languages will not bring Japanese.', PAZ_NO_JAPANESE:'This release’s archives have no Japanese script.', WAD_NO_JAPANESE:'This release only ships the Chinese script; switching languages will not bring Japanese.',
      fallback:'MeguLit can look for this work’s Japanese data, download and check it, back up your files and swap it in. You can undo any time.' },
    title:'Switch to Japanese: get the Japanese data', steps:['Find','Choose','Download & check','Preview','Back up & install','Result'],
    finding:'Looking for Japanese data…', source:{ local:'Folders and backups on this PC', catalog:'MeguLit resource list', agent:'Your fetch tool', steam:'Steam language pack', sites:'Japanese originals in your list entries', remote:name => `Storage: ${name}` },
    srcState:{ pending:'Searching', found:n => `${n} found`, none:'Nothing found', failed:'Could not check' }, steamHint:'This is a multi-language Steam release: switch the game language to Japanese in Steam.', steamGo:'Switch in Steam',
    pick:'Choose a source', trust:{ high:'Trusted', unverified:'Needs checking' }, go:'Download and install', back:'Back', cancel:'Cancel', close:'Close',
    verifyNote:'After the download it is checked: file hash, a safe unpack, and that the unpacked script really is Japanese and matches your release. If a check fails nothing is installed.',
    preview:p => `${p.replace} files replaced, ${p.add} added${p.remove ? `, ${p.remove} moved aside` : ''}.`, saves:'Your save folder is not touched.', backup:size => `A backup goes to .megulit-japanese-import in the game folder, about ${size}.`, deploy:'Back up and switch to Japanese',
    deploying:'Backing up and writing…', done:'Switched to Japanese. Ready to play', launch:'Start the game', undo:'Undo, back to the previous version', undone:'Undone', from:src => `Switched to Japanese from ${src}`,
    noneTitle:'No Japanese data found automatically', noneText:'Search these entries for the Japanese original of this work. When it is downloaded, use I have the Japanese original.', request:'Ask for this work’s Japanese data to be added', requested:'Sent. Once added it will appear in the resource list',
    sitesNote:'These entries come from your local lists and have no connection to MeguLit.', rolledBack:'Installing failed halfway; your game files were put back as they were.',
    halfTitle:'Installing failed halfway and not every file could be put back', halfText:'Your game is now partly switched to Japanese and partly as before. The original files are backed up in the .megulit-japanese-import folder inside the game folder: keep it and hold off playing this game. Close the game and anything else using its files, then press “Undo, back to the previous version”. If that does not work, export the logs with “Having trouble? Send feedback” in the top bar and send them to us.',
    busyTitle:'The game is running, or another task is still working on it', busyText:'Close the game or wait for the task to finish, then install again. Your game files were not touched.',
    changedTitle:'The Japanese data changed after you reviewed it, so nothing was installed', changedText:'Your game files were not touched. Look for the source again and retry.' },
  ja: { cardTitle:'この版には日本語のシナリオが入っていません', auto:'✦ 日本語データを自動で取得', have:'日本語版を持っている',
    why:{ 'steam-language-pack':'Steam の中国語版です。日本語シナリオは別の言語パックです。', 'chinese-only':'有志の翻訳版で、日本語シナリオが置き換えられています。', NO_JAPANESE_TEXT:'このゲームファイルには日本語テキストがありません。',
      LIVEMAKER_CHINESE_ONLY:'有志の翻訳版で、日本語シナリオが置き換えられています。', PAZ_CHINESE_ONLY:'この版は中国語シナリオだけで、言語を切り替えても日本語は出ません。', PAZ_ENGLISH_ONLY:'この版は英語シナリオだけで、言語を切り替えても日本語は出ません。', PAZ_NO_JAPANESE:'この版のアーカイブには日本語シナリオがありません。', WAD_NO_JAPANESE:'この版は中国語シナリオだけで、言語を切り替えても日本語は出ません。',
      fallback:'この作品の日本語データを探し、ダウンロードと検証のあと、バックアップを取ってから入れ替えます。いつでも元に戻せます。' },
    title:'日本語版へ：日本語データを取得', steps:['探す','選ぶ','ダウンロードと検証','プレビュー','バックアップと配置','結果'],
    finding:'日本語データを探しています…', source:{ local:'この PC の近くのフォルダーとバックアップ', catalog:'MeguLit リソース一覧', agent:'設定した取得ツール', steam:'Steam 言語パック', sites:'リストの入口にある日本語原版', remote:name => `ストレージ：${name}` },
    srcState:{ pending:'検索中', found:n => `${n} 件`, none:'見つかりません', failed:'確認できません' }, steamHint:'Steam の多言語版です。Steam でゲームの言語を日本語に切り替えてください。', steamGo:'Steam で切り替える',
    pick:'取得元を選ぶ', trust:{ high:'信頼できる', unverified:'要検証' }, go:'ダウンロードして配置', back:'戻る', cancel:'キャンセル', close:'閉じる',
    verifyNote:'ダウンロード後に自動で検証します：ハッシュ、安全な展開、展開したシナリオが本当に日本語で同じ版であること。通らなければ配置しません。',
    preview:p => `${p.replace} 個を置き換え、${p.add} 個を追加${p.remove ? `、${p.remove} 個を退避` : ''}します。`, saves:'セーブフォルダーには触れません。', backup:size => `ゲームフォルダーの .megulit-japanese-import に約 ${size} のバックアップを取ります。`, deploy:'バックアップして日本語に切り替え',
    deploying:'バックアップして書き込み中…', done:'日本語に切り替えました。プレイできます', launch:'ゲームを起動', undo:'元の版に戻す', undone:'元に戻しました', from:src => `「${src}」から日本語に切り替え済み`,
    noneTitle:'日本語データが自動では見つかりませんでした', noneText:'次の入口でこの作品の日本語版を探してください。ダウンロードしたら「日本語版を持っている」で選びます。', request:'この作品の日本語データの追加をリクエスト', requested:'送信しました。追加されるとリソース一覧に出ます',
    sitesNote:'これらの入口はローカルリストのもので、MeguLit とは無関係です。', rolledBack:'配置の途中で失敗したため、ゲームファイルを元に戻しました。',
    halfTitle:'配置の途中で失敗し、ファイルをすべて元に戻せませんでした', halfText:'ゲームは一部だけ日本語に置き換わった状態です。元のファイルはゲームフォルダの .megulit-japanese-import にバックアップしてあります。消さずに残し、このゲームはまだ起動しないでください。ゲームやファイルを使っているソフトを閉じてから「元の版に戻す」を押し、それでも戻らないときは画面上部の「困ったときはこちら」からログを書き出して送ってください。',
    busyTitle:'ゲームが起動中か、このゲームで別の処理がまだ終わっていません', busyText:'ゲームを閉じるか処理の完了を待ってから、もう一度配置してください。ゲームファイルは変更していません。',
    changedTitle:'確認後に日本語データが変わったため、安全のため配置していません', changedText:'ゲームファイルは変更していません。もう一度ソースを探してください。' }
};
export const japaneseFetchWords = locale => WORDS[locale] || WORDS.zh;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const human = bytes => { if (!bytes) return '0 B'; const u = ['B','KB','MB','GB','TB'], i = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024))); return (bytes / 1024 ** i).toFixed(i >= 3 ? 2 : i ? 1 : 0) + ' ' + u[i]; };
const sourceName = (t, s, libraries = []) => t.source[s] || t.source.remote(libraries.find(l => l.id === s)?.name || s);

/* 2026-12-14 (owner: when no Japanese script is found, point to the Japanese original): the card says where to get it.
   onOriginal (only when the service is sure: jp_fetch_absence absent true) takes the place of the automatic search with the
   list entries included, the same one-step switch as the game page; onSites opens the 外部网站 / NAS / 网盘 window (combined search). */
const GUIDE = {
  zh:{ guide:'可以换成这部作品的日文原版：一键从清单入口换，或者自己用聚合搜索找，下好后选「我手上有日文原版」导入。', sites:'去清单入口找' },
  en:{ guide:'Switch to this work’s Japanese original instead: in one step from your list entries, or search them yourself with combined search and import it with I have the Japanese original.', sites:'Look in list entries' },
  ja:{ guide:'この作品の日本語原版に切り替えられます。リストの入口からワンステップで入れ替えるか、横断検索で探してダウンロードし、「日本語版を持っている」で取り込んでください。', sites:'リストの入口で探す' }
};
export const japaneseGuideWords = locale => GUIDE[locale] || GUIDE.zh;
/* the card the 换成日文 window shows when this release has no Japanese script */
export function japaneseFetchCard({ locale = 'zh', evidence = [], onAuto, onHave, onOriginal, onSites }) {
  const t = japaneseFetchWords(locale), g = japaneseGuideWords(locale), card = document.createElement('section');
  /* with the guide line the general fallback would say the same twice */
  const why = evidence.map(e => t.why[e]).find(Boolean) || (onOriginal || onSites ? '' : t.why.fallback);
  card.className = 'jf-card'; card.dataset.jpFetchCard = '';
  card.innerHTML = `<div class="jf-card-text"><strong>${esc(t.cardTitle)}</strong>${why ? `<p>${esc(why)}</p>` : ''}${onOriginal || onSites ? `<p data-jf-guide>${esc(g.guide)}</p>` : ''}</div>
    <div class="jf-card-actions"><button type="button" class="rg-cta" data-jf-auto>${esc(onOriginal ? '✦ ' + originalSwitchWords(locale).button : t.auto)}</button>${onSites ? `<button type="button" class="rg-cta jf-quiet" data-jf-sites>${esc(g.sites)}</button>` : ''}${onHave ? `<button type="button" class="rg-cta jf-quiet" data-jf-have>${esc(t.have)}</button>` : ''}</div>`;
  card.querySelector('[data-jf-auto]').onclick = () => (onOriginal || onAuto)?.();
  if (onSites) card.querySelector('[data-jf-sites]').onclick = () => onSites();
  /* no 我手上有日文原版 when importing is not offered for this game (already imported, or a language-switch game) */
  if (onHave) card.querySelector('[data-jf-have]').onclick = () => onHave();
  return card;
}

/* 2026-12-14 一键换成日文原版 (approved by the maintainer): the game page offers this only when the scan is sure this release has no
   Japanese script (jp_fetch_absence absent: true; unsure is not enough). Clicking asks the local list notice first, every time;
   only after the user agrees does the same window as above look, with the list entries added as a source (find: sites). */
const ORIGINAL = {
  zh:{ button:'一键换成日文原版', hint:'从清单入口找这部作品的日文原版，只换上日文剧本和数据，先备份，随时能还原',
    kicker:'本机清单', title:'换成日文原版之前', points:['日文原版从本机清单里的入口下载。这些入口不是 MeguLit 提供的，和 MeguLit 没有任何关系。',
      'MeguLit 不提供、不托管、也不审核这些文件，只是帮你找到、下载并校验。','下载和使用这些文件是你自己的决定，由你自己负责。',
      '替换前会先备份游戏目录里被换掉的文件，存档不会动；替换完会删掉下载的压缩包和解压出来的临时文件，以后还原只用这份备份。'],
    accept:'我已了解，同意并继续', cancel:'取消' },
  en:{ button:'Switch to the Japanese original in one step', hint:'Find this work’s Japanese original in your list entries, swap in only its Japanese script and data after a backup, undo any time',
    kicker:'Local lists', title:'Before switching to the Japanese original', points:['The Japanese original is downloaded from entries in your local lists. MeguLit does not provide them and has nothing to do with them.',
      'MeguLit does not provide, host or review these files; it only finds, downloads and checks them for you.','Downloading and using them is your own decision and your own responsibility.',
      'The game files that get replaced are backed up first and your saves are not touched; afterwards the downloaded archive and its unpacked copy are deleted, and undo uses only the backup.'],
    accept:'I understand, agree and continue', cancel:'Cancel' },
  ja:{ button:'日本語原版に切り替える', hint:'リストの入口でこの作品の日本語原版を探し、バックアップしてから日本語シナリオとデータだけを入れ替えます。いつでも元に戻せます',
    kicker:'ローカルリスト', title:'日本語原版に切り替える前に', points:['日本語原版はローカルリストの入口から取得します。これらは MeguLit が提供するものではなく、MeguLit とは一切関係がありません。',
      'MeguLit はこれらのファイルを提供・ホスト・審査していません。探してダウンロードし、検証するだけです。','ダウンロードと利用はご自身の判断で、ご自身の責任で行ってください。',
      '置き換えるゲームファイルは先にバックアップし、セーブには触れません。終わったらダウンロードした圧縮ファイルと展開した一時ファイルを削除します。元に戻すときはバックアップだけを使います。'],
    accept:'理解しました。同意して続ける', cancel:'キャンセル' }
};
export const originalSwitchWords = locale => ORIGINAL[locale] || ORIGINAL.zh;
/* the local list notice for this flow; true only when the user agreed (which also records the list consent the service checks) */
export function askOriginalConsent({ api, locale = 'zh' }) {
  const r = originalSwitchWords(locale);
  return new Promise(resolve => {
    const box = document.createElement('dialog');
    let agreed = false;
    box.className = 'remote-connections-dialog rg-consent jf-raw-consent'; box.setAttribute('aria-label', r.title);
    box.innerHTML = `<header class="rc-head"><span class="rc-kicker">${esc(r.kicker)}</span><h2>${esc(r.title)}</h2></header>
      <div class="rc-body"><ul class="rg-consent-points">${r.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul><p class="jf-consent-error" role="alert" hidden></p>
      <div class="dialog-actions rc-actions"><button type="button" class="secondary" data-original-cancel>${esc(r.cancel)}</button><button type="button" class="rg-cta" data-original-accept>${esc(r.accept)}</button></div></div>`;
    box.querySelector('[data-original-cancel]').onclick = () => box.close();
    box.querySelector('[data-original-accept]').onclick = async event => {
      const control = event.currentTarget, error = box.querySelector('.jf-consent-error');
      control.disabled = true;
      try { await api('remote_game_library', { operation:'sites_consent', accepted:true }); agreed = true; box.close(); }
      catch (e) { error.hidden = false; error.textContent = String(e?.message || e); control.disabled = false; }
    };
    box.addEventListener('close', () => { box.remove(); resolve(agreed); }, { once:true });
    document.body.append(box); box.showModal();
  });
}
/* the game page button: notice first, then the window with the list entries as a source */
export async function switchToOriginal(options) {
  if (!await askOriginalConsent(options)) return null;
  return openJapaneseFetch({ ...options, sites:true });
}

export async function openJapaneseFetch({ api, locale = 'zh', id, title = '', onLaunch, onChanged, onHave, sites = false }) {
  const t = japaneseFetchWords(locale), w = downloadWords(locale), d = document.createElement('dialog');
  d.className = 'remote-connections-dialog jf-dialog'; d.setAttribute('aria-label', t.title);
  d.innerHTML = `<header class="rc-head"><span class="rc-kicker">${esc(title)}</span><h2>${esc(t.title)}</h2>
    <ol class="jf-steps">${t.steps.map((s, i) => `<li data-jf-step="${i}">${esc(s)}</li>`).join('')}</ol></header>
    <div class="rc-body"><div data-jf-body></div><div class="dialog-actions rc-actions" data-jf-actions></div></div>`;
  document.body.append(d);
  const body = d.querySelector('[data-jf-body]'), actions = d.querySelector('[data-jf-actions]');
  let timer = 0, alive = true, libraries = [], chosen = null, lastFind = null, deploying = false;
  const step = n => { for (const li of d.querySelectorAll('[data-jf-step]')) li.dataset.mark = +li.dataset.jfStep < n ? 'done' : +li.dataset.jfStep === n ? 'now' : ''; d.dataset.step = String(n); };
  const button = (label, cls, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = fn; return b; };
  const setActions = (...list) => actions.replaceChildren(...list.filter(Boolean));
  const closeButton = () => button(t.close, 'secondary', () => d.close());
  const call = (op, extra = {}) => api('jp_fetch_' + op, { id, ...extra });
  d.addEventListener('close', () => { alive = false; clearTimeout(timer); d.remove(); }, { once:true });
  d.showModal();

  /* 1 找: every source has its own line; they fill in as the answer comes back */
  async function findStep() {
    step(0);
    const planned = ['local','catalog','agent',...(sites ? ['sites'] : [])];
    body.innerHTML = `<p class="jf-lead" role="status">${esc(t.finding)}</p><ul class="jf-sources">${planned.map(s => `<li data-jf-source="${s}" data-state="pending"><span>${esc(t.source[s])}</span><small>${esc(t.srcState.pending)}</small></li>`).join('')}</ul>`;
    setActions(button(t.cancel, 'secondary', () => d.close()));
    libraries = await api('remote_game_library', { operation:'list' }).then(r => r?.libraries || []).catch(() => []);
    try { lastFind = await call('find', sites ? { sites:true } : {}); }
    catch (e) { return failed(e); }
    if (!alive) return;
    const list = body.querySelector('.jf-sources');
    list.replaceChildren(...lastFind.sources.map(s => {
      const li = document.createElement('li'); li.dataset.jfSource = s.source;
      li.dataset.state = s.action ? 'found' : s.reasonCode === 'no_match' || s.count === 0 ? 'none' : s.reasonCode ? 'failed' : 'found';
      li.innerHTML = `<span>${esc(sourceName(t, s.source, libraries))}</span><small>${esc(s.action ? t.steamHint : li.dataset.state === 'found' ? t.srcState.found(s.count) : li.dataset.state === 'none' ? t.srcState.none : (s.details?.[locale] || t.srcState.failed))}</small>`;
      if (s.action === 'jp_restore_steam') li.append(button(t.steamGo, 'secondary jf-inline', () => api('jp_restore_steam', { id }).catch(() => {})));
      return li;
    }));
    body.querySelector('.jf-lead').textContent = '';
    if (!lastFind.candidates.length) return nothingFound();
    chooseStep();
  }

  /* 2 选 */
  function chooseStep() {
    step(1);
    const c = lastFind.candidates;
    chosen = lastFind.selectedId || (c.length === 1 ? c[0].candidateId : null);
    const sources = body.querySelector('.jf-sources');
    body.innerHTML = '';
    if (sources) { sources.classList.add('jf-sources-done'); body.append(sources); }
    const box = document.createElement('fieldset'); box.className = 'jf-candidates';
    box.innerHTML = `<legend>${esc(t.pick)}</legend>` + c.map(x => `<label class="jf-candidate"><input type="radio" name="jf-pick" value="${esc(x.candidateId)}" ${x.candidateId === chosen ? 'checked' : ''}>
      <span><strong>${esc(x.name || x.title || sourceName(t, x.source, libraries))}</strong><small>${esc([sourceName(t, x.source, libraries), x.size ? human(x.size) : '', x.release || ''].filter(Boolean).join(' · '))}</small></span>
      <em data-trust="${esc(x.trust)}">${esc(t.trust[x.trust] || x.trust)}</em></label>`).join('');
    const mark = () => { for (const label of box.querySelectorAll('.jf-candidate')) label.toggleAttribute('data-checked', label.querySelector('input').checked); };
    box.onchange = () => { chosen = box.querySelector('input:checked')?.value || null; go.disabled = !chosen; mark(); };
    const note = document.createElement('p'); note.className = 'jf-note'; note.textContent = t.verifyNote;
    body.append(box, note); mark();
    const go = button(t.go, 'rg-cta', async () => { go.disabled = true; try { await call('start', { candidateId:chosen }); trackJapanese(id, title); poll(); } catch (e) { go.disabled = false; failed(e); } });
    go.disabled = !chosen;
    setActions(button(t.cancel, 'secondary', () => d.close()), go);
  }

  /* 3 下载与校验 → 4 预览 → 5 部署 → 6 结果, driven by jp_fetch_status */
  let row = null;
  async function poll() {
    clearTimeout(timer);
    if (!alive) return;
    let s;
    try { s = await call('status'); } catch (e) { return failed(e); }
    if (!alive) return;
    const task = fromJapaneseJob({ ...s, id, title });
    if (['checking','downloading','verifying','extracting','paused'].includes(s.status)) {
      step(2);
      if (!row || !body.contains(row)) { body.replaceChildren(); row = progressRow(task, { locale, on:controls }); body.append(row); const note = document.createElement('p'); note.className = 'jf-note'; note.textContent = t.verifyNote; body.append(note); }
      else updateProgressRow(row, task, { locale, on:controls });
      setActions(closeButton());
      timer = setTimeout(poll, s.status === 'paused' ? 3000 : 700);
    } else if (s.status === 'preview') previewStep(s.preview || {});
    else if (s.status === 'deploying') { deploying = true; step(4); body.innerHTML = `<p class="jf-lead" role="status">${esc(t.deploying)}</p>`; setActions(); timer = setTimeout(poll, 600); }
    else if (s.status === 'done') resultStep(s);
    else if (s.status === 'error') failed(s);
    else if (s.status === 'idle' || s.status === 'cancelled') findStep();
  }
  const controls = { pause:() => call('pause').then(poll), resume:() => call('resume').then(poll), cancel:() => call('cancel').then(() => d.close()), fixes:() => ({ retry:() => call('resume').then(poll) }) };

  function previewStep(p) {
    step(3);
    const count = list => Array.isArray(list) ? list.length : +list || 0;
    const sizes = [...(p.replace || []), ...(p.remove || [])].reduce((sum, f) => sum + (f.size || 0), 0);
    body.innerHTML = `<div class="jf-preview"><p>${esc(t.preview({ replace:count(p.replace), add:count(p.add), remove:count(p.remove) }))}</p><p class="jf-safe">${esc(t.saves)}</p>
      ${sizes ? `<p>${esc(t.backup(human(sizes)))}</p>` : ''}${(p.replace || []).length ? `<ul class="jf-files">${(p.replace || []).slice(0, 8).map(f => `<li>${esc(f.file || f)}</li>`).join('')}${p.replace.length > 8 ? '<li>…</li>' : ''}</ul>` : ''}</div>`;
    const go = button(t.deploy, 'rg-cta', async () => { go.disabled = true; deploying = true; step(4); try { await call('apply', { confirmed:true }); } catch (e) { return failed(e); } poll(); });
    setActions(button(t.cancel, 'secondary', () => call('cancel').finally(() => d.close())), go);
  }
  function resultStep(s) {
    step(5);
    for (const li of d.querySelectorAll('[data-jf-step]')) li.dataset.mark = 'done';
    body.innerHTML = `<div class="jf-result"><span class="jf-check" aria-hidden="true">✓</span><strong>${esc(t.done)}</strong>${s.source ? `<small>${esc(t.from(sourceName(t, s.source, libraries)))}</small>` : ''}</div>`;
    void onChanged?.();
    const undo = button(t.undo, 'secondary', async () => { undo.disabled = true; try { await call('restore'); body.querySelector('strong').textContent = t.undone; void onChanged?.(); setActions(closeButton()); } catch (e) { undo.disabled = false; failed(e); } });
    setActions(undo, button(t.launch, 'rg-cta', () => { d.close(); onLaunch?.(); }));
  }

  /* every source came back empty: the list entries as buttons (their notice first) and a request to add the work */
  async function nothingFound() {
    step(0);
    const block = document.createElement('section'); block.className = 'jf-none';
    block.innerHTML = `<strong>${esc(t.noneTitle)}</strong><p>${esc(t.noneText)}</p><div class="jf-sites" data-jf-sites></div><small class="jf-sites-note">${esc(t.sitesNote)}</small>`;
    body.append(block);
    const sites = await siteButtons({ api, locale });
    block.querySelector('[data-jf-sites]').replaceChildren(...sites);
    const request = button(t.request, 'secondary', async () => {
      request.disabled = true;
      try { await api('feedback_send', { kind:'game', text:`[日文数据收录] ${title} (${id})`, contact:'', lang:locale }); request.textContent = t.requested; }
      catch { request.disabled = false; }
    });
    setActions(closeButton(), onHave && button(t.have, 'secondary', () => { d.close(); onHave(); }), request);
  }
  /* how far a failed deploy got decides what to say: the service rolls back what it wrote, and says IMPORT_ROLLBACK_INCOMPLETE when it could not;
     a source that changed (JP_SOURCE_CHANGED), a running game (GAME_RUNNING, reason busy) or another job (JP_BUSY) stop it before anything is written */
  function failed(reason) {
    const code = reason?.reasonCode || reason, diagnostic = String(reason?.diagnostic || ''), wrote = deploying, w = downloadWords(locale);
    deploying = false;
    const plain = (kind, title, text, fixes) => {
      const box = document.createElement('div'); box.className = 'dl-fail'; box.dataset.reason = kind; box.setAttribute('role', 'alert');
      box.innerHTML = `<strong>${esc(title)}</strong><p>${esc(text)}</p><div class="dl-fail-actions"></div>`;
      box.querySelector('.dl-fail-actions').append(...fixes.map(([label, run]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dl-btn'; b.textContent = label; b.onclick = run; return b; }));
      return box;
    };
    let box;
    const half = wrote && diagnostic === 'IMPORT_ROLLBACK_INCOMPLETE';
    if (half) box = plain('rollback-incomplete', t.halfTitle, t.halfText, [[w.logs, () => { d.close(); openLogExport(); }]]);
    else if (wrote && (code === 'busy' || diagnostic === 'JP_BUSY')) box = plain('busy', t.busyTitle, t.busyText, [[w.fix.retry, () => findStep()]]);
    else if (wrote && (code === 'changed' || diagnostic === 'JP_SOURCE_CHANGED')) box = plain('changed', t.changedTitle, t.changedText, [[w.fix.retry, () => findStep()]]);
    else {
      box = failureBox(code, { locale, details:reason?.details, actions:{ retry:() => findStep(), source:() => findStep() } });
      /* only a failure inside the writing itself (a plain file error, no JP_ / IMPORT_ code) was rolled back; a named check speaks for itself */
      if (wrote && !/^(JP|IMPORT)_/.test(diagnostic)) { const note = document.createElement('p'); note.textContent = t.rolledBack; box.querySelector('strong').after(note); }
    }
    body.append(box);
    /* a half replaced game is not a place for another import: only close and undo (the import keeps a record of what to put back), and the log button in the box */
    const undo = half && button(t.undo, 'secondary', async () => {
      undo.disabled = true;
      const left = await call('restore').catch(e => ({ error:e }));
      if (left?.error || left?.skipped?.length) { undo.disabled = false; box.querySelector('strong').textContent = /GAME_RUNNING|BUSY/.test(left.error?.message) ? t.busyTitle : t.halfTitle; return; }
      box.querySelector('strong').textContent = t.undone; box.querySelector('p').remove(); void onChanged?.(); setActions(closeButton());
    });
    setActions(closeButton(), undo, !half && onHave && button(t.have, 'secondary', () => { d.close(); onHave(); }));
  }


  /* a job already running for this game (the window was closed mid-download) picks up where it is */
  const now = await call('status').catch(() => null);
  if (now && now.status && !['idle','cancelled'].includes(now.status)) poll(); else findStep();
  return d;
}

/* the list entries (services/source-config.cjs, through the sites state), as buttons that open in MeguLit's window */
export async function siteButtons({ api, locale = 'zh' }) {
  const state = await api('remote_game_library', { operation:'sites' }).catch(() => null);
  return (state?.sites || []).map(site => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'jf-site'; b.dataset.site = site.id; b.textContent = site.hosts[0];
    b.onclick = async () => {
      if (!state.accepted) { const { askSiteConsent } = await import('./remote-games.js'); if (!(state.accepted = await askSiteConsent({ api, locale }))) return; }
      await api('remote_game_library', { operation:'site_open', site:site.id }).catch(() => {});
    };
    return b;
  });
}
