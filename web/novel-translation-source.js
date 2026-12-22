// SPDX-License-Identifier: GPL-3.0-or-later
/* 2026-12-08 小说的译文来源：本地书按章、网文按话只用一种来源，不混排。店主：「不要再这种了（机翻和对不上的汉化混在一起）……
   那种确实没有汉化的，就用用户设置的 API」。书架阅读器（web/novel-reader.js）和网文对照阅读（web/novel-web.js）都按这里选。

   本地日文书有汉化时，自动模式默认保留汉化。开启「缺译时整章使用 API」后，和网文一起按以下规则选择：
   多句日文合译时，译文只在最后一句显示，前面的句子也算有对应。
   1. 有能完美对齐的人工汉化 → 汉化（edition）
   2. 否则用户配了翻译 API → API 翻译（api，服务端 services/novel/book-translate.cjs，大模型优先，带书本档案）；只翻正在看的
      和预取的段落，几段合成一次请求，不是一打开就整话逐段请求
   3. 没配 API：有对不齐的汉化就只显示汉化（缺的段落空着，不拿机翻补），并提示去配置 API；连汉化也没有 → none，只显示提示
   英文书和其他语言的书（付费 API 只给日文书自动用）：照旧，有汉化用汉化，否则免费机翻（google）。
   免费机翻（google）和本地模型（model）在日文书上只在用户在阅读设置里亲自选了时用，界面上标「机翻」。

   「能完美对齐」= 每句日文都有确定的对应；汉化版多出来的段落（增删段）不插进正文，不算对不齐。判定由对齐服务给出：
   它在对齐结果里给 perfect（true / false）时以它为准；没给时按现有可用性判断：书架书有中文版就算；网文这一话配上了中文、
   配对来源给了整话、没有「无对应汉化」的日文段落（missing 为 0）才算。 */

export const SOURCES = ['edition', 'api', 'google', 'model'];

/* alignment: { perfect?, available, complete?, stats?: { missing, extra } } */
export function humanAligned(alignment = {}) {
  if (typeof alignment.perfect === 'boolean') return alignment.perfect;
  if (!alignment.available) return false;
  if (alignment.complete === false) return false;
  return !(alignment.stats?.missing > 0);
}

/* choice: 'auto' 或用户选的来源；human: humanAligned(...)；humanAvailable: 有汉化（哪怕对不齐）；api: 配了翻译 API；
   japanese: 书是日文（不是日文的书自动时不送付费 API）。
   返回 { source: 'edition'|'api'|'google'|'model'|'none', notice: ''|'configure' } */
export function chooseSource({ choice = 'auto', human = false, humanAvailable = human, api = false, japanese = true } = {}) {
  if (SOURCES.includes(choice)) return { source: choice, notice: choice === 'api' && !api ? 'configure' : '' };
  if (human) return { source: 'edition', notice: '' };
  if (!japanese) return { source: 'google', notice: '' };
  if (api) return { source: 'api', notice: '' };
  return { source: humanAvailable ? 'edition' : 'none', notice: 'configure' };
}

/* 翻译 API 拒绝了这次请求（novel_translate 回 NOVEL_TRANSLATION_FAILED_KEY / _BALANCE，services/novel/book-translate.cjs）：
   密钥无效、没有模型权限或账户没钱，每一段都会同样失败。返回 'key' | 'balance' | ''：阅读器按没配 API 处理，说清原因、给「去配置」，
   不在每一段下面挂「点一下重试」（2026-12-14 無職転生：DeepSeek 密钥被 401 拒绝，整话每段都是「这段没取到译文」） */
export function apiRefusal(error) {
  const code = /NOVEL_TRANSLATION_FAILED_(KEY|BALANCE)\b/.exec(String(error?.message || error))?.[1];
  return code ? code.toLowerCase() : '';
}

/* 翻译设置（引擎、模型、密钥）保存后设置页在 window 上发这个事件（web/settings.js、web/translation-settings.js）。阅读页停在后台
   （进设置时不卸载，回来接着读），收到后把「没配 / 被拒」清掉，当前这一话重新请求 */
export const TRANSLATION_SETTINGS_SAVED = 'megulit:translation-settings-saved';

/* 阅读器里和来源有关的文字（三语）。trGoogle 盖掉阅读器原来的「谷歌翻译」：免费机翻要标明是机翻 */
export const sourceText = {
  zh: { trGoogle: '机翻（谷歌）', trApi: 'API 翻译', trAuto: '自动', noTranslation: '这本书没有汉化，也还没有配置翻译 API，所以不显示译文。', noChapterTranslation: '这一话暂时没有可用译文，也还没有配置翻译 API。', savedOnly: '正在显示已保存的译文。翻译新段落需要配置翻译 API。',
    gap: '补译', gapChapter: '这一章大部分句子在对照版里找不到对应，没有逐句标出。', clearFix: '留空保存可撤销补译', fix: '校订译文', saveFix: '保存', cancelFix: '取消', fixFailed: '校订保存失败',
    screenOffer: '下载后可以检查漏译，正文仅在本机处理', screenInstall: '下载漏译检查模型（含依赖约 125–152 MiB）', screenCheck: '检查可能漏译的句子',
    screenCancel: '取消下载', screenRemove: '删除漏译检查模型', screenConfirm: '删除模型和它的专用依赖？再次检查时需要重新下载。', screenDependency: '正在下载依赖',
    screenBusy: '正在准备漏译检查…', screenFailed: '漏译检查未完成，可在阅读设置中重试', suspect: '可能漏译', ignore: '忽略这句', screenClose: '关闭',
    autoChapterApi: '自动模式下，缺译时整章使用 API 翻译',
    localPartial: '对照里缺的句子末尾有淡色记号，点它可以补译。配置翻译 API 后，汉化不完整的章节会整章使用 API 翻译。',
    partialEdition: '汉化和原文对不齐的地方空着；配置翻译 API 后，没有完整汉化的书会整本改用你的 API 翻译。', configure: '去配置翻译 API', dismiss: '知道了',
    translationFailed: '翻译 API 这次没有返回译文：', retry: '这段没取到译文 · 点一下重试', prefetch: '预读下一章时顺带翻译', bookMemory: '小说档案',
    refusedKey: '翻译 API 拒绝了请求：API 密钥无效，或没有所选模型的权限，所以这里没有译文。请到翻译设置里检查密钥和模型。',
    refusedBalance: '翻译 API 拒绝了请求：账户余额不足，所以这里没有译文。请充值，或在翻译设置里换一个 API。' },
  en: { trGoogle: 'Machine (Google)', trApi: 'API translation', trAuto: 'Auto', noTranslation: 'This book has no human translation and no translation API is set up, so no translation is shown.', noChapterTranslation: 'No translation is available for this chapter and no translation API is configured.', savedOnly: 'Showing saved translations. Set up a translation API for new paragraphs.',
    gap: 'Add translation', gapChapter: 'Most sentences in this chapter have no match in the other edition, so they are not marked one by one.', clearFix: 'Save an empty field to remove this translation', fix: 'Edit translation', saveFix: 'Save', cancelFix: 'Cancel', fixFailed: 'Could not save translation',
    screenOffer: 'Check for missing translations on this device', screenInstall: 'Download model (~125–152 MiB with dependencies)', screenCheck: 'Check for missing translations',
    screenCancel: 'Cancel download', screenRemove: 'Delete translation check model', screenConfirm: 'Delete the model and its private dependencies? Checking again will require a new download.', screenDependency: 'Downloading dependencies',
    screenBusy: 'Preparing translation check…', screenFailed: 'Could not check translations. Retry in reading settings.', suspect: 'Possible omission', ignore: 'Ignore this sentence', screenClose: 'Close',
    autoChapterApi: 'In Auto, use the API for chapters with missing translations',
    localPartial: 'A faint mark ends each sentence the other edition lacks. Select it to add a translation. With a translation API configured, incomplete chapters use it throughout.',
    partialEdition: 'Paragraphs the human translation does not match stay empty. Once a translation API is set up, books without a complete translation are translated with it.', configure: 'Set up a translation API', dismiss: 'Got it',
    translationFailed: 'The translation API returned nothing this time: ', retry: 'No translation this time · tap to retry', prefetch: 'Translate the next chapter while preloading it', bookMemory: 'Novel profile',
    refusedKey: 'The translation API refused the request: the API key is invalid or has no access to the chosen model, so no translation is shown. Check the key and model in the translation settings.',
    refusedBalance: 'The translation API refused the request: the account is out of balance, so no translation is shown. Top it up, or choose another API in the translation settings.' },
  ja: { trGoogle: '機械翻訳（Google）', trApi: 'API 翻訳', trAuto: '自動', noTranslation: 'この本には翻訳版がなく、翻訳 API も未設定のため訳文を表示しません。', noChapterTranslation: 'この話に利用できる訳文がなく、翻訳 API も未設定です。', savedOnly: '保存済みの訳文を表示しています。新しい段落の翻訳には翻訳 API の設定が必要です。',
    gap: '訳を追加', gapChapter: 'この章の大部分は対訳版に対応する文が見つからないため、一文ずつの印は付けていません。', clearFix: '空欄で保存すると追加した訳を削除します', fix: '訳文を修正', saveFix: '保存', cancelFix: 'キャンセル', fixFailed: '訳文を保存できませんでした',
    screenOffer: '端末内で訳抜けを確認できます', screenInstall: '訳抜けチェック用モデルをダウンロード（依存パッケージ込みで約125～152 MiB）', screenCheck: '訳抜けをチェック',
    screenCancel: 'ダウンロードをキャンセル', screenRemove: '訳抜けチェック用モデルを削除', screenConfirm: 'モデルと専用の依存パッケージを削除しますか？次回のチェックには再ダウンロードが必要です。', screenDependency: '依存パッケージをダウンロード中',
    screenBusy: '訳抜けチェックを準備中…', screenFailed: '訳抜けを確認できませんでした。読書設定から再試行できます', suspect: '訳抜けの可能性', ignore: 'この文を無視', screenClose: '閉じる',
    autoChapterApi: '自動モードで未訳がある章全体を API 翻訳する',
    localPartial: '対訳版にない文の末尾には薄い印があり、押すと訳を追加できます。翻訳 API を設定すると、未訳のある章は章全体が API 翻訳になります。',
    partialEdition: '翻訳版と原文が合わない段落は空欄です。翻訳 API を設定すると、完全な翻訳版のない本はその API で翻訳します。', configure: '翻訳 API を設定する', dismiss: '閉じる',
    translationFailed: '翻訳 API から訳文が返りませんでした：', retry: '訳文を取得できませんでした · タップで再試行', prefetch: '次の章を先読みするときに翻訳もする', bookMemory: '小説のプロフィール',
    refusedKey: '翻訳 API がリクエストを拒否しました。API キーが無効か、選んだモデルの権限がないため、訳文を表示できません。翻訳設定でキーとモデルを確認してください。',
    refusedBalance: '翻訳 API がリクエストを拒否しました。アカウントの残高が足りないため、訳文を表示できません。チャージするか、翻訳設定で別の API を選んでください。' },
};
