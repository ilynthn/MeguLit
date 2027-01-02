// SPDX-License-Identifier: GPL-3.0-or-later
// MeguLit.V3 interface language (中文 / English / 日本語). Translates UI text in place by exact match only,
// so game lines, sentences and dictionary entries are never touched. Original text is kept for switching back.
(function installI18n(){
 'use strict';
 if(window.__megulitI18n)return;
 if(!document.documentElement||!document.body){document.addEventListener('DOMContentLoaded',installI18n,{once:true});return;}
 // English (MeguLit) source -> [中文, 日本語]
 const EN={
  'Learning':['学习中','学習中'],
  'Settings':['设置','設定'],'General':['常规','一般'],'Lookup':['查词','辞書引き'],'Sentence window':['句子窗口','文ウィンドウ'],'Dictionary':['词典','辞書'],'Review':['复习','復習'],'Mini mode':['迷你模式',
   'ミニモード'],
  'Theme':['主题','テーマ'],'Word level colours':['词汇等级颜色','単語レベルの色'],'Username':['用户名','ユーザー名'],'Profile picture':['头像','プロフィール画像'],'Input source':['输入来源','入力ソース'],
   'Discord Rich Presence':['Discord 状态显示','Discord ステータス表示'],'Default VNDB title':['VNDB 默认标题','VNDB のデフォルトタイトル'],'Data':['数据','データ'],'Export':['导出','エクスポート'],
   'Import':['导入','インポート'],
  'Clipboard':['剪贴板','クリップボード'],'Websocket':['WebSocket','WebSocket'],'Websocket address':['WebSocket 地址','WebSocket アドレス'],'Japanese':['日文','日本語'],'Romaji':['罗马字',
   'ローマ字'],
  'All':['全部','すべて'],'VN':['视觉小说','ノベル'],'Game':['游戏','ゲーム'],'LN':['轻小说','ラノベ'],'Book':['书籍','書籍'],'Other':['其他','その他'],'Visual Novel':['视觉小说','ビジュアルノベル'],'Light Novel':['轻小说',
   'ライトノベル'],'Video':['视频','動画'],'Audio':['音频','音声'],'Document':['文档','文書'],
  'Active':['进行中','進行中'],'Completed':['已完成','完了'],'Paused':['已暂停','一時停止'],'Dropped':['已弃坑','中断'],'Planned':['计划中','予定'],'All statuses':['全部状态','すべての状態'],'All media':['全部作品',
   'すべての作品'],
  'Add':['添加','追加'],'Add cover':['添加封面','カバーを追加'],'Change cover':['更换封面','カバーを変更'],'Add with status':['添加并设置状态','状態を指定して追加'],'Add a translation...':['添加翻译…','翻訳を追加…'],
  'Back':['返回','戻る'],'Cancel':['取消','キャンセル'],'Close':['关闭','閉じる'],'Save':['保存','保存'],'Delete':['删除','削除'],'Remove':['移除','削除'],'Edit':['编辑','編集'],'Done':['完成','完了'],
   'Next':['下一个','次へ'],'Start':['开始','開始'],'End':['结束','終了'],'Download':['下载','ダウンロード'],'Never':['从不','なし'],'None':['无','なし'],'New':['新','新規'],'Current':['当前','現在'],
   'Status':['状态','状態'],'Title':['标题','タイトル'],'Name':['名称','名前'],'Names':['人名','人名'],'Tag':['标签','タグ'],'Version':['版本','バージョン'],'Font':['字体','フォント'],'Font family':['字体',
   'フォント'],'Font size':['字号','文字サイズ'],'Length':['长度','長さ'],'Difficulty':['难度','難易度'],'Progress':['进度','進捗'],'Media':['作品','作品'],'Media type':['作品类型','作品の種類'],'Media categories':['作品分类',
   '作品カテゴリ'],'Synopsis':['简介','あらすじ'],'Image':['图片','画像'],'Picture':['图片','画像'],'+ Picture':['+ 图片','+ 画像'],'Created':['创建时间','作成日'],'Home':['主页','ホーム'],'Reader':['阅读器',
   'リーダー'],'Stats':['统计','統計'],'Hotkey':['快捷键','ショートカット'],'Manual':['手动','手動'],'Hover':['悬停','ホバー'],'Click':['点击','クリック'],'Desktop':['桌面','デスクトップ'],'Interactive':['交互',
   'インタラクティブ'],'Plain text':['纯文本','プレーンテキスト'],'Template':['模板','テンプレート'],'Public':['公开','公開'],
  'Delete media':['删除作品','作品を削除'],'Delete name':['删除人名','人名を削除'],'Delete sentence':['删除句子','文を削除'],'Delete word':['删除单词','単語を削除'],'Save name':['保存人名','人名を保存'],'Saved names':['已保存的人名',
   '保存した人名'],'Mine word':['收录单词','単語を登録'],'Open on VNDB':['在 VNDB 打开','VNDB で開く'],'Open on jiten.moe':['在 jiten.moe 打开','jiten.moe で開く'],'Go to settings':['前往设置',
   '設定へ'],'Import a title first':['请先导入一部作品','先に作品を追加してください'],'Enter a title':['输入标题','タイトルを入力'],'Paste from clipboard':['从剪贴板粘贴','クリップボードから貼り付け'],'Choose a profile picture':['选择头像',
   'プロフィール画像を選択'],'Choose file…':['选择文件…','ファイルを選択…'],'Show details':['显示详情','詳細を表示'],'View all':['查看全部','すべて表示'],'Card view':['卡片视图','カード表示'],'Grid view':['网格视图',
   'グリッド表示'],'List view':['列表视图','リスト表示'],'First page':['第一页','最初のページ'],'Last page':['最后一页','最後のページ'],'Next page':['下一页','次のページ'],'Previous page':['上一页','前のページ'],
  'Export database':['导出数据库','データベースをエクスポート'],'Import database':['导入数据库','データベースをインポート'],'Import words':['导入单词','単語をインポート'],'Import failed':['导入失败','インポートに失敗しました'],
   'Clear dictionary':['清空词典','辞書を消去'],'Clear statistics':['清空统计','統計を消去'],'Clear stats':['清空统计','統計を消去'],'SQLite database':['SQLite 数据库','SQLite データベース'],
  'Enable history':['启用历史记录','履歴を有効化'],'Enable mini mode':['启用迷你模式','ミニモードを有効化'],'Enter threshold (height)':['进入阈值（高度）','切替の閾値（高さ）'],'Exit threshold (height)':['退出阈值（高度）',
   '解除の閾値（高さ）'],'Transparency':['透明度','透明度'],'History span':['历史范围','履歴の範囲'],
  'Highlight words on hover':['悬停时高亮单词','ホバーで単語を強調'],'Hold to look up':['按住查词','長押しで辞書引き'],'Look up selected':['查询选中内容','選択範囲を辞書引き'],'Lookup trigger':['查词触发方式',
   '辞書引きの操作'],'Cycle key':['切换键','切替キー'],'Limit lookups per hour':['限制每小时查词次数','1時間あたりの辞書引きを制限'],'Max lookups / hour':['每小时最多查词','1時間の最大辞書引き'],'Show related entries in tooltip':['在浮窗显示相关词条',
   'ツールチップに関連項目を表示'],'Underline mined words in tooltip':['在浮窗为已收录单词加下划线','ツールチップで登録済み単語に下線'],'Show Jiten difficulty stats':['显示 Jiten 难度统计','Jiten 難易度統計を表示'],'Exclude from Jiten':['从 Jiten 排除',
   'Jiten から除外'],'Estimate media vocabulary coverage':['估算作品词汇覆盖率','作品の語彙カバー率を推定'],
  'Invert sentence window colours':['反转句子窗口配色','文ウィンドウの色を反転'],'Window colour':['窗口颜色','ウィンドウの色'],'Text colour':['文字颜色','文字の色'],'Toggle translation':['切换翻译','翻訳を切り替え'],
   'Underline words':['单词下划线','単語に下線'],'Underline custom names':['自定义人名下划线','カスタム人名に下線'],'Word status underline width':['单词状态下划线粗细','単語状態の下線の太さ'],'Hide mined words':['隐藏已收录单词',
   '登録済み単語を隠す'],'Show mined words':['显示已收录单词','登録済み単語を表示'],'Waiting for a sentence…':['等待台词…','文を待っています…'],
  'Default sorting in dictionary':['词典默认排序','辞書のデフォルト並び順'],'Number of sentences to display under a word':['单词下显示的例句数','単語の下に表示する例文数'],'Track commonly looked-up words not in dictionary':['记录常查但未收录的单词',
   '辞書にない頻出の辞書引きを記録'],'Minimum lookups to appear':['至少查询几次才显示','表示に必要な最小回数'],'Frequently looked up':['常查单词','よく調べる単語'],'Word image options':['单词图片选项','単語画像の設定'],
   'Only words with an image':['仅含图片的单词','画像のある単語のみ'],'Show in Sentences tab':['在句子页显示','文タブに表示'],'Search words, definitions, or sentences':['搜索单词、释义或句子','単語・意味・文を検索'],
   'Date mined':['收录日期','登録日'],'Times looked up':['查询次数','辞書引き回数'],
  'Default number of sentences to review':['默认复习句数','復習する文のデフォルト数'],'Default number of words to review':['默认复习单词数','復習する単語のデフォルト数'],'Default word review mode':['默认单词复习方式',
   '単語復習のデフォルト方式'],'Only review sentences with translations':['只复习有翻译的句子','翻訳のある文だけ復習'],'Only translated sentences':['仅已翻译的句子','翻訳済みの文のみ'],'Override default review settings':['覆盖默认复习设置',
   'デフォルトの復習設定を上書き'],'Review full sentences':['复习完整句子','文全体を復習'],'Review words in dictionary':['复习词典中的单词','辞書の単語を復習'],'Word levels to include in reviews':['复习包含的单词等级',
   '復習に含める単語レベル'],'Treat "New" words as unknown':['把「新」单词视为未知','「新規」単語を未知として扱う'],'Type of sentence review text':['句子复习文本类型','文復習のテキスト形式'],'Flashcard':['闪卡','フラッシュカード'],
   'Start Review':['开始复习','復習を開始'],'Custom Review':['自定义复习','カスタム復習'],'Review complete':['复习完成','復習完了'],'Back to Reviews':['返回复习','復習に戻る'],'Sentence Review':['句子复习',
   '文の復習'],'Word Review':['单词复习','単語の復習'],'Reviewing sentences':['正在复习句子','文を復習中'],'Reviewing words':['正在复习单词','単語を復習中'],'Reviews':['复习','復習'],'Number of words to show':['显示单词数',
   '表示する単語数'],
  'Known':['已掌握','既知'],'Learned':['已学会','習得済み'],'Familiar':['熟悉','なじみ'],'Recognized':['认识','認識'],'Unknown':['未知','未知'],'Known words':['已掌握单词','既知語'],'Unknown words':['未知单词',
   '未知語'],'All but known':['除已掌握外','既知以外すべて'],'Common':['常用','頻出'],'Uncommon':['少见','まれ'],'Rare':['罕见','希少'],'Easy':['简单','やさしい'],'Medium':['中等','ふつう'],'Hard':['困难',
   '難しい'],'Expert':['专家','上級'],'Insane':['地狱','激ムズ'],'Beginner':['入门','入門'],'Normal':['普通','普通'],'Short':['短','短い'],'Long':['长','長い'],'Very short':['很短','とても短い'],
   'Very long':['很长','とても長い'],
  'Your Stats':['我的统计','あなたの統計'],'Your name':['你的名字','あなたの名前'],'Your profile':['你的资料','プロフィール'],'Activity':['活动','アクティビティ'],'Reading pace':['阅读节奏','読書ペース'],'Reading speed':['阅读速度',
   '読書速度'],'Review Activity':['复习活动','復習アクティビティ'],'Review Breakdown':['复习明细','復習の内訳'],'Review stats for all media':['全部作品的复习统计','全作品の復習統計'],'Sentences Reviewed':['已复习句子',
   '復習した文'],'Words Reviewed':['已复习单词','復習した単語'],'Time on Sentences':['句子用时','文にかけた時間'],'Time on Words':['单词用时','単語にかけた時間'],'Total words':['总字数','総単語数'],'Unique words':['不同单词数',
   '異なり語数'],'Words mined':['已收录单词','登録した単語'],'Mined this session':['本次收录','今回登録'],'Vocab coverage':['词汇覆盖率','語彙カバー率'],'Vocabulary growth':['词汇增长','語彙の伸び'],'Current Streak':['当前连续天数',
   '現在の連続日数'],'Longest Streak':['最长连续天数','最長連続日数'],'Monthly totals':['月度合计','月ごとの合計'],'Average':['平均','平均'],'Avg length':['平均长度','平均の長さ'],'Avg sentence length':['平均句长',
   '平均文長'],'Minutes':['分钟','分'],'Today':['今天','今日'],'This Year':['今年','今年'],'All Time':['全部时间','全期間'],'All time':['全部时间','全期間'],'Last 7 Days':['最近 7 天','過去7日'],
   'Last 30 Days':['最近 30 天','過去30日'],'Last 30 days':['最近 30 天','過去30日'],'Last Reviewed':['上次复习','最終復習'],'No data in this period':['此期间没有数据','この期間のデータはありません'],'By media':['按作品',
   '作品別'],'Bar chart':['柱状图','棒グラフ'],'Dictionary status':['词典状态','辞書の状態'],'Dictionary status split':['词典状态分布','辞書の状態の内訳'],'Words':['单词','単語'],'Sentences':['句子',
   '文'],
  'No media':['没有作品','作品なし'],'No media added yet.':['还没有添加作品。','まだ作品がありません。'],'No results match your search.':['没有符合搜索的结果。','検索に一致する結果はありません。'],'No sentences found.':['没有找到句子。',
   '文が見つかりません。'],'No words found.':['没有找到单词。','単語が見つかりません。'],'No names found.':['没有找到人名。','人名が見つかりません。'],'No reading sessions yet.':['还没有阅读记录。','まだ読書記録がありません。'],
   'No dictionary entry found.':['没有找到词典条目。','辞書項目が見つかりません。'],'No words available to review.':['没有可复习的单词。','復習できる単語はありません。'],'No sentences available to review.':['没有可复习的句子。',
   '復習できる文はありません。'],'No words available to review right now.':['现在没有可复习的单词。','今は復習できる単語がありません。'],'No sentences available to review right now.':['现在没有可复习的句子。','今は復習できる文がありません。'],
   'No synopsis yet - click to write one':['还没有简介，点击填写','あらすじはまだありません（クリックで入力）'],'There are no media entries that match this query.':['没有符合条件的作品。','条件に合う作品はありません。'],
   'No words mined in this session yet.':['本次还没有收录单词。','今回はまだ単語を登録していません。'],'Loading settings…':['正在加载设置…','設定を読み込み中…'],'Loading…':['加载中…','読み込み中…'],'Loading sentences...':['正在加载句子…',
   '文を読み込み中…'],'Loading sessions...':['正在加载记录…','記録を読み込み中…'],'Reading...':['读取中…','読み込み中…'],
  'Title and cover are fetched from VNDB automatically.':['标题和封面会自动从 VNDB 获取。','タイトルとカバーは VNDB から自動取得されます。'],'VNDB ID or title':['VNDB ID 或标题','VNDB ID またはタイトル'],
   'VNDB rating':['VNDB 评分','VNDB 評価'],'Default Title':['默认标题','デフォルトタイトル'],'Tag / card color':['标签 / 卡片颜色','タグ / カードの色'],'Executable':['可执行文件','実行ファイル'],'Made by':['作者',
   '作者'],'On the home page':['在主页','ホーム画面で'],'How is it read?':['怎么读？','どう読む？'],'Usually written using kana alone':['通常只用假名书写',
   '通常かなのみで表記'],'Rare or unlisted in visual novels':['在视觉小说中罕见或未收录','ノベルでは珍しい・未収録'],'Browsing the dictionary':['浏览词典','辞書を閲覧中'],'Viewing media page':['查看作品页','作品ページを閲覧中'],
   'Viewing statistics':['查看统计','統計を閲覧中'],'Editing Settings':['编辑设置','設定を編集中'],
  'active':['进行中','進行中'],'completed':['已完成','完了'],'paused':['已暂停','一時停止'],'dropped':['已弃坑','中断'],'planned':['计划中','予定'],
  'read':['已读','既読'],'sessions':['次阅读','回'],'difficulty':['难度','難易度'],'rating':['评分','評価'],'words':['词','語'],'sentences':['句','文'],'Gathering…':['统计中…','集計中…'],
  'last reading session':['最近一次阅读','前回の読書'],'Log':['阅读记录','読書記録'],'文字 read':['字','文字'],
  'unique words':['不同单词','異なり語'],'words mined':['已收录单词','登録単語'],'total length':['总长度','総文字数'],'avg length':['平均长度','平均の長さ'],'avg vocab coverage':['平均词汇覆盖率','平均語彙カバー率'],
   'last session':['上次阅读','前回'],'on record':['有记录','記録あり']
 };
 // MeguLit Chinese source -> [English, 日本語]
 const ZH={
  ...Object.fromEntries(Object.values(window.MeguLitGameProfile?.textLayerLabels||{}).map(([zh,en,ja])=>[zh,[en,ja]])),
  '校准':['Calibration','調整'],'字体、字号与显示':['Fonts, size and display','フォント・サイズ・表示'],
  '文字颜色与已读未读':['Text colours, read and unread','文字色・既読と未読'],'行距、间距与留白':['Line spacing, gaps and insets','行間・字間・余白'],
  '文本位置与实时跟随':['Text position and live tracking','文字位置とリアルタイム追従'],'先开游戏后开 MeguLit，或 MeguLit 重开后，用这里或 Alt+M 重新连接':['Opened the game before MeguLit, or restarted MeguLit: reconnect here or with Alt+M','ゲームを先に起動したときや MeguLit を開き直したときは、ここか Alt+M で接続し直します'],'绑定游戏窗口':['Bind game window','ゲームウィンドウを割り当て'],'窗口绑定（高级）':['Window binding (advanced)','ウィンドウ連携（詳細）'],
  '未读渐变':['Unread gradient','未読グラデーション'],'已读渐变':['Read gradient','既読グラデーション'],
  '未读渐变上色':['Unread gradient top','未読・上の色'],'未读渐变下色':['Unread gradient bottom','未読・下の色'],
  '已读渐变上色':['Read gradient top','既読・上の色'],'已读渐变下色':['Read gradient bottom','既読・下の色'],
  '原文行距调整':['Original line spacing','原文の行間調整'],
  'Hook 引擎与原文替换内嵌（优先）':['Hook engine and embedded replacement (preferred)','Hook エンジンと原文埋め込み置換（優先）'],
  'OCR 覆盖原文（最后兜底）':['OCR cover (last resort)','OCR カバー（最終手段）'],
  '样式校准等待已结束，继续引擎隐藏；未确认的样式保留原设置':['Style calibration wait ended; engine hiding continues with unconfirmed style unchanged','スタイル調整の待機を終了し、未確認の設定を保持してエンジン非表示を続行'],
  '优先查找可内嵌的引擎文本流，暂不启用 OCR':['Searching for embeddable engine streams before using OCR','埋め込み可能なエンジンストリームを優先検索中、OCR は待機'],
  /* 2026-12-03 the 内嵌 panel's status line (core/hook-control.cjs hookCheckMessage): every line the controller can send, as sent */
  '此游戏版本不匹配，YU-RIS 0.474 隐藏没有启动':['This game version does not match; the YU-RIS 0.474 hide was not started','このゲームのバージョンが一致しないため、YU-RIS 0.474 の非表示は開始していません'],
  '还没有支持内嵌的文本流，先启动通用读取并推进一句':['No stream can be embedded yet. Start the general reader and advance one line','埋め込みできるテキストストリームがまだありません。汎用の読み取りを開始して一文進めてください'],
  '读取已启动，推进一句后检查捕捉结果':['Reading started. Advance one line to check what is captured','読み取りを開始しました。一文進めて取得結果を確認します'],
  '隐藏已开启，约 3 秒后从下一句开始生效':['Hiding is on. It takes effect from the next line in about 3 seconds','非表示をオンにしました。約 3 秒後、次の一文から有効になります'],
  '先检查游戏原文，请推进一句；识别到原文后自动启动隐藏':['Checking the game’s original text first. Advance one line; hiding starts once the text is found','先にゲームの原文を確認します。一文進めてください。原文を確認でき次第、非表示を開始します'],
  '原文检查超过 2 秒，已恢复隐藏':['The original-text check took over 2 seconds; hiding is back on','原文の確認が 2 秒を超えたため、非表示に戻しました'],
  '还没有台词，请在游戏里推进一句':['No dialogue yet. Advance one line in the game','まだ台詞がありません。ゲームを一文進めてください'],
  '这个游戏会记住画过的字，这一次原文不隐藏；重新启动游戏后从第一句开始隐藏':['This game keeps the characters it has drawn, so its text stays visible this time. Restart the game and it is hidden from the first line','このゲームは一度描いた文字を使い回すため、今回は原文を隠しません。ゲームを再起動すると最初の一文から隠します'],
  '这部游戏的原文藏不住，照常显示；可以点主界面顶栏的「遇到问题？点这里反馈」告诉我们':['This game\'s own text cannot be hidden, so it stays visible. Tell us with “Having trouble? Send feedback” at the top of the main window','このゲームの原文は隠せないため、そのまま表示されます。メイン画面上部の「困ったときはこちら」からお知らせください'],
  '台词读到了，但认不出游戏把字写在哪；原文照常显示，注音和译文先放在画面另一头。可以点主界面顶栏的「遇到问题？点这里反馈」告诉我们':['Your lines are coming in, but MeguLit cannot tell where this game writes them. The original stays visible, and the readings and translation stand at the other edge for now. Tell us with “Having trouble? Send feedback” at the top of the main window','台詞は読めていますが、ゲームがどこに文字を書いているか分かりません。原文はそのまま、ふりがなと訳文はひとまず画面の反対側に出します。メイン画面上部の「困ったときはこちら」からお知らせください'],
  '还没读到这部游戏的台词。按 Alt+T 打开设置，在「文字来源」里点「重试读内存」；还是没有的话，点主界面顶栏的「遇到问题？点这里反馈」告诉我们':['No line of this game has been read yet. Press Alt+T and choose “Retry memory reading” under “Text source”. If that does not help, tell us with “Having trouble? Send feedback” at the top of the main window','このゲームの台詞がまだ読めていません。Alt+T で設定を開き、「テキストの取得元」の「メモリ読み取りを再試行」を押してみてください。それでもだめなら、メイン画面上部の「困ったときはこちら」からお知らせください'],
  '台词捕捉成功，由 MeguLit 原位绘制':['Dialogue captured; MeguLit draws it in place','台詞を取得しました。MeguLit が元の位置に描画します'],
  '台词捕捉成功，由 MeguLit 接管绘制':['Dialogue captured; MeguLit takes over the drawing','台詞を取得しました。MeguLit が描画を引き受けます'],
  '已抓到台词，正在检查游戏中的原文':['Dialogue captured. Checking the original text in the game','台詞を取得しました。ゲーム内の原文を確認しています'],
  '台词已捕捉，正在检查游戏原文是否消失':['Dialogue captured. Checking that the game’s original text is gone','台詞を取得しました。ゲームの原文が消えたか確認しています'],
  '台词捕捉成功，正在检查游戏画面':['Dialogue captured. Checking the game picture','台詞を取得しました。ゲーム画面を確認しています'],
  '当前句的游戏原文已由引擎绘制层隐藏':['The game’s text of this line is hidden by the engine drawing layer','この台詞のゲーム原文は、エンジンの描画レイヤーで非表示になっています'],
  '画面未确认：画面读取失败':['Not confirmed on screen: the picture could not be read','画面未確認：画面を読み取れませんでした'],
  '台词太短，等待下一句较长台词完成画面检查':['This line is too short. The screen check waits for a longer one','台詞が短すぎます。次の長めの台詞で画面確認を行います'],
  '原文已显示，正在测量并同步样式':['The original text is shown. Measuring it and syncing the style','原文を表示しました。計測してスタイルを同期しています'],
  '原文位置已确认，正在启动隐藏；等约 3 秒后推进下一句':['The original text’s place is confirmed. Starting to hide; wait about 3 seconds, then advance','原文の位置を確認しました。非表示を開始しています。約 3 秒待ってから次へ進めてください'],
  '没在扫描区找到原文，尚未自动启动隐藏；检查下方扫描范围或推进下一句':['The original text was not found in the scan area, so hiding has not started. Check the scan area below or advance one line','検出範囲に原文が見つからず、非表示はまだ開始していません。下の検出範囲を確認するか、一文進めてください'],
  '捕捉成功，游戏原文可见（当前仅读取）':['Captured. The game’s original text is visible (reading only)','取得しました。ゲームの原文は表示されています（読み取りのみ）'],
  '捕捉成功，画面未匹配到本句原文':['Captured, but this line’s original text was not matched on screen','取得しましたが、画面上でこの台詞の原文を照合できませんでした'],
  /* the rest of the 内嵌 panel that had Chinese only (hook-panel.js) */
  '推进一句查看此流的内容':['Advance one line to see what this stream carries','一文進めると、このストリームの内容が表示されます'],
  'Hook 引擎启动与效果检查':['Hook engine start and result check','フックエンジンの起動と結果の確認'],
  '选择 Hook 后会检查本地组件；尚未选择对话流时不会清空文字':['Choosing Hook checks the local components. No text is cleared until a dialogue stream is chosen','Hook を選ぶとローカルのコンポーネントを確認します。会話ストリームを選ぶまで文字は消しません'],
  '选择前请核对内容是完整对话。仅读取的流可以显示台词，不能清空游戏原文；可清空的流仅在覆盖模式启用替换。Alt+H 隐藏覆盖会关闭替换，台词读取继续。':['Before choosing, check that the content is whole dialogue. A read-only stream can show lines but cannot clear the game’s original text; a clearable stream replaces only in cover mode. Hiding the cover with Alt+H turns replacement off while reading goes on.','選ぶ前に、内容が完全な会話であることを確認してください。読み取り専用のストリームは台詞を表示できますが、ゲームの原文は消せません。消去できるストリームは、カバーモードのときだけ置き換えます。Alt+H でカバーを隠すと置き換えは止まり、台詞の読み取りは続きます。'],
  '游戏原文仍然可见':['The game’s original text is still visible','ゲームの原文がまだ表示されています'],
  '扫描区还有日文，可能是原文残留或其他标签，隐藏效果待确认':['Japanese is still in the scan area. It may be leftover original text or another label; the hide is not confirmed yet','検出範囲にまだ日本語があります。原文の残りか別のラベルの可能性があり、非表示は未確認です'],
  '扫描区未识别到原文，但缺少原文基线，暂不判定隐藏成功':['No original text was found in the scan area, but there is no baseline of the original, so the hide is not counted as confirmed','検出範囲に原文は見つかりませんでしたが、原文の基準がないため、非表示の成功とは判定しません'],
  '扫描区未识别到原文，但缺少本句绘制记录，暂不判定隐藏成功':['No original text was found in the scan area, but this line has no drawing record, so the hide is not counted as confirmed','検出範囲に原文は見つかりませんでしたが、この台詞の描画記録がないため、非表示の成功とは判定しません'],
  '已识别脚本字符串流，使用安全读取，保留游戏原文':['A script string stream was recognised. Reading safely and keeping the game’s original text','スクリプト文字列のストリームを認識しました。安全な読み取りを使い、ゲームの原文は残します'],
  '已识别 Naninovel，等待剧情台词流；推进一句后自动内嵌':['Naninovel recognised. Waiting for the story dialogue stream; embedding starts after you advance one line','Naninovel を認識しました。本編の台詞ストリームを待っています。一文進めると自動で埋め込みます'],
  '正在尝试通用隐藏原文：推进几句后自动生效':['Trying the general hide of the original text. It takes effect after a few lines','汎用の原文非表示を試しています。数文進めると自動で有効になります'],
  '已找到可内嵌的引擎钩子，进入剧情第一句后自动隐藏原文':['An embeddable engine hook was found. The original text is hidden from the first story line','埋め込みできるエンジンフックが見つかりました。本編の最初の一文から原文を自動で隠します'],
  '已开启隐藏：等 Hook 找到游戏文本流，推进一句后自动开始隐藏':['Hiding is on. Waiting for the hook to find the game’s text stream; hiding starts after you advance one line','非表示をオンにしました。フックがゲームのテキストストリームを見つけるのを待っています。一文進めると自動で開始します'],
  '上次内嵌成功的设置已恢复，从第一句开始替换':['The settings that embedded last time are restored. Replacement starts from the first line','前回埋め込みに成功した設定を復元しました。最初の一文から置き換えます'],
  '隐藏已关闭，约 3 秒后换下一句恢复原文':['Hiding is off. The original text returns from the next line in about 3 seconds','非表示をオフにしました。約 3 秒後、次の一文から原文に戻ります'],
  '隐藏已恢复，约 3 秒后从下一句开始生效':['Hiding is back on. It takes effect from the next line in about 3 seconds','非表示を再開しました。約 3 秒後、次の一文から有効になります'],
  '准备隐藏，先推进一句检查原文位置':['Getting ready to hide. Advance one line first to check where the original text is','非表示の準備中です。先に一文進めて原文の位置を確認します'],
  '原文已隐藏：游戏的字由 MeguLit 在原位重画':['Original text hidden: MeguLit redraws the game’s text in place','原文を非表示にしました。ゲームの文字は MeguLit が元の位置に描き直します'],
  '这部游戏的文字特效和隐藏原文冲突，已自动改为只显示译文':['This game’s text effects conflict with hiding the original text, so only the translation is shown','このゲームの文字演出は原文の非表示と両立しないため、訳文のみの表示に切り替えました'],
  '当前已发现的文本流未提供内嵌，暂用「Hook 读取 + OCR 遮盖原文」':['The currently discovered streams do not expose embedding; temporarily using Hook capture and OCR cover','検出済みのストリームに埋め込み機能がないため、Hook 読み取りと OCR カバーを暫定使用中'],
  '自动：只读取台词 + OCR 遮盖原文（当前已发现的文本流没有提供内嵌）':['Auto: Hook capture + OCR cover (currently discovered streams do not expose embedding)','自動：Hook 読み取り + OCR カバー（検出済みストリームに埋め込み機能なし）'],
  '此功能由':['This feature was created by','この機能の作者：'],'创作':['',''],'bilibili：':['bilibili:','bilibili：'],
  '翻译':['Translate','翻訳'],'语音角色':['Voice character','音声キャラクター'],'同步位置':['Sync position','位置を同期'],'实时同步原文坐标':['Follow original text coordinates live','原文の座標にリアルタイム追従'],
   '下载推荐声音（男 4 女 4）':['Download recommended voices (4 male, 4 female)',
   'おすすめ音声をダウンロード（男性 4・女性 4）'],'情感／风格':['Emotion / style','感情・スタイル'],'朗读声音':['Reading voice','読み上げ音声'],'文字':['Text','文字'],
  '文字逐字显示':['Typewriter text','文字を一文字ずつ表示'],
  '速度（字/秒）':['Speed (chars/sec)','速度（文字/秒）'],'注音渐入（ms）':['Furigana fade (ms)','ルビのフェード（ms）'],'假名注音随底字渐入的时长；0 为直接出现，关闭逐字显示时整句一起渐入':['How long furigana takes to fade in with its kanji; 0 shows it at once. With the typewriter off the whole line fades in','ふりがなが漢字と一緒にフェードインする時間。0 で即表示。文字送りがオフのときは一文全体がフェードインします'],'显示速度（字/秒）':['Reveal speed (characters/sec)','表示速度（文字/秒）'],
  '点击游戏或按空格可补全当前文字；按住 Ctrl 快速显示，不拦截游戏操作':['Click the game or press Space to reveal the current text; hold Ctrl for instant text. Game input is passed through','ゲームをクリックするかスペースで全文表示、Ctrl長押しで即時表示。ゲームの操作は妨げません'],'点游戏或按空格补全当前句；按住 Ctrl 快速显示':['Click or press Space to finish the line; hold Ctrl for instant text','クリックかスペースで文を最後まで表示、Ctrl 長押しで即時表示'],
   '位置':['Layout','位置'],'内嵌':['Embedding','埋め込み'],'学习':['Study','学習'],'外观':['Appearance','外観'],'影视':['Video','動画'],'关于':['About','情報'],
  '切换界面':['Switch view','表示切替'],'开关菜单':['Toggle menu','メニュー開閉'],'绑定窗口':['Bind window','ウィンドウ割り当て'],'Alt+M 绑定窗口 · Alt+T 开关菜单 · 拖动即时预览':['Alt+M bind window · Alt+T toggle menu · drag to preview','Alt+M ウィンドウ割り当て · Alt+T メニュー開閉 · ドラッグでプレビュー'],'Alt+M 绑定当前游戏窗口，Alt+T 开关菜单':['Alt+M binds the game window in front, Alt+T toggles the menu','Alt+M 前面のゲームウィンドウを割り当て、Alt+T メニュー開閉'],'在台词上拖选文字：查词、加 Anki 或收藏句子':['Drag across a line: look up, add to Anki or save the sentence','台詞をドラッグで選択：辞書・Anki 追加・文を保存'],
   '开关内嵌 / 覆盖':['Toggle inline / overlay','埋め込み・オーバーレイ切替'],'随时一键关闭 / 恢复内嵌（连同全部 MeguLit 覆盖），用来对比游戏原文':['turns inline text (and every MeguLit overlay) off or back on at any time, to compare with the original game text',
   'でいつでも埋め込み（と MeguLit の全オーバーレイ）をオン・オフし、ゲーム本来の文と比べられます'],'随时一键关闭 / 恢复内嵌（连同全部 MeguLit 覆盖），用来对比游戏原文；开着「译文由游戏自己显示」时，游戏里的译文不受 Alt+H 影响，只由这个开关控制':['turns inline text (and every MeguLit overlay) off or back on at any time, to compare with the original game text; while the game draws the translation itself, Alt+H leaves it alone and only this switch turns it off',
   'でいつでも埋め込み（と MeguLit の全オーバーレイ）をオン・オフし、ゲーム本来の文と比べられます。ゲーム側で訳を表示中は Alt+H の影響を受けず、このスイッチだけで切り替えます'],'隐藏覆盖':['Hide overlay','オーバーレイ非表示'],'拖动滑块即时预览':['Drag sliders to preview',
   'スライダーで即時プレビュー'],'取消':['Cancel','キャンセル'],'保存并应用':['Save & apply','保存して適用'],'阅读设置':['Reading settings','読書設定'],
  '启用翻译':['Enable translation','翻訳を有効化'],'背景全透明（绑定游戏后固定开启）':['Fully transparent background (always on when bound to a game)','背景を完全透過（ゲーム連携中は常にオン）'],'翻译引擎':['Translation engine',
   '翻訳エンジン'],'API 地址':['API URL','API アドレス'],'模型名':['Model','モデル名'],'Azure 区域':['Azure region','Azure リージョン'],'DeepL 接口':['DeepL plan','DeepL プラン'],'结合前文翻译':['Use previous lines as context',
   '前の文を文脈として使う'],'参考前几句':['Context lines','参照する前文の数'],'上下文已加长到 40 句，可在这里调':['Context is now 40 lines; adjust it here','文脈を 40 文に増やしました。ここで調整できます'],'免费':['Free','無料'],'翻译 API':['Translation APIs','翻訳 API'],'大模型':['LLMs','大規模言語モデル'],'本地 / 离线':['Local / offline',
   'ローカル / オフライン'],'Google 免费':['Google (free)','Google（無料）'],'GPT / OpenAI 兼容接口（自定义地址）':['GPT / OpenAI-compatible (own URL)','GPT / OpenAI 互換（任意のURL）'],'ID:密钥':['ID:Secret',
   'ID:シークレット'],
  '普通窗口译文外观（高级）':['Normal-window translation style (advanced)','通常ウィンドウの訳文スタイル（詳細）'],'自定义译文字体与颜色':['Custom translation font & color','訳文のフォントと色'],'颜色跟随 MeguLit 主题':['Follow MeguLit theme color',
   'MeguLit テーマの色に合わせる'],'加粗译文':['Bold translation','訳文を太字'],'字体':['Font','フォント'],'字号（px）':['Size (px)','文字サイズ（px）'],'文字颜色':['Text color','文字色'],'原文设置':['Original text',
   '原文の設定'],'游戏字体':['Game fonts','ゲームフォント'],'菜单与界面':['Menus','メニュー'],'译文设置':['Translation text','訳文の設定'],'注音设置':['Furigana','ふりがなの設定'],'颜色设置':['Colours','色の設定'],'行距与间距':['Line and gap spacing',
   '行間と間隔'],'未读渐变起点（%）':['Unread gradient start (%)','未読グラデーション開始（%）'],'已读渐变起点（%）':['Read gradient start (%)','既読グラデーション開始（%）'],'已读文字颜色':['Read text color','既読テキストの色'],
   '屏幕上未能识别原文，已按可内嵌文本流开启隐藏':['The original text was not recognised on screen; hiding through the embeddable text stream instead','画面上で原文を認識できなかったため、埋め込み可能なテキストストリームで非表示にしました'],
   '将原等待符移到 MeguLit 句末':['Move the original wait marker to the MeguLit text end','元の待機マークを MeguLit の文末に移動'],'这两个开关一般不用开。只有像《素晴らしき日々》那样替换原文后，等待提示符一直在替换过的文字背景下面闪烁、影响阅读时，才推荐打开':['You normally do not need these two switches. Turn them on only when, as in Subahibi, the wait marker keeps blinking under the background of the replaced text after the original is replaced and gets in the way of reading',
   'この 2 つのスイッチは通常オンにする必要はありません。『素晴らしき日々』のように原文を置き換えたあと、待機マークが置き換えた文字の背景の下でずっと点滅して読みにくいときだけオンにしてください'],'隐藏点击等待图标':['Hide the click-wait icon','クリック待ちアイコンを隠す'],'离线模型下载':['Offline model downloads',
   'オフラインモデルのダウンロード'],'HuggingFace（海外）':['HuggingFace (global)','HuggingFace（海外）'],'hf-mirror（国内镜像）':['hf-mirror (China mirror)','hf-mirror（中国ミラー）'],'下载':['Download',
   'ダウンロード'],'删除':['Delete','削除'],'取消':['Cancel','キャンセル'],'GalTransl v4 4B（Galgame 专用，推荐）':['GalTransl v4 4B (for galgames, recommended)','GalTransl v4 4B（ギャルゲー向け・おすすめ）'],
   'Sakura 7B v1.0（轻小说风格）':['Sakura 7B v1.0 (light-novel style)','Sakura 7B v1.0（ラノベ調）'],'Sakura-GalTransl 14B v3.8（质量更高）':['Sakura-GalTransl 14B v3.8 (higher quality)',
   'Sakura-GalTransl 14B v3.8（高品質）'],'Sakura 14B v1.0（质量更高）':['Sakura 14B v1.0 (higher quality)','Sakura 14B v1.0（高品質）'],'Qwen3 8B（通用模型）':['Qwen3 8B (general model)',
   'Qwen3 8B（汎用モデル）'],'AI 大模型接口（填入 API Key 即可）':['AI model APIs (just enter your API key)','AI モデル API（API キーを入力するだけ）'],'本地大模型（离线运行）':['Local models (offline)',
   'ローカルモデル（オフライン）'],'传统机器翻译':['Classic machine translation','従来の機械翻訳'],'豆包（火山方舟）':['Doubao (Volcengine Ark)','Doubao（Volcengine Ark）'],'llama.cpp 本地服务（通用模型）':['llama.cpp local server (general model)',
   'llama.cpp ローカルサーバー（汎用モデル）'],'重新启动 Hook':['Restart hook','フックを再起動'],'使用这条文本流':['Use this text stream','このテキストストリームを使う'],'OCR 遮盖原文':['OCR covers the original text',
   'OCR で原文を覆う'],'自动：YU-RIS 0.474 绘制隐藏原文':['Auto: YU-RIS 0.474 draw-hide of the original text','自動：YU-RIS 0.474 描画で原文を隠す'],'自动：LunaHook 内嵌，在引擎内隐藏原文':['Auto: LunaHook embed, original text hidden inside the engine',
   '自動：LunaHook 埋め込み、エンジン内で原文を隠す'],'自动：只读取台词 + OCR 遮盖原文（此游戏没有可内嵌的文本流）':['Auto: read lines + OCR cover (no embeddable stream in this game)','自動：台詞読み取り＋OCR で原文を覆う（埋め込み可能なストリームなし）'],
   '自动：只读取台词，等待可内嵌的文本流':['Auto: reading lines, waiting for an embeddable stream','自動：台詞を読み取り中、埋め込み可能なストリーム待ち'],'自动：只读取台词（未开启隐藏原文）':['Auto: reading lines only (hiding is off)',
   '自動：台詞の読み取りのみ（原文非表示はオフ）'],'此游戏的文本流不支持内嵌，已自动改用「只读取 + OCR 遮盖原文」':["This game's streams can't be embedded; switched to read + OCR cover",'このゲームのストリームは埋め込み不可のため「読み取り＋OCR で覆う」に切り替えました'],
   '原位置遮盖方式':['Cover for the original spot','元の位置の覆い方'],'游戏真实画面（等待符闪灭时截取）':["Game's real picture (taken while the marker blinks off)",'ゲームの実画面（マークが消えた瞬間を取得）'],'周围色推算融合':['Estimated from surrounding colours',
   '周囲の色から推定してなじませる'],'迁移时自动隐藏原位置；提取不可靠时保留原等待符（单独隐藏仍按下方开关）':['Moving hides the original position; uncertain extraction keeps it there (separate hiding follows the switch below)',
   '移動中は元の位置を隠します。抽出できない場合は元の位置に残します（個別の非表示は下の設定に従います）'],'恢复上一个颜色':['Restore previous color','前の文字色に戻す'],
  '假名大小':['Furigana size','ふりがなの大きさ'],'假名水平偏移':['Furigana X offset','ふりがな横オフセット'],'假名垂直偏移':['Furigana Y offset','ふりがな縦オフセット'],'单行微调':['Per-row tweak','行ごと調整'],'垂直':['Vertical','縦'],'水平':['Horizontal','横'],'假名注音':['Furigana','ふりがな'],'汉字上方自动注音（本地）':['Auto furigana above kanji (local)','漢字の上に自動ふりがな（ローカル）'],'假名大小（相对正文）':['Furigana size (relative)','ふりがなの大きさ（本文比）'],
   '假名水平位置 X（右＋，px）':['Furigana X offset (px)','ふりがな横位置 X（px）'],'假名垂直位置 Y（下＋，px）':['Furigana Y offset (px)','ふりがな縦位置 Y（px）'],'假名描边':['Furigana outline','ふりがなの縁取り'],
   '假名描边颜色':['Furigana outline color','ふりがなの縁取り色'],'假名描边粗细':['Furigana outline width','ふりがなの縁取りの太さ'],
  '原文字体与描边':['Original font & outline','原文フォントと縁取り'],'译文字体与描边':['Translation font & outline','訳文フォントと縁取り'],'原文字体':['Original text font','原文フォント'],'译文字体':['Translation font',
   '訳文フォント'],'注音字体':['Furigana font','ふりがなフォント'],'开启原文描边':['Original outline','原文の縁取り'],'开启译文描边':['Translation outline','訳文の縁取り'],'原文描边颜色':['Outline color',
   '原文の縁取り色'],'原文描边粗细':['Outline width','原文の縁取りの太さ'],'译文描边颜色':['Outline color','訳文の縁取り色'],'译文描边粗细':['Outline width','訳文の縁取りの太さ'],'译文字距（px）':['Letter spacing (px)',
   '訳文の字間（px）'],'原文字距（px）':['Letter spacing (px)','原文の字間（px）'],'原文行距':['Original line height','原文の行間'],'原文字号':['Original text size','原文の文字サイズ'],'译文字号':['Translation size',
   '訳文の文字サイズ'],'原文加粗':['Bold original','原文を太字'],'译文加粗':['Bold translation','訳文を太字'],
  '带「原版」字样的是当前游戏自带或引擎默认的字体；MS Gothic / MS Mincho 是 BGI、YU-RIS 等引擎的默认字体，游戏里用哪套以游戏设置为准':['Fonts marked “original” come with the current game or are its engine’s default. MS Gothic / MS Mincho are the defaults of engines such as BGI and YU-RIS; the game’s own settings decide which one it uses','「原版」と付いたフォントは、このゲームに入っているものかエンジンの標準です。MS Gothic / MS Mincho は BGI や YU-RIS などの標準フォントで、どちらを使うかはゲームの設定によります'],
  '汉化字体按本机原始字形校正 Unicode 映射，缺字使用黑体补齐':['The patch font’s character map is corrected from its own glyphs on this PC; missing characters use SimHei','翻訳パッチのフォントは、この PC の字形をもとに文字の対応を直し、足りない字は SimHei で補います'],
  '绑定游戏后，MeguLit 会自动到游戏根目录查找原版字体和汉化字体并导入；导入的字体会以「字体名（游戏名原版／汉化）」出现在下面的原文、译文字体选项里，上方的指示灯变绿表示已经在用游戏原版字体。找不到时可点「重新查找游戏字体」':['After you bind a game, MeguLit looks in its folder for the original and patch fonts and imports them. They appear in the original and translation font lists below with the game’s name, and a green light above means the game’s original font is in use. If none is found, click Search game fonts again','ゲームを連携すると、フォルダから元のフォントと翻訳パッチのフォントを探して取り込みます。取り込んだフォントは下の原文・訳文フォントの一覧にゲーム名つきで並び、上のランプが緑ならゲーム本来のフォントを使っています。見つからないときは「ゲームのフォントを再検索」を押してください'],
  '只显示译文时，仍需在翻译页开启翻译':['To show only the translation, translation still has to be on in the Translate tab','訳文だけを表示するときも、翻訳タブで翻訳をオンにしてください'],
  '译文位置':['Translation position','訳文の位置'],'原文下面':['Below the original','原文の下'],'原文上面':['Above the original','原文の上'],
  '译文紧随原文':['Translation inline','訳文を続けて表示'],
  '显示内容':['Show','表示内容'],'原文＋注音／译文':['Original + furigana / translation','原文＋ふりがな／訳文'],'仅原文':['Original only','原文のみ'],'仅译文 · 接近汉化版':['Translation only · like a translation patch',
   '訳文のみ・翻訳パッチ風'],'文字阴影':['Text shadow','文字の影'],'细描边 · 适合复杂背景':['Thin outline · busy backgrounds','細い縁取り・複雑な背景向け'],'柔和阴影':['Soft shadow','柔らかい影'],'无阴影':['No shadow',
   '影なし'],'字号跟随游戏窗口缩放':['Scale with window','文字を自動拡縮'],'原文只占一行':['One-line original','原文を1行に収める'],'英文':['English','英語'],'译文放不下时自动缩小':['Shrink translation','訳文を自動縮小'],'译文放不下时自动挪开':['Move translation','訳文を自動移動'],'行距与留白':['Spacing & padding','行間と余白'],'译文行距':['Translation line spacing','訳文の行間'],
   '原文与译文间距':['Gap between original and translation','原文と訳文の間隔'],'译文间距':['Translation gap','訳文との間隔'],'译文换行宽度（0 = 跟随原文）':['Translation wrap width (0 = follow the original)',
   '訳文の折り返し幅（0 = 原文に合わせる）'],'左右留白':['Horizontal padding','左右の余白'],'上下留白':['Vertical padding','上下の余白'],'系统黑体':['SimHei (system)','SimHei（システム）'],'微软雅黑':['Microsoft YaHei',
   'Microsoft YaHei'],'宋体':['SimSun','SimSun'],'楷体':['KaiTi','KaiTi'],'游明朝':['Yu Mincho','游明朝'],'游黑体':['Yu Gothic','游ゴシック'],'跟随原文字体':['Same as original text','原文フォントと同じ'],
   'Meiryo（圆滑清晰假名）':['Meiryo (smooth, clear kana)','メイリオ（なめらかなかな）'],
  '使用游戏字体':['Use game fonts','ゲームのフォントを使う'],'重新查找游戏字体':['Search game fonts again','ゲームのフォントを再検索'],'还没检测游戏字体':['Game fonts not checked yet','ゲームのフォントは未検出'],'绑定游戏窗口后会自动到游戏目录里查找原版字体和汉化字体':['After binding a game window, MeguLit looks for the original and patch fonts in the game folder',
   'ゲームウィンドウを連携すると、ゲームフォルダの元フォントと翻訳パッチのフォントを自動で探します'],'正在游戏目录里查找字体…':['Searching the game folder for fonts…','ゲームフォルダでフォントを検索中…'],'游戏字体查找失败':['Could not search game fonts',
   'ゲームフォントの検索に失敗'],
  '游戏窗口与对话框位置':['Game window & dialog position','ゲームウィンドウと会話欄の位置'],'版式预设':['Layout preset','配置プリセット'],'自定义位置':['Custom position','カスタム位置'],'底部对话框（ADV）':['Bottom dialog (ADV)',
   '下部の会話欄（ADV）'],'全屏文本（NVL）':['Full-screen text (NVL)','全画面テキスト（NVL）'],'画面上方字幕':['Subtitles at top','画面上部の字幕'],'文本框左边距':['Box left','テキスト枠 左'],'文本框上边距':['Box top',
   'テキスト枠 上'],'文字换行宽度':['Text wrapping width','文字の折り返し幅'],'按原文位置排布，文字可自然延伸到游戏窗口外':['ISLAND places each original and its translation in place and makes room on dense pages; no box size is needed',
   'ISLAND は各原文の位置に原文と訳文の組を配置し、密なページでは訳文の空間を確保します。枠の幅・高さの設定は不要です'],'显示区域随实际文字增长，高度自动调整':['The visible area follows rendered text; height adjusts automatically','表示領域は描画された文字に追従し、高さは自動調整されます'],
   '文本框宽度':['Box width','テキスト枠 幅'],'文本框高度':['Box height','テキスト枠 高さ'],'选择正在运行的游戏窗口':['Pick the running game window','起動中のゲームウィンドウを選択'],'刷新窗口':['Refresh windows',
   'ウィンドウを更新'],'绑定此窗口':['Bind this window','このウィンドウと連携'],'解除绑定':['Unbind','連携を解除'],'游戏窗口':['Game window','ゲームウィンドウ'],
  '局部模糊与原文字扫描范围':['Blur & original-text scan area','ぼかしと原文スキャン範囲'],'扫描左边距':['Scan left','スキャン 左'],'扫描上边距':['Scan top','スキャン 上'],'扫描宽度':['Scan width','スキャン 幅'],'扫描高度':['Scan height',
   'スキャン 高さ'],'模糊强度':['Blur strength','ぼかしの強さ'],'遮字扩边 px':['Cover padding px','覆いの余白 px'],'遮字外观':['Cover style','覆いの見た目'],
  '隐藏游戏原文':['Hide the game\'s original text','ゲームの原文を隠す'],'全自动：打开游戏后自动读取，找到文本流就自动隐藏':['Fully automatic: read when the game opens, hide once a text stream is found',
   '全自動：ゲーム起動で読み取り、テキストストリームが見つかれば自動で隠す'],'开或关之后约 3 秒，从下一句开始生效；当前已显示的那句不会立刻变':['Takes effect from the next line, about 3 s after switching; the current line stays as is',
   '切り替えから約3秒後、次の文から反映されます（表示中の文はそのまま）'],'高级：Hook 引擎与文本流':['Advanced: hook engines & text streams','詳細：フックエンジンとテキストストリーム'],'快速切换（跳过「先显示一句确认原文位置」，少等一句）':['Fast switching (skip the one-line position check)',
   '高速切替（原文位置の確認を省略）'],'通用 LunaHook · 只读取':['LunaHook · read only','LunaHook・読み取りのみ'],'自动识别引擎，只抓台词，不隐藏':['Detects the engine, captures lines, does not hide','エンジンを自動判別し文を取得（隠さない）'],
   'YU-RIS 0.474 · 隐藏原文':['YU-RIS 0.474 · hide text','YU-RIS 0.474・原文を隠す'],'官方内嵌 Hook · 隐藏原文':['Embedded hook · hide text','埋め込みフック・原文を隠す'],'需要当前游戏提供可内嵌文本流':['Needs an embeddable text stream',
   '埋め込み可能なテキストストリームが必要'],'重新检查游戏画面':['Re-check the game screen','ゲーム画面を再チェック'],'停止 Hook':['Stop hook','フックを停止'],'跳过基线并启动（效果未确认）':['Start without baseline (unverified)',
   '基準なしで開始（未確認）'],'已发现的文本流':['Text streams found','見つかったテキストストリーム'],'还没有发现文本流，在游戏里推进一句':['No text stream yet — advance one line in the game','テキストストリームはまだありません。ゲームで1文進めてください'],
   '启动读取':['Start reading','読み取り開始'],'启动隐藏并检查':['Hide & check','隠して確認'],'Hook 诊断':['Hook diagnostics','フック診断'],'重新枚举／恢复文本':['Re-scan / restore text','再列挙／テキスト復元'],
   '我已确认游戏原文隐藏':['I confirmed the text is hidden','原文が隠れたことを確認しました'],
  '游戏已连接':['Game connected','ゲーム接続済み'],'等待游戏':['Waiting for game','ゲーム待ち'],'等待游戏连接':['Waiting for game','ゲーム接続待ち'],'Hook 已停止':['Hook stopped','フック停止中'],'原文已隐藏':['Original text hidden',
   '原文を非表示中'],'隐藏已开启':['Hiding on','非表示オン'],'隐藏切换中':['Switching…','切替中…'],'原文仍可见':['Original still visible','原文がまだ見えます'],'原文显示中（只读取）':['Original shown (read only)',
   '原文表示中（読み取りのみ）'],'等待可隐藏的文本流':['Waiting for a hideable stream','隠せるストリームを待機中'],'等待新台词':['Waiting for a new line','新しい文を待機中'],'仅读取':['Read only','読み取りのみ'],'隐藏检查通过':['Hide check passed',
   '非表示チェック合格'],'画面待确认':['Screen not confirmed','画面未確認'],
  '译文模糊（悬停显示）':['Blur translation','訳文をぼかす'],'译文默认模糊，鼠标移上去才显示':['Translation stays blurred until the pointer is over it','マウスを乗せるまで訳文をぼかします'],
   '沉浸模式':['Immersion mode','没入モード'],'无对话时自动隐藏，下一句出现时再显示':['Auto-hide when no dialog, show again on the next line','会話がないときは自動で隠し、次の文で再表示'],'沉浸模式判断方式':['Dialog detection',
   '会話の判定方法'],'游戏等待标记 ▼（推荐，无需校准）':['Game wait marker ▼ (recommended)','ゲームの待機マーク ▼（推奨）'],'Hook 明确空文本信号':['Hook empty-text signal','フックの空テキスト信号'],'画面对话框边缘检测（需校准）':['Dialog edge detection (needs calibration)',
   '会話欄の縁検出（要調整）'],'边缘左侧':['Edge left','縁 左'],'边缘顶部':['Edge top','縁 上'],'边缘宽度':['Edge width','縁 幅'],'边缘高度':['Edge height','縁 高さ'],'记住当前对话框边缘':['Remember current dialog edge',
   '現在の会話欄の縁を記憶'],'保存沉浸模式设置':['Save immersion settings','没入モード設定を保存'],
  '语音与 Anki':['Voice & Anki','音声と Anki'],'▶ 试听':['▶ Preview','▶ 試聴'],'合成中…':['Synthesizing…','合成中…'],'播放中…':['Playing…','再生中…'],'朗读声音（话者 · 风格）':['Voice (speaker · style)',
   '読み上げ音声（話者・スタイル）'],'AivisSpeech 里每个「话者」是一种声音，每个声音有几种说话风格（普通、温柔、开心等），每种风格对应一个 ID；在这里直接选声音和风格即可。':['In AivisSpeech each speaker is a voice, and each voice has a few speaking styles (normal, gentle, happy…), each with its own ID. Just pick the voice and style here.',
   'AivisSpeech では「話者」が声、各声に複数の話し方スタイル（ノーマル・あまあま等）があり、スタイルごとに ID があります。ここで声とスタイルを選ぶだけで OK です。'],'AivisSpeech 地址':['AivisSpeech URL','AivisSpeech アドレス'],'话者样式 ID':['Speaker style ID',
   '話者スタイル ID'],'朗读音量':['Volume','読み上げ音量'],'语速':['Speed','話速'],'使用显卡加速朗读（更快；重启软件后生效）':['GPU-accelerated speech (faster; applies after restart)','GPU で読み上げを高速化（再起動後に反映）'],
   'Anki 牌组':['Anki deck','Anki デッキ'],'刷新声音列表':['Refresh voice list','声の一覧を更新'],
   '读取话者':['Load speakers','話者を読み込む'],
   '朗读当前词':['Read word aloud','単語を読み上げ'],'选择音调':['Choose pitch','アクセントを選択'],
  '上下文解释':['Explain in context','文脈で解説'],'归纳义项':['Summarize senses','語義をまとめる'],'AI 归纳义项':['AI sense summary','AI 語義まとめ'],'本句':['This line','この文'],
  '原版与来源':['Original & credits','オリジナルとクレジット'],'快捷键':['Shortcuts','ショートカット'],'原文隐藏（内嵌页）怎么用':['How original-text hiding works (Embedding tab)','原文非表示の使い方（埋め込みタブ）'],
   '本版本由':['This build was modified by','このビルドの改変者：'],'复制':['Copy','コピー'],'已复制':['Copied','コピーしました'],'B站：':['Bilibili:','Bilibili：'],'文字页说明':['Text tab notes','文字タブの説明'],
   '位置页说明':['Layout tab notes','位置タブの説明'],'内嵌页说明':['Embedding tab notes','埋め込みタブの説明'],
  '已保存，重启仍保留':['Saved (kept after restart)','保存しました（再起動後も保持）'],'正在应用…':['Applying…','適用中…'],'请填写有效的模型名':['Please enter a valid model name','有効なモデル名を入力してください'],'保存响应超时，输入已保留，请重试':['Save response timed out; your input is kept. Please retry',
   '保存の応答がタイムアウトしました。入力は保持されています。再試行してください'],'已应用并保存，重启后无需重新设置':['Applied and saved','適用して保存しました']
 };

 Object.assign(EN,{"Statistics": ["统计", "統計"], "History": ["历史记录", "履歴"], "Start reading": ["启动", "起動"], "Pause reading": ["暂停阅读", "読書を一時停止"], "Resume reading": ["继续阅读",
  "読書を再開"], "Stop reading": ["停止阅读", "読書を終了"], "Launch": ["启动", "起動"], "Translation": ["翻译", "翻訳"], "Translations": ["翻译", "翻訳"], "Search": ["搜索", "検索"], "Search...": ["搜索…",
  "検索…"], "Search media": ["搜索作品", "作品を検索"], "Search dictionary": ["搜索词典", "辞書を検索"], "Sort by": ["排序方式", "並び順"], "Sort": ["排序", "並び替え"], "Ascending": ["升序", "昇順"],
  "Descending": ["降序", "降順"], "Date added": ["添加日期", "追加日"], "Last read": ["上次阅读", "最終読書日"], "Recently read": ["最近阅读", "最近読んだ作品"], "Reading time": ["阅读时间", "読書時間"],
  "Total reading time": ["总阅读时间", "総読書時間"], "Characters": ["字数", "文字数"], "Characters read": ["已读字数", "読了文字数"], "Characters per hour": ["每小时字数", "1時間の文字数"], "Average reading speed": ["平均阅读速度",
  "平均読書速度"], "Reading sessions": ["阅读记录", "読書セッション"], "Session history": ["阅读历史", "読書履歴"], "No sessions yet": ["暂无阅读记录", "読書履歴はありません"], "No results": ["没有结果", "結果なし"],
  "Loading...": ["加载中…", "読み込み中…"], "Loading…": ["加载中…", "読み込み中…"], "Please wait...": ["请稍候…", "お待ちください…"], "Waiting for a sentence...": ["等待台词…", "文を待っています…"],
  "Select all": ["全选", "すべて選択"], "Deselect all": ["取消全选", "選択を解除"], "Reset": ["重置", "リセット"], "Reset to default": ["恢复默认", "初期設定に戻す"], "Apply": ["应用", "適用"], "Enabled": ["已启用",
  "有効"], "Disabled": ["已停用", "無効"], "Enable": ["启用", "有効化"], "Disable": ["停用", "無効化"], "Connection": ["连接", "接続"], "Connected": ["已连接", "接続済み"], "Disconnected": ["未连接",
  "未接続"], "Reconnect": ["重新连接", "再接続"], "Browse": ["浏览", "参照"], "Select file": ["选择文件", "ファイルを選択"], "Open folder": ["打开文件夹", "フォルダーを開く"], "Remove image": ["移除图片",
  "画像を削除"], "Edit media": ["编辑作品", "作品を編集"], "Add media": ["添加作品", "作品を追加"], "Add new media": ["添加新作品", "新しい作品を追加"], "Reading": ["阅读", "読書"], "Finished": ["已读完",
  "読了"], "Hours": ["小时", "時間"], "Days": ["天", "日"], "Date": ["日期", "日付"], "Duration": ["时长", "所要時間"], "Time spent": ["用时", "所要時間"], "Total": ["合计", "合計"], "Today's activity": ["今日活动",
  "今日のアクティビティ"], "No activity": ["暂无活动", "アクティビティなし"], "Show more": ["显示更多", "もっと見る"], "Show less": ["收起", "折りたたむ"], "Confirm": ["确认", "確認"], "Are you sure?": ["确定吗？",
  "よろしいですか？"], "Copy": ["复制", "コピー"], "Copied": ["已复制", "コピーしました"], "Advanced": ["高级", "詳細"], "Appearance": ["外观", "外観"], "Language": ["界面语言", "表示言語"], "Light": ["浅色",
  "ライト"], "Dark": ["深色", "ダーク"], "System": ["跟随系统", "システム"], "Show translation": ["显示翻译", "翻訳を表示"], "Hide translation": ["隐藏翻译", "翻訳を隠す"], "No translation": ["暂无翻译",
  "翻訳なし"], "Notes": ["备注", "メモ"], "Description": ["说明", "説明"], "Search by title": ["按标题搜索", "タイトルで検索"], "Optional": ["可选", "任意"], "Required": ["必填", "必須"], "Edit title": ["编辑标题",
  "タイトルを編集"], "Reading progress": ["阅读进度", "読書の進捗"], "Current session": ["当前阅读", "現在のセッション"], "Last session": ["上次阅读", "前回のセッション"]});
 Object.assign(ZH,{"原文＋注音／英文译文":["Original + furigana / English translation","原文＋ふりがな／英語の訳文"],"仅英文译文":["English translation only","英語の訳文のみ"],"不显示（只看游戏文本框）":["Nothing (read the game's own text box)",
  "表示しない（ゲームのテキスト枠だけ）"],"开启后游戏文本框直接显示译文，位置和字体都由游戏自己处理；Alt+H 只开关 MeguLit 自己的显示，不影响游戏写回的译文":["The game's text box shows the translation itself, with its own position and font; Alt+H only toggles MeguLit's own layers, not the translation written into the game",
  "ゲームのテキスト枠に訳を直接表示します。Alt+H は MeguLit 自身の表示だけを切り替え、ゲームに書き込んだ訳には影響しません"]});
Object.assign(ZH,{"文本不对？重新选取文本流":["Wrong text? Re-pick the text stream","テキストが違う？テキストストリームを選び直す"],"扫描范围自动跟随文字框（推荐；随窗口移动、缩放和全屏自动调整，整页游戏自动扫整个画面）":["Scan area follows the text box (recommended; adjusts with window moves, resizing and full screen; full-page games scan the whole screen)",
 "スキャン範囲をテキスト枠に追従（推奨。ウィンドウ移動・サイズ変更・全画面に自動対応、全画面テキストのゲームは画面全体）"],"零延迟翻译（汉化脚本）":["Zero-latency translation (translation script)","ゼロ遅延翻訳（翻訳スクリプト）"],"当前作品已用汉化脚本：能对上的句子直接用汉化组译文（零延迟），翻译引擎只翻对不上的句子":["This game uses an imported translation script: matched lines take the group's translation at once; the engine only translates the rest",
 "翻訳スクリプトを使用中：一致した文はパッチの訳をそのまま使い、翻訳エンジンは残りだけを訳します"]});
Object.assign(ZH,{"隐藏点击等待图标（绘制 Hook，仅支持已适配的游戏）": ["Hide click-wait icon (render hook; supported games only)", "クリック待ちアイコンを非表示（描画フック・対応ゲームのみ）"], "不再使用补色遮挡或记忆遮挡位置；当前绘制 Hook 尚未安全启用，游戏原等待图标会保留": ["Pixel covers and saved mask positions have been removed. The render hook is not enabled safely yet; the original wait icon remains.",
 "塗りつぶしと位置の記憶は廃止しました。描画フックはまだ安全に有効化できないため、元の待機アイコンは表示されます。"], "正在保存…": ["Saving…", "保存中…"], "保存成功": ["Saved", "保存しました"], "刷新": ["Refresh", "更新"], "检查连接": ["Test connection",
 "接続テスト"], "自动检测": ["Auto detect", "自動検出"], "连接失败": ["Connection failed", "接続失敗"], "未连接": ["Disconnected", "未接続"], "未绑定": ["Not bound", "未連携"], "已绑定": ["Bound",
 "連携済み"], "尚未配置": ["Not configured", "未設定"], "请选择": ["Please select", "選択してください"], "点击刷新选择窗口": ["Refresh to select a window", "更新してウィンドウを選択"], "先绑定游戏并推进一句": ["Bind a game and advance one line",
 "ゲームを連携して1文進めてください"], "选择对话文本流": ["Select a dialogue stream", "会話ストリームを選択"], "使用这条对话流": ["Use this dialogue stream", "このストリームを使用"], "Hook 已停止": ["Hook stopped",
 "フック停止中"], "局部遮字已关闭": ["Local text masking is off", "局所テキストマスクはオフ"], "还没有绑定游戏窗口，先打开游戏再按 Alt+T 绑定": ["No game is bound. Open the game and use Alt+T to bind it.",
 "ゲームが未連携です。ゲームを開き Alt+T で連携してください。"], "已保存": ["Saved", "保存しました"], "检测中…": ["Detecting…", "検出中…"], "未检测到游戏字体": ["No game fonts detected", "ゲームのフォントが見つかりません"], "默认": ["Default",
 "デフォルト"], "恢复默认": ["Reset to default", "初期設定に戻す"], "保存设置": ["Save settings", "設定を保存"]});
 Object.assign(ZH,{"注音字体与描边": ["Furigana font & outline", "ふりがなフォントと縁取り"], "隐藏点击等待图标（取周围色自然融合）": ["Hide wait icon (blend with surrounding colours)", "待機アイコンを隠す（周囲の色になじませる）"],
  "只覆盖当前确认的一个等待符，取邻近像素融合；不会累积历史遮挡位置": ["Covers one confirmed current wait icon using nearby pixels; no saved or accumulated mask positions.", "確認済みの待機アイコン1個のみ、周囲の色で補完します。過去の位置は保存しません。"]});
 // Sentences built from numbers + English words (e.g. "494 sentences read"): [regex, 中文, 日本語] with $1… placeholders.
 Object.assign(ZH,{'语音':['Voice','音声'],'记录':['Log','ログ'],'热键':['Hotkeys','ホットキー'],'朗读语音':['Speech voice','読み上げ音声'],'Anki 制卡':['Anki cards','Anki カード作成'],'保存语音设置':['Save voice settings',
  '音声設定を保存'],'■ 停止':['■ Stop','■ 停止'],'绑定游戏后检测版本':['Detected after binding a game','ゲームをバインドすると判定'],'在游戏里点一下推进一句，MeguLit 就会开始读':['Choose a hook mode below, then advance one line in the game',
  '下のフック方式を選び、ゲームで1行進めてください'],'只检查游戏自己的画面，MeguLit 的译文不算在内':['Checks the game\'s own picture; the overlay is not counted','ゲーム自体の画面を確認します（オーバーレイは対象外）'],'检查范围沿用下方「原文字扫描范围」；画面检查只在本机处理':['The check uses the scan range below; screenshots never leave this PC',
  '確認範囲は下の「原文スキャン範囲」。画面確認はこの PC 内だけで行います'],'对话文本流':['Dialogue text stream','セリフのテキストストリーム'],'原文隐藏':['Hide original text','原文の非表示'],'点击等待图标':['Click-wait icon','クリック待ちアイコン'],
  '状态与诊断':['Status & diagnostics','状態と診断']});
 Object.assign(ZH,{'画面边缘检测区域（按游戏窗口百分比，窗口缩放后自动适配）':['Edge detection area (percent of the game window; follows window resizing)','画面端検出の範囲（ゲームウィンドウに対する％。サイズ変更に自動で追従）'],
  '左边距 %':['Left %','左 %'],'上边距 %':['Top %','上 %'],'宽度 %':['Width %','幅 %'],'高度 %':['Height %','高さ %'],'跟随游戏自己的「点击继续」标记判断有没有对话，不用设置，窗口大小变化也会自动适配':['Uses the game’s own "click to continue" marker to tell when dialogue is on screen. Nothing to set up, and it adapts to window size changes',
  'ゲーム自身の「クリック待ち」マークで会話の有無を判断します。設定は不要で、ウィンドウサイズが変わっても自動で合わせます'],'游戏发出空文本时隐藏，适合文字钩子稳定的游戏':['Hides when the game sends empty text; best for games with a stable text hook',
  'ゲームが空のテキストを送ったときに隠します。テキストフックが安定したゲーム向け'],'检测对话框边缘是否还在。先进入有对话框的画面，再点「记住当前对话框边缘」':['Checks whether the dialogue box edge is still on screen. Open a scene with the dialogue box, then click "Remember current dialogue box edge"',
  '会話ボックスの端が画面にあるかを調べます。会話ボックスが出ている場面で「現在の会話ボックスの端を記憶」を押してください']});
 Object.assign(ZH,{"学习与辞书": ["Learning & dictionaries", "学習と辞書"], "学习者与本地辞书 / Learner & dictionaries": ["Learning & local dictionaries", "学習とローカル辞書"], "释义语言": ["Definitions in",
  "語義の言語"], "中文学习者：中文释义、词性和动词类别": ["Chinese definitions, parts of speech and verb types", "中国語の語義・品詞・動詞分類"], "注音与点读词典": ["Reading and lookup dictionary",
  "ふりがな・検索用辞書"], "SudachiDict Full ＋ JMdict（全流程）": ["SudachiDict Full + JMdict (complete local pipeline)", "SudachiDict Full ＋ JMdict（ローカル処理）"], "UniDic（MeguLit 内置分词）＋ JMdict 读音校正": ["UniDic (built-in) + JMdict reading corrections",
  "UniDic（内蔵解析）＋ JMdict の読み補正"], "一般用默认的 SudachiDict Full：分词、注音和点读都用它。第一次要下载词典，之后全在本机离线运行，不用联网。": ["The default SudachiDict Full is usually right: it splits words, adds furigana and answers lookups. The dictionary downloads once; after that everything runs offline on this PC.",
  "通常は既定の SudachiDict Full で十分です。単語の区切り・ふりがな・辞書引きをこれで行います。辞書は最初に一度ダウンロードし、その後はこの PC だけでオフライン動作します。"], "选择 Full 后不会静默切回旧分词器；缺少组件时会显示安装状态": ["Full mode keeps the selected tokenizer. Missing components appear in the installation status.",
  "Full モードでは選択した解析器を維持します。不足するコンポーネントはインストール状態に表示されます。"], "全自动：读取台词、同步原文样式并内嵌": ["Automatic: capture dialogue, sync original style and embed", "自動：台詞取得・原文スタイル同期・埋め込み"]});
 Object.assign(ZH,{
  '上下文解释与义项归纳（自备 AI 的 API Key）':['AI explanations and sense summaries (your API key)','文脈の解説と語義の要約（ご自身の API キーが必要です）'],
  '上下文解释来源':['AI provider for explanations','文脈の解説に使う AI'],
  'DeepSeek（推荐，性价比很高）':['DeepSeek (recommended for value)','DeepSeek（費用対効果が高く、おすすめ）'],
  'OpenAI / 兼容接口':['OpenAI / compatible API','OpenAI / 互換 API'],
  'Qwen / 通义千问':['Qwen','Qwen'],'Kimi / 月之暗面':['Kimi','Kimi'],'GLM / 智谱':['GLM / Zhipu','GLM / 智譜'],
  '上下文解释要让 AI 读懂整句台词再解释这个词在这里的意思，不用 AI 做不到，所以需要你自己的 AI 服务 API Key。':['The AI reads the full line to explain what a word means in context. You need your own API key for this.','文脈に合う語義を説明するために、AI が台詞全体を読み取ります。ご自身の API キーが必要です。'],
  '如果产生费用，钱是付给 AI 服务商的，MeguLit 本身完全免费，不收任何钱。':['Your AI provider may charge for use. MeguLit is free.','利用料金が発生する場合は AI 提供元へのお支払いになります。MeguLit は無料です。'],
  '免费方案：智谱开放平台（open.bigmodel.cn）注册后有免费的 Flash 模型，在「上下文解释来源」选「GLM / 智谱」，模型填免费的 Flash 型号，再粘贴 Key。':['For the free Flash models, sign up at open.bigmodel.cn, select GLM / Zhipu, enter the Flash model name and paste your key.','無料の Flash モデルを使うには open.bigmodel.cn に登録し、「GLM / 智譜」を選んで、無料の Flash モデル名とキーを入力します。'],
  '推荐 DeepSeek（性价比很高，充几块钱能用很久），获取方法：':['To get a key for DeepSeek, a low-cost option, follow these steps.','低コストで使える DeepSeek のキーを取得する手順です。'],
  '打开 platform.deepseek.com，用手机号注册并登录':['Go to platform.deepseek.com and use your phone number to register and sign in.','platform.deepseek.com にアクセスし、電話番号で登録してログインします。'],
  '在「充值」里充一点钱（几块钱就够用很久）':['Add a small amount to your balance.','「チャージ」から少額を入金します。'],
  '左侧「API Keys」→「创建 API Key」，复制生成的 sk- 开头的那串字':['Open API Keys, create a key and copy the text starting with sk-.','左側の「API Keys」でキーを作成し、sk- で始まる文字列をコピーします。'],
  'Alt+T → 学习 →「上下文解释与义项归纳」，来源选 DeepSeek，把 Key 粘贴进去，点「保存学习模型」':['In Alt+T → Study → AI explanations and sense summaries, choose DeepSeek, paste your key and click Save learning models.','Alt+T → 学習 →「文脈の解説と語義の要約」で DeepSeek を選び、キーを貼り付けて「学習用モデルを保存」を押します。'],
  '点词释义（点读解释来源）是另一个设置，不受这里影响；本地查词、读音和变形分析始终离线可用，API 只在你点击「上下文解释」「归纳义项」时调用。':['The click lookup provider is set separately. Local definitions, readings and inflections work offline. The API runs only when you click Explain in context or Summarize senses.','クリック時の辞書は個別に設定できます。辞書引き・読み・活用解析はオフラインで使えます。「文脈で解説」「語義をまとめる」を押したときだけ API を呼び出します。']
 });
 Object.assign(ZH,{"选区解释与义项归纳（可选大模型）": ["Selection explanation & sense summaries (optional AI)", "選択範囲の解説・語義の要約（任意の AI）"], "使用方式": ["Mode", "使用方法"], "只用本地词典（不需要 Key）": ["Local dictionaries only (no key required)",
  "ローカル辞書のみ（キー不要）"], "跟随台词翻译引擎": ["Use the dialogue translation engine", "台詞翻訳のエンジンに合わせる"], "OpenAI／兼容接口": ["OpenAI / compatible API", "OpenAI／互換 API"], "模型名（按服务商提供的名称填写）": ["Model name provided by your service",
  "サービスが指定するモデル名"], "API Key，由 Windows 加密保存": ["API key, encrypted by Windows", "API キー（Windows で暗号化して保存）"], "接口地址": ["API endpoint", "API エンドポイント"], "保存学习模型": ["Save learning models",
  "学習用モデルを保存"], "本地查词、读音和变形分析始终可离线使用；API 只在主动点击时调用，结果单独标记，不替换辞书原文。": ["Local lookup, readings and inflection analysis work offline. AI runs only when requested and is shown separately from dictionary entries.",
  "単語検索・読み・活用解析はオフラインで利用できます。AI は手動で実行した場合のみ使用し、辞書の原文とは分けて表示します。"]});
 /* 2026-12-15 点读卡: the card's own labels (its body is skipped as dictionary content, see UI_IN_SKIP below) */
 /* 2026-12-18 cover mode (Alt+T 内嵌 → 遮盖; the look names and state lines are cover-frame.js's own) */
 Object.assign(ZH,{'悬浮框':['Floating box','フローティング枠'],'用悬浮框盖住游戏对话框':['Show lines in a floating box over the game\'s dialogue box','ゲームの会話枠にフローティング枠を重ねる'],'圆角':['Corners','角の丸み'],'边缘光':['Edge light','ふちの光'],'模糊':['Blur','ぼかし'],'压暗（%）':['Darken (%)','暗さ（%）'],'底色':['Colour','地の色'],'不透明度（%）':['Opacity (%)','不透明度（%）'],'左右':['Left / right','左右'],'上下':['Up / down','上下'],'宽度':['Width','幅'],'高度':['Height','高さ'],'恢复自动尺寸':['Reset to auto size','自動サイズに戻す'],'拖动十字移动，拖动边角调整大小':['Drag the cross to move, edges or corners to resize','十字をドラッグして移動、辺や角でサイズ変更'],'宽度、高度为 0 时随场景自动':['Width and height 0: sized to each scene','幅・高さが 0 のときはシーンに合わせます']});
 Object.assign(ZH,{'异表记':['Other spellings','異表記'],'其他同形词条':['Same spelling, other entries','同表記の別項目'],'其他词条':['Other entries','ほかの項目'],
  '未找到完整词条；可调整选区或查看上下文解释':['No full entry found. Adjust the selection or explain it in context.','見出し語が見つかりません。選択範囲を調整するか、文脈で解説してください。'],
  '按句子结构分段 · 点一个词展开完整释义':['Split by sentence structure · click a word for its full entry','文の構造で区切り表示 · 語をクリックで詳しい語釈'],
  '修饰':['Modifier','修飾'],'主题':['Topic','主題'],'主语':['Subject','主語'],'宾语':['Object','目的語'],'谓语':['Predicate','述語'],'接续':['Connective','接続'],'感叹':['Exclamation','感動'],
  '列举':['Listing','並列'],'比较':['Comparison','比較'],'范围':['Limit','範囲'],'方向':['Direction','方向'],'终点':['Goal','到達点'],'起点 / 原因':['Origin / cause','起点・原因'],
  '场所 / 手段':['Place / means','場所・手段'],'对象 / 时间':['Target / time','対象・時'],'对象（强调）':['Target (emphasis)','対象（強調）'],'同伴 / 引用':['Partner / quote','相手・引用'],
  '引用 / 主题':['Quote / topic','引用・主題'],'也':['Also','も'],'选区翻译':['Selection translation','選択範囲の翻訳'],'本句译文来源':['Translation of this line','この文の訳'],'未知':['Unknown','不明'],'剧本':['Script','スクリプト'],'补丁':['Patch','パッチ'],'本地模型':['Local model','ローカルモデル'],'缓存':['Cached','キャッシュ'],'补译':['Filled in','補訳'],
  '词组':['Phrase','フレーズ'],'音调由语音引擎估计':['pitch estimated by the voice engine','アクセントは音声エンジンの推定'],'UniDic 无对应音调':['no UniDic pitch','UniDic にアクセントなし'],
  'UniDic 未匹配':['not in UniDic','UniDic に該当なし'],
  '显示 / 隐藏助词与助动词':['Show / hide particles and auxiliaries','助詞・助動詞の表示を切り替え'],'本地查询中…':['Looking up…','辞書を検索中…'],'翻译中…':['Translating…','翻訳中…'],
  '未收录的表记':['Spelling not in the dictionary','辞書にない表記'],'本地辞书没有收录这个写法':['The local dictionary has no entry for this spelling','ローカル辞書にこの表記はありません'],
  '只查到前面部分':['Only the first part was found','前半だけ見つかりました'],'同音词（只是读音相同）':['Homophones (same reading only)','同音語（読みが同じだけ）'],'官方译文':['Official translation','公式訳'],
  '机器翻译':['Machine translation','機械翻訳'],'收藏句子':['Save sentence','文を保存'],'校订原文':['Correct the original','原文を校正'],'AI 上下文解释':['AI explanation in context','AI 文脈解説'],
  'AI 归纳（可对照上方词典原义项）':['AI summary (compare with the dictionary senses above)','AI の要約（上の辞書の語義と比べてください）'],'AI 正在结合台词解释…':['The AI is reading the line…','AI が台詞を読んで解説中…'],
  'AI 正在归纳词典义项…':['The AI is summarizing the senses…','AI が語義をまとめています…'],'AI 正在给出释义…':['The AI is writing a gloss…','AI が語釈を作成中…'],'正在查询 Weblio…':['Looking up Weblio…','Weblio を検索中…'],
  'Weblio 查询失败':['Weblio lookup failed','Weblio の検索に失敗しました'],'选区翻译失败':['Selection translation failed','選択範囲の翻訳に失敗しました']});
 /* 2027-01-01 Alt+T: labels, tips, placeholders and status lines that had no entry and stayed in Chinese */
Object.assign(ZH,{
 '例如 eastasia；全局资源留空':['e.g. eastasia; blank for global','例：eastasia（グローバルは空欄）'],
 'API Pro / 付费接口':['API Pro / paid','API Pro / 有料'],
 '已配置可留空；密钥由 Windows 加密保存':['Blank keeps the saved key','空欄なら保存済みのキーを使用'],
 '本机地址无需密钥，可留空':['Local address: no key needed','ローカルはキー不要'],
 '✓ 已保存密钥（Windows 加密），留空即继续使用':['✓ Key saved; blank keeps it','✓ 保存済み。空欄で継続使用'],
 '尚未保存此服务的密钥，请填写后保存':['No key saved yet; enter and save','キー未保存。入力して保存'],
 'GPT / OpenAI 兼容接口':['GPT / OpenAI-compatible API','GPT / OpenAI 互換 API'],
 'DeepSeek / GPT 参考前文和已有译文；DeepL 参考前文原文；Google / Bing 按当前句翻译':['DeepSeek / GPT use earlier lines and their translations; DeepL uses the earlier original text; Google / Bing translate the current line only','DeepSeek / GPT は前の文とその訳文を、DeepL は前の原文を参考にします。Google / Bing は現在の文だけを翻訳します'],
 '填写 Azure Translator 资源的 Key 和区域；使用微软官方 API':['Enter the key and region of your Azure Translator resource (official Microsoft API)','Azure Translator リソースのキーとリージョンを入力します（Microsoft 公式 API）'],
 '使用 api.deepseek.com；默认 deepseek-flash，可修改模型名':['Uses api.deepseek.com; the default model is deepseek-flash and can be changed','api.deepseek.com を使用します。既定のモデルは deepseek-flash で、変更できます'],
 '填写 DeepL API Key，按账户选择 Free 或付费接口':['Enter your DeepL API key and choose Free or paid to match your account','DeepL の API キーを入力し、契約に合わせて Free か有料を選びます'],
 '台词发送到填写的 API 地址；ChatGPT Plus 不包含 API 额度':['Lines are sent to the API address you enter; ChatGPT Plus does not include API credit','台詞は入力した API アドレスに送信されます。ChatGPT Plus に API の利用枠は含まれません'],
 '；密钥使用当前 Windows 账户加密保存，重启无需重填':['The key is encrypted for your Windows account and kept after a restart','キーは現在の Windows アカウントで暗号化して保存され、再起動後も入力不要です'],
 '；不需要密钥':['No key needed','キーは不要です'],
 '翻译组件未连接，请使用中文启动器重开':['The translation component is not connected. Restart MeguLit','翻訳コンポーネントに接続できません。MeguLit を再起動してください'],
 '颜色格式应为 #rrggbb':['The colour must be in #rrggbb form','色は #rrggbb の形式で入力してください'],
 'Alt+H 一键开关内嵌和全部 MeguLit 覆盖':['Alt+H turns embedding and every MeguLit overlay on or off','Alt+H で埋め込みと MeguLit の表示をまとめて切り替えます'],
 '在「游戏风格」中选自定义后生效':['Applies when the game style is set to Custom','「ゲームスタイル」でカスタムを選ぶと有効になります'],
 '等线':['DengXian','DengXian'],
 '思源黑体（需已安装）':['Noto Sans SC (must be installed)','Noto Sans SC（要インストール）'],
 '跟随主题字体':['Use the theme font','テーマのフォントに合わせる'],
 '微软 Edge 翻译（免费）':['Microsoft Edge Translate (free)','Microsoft Edge 翻訳（無料）'],
 '百度翻译 API':['Baidu Translate API','百度翻訳 API'],
 '填「APP ID:密钥」，在百度翻译开放平台申请，标准版免费额度':['Enter "APP ID:key" from the Baidu Translate open platform; the standard plan has a free quota','「APP ID:キー」を入力します。百度翻訳オープンプラットフォームで取得でき、標準版には無料枠があります'],
 '有道智云 API':['Youdao AI Cloud API','Youdao AI Cloud API'],
 '填「应用ID:应用密钥」，在有道智云控制台创建应用':['Enter "app ID:app secret"; create the app in the Youdao AI Cloud console','「アプリ ID:アプリシークレット」を入力します。Youdao AI Cloud のコンソールでアプリを作成してください'],
 '腾讯云机器翻译 API':['Tencent Cloud Translation API','Tencent Cloud 機械翻訳 API'],
 '填「SecretId:SecretKey」，在腾讯云「API 密钥管理」新建，需开通机器翻译':['Enter "SecretId:SecretKey", created under API key management in Tencent Cloud; machine translation must be enabled','「SecretId:SecretKey」を入力します。Tencent Cloud の API キー管理で作成し、機械翻訳を有効にしてください'],
 '阿里云机器翻译 API':['Alibaba Cloud Translation API','Alibaba Cloud 機械翻訳 API'],
 '填「AccessKey ID:AccessKey Secret」，需开通机器翻译服务':['Enter "AccessKey ID:AccessKey Secret"; the machine translation service must be enabled','「AccessKey ID:AccessKey Secret」を入力します。機械翻訳サービスを有効にしてください'],
 '彩云小译 API':['Caiyun Interpreter API','Caiyun Interpreter API'],
 '填彩云小译开放平台的 Token':['Enter a token from the Caiyun open platform','Caiyun オープンプラットフォームのトークンを入力します'],
 '小牛翻译 API':['NiuTrans API','NiuTrans API'],
 '填小牛翻译开放平台的 API-KEY':['Enter an API key from the NiuTrans open platform','NiuTrans オープンプラットフォームの API キーを入力します'],
 'Google Cloud 翻译 API':['Google Cloud Translation API','Google Cloud Translation API'],
 '填 Google Cloud 控制台里启用了 Cloud Translation 的 API Key':['Enter a Google Cloud API key with Cloud Translation enabled','Cloud Translation を有効にした Google Cloud の API キーを入力します'],
 'Yandex 翻译 API':['Yandex Translate API','Yandex Translate API'],
 '填 Yandex Cloud 服务账号的 API Key':['Enter the API key of a Yandex Cloud service account','Yandex Cloud サービスアカウントの API キーを入力します'],
 '填 Google AI Studio 的 API Key':['Enter a Google AI Studio API key','Google AI Studio の API キーを入力します'],
 '填 Claude Console 的 API Key（使用官方 OpenAI 兼容接口）':['Enter a Claude Console API key (uses the official OpenAI-compatible API)','Claude Console の API キーを入力します（公式の OpenAI 互換 API を使用）'],
 '通义千问（阿里云百炼）':['Qwen (Alibaba Cloud Model Studio)','Qwen（Alibaba Cloud Model Studio）'],
 '填阿里云百炼的 API Key':['Enter an Alibaba Cloud Model Studio API key','Alibaba Cloud Model Studio の API キーを入力します'],
 'Kimi（月之暗面）':['Kimi (Moonshot AI)','Kimi（Moonshot AI）'],
 '填 Moonshot 开放平台的 API Key':['Enter a Moonshot open platform API key','Moonshot オープンプラットフォームの API キーを入力します'],
 '智谱 GLM':['Zhipu GLM','Zhipu GLM'],
 '填智谱开放平台的 API Key':['Enter a Zhipu open platform API key','Zhipu オープンプラットフォームの API キーを入力します'],
 '硅基流动 SiliconFlow':['SiliconFlow','SiliconFlow'],
 '填硅基流动的 API Key，可用多种开源模型':['Enter a SiliconFlow API key; many open models are available','SiliconFlow の API キーを入力します。さまざまなオープンモデルを使えます'],
 '填火山方舟控制台的 API Key；模型名可换成你开通的豆包模型或接入点 ID':['Enter a Volcengine Ark API key; the model name can be any Doubao model or endpoint ID you have enabled','Volcengine Ark の API キーを入力します。モデル名は有効にした Doubao モデルかエンドポイント ID に変更できます'],
 '填 xAI Console 的 API Key':['Enter an xAI Console API key','xAI Console の API キーを入力します'],
 '填 Mistral La Plateforme 的 API Key':['Enter a Mistral La Plateforme API key','Mistral La Plateforme の API キーを入力します'],
 '填 OpenRouter 的 API Key，模型名写 厂商/模型':['Enter an OpenRouter API key; write the model as vendor/model','OpenRouter の API キーを入力します。モデル名は「提供元/モデル」の形で書きます'],
 'Sakura 本地翻译模型':['Sakura local translation model','Sakura ローカル翻訳モデル'],
 '在下方「离线模型下载」下载运行库和一个模型后，MeguLit 会自动在 127.0.0.1:8080 启动本地服务；专为日文轻小说、Galgame 翻译成中文训练':['Download the runtime and one model under Offline model downloads below; MeguLit then starts the local server on 127.0.0.1:8080. Trained to translate Japanese light novels and visual novels into Chinese','下の「オフラインモデルのダウンロード」で実行環境とモデルを 1 つ入れると、MeguLit が 127.0.0.1:8080 でローカルサーバーを起動します。日本語のライトノベルやノベルゲームを中国語に訳すためのモデルです'],
 '下载运行库后，MeguLit 会用已下载的模型自动启动 llama-server；也可以填你自己启动的服务地址。日译中专用模型请选上面的 Sakura':['After the runtime is downloaded, MeguLit starts llama-server with your downloaded model; you can also enter the address of a server you run. For Japanese to Chinese, choose Sakura above','実行環境を入れると、ダウンロード済みのモデルで llama-server を自動で起動します。自分で起動したサーバーのアドレスも使えます。日本語から中国語への翻訳には上の Sakura を選んでください'],
 'Ollama 本地模型':['Ollama local models','Ollama ローカルモデル'],
 '先运行 Ollama 并拉取模型，模型名与 ollama list 一致':['Start Ollama and pull a model first; use the name shown by ollama list','先に Ollama を起動してモデルを取得します。モデル名は ollama list の表示に合わせてください'],
 'LM Studio 本地模型':['LM Studio local models','LM Studio ローカルモデル'],
 '在 LM Studio 里加载模型并开启本地服务，模型名填加载的模型':['Load a model in LM Studio and start its local server; enter the loaded model\'s name','LM Studio でモデルを読み込んでローカルサーバーを起動し、そのモデル名を入力します'],
 'llama.cpp 本地服务（通用模型）':['llama.cpp local server (general models)','llama.cpp ローカルサーバー（汎用モデル）'],
 '自定义本地服务（OpenAI 兼容）':['Custom local (OpenAI-compatible)','ローカルサーバー（OpenAI 互換）'],
 '填你自己启动的 OpenAI 兼容服务地址（以 /v1 结尾）和它加载的模型名':['Enter the address of your OpenAI-compatible server (ending in /v1) and the model it loaded','自分で起動した OpenAI 互換サーバーのアドレス（末尾は /v1）と、読み込んだモデル名を入力します'],
 '画面与排版':['Display & layout','画面とレイアウト'],
 '字体搭配':['Font pairing','フォントの組み合わせ'],
 'MS Mincho（日文明朝）／素晴汉化字体':['MS Mincho / Subahibi patch font','MS Mincho／素晴日々の翻訳パッチ用フォント'],
 'MS Gothic（日文黑体）／素晴汉化字体':['MS Gothic / Subahibi patch font','MS Gothic／素晴日々の翻訳パッチ用フォント'],
 '自定义 · 沿用下方译文设置':['Custom (uses the translation settings below)','カスタム（下の訳文設定を使用）'],
 '原文不换行；一行放不下时整行缩小字号':['Keeps the original on one line; the whole line shrinks when it does not fit','原文を折り返しません。1 行に収まらないときは行全体を縮小します'],
 '相对正文字号的比例':['Relative to the text size','本文の文字サイズに対する比率'],
 '向右为正，单位 px':['Positive moves right, in px','正の値で右へ（px）'],
 '向下为正，单位 px':['Positive moves down, in px','正の値で下へ（px）'],
 '所选行的假名垂直位置':['Vertical furigana position of the selected line','選択した行のふりがなの縦位置'],
 '所选行的假名水平位置':['Horizontal furigana position of the selected line','選択した行のふりがなの横位置'],
 '正文跟随游戏原字位置时不生效':['No effect while the text follows the game\'s own position','本文がゲームの文字位置に追従している間は無効です'],
 '先刷新并选择游戏窗口':['Refresh and choose a game window first','先に更新してゲームウィンドウを選んでください'],
 '自动同步游戏原文样式':['Sync the game\'s text style automatically','ゲームの原文スタイルを自動で同期'],
 '从游戏同步':['Sync from the game','ゲームから同期'],
 '原文替换方式':['How the original is replaced','原文の置き換え方'],
 'Hook 引擎与原文替换内嵌':['Hook engine with embedded replacement','フックエンジンと埋め込み置換'],
 '极速预遮（先沿用原文位置，随后识别校正）':['Cover at once, then correct by recognition','先に隠し、認識後に位置を補正'],
 '融合对话框背景（推荐）':['Blend into the box (recommended)','会話枠の背景になじませる（推奨）'],
 '模糊遮字':['Blur the text','文字をぼかす'],
 '扫描的是游戏原文字位置，与上方新文字位置分开；百分比相对游戏画面':['This is where the game draws its own text, separate from the new text position above; percentages are of the game picture','ゲームが原文を表示する位置です。上の新しい文字の位置とは別で、値はゲーム画面に対する割合です'],
 '只遮挡 OCR 匹配到的原文词块；未识别的字可能漏遮，不会自动铺整块底板':['Only text matched by OCR is covered. Unrecognised characters may stay visible; no full panel is drawn','OCR で一致した原文だけを隠します。認識できない文字は残ることがあり、全面を覆うことはありません'],
 '局部遮字会在绑定游戏并收到原文后启动':['Text covering starts once a game is bound and a line is received','ゲームを連携して原文を受信すると、文字隠しを開始します'],
 '阅读层无法加载遮罩图像，请把此状态发给助手':['The cover image could not be loaded. Include this status in your feedback','カバー画像を読み込めませんでした。この状態を添えて報告してください'],
 '进程：已附加':['Process: attached','プロセス：接続済み'],
 '进程：未附加':['Process: not attached','プロセス：未接続'],
 '文本流：已选中':['Stream: selected','ストリーム：選択済み'],
 '文本流：未选中':['Stream: not selected','ストリーム：未選択'],
 '文本：已接收':['Text: received','テキスト：受信済み'],
 '文本：等待实际文本':['Text: waiting','テキスト：待機中'],
 '替换：用户已确认原文隐藏':['Replacement: hidden, confirmed by you','置換：非表示を確認済み'],
 '替换：已应答，画面待验证':['Replacement: answered, picture not checked','置換：応答あり、画面は未確認'],
 '替换：已请求清空，画面待验证':['Replacement: requested, picture not checked','置換：消去を要求、画面は未確認'],
 '替换：尚未验证':['Replacement: not checked','置換：未確認'],
 '请先推进一句并确认原文确已隐藏，再记录结果':['Advance one line and check that the original is hidden before recording the result','1 文進めて原文が隠れたことを確かめてから記録してください'],
 '已停止':['Stopped','停止しました'],
 '切读模式':['Switch to read mode','読み取りモードに切り替え'],
 'YU-RIS 0.474 · 绘制隐藏':['YU-RIS 0.474 · draw hiding','YU-RIS 0.474 · 描画を非表示'],
 '当前文本流读到的是乱码或不是台词时，换一条文本流':['Pick another stream when the text is garbled or not dialogue','文字化けや台詞以外が読まれるときに、別のストリームを選びます'],
 '推进一句以查看内容':['Advance one line to see its content','1 文進めると内容が表示されます'],
 '画面读取失败':['the picture could not be read','画面を読み取れませんでした'],
 '扫描区未识别到原文，但缺少原文基线，暂不判定隐藏成功':['No original text was found in the scan area, but there is no earlier reference, so hiding is not confirmed','スキャン範囲に原文はありませんが、比較の基準がないため、非表示はまだ確定できません'],
 '扫描区未识别到原文，但缺少本句绘制记录，暂不判定隐藏成功':['No original text was found in the scan area, but this line has no draw record, so hiding is not confirmed','スキャン範囲に原文はありませんが、この文の描画記録がないため、非表示はまだ確定できません'],
 'Hook 未启用':['Hook is off','フックは無効です'],
 'Hook 通信无响应':['The hook is not responding','フックが応答しません'],
 'Hook 连接停止':['The hook connection stopped','フックの接続が停止しました'],
 '游戏进程已退出，等待游戏重新启动后自动绑定':['The game has closed. It is bound again when it restarts','ゲームが終了しました。再起動すると自動で連携します'],
 '已收到真实游戏台词':['Received a line from the game','ゲームの台詞を受信しました'],
 '已收到真实游戏台词；原文隐藏已由用户确认':['Received a line from the game; you confirmed the original is hidden','ゲームの台詞を受信しました。原文の非表示は確認済みです'],
 '已收到真实游戏台词；原文替换状态请见分阶段诊断':['Received a line from the game; see the diagnostics for the replacement state','ゲームの台詞を受信しました。置換の状態は診断で確認できます'],
 '正在连接 LunaHook；等待实际文本流':['Connecting to LunaHook; waiting for a text stream','LunaHook に接続中です。テキストストリームを待っています'],
 '画面文字已匹配原版剧本':['The text on screen matches the original script','画面の文字が原版の台本と一致しました'],
 '已读取画面文字':['Read the text on screen','画面の文字を読み取りました'],
 '收到空文本信号':['Received an empty line','空のテキストを受信しました'],
 '文本流尚未就绪，请重新扫描后选择':['The stream is not ready. Scan again, then choose it','ストリームの準備ができていません。再スキャンしてから選んでください'],
 '模型':['Model','モデル'],
 '安装 / 修复 Full 本地组件':['Install / repair the Full local components','Full ローカルコンポーネントをインストール／修復'],
 '本地辞书尚未就绪，请在设置中查看组件安装状态':['The local dictionary is not ready. Check its installation status in Settings','ローカル辞書の準備ができていません。設定でインストール状態を確認してください'],
 '点读或选中单词后自动朗读':['Read a word aloud when it is clicked or selected','単語をクリック・選択すると自動で読み上げる'],
 '需要时启动语音引擎，重新读取已安装的声音。下载或删除声音后会自动刷新，平时一般不用点':['Starts the speech engine if needed and re-reads the installed voices. Downloads and deletions refresh the list by themselves, so this is rarely needed','必要なら音声エンジンを起動し、インストール済みの声を読み直します。ダウンロードや削除のあとは自動で更新されるので、普段は押す必要はありません'],
 '没读到 AivisSpeech 的话者列表（可能还没启动），暂时可直接填 ID；启动 AivisSpeech 后点「刷新声音列表」即可按名字选择。':['The AivisSpeech voice list could not be read (it may not be running). You can enter an ID for now; start AivisSpeech and click Refresh voice list to choose by name.','AivisSpeech の話者一覧を読み込めませんでした（未起動の可能性があります）。今は ID を直接入力できます。AivisSpeech を起動して「声の一覧を更新」を押すと、名前で選べます。'],
 '正在下载本地翻译服务程序，下载完自动开始翻译':['Downloading the local translation server; translation starts when it is done','ローカル翻訳サーバーをダウンロード中です。完了すると翻訳を始めます'],
 '服务程序已就绪，正在启动本地模型…':['The server is ready; starting the local model…','サーバーの準備ができました。ローカルモデルを起動中…'],
 '本地翻译服务程序下载失败 · 检查网络后翻到下一句会重试':['Could not download the local translation server. Check the network; the next line tries again','ローカル翻訳サーバーをダウンロードできませんでした。ネットワークを確認してください。次の文で再試行します'],
 '本地模型没能启动（可能是显存不够）· 可以换小一点的模型或改用在线翻译':['The local model did not start (perhaps not enough video memory). Try a smaller model or an online engine','ローカルモデルを起動できませんでした（VRAM 不足の可能性があります）。小さいモデルかオンライン翻訳に変更してください'],
 '缺少本地翻译服务程序 · Alt+T 打开设置安装':['The local translation server is missing. Install it from Alt+T','ローカル翻訳サーバーがありません。Alt+T からインストールしてください'],
 '暂时无法翻译，请检查网络':['Cannot translate right now. Check the network','現在翻訳できません。ネットワークを確認してください'],
 'SudachiDict Full 已安装，离线词典可用':['SudachiDict Full is installed; offline dictionaries are ready','SudachiDict Full をインストール済みです。オフライン辞書を使えます'],
 'SudachiDict Full 已安装，分词／注音／点读全部就绪':['SudachiDict Full is installed; word splitting, furigana and lookup are ready','SudachiDict Full をインストール済みです。単語の区切り・ふりがな・辞書引きを使えます'],
 '正在安装 SudachiDict Full 本地组件，首次需要下载较大的词典；完成后分词、注音、查词均离线':['Installing SudachiDict Full. The first download is large; afterwards word splitting, furigana and lookup all work offline','SudachiDict Full をインストール中です。初回は大きな辞書をダウンロードします。完了後はすべてオフラインで使えます'],
 '分词组件无法启动，正在自动修复（重新下载 Sudachi 组件）…':['The word splitter could not start. Repairing it by downloading Sudachi again…','単語解析を起動できません。Sudachi を再ダウンロードして修復しています…'],
 '无法启动本地 Python，请安装 Python 3.13 并重启新版启动器':['Local Python could not start. Install Python 3.13 and restart MeguLit','ローカルの Python を起動できません。Python 3.13 をインストールして MeguLit を再起動してください'],
 '阅读层无法解码遮罩图片，请查看状态诊断':['The cover image could not be decoded. See the diagnostics','カバー画像を読み込めませんでした。診断を確認してください'],
 '检测到游戏剧本目前没有日文原文（可能装了汉化补丁），MeguLit 不会隐藏游戏原字。请用「工具 → 汉化版换回日文」切回日文后再开隐藏':['The game script has no Japanese original (perhaps a Chinese patch is installed), so its text is not hidden. Switch it back to Japanese with the Tools menu, then turn hiding on','ゲームの台本に日本語の原文がありません（中国語化パッチの可能性があります）。そのため文字は隠しません。「ツール」で日本語に戻してから非表示をオンにしてください'],
 '检测到游戏目前显示的不是日文，MeguLit 不会隐藏游戏原字。请在游戏设置或 Steam（游戏属性 → 语言）里切换成日文后继续':['The game is not showing Japanese, so its text is not hidden. Switch it to Japanese in its settings or in Steam (Properties → Language)','ゲームの表示が日本語ではないため、文字は隠しません。ゲームの設定か Steam（プロパティ → 言語）で日本語に切り替えてください'],
 '画面上的文字已消失，已清空阅读器':['The text left the screen; the reader was cleared','画面の文字が消えたため、表示を消しました'],
 '游戏离开对话界面，已清空阅读器':['The game left the dialogue screen; the reader was cleared','ゲームが会話画面を離れたため、表示を消しました']
});
/* Chinese-source labels that carry a value: [pattern, English, 日本語]; a captured part is translated too when it is a known label */
 const ZH_PATTERNS=[[/^句中：(.+)$/,'In this line: $1','文中：$1'],[/^展开其余 (\d+) 个义项$/,'Show $1 more senses','ほか $1 件の語義を表示'],
  [/^被查 ([\d,]+) 次$/,'Looked up $1×','検索 $1 回'],[/^在 MOJi 辞書被查过 ([\d,]+) 次，越多说明越常碰到$/,'Looked up $1 times on MOJi: the more, the more often you will meet it','MOJi 辞書で $1 回検索された語。多いほどよく出会います'],
  [/^音调 (\d+(?: \/ \d+)?)$/,'Pitch $1','アクセント $1'],[/^朗读 (.+)$/,'Read aloud: $1','読み上げ：$1'],
 [/^(\d+) 句$/,'$1 lines','$1 文'],
 [/^第 (\d+) 行(.*)$/,'Line $1$2','$1 行目$2'],
 [/^(.+)；密钥使用当前 Windows 账户加密保存，重启无需重填$/,'$1. The key is encrypted for your Windows account and kept after a restart','$1。キーは現在の Windows アカウントで暗号化して保存され、再起動後も入力不要です'],
 [/^(.+)；不需要密钥$/,'$1. No key needed','$1。キーは不要です'],
 [/^(?:极速预遮|遮罩图像|遮罩预览|遮罩图片)已加载：(\d+) [个块]原文小区域$/,'Cover loaded: $1 text areas','カバーを読み込みました：原文 $1 か所'],
 [/^文本流 (.+)$/,'Stream $1','ストリーム $1'],
 [/^已捕捉 (\d+) 字$/,'$1 characters captured','$1 文字を取得'],
 [/^这部游戏可能有显示问题，可以手动切读模式$/,'This game may have display problems; you can switch to read mode','このゲームは表示に問題が出ることがあります。読み取りモードに切り替えられます'],
 [/^这部游戏可能有显示问题，可以手动切读模式（(.+)）$/,'This game may have display problems; you can switch to read mode ($1)','このゲームは表示に問題が出ることがあります。読み取りモードに切り替えられます（$1）'],
 [/^画面未确认：(.+)$/,'Picture not confirmed: $1','画面を確認できません：$1'],
 [/^(.+) \[隐藏原文\]$/,'$1 [original hidden]','$1 [原文は非表示]'],
 [/^(.+) \[可清空\]$/,'$1 [can hide]','$1 [非表示可]'],
 [/^(.+) \[仅读取 · 尝试隐藏原文\] · (.+)$/,'$1 [trying to hide] · $2','$1 [非表示を試行中] · $2'],
 [/^(.+) \[仅读取\]$/,'$1 [read only]','$1 [読み取りのみ]'],
 [/^Hook 组件缺失：(.+)$/,'Missing hook components: $1','フックのコンポーネントがありません：$1'],
 [/^Hook 连接组件无法启动（(.+)）$/,'The hook component could not start ($1)','フックの接続コンポーネントを起動できません（$1）'],
 [/^(.+)；正在自动重连$/,'$1. Reconnecting','$1。再接続しています'],
 [/^钩子连续 (\d+) 次没能接上这局游戏，已停止重连，可手动重新选取文本流或关闭隐藏游戏原文$/,'Could not connect to this game after $1 tries. Re-pick the text stream, or stop hiding the original','このゲームに $1 回続けて接続できず、再接続を止めました。ストリームを選び直すか、原文の非表示をオフにしてください'],
 [/^实际运行：(.+?) ＋本机 JMdict$/,'Running: $1 + local JMdict','実行中：$1 ＋ローカル JMdict'],
 [/^正在下载本地翻译服务程序 (\d+)%，下载完自动开始翻译$/,'Downloading the local translation server, $1%; translation starts when it is done','ローカル翻訳サーバーをダウンロード中（$1%）。完了すると翻訳を始めます'],
 [/^实际运行：(.+)$/,'Running: $1','実行中：$1'],
 [/^最近一次注音失败：(.+)$/,'The last furigana lookup failed: $1','直前のふりがな取得に失敗しました：$1'],
 [/^已读取 (\d+) 个声音风格；选好后点「保存语音设置」$/,'$1 voice styles loaded. Choose one, then click Save voice settings','$1 個のスタイルを読み込みました。選んだら「音声設定を保存」を押してください']];
 const PATTERNS=[
  [/^([\d,]+) characters read$/,'已读 $1 字','$1 文字を読了'],[/^([\d,.]+) chars?\/h$/,'$1 字/小时','$1 文字/時'],[/^([\d,]+) characters?$/,'$1 字','$1 文字'],[/^([\d,]+) sessions?$/,
   '$1 次阅读','$1 セッション'],

  [/^([\d,.]+) sentences read$/,'已读 $1 句','$1 文を読了'],[/^across ([\d,]+) sessions?$/,'共 $1 次阅读','$1 回の読書'],
  [/^([\d,]+)日 streak$/,'连续 $1 天','$1 日連続'],[/^best ([\d,]+)日$/,'最长 $1 天','最長 $1 日'],[/^(.+)'s stats$/,'$1 的统计','$1 の統計'],
  [/^([\d,]+) reviews?$/,'$1 次复习','$1 回復習'],[/^([\d,]+) words?$/,'$1 个单词','$1 語'],[/^([\d,]+) sentences?$/,'$1 句','$1 文'],[/^([\d,]+) names?$/,'$1 个人名','$1 件の人名'],
  [/^Words mined \((.+)\)$/,'已收录单词（$1）','登録した単語（$1）'],[/^Time Spent \((.+)\)$/,'用时（$1）','所要時間（$1）'],[/^Total Reviews \((.+)\)$/,'复习总数（$1）','復習回数（$1）'],
  [/^Review stats for (.+)$/,'$1 的复习统计','$1 の復習統計'],[/^Page ([\d,]+) of ([\d,]+) · ([\d,]+) (names|sentences|words)$/,'第 $1 / $2 页 · 共 $3 条','$1 / $2 ページ · 全 $3 件'],
  [/^([\d,]+)d ago$/,'$1 天前','$1 日前'],[/^([\d,]+)h ago$/,'$1 小时前','$1 時間前'],[/^([\d,]+)m ago$/,'$1 分钟前','$1 分前'],
  [/^Level ([\d]+)$/,'等级 $1','レベル $1'],[/^Mined (.+)$/,'收录于 $1','$1 に登録'],[/^Added ([\d,]+) words?, skipped ([\d,]+)\.$/,'已添加 $1 个单词，跳过 $2 个。','$1 語を追加、$2 語をスキップしました。'],
  [/^Sentences \(([\d.]+)%\)$/,'句子（$1%）','文（$1%）'],[/^Words \(([\d.]+)%\)$/,'单词（$1%）','単語（$1%）'],[/^([\d,]+)\/([\d,]+) reviewed$/,'已复习 $1/$2','$1/$2 復習済み'],
  [/^([\d.]+)\/5 on jiten\.moe$/,'jiten.moe 评分 $1/5','jiten.moe で $1/5'],[/^Skipped words \(([\d,]+)\)$/,'跳过的单词（$1）','スキップした単語（$1）'],[/^Media #([\d]+)$/,'作品 #$1',
   '作品 #$1'],
  [/^([\d,]+) sentences? reviewed in (.+)$/,'$2 内复习了 $1 句','$2 で $1 文を復習'],[/^([\d,]+) words? reviewed in (.+)$/,'$2 内复习了 $1 个单词','$2 で $1 語を復習'],[/^\(([\d.]+)s per (sentence|word)\)$/,
   '（每个$2 $1 秒）','（$2あたり $1 秒）'],
  [/^Select (.+) theme$/,'选择 $1 主题','$1 テーマを選択'],[/^Imported from (.+)$/,'导入自 $1','$1 からインポート'],[/^Export failed: (.+)$/,'导出失败：$1','エクスポート失敗：$1'],[/^Import failed: (.+)$/,
   '导入失败：$1','インポート失敗：$1']
 ];
 function pattern(s){if(lang!=='zh')for(const [re,en,ja] of ZH_PATTERNS){const m=re.exec(s);if(m)return (lang==='en'?en:ja).replace(/\$(\d)/g,(_,i)=>{const v=m[Number(i)]??'',t=lookup(v);
  return t===null?v:t;});}
  if(lang==='en')return null;for(const [re,zh,ja] of PATTERNS){const m=re.exec(s);if(m)return (lang==='zh'?zh:ja).replace(/\$(\d)/g,(_,i)=>{const v=m[Number(i)]??'';
  return Object.hasOwn(EN,v)?EN[v][lang==='zh'?0:1]:v;});}return null;}
 const LANGS=[['zh','中文'],['en','English'],['ja','日本語']];
 const KEY='megulit-ui-language';let lang='zh';try{const v=localStorage.getItem(KEY);if(LANGS.some(([k])=>k===v))lang=v;}catch{}
 const SKIP='.sentence-text,.megulit-cn-output,.megulit-selection-body,.megulit-ai-result,.megulit-local-entry,.lookup-tooltip,textarea,[contenteditable],script,style,code,[data-no-i18n]';
 /* 2026-12-15 the lookup card's body is skipped (dictionary entries are never translated), but its labels are interface text:
    these elements' own text and titles are translated by exact label match even inside it */
 const UI_IN_SKIP='.megulit-selection-card :is(.megulit-muted,small,summary,.megulit-chunk-role,.megulit-chunk-title,.megulit-spellings,.megulit-alternative,.megulit-word-freq,.megulit-speak-button,.megulit-ai-result>strong)';
 const skippedAt=el=>!!el.closest(SKIP)&&!el.matches(UI_IN_SKIP);
 const source=new WeakMap(),shown=new WeakMap();
 const normalized=s=>s.replace(/\s+/g,' ').replace(/\.\.\./g,'…').trim().toLowerCase();
 const canonical=new Map([...Object.keys(EN),...Object.keys(ZH)].map(k=>[normalized(k),k]));
 function lookup(src){const trimmed=src.trim();if(!trimmed)return null;const speaker=/^ID (\d+)（当前保存的值）$/.exec(trimmed);if(speaker)return src.replace(trimmed,({
  zh:"ID "+speaker[1]+"（当前保存的值）",en:"ID "+speaker[1]+" (saved voice)",ja:"ID "+speaker[1]+"（保存済みの音声）"})[lang]);
  if(/^(active|learning|进行中|進行中|学习中|学習中)$/i.test(trimmed))return src.replace(trimmed,({zh:'学习中',en:'Learning',ja:'学習中'})[lang]);
  const match=canonical.get(normalized(trimmed));let key=match,suffix='';
  if(!key&&/[:：]$/.test(trimmed)){key=canonical.get(normalized(trimmed.slice(0,-1)));suffix=lang==='en'?':':'：';}
  let out=null;
  if(key&&Object.hasOwn(EN,key))out=(lang==='en'?key:EN[key][lang==='zh'?0:1])+suffix;
  else if(key&&Object.hasOwn(ZH,key))out=(lang==='zh'?key:ZH[key][lang==='en'?0:1])+suffix;
  else out=pattern(trimmed);
  /* a note made of labels joined by « · » (the card's 「カイギ · 音调 1 / 3 · UniDic lite」): each known part is translated, the rest kept */
  if(out===null&&trimmed.includes(' · ')){const parts=trimmed.split(' · '),done=parts.map(p=>{const t=lookup(p);return t===null?p:t;});if(done.some((p,i)=>p!==parts[i]))out=done.join(' · ');}
  return out===null?null:src.replace(trimmed,out);
 }

 function textNode(n){
  const p=n.parentElement;if(!p||skippedAt(p))return;
  const cur=n.nodeValue;let src=source.get(n);
  if(src===undefined||cur!==shown.get(n)){src=cur;source.set(n,src);}  // app changed the text: new source
  const out=lookup(src);const next=out===null?src:out;if(next!==cur)n.nodeValue=next;shown.set(n,next);
 }
 /* data-mg-tip: tip.js moves every title there */
const ATTRS=['placeholder','title','data-mg-tip','aria-label','label','data-placeholder'];
/* a title this file had already translated when tip.js moved it: its source is the title's own */
const movedFrom=(el,a,cur)=>(a==='data-mg-tip'||a==='aria-label')?['title','data-mg-tip'].map(k=>k!==a&&el.__i18nShown?.[k]===cur&&el.getAttribute('data-i18n-'+k)).find(Boolean)||cur:cur;
 // Editable boxes keep their content untouched, but their empty-state hint (data-placeholder) is still UI text.
 function attrs(el){const skipped=skippedAt(el);for(const a of ATTRS){if(skipped&&a!=='data-placeholder'&&!(el.matches('input,textarea')&&a==='placeholder'))continue;
  if(!el.hasAttribute(a))continue;const k='data-i18n-'+a,cur=el.getAttribute(a);let src=el.getAttribute(k);if(src===null||cur!==el.__i18nShown?.[a]){src=movedFrom(el,a,cur);el.setAttribute(k,
  src);}const out=lookup(src);const next=out===null?src:out;if(next!==cur)el.setAttribute(a,next);(el.__i18nShown||(el.__i18nShown={}))[a]=next;}}
 /* the labels inside a skipped region: their own text nodes and titles */
 function labels(root){for(const e of [...(root.matches(UI_IN_SKIP)?[root]:[]),...root.querySelectorAll(UI_IN_SKIP)]){if(!e.closest(SKIP))continue;attrs(e);for(const t of e.childNodes)if(t.nodeType===3)textNode(t);}}
 function walk(root){if(!root)return;if(root.nodeType===3){textNode(root);return;}if(root.nodeType!==1)return;labels(root);if(root.matches?.(SKIP)){if(root.hasAttribute?.('data-placeholder'))attrs(root);
  return;}attrs(root);for(const e of root.querySelectorAll?.('[data-placeholder]')||[])attrs(e);const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,
  {acceptNode:n=>n.nodeType===1&&n.matches(SKIP)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});let n;while((n=w.nextNode()))n.nodeType===3?textNode(n):attrs(n);
  }
 let busy=false;const observer=new MutationObserver(list=>{if(busy)return;busy=true;try{
  const added=new Set();
  for(const m of list){
   if(m.type==='characterData')textNode(m.target);
   else if(m.type==='attributes')attrs(m.target);
   else for(const n of m.addedNodes)if(n.isConnected)added.add(n);
  }
  // Menu sections are moved into their final tabs before this batch arrives.
  // Walk each attached subtree once, including its moved fields and text.
  for(const n of added){
   let parent=n.parentNode;
   while(parent&&!added.has(parent))parent=parent.parentNode;
   if(!parent)walk(n);
  }
  placePicker();
 }finally{busy=false;}});
 function start(){walk(document.body);observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});document.documentElement.lang=lang==='zh'?'zh-CN':lang;
  placePicker();}
 /* 2027-01-01 a module that words its own labels (data-no-i18n) from a {zh,en,ja} table when it builds them: they follow the picker while
   the menu stays open. The three tables have the same shape; only text and attributes equal to one of their strings are changed. */
const own=[],flat=v=>typeof v==='string'?[v]:v&&typeof v==='object'?Object.values(v).flatMap(flat):[];
function follow(root,table){own.push([new WeakRef(root),LANGS.map(([k])=>flat(table[k]))]);}
function reword(){
 const to=LANGS.findIndex(([k])=>k===lang);
 for(let i=own.length-1;i>=0;i--){const root=own[i][0].deref(),lists=own[i][1];if(!root){own.splice(i,1);continue;}
  const next=s=>{const t=s.trim();for(const list of lists){const n=t?list.indexOf(t):-1;if(n>=0)return s.replace(t,()=>lists[to][n]);}return s;};
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
  for(let n=root;n;n=w.nextNode()){if(!(n.nodeType===3?n.parentElement:n)?.closest('[data-no-i18n]'))continue;
   if(n.nodeType===3){const v=next(n.data);if(v!==n.data)n.data=v;}
   else for(const a of ATTRS)if(n.hasAttribute(a)){const cur=n.getAttribute(a),v=next(cur);if(v!==cur)n.setAttribute(a,v);}}}
}
function setLang(v){if(!LANGS.some(([k])=>k===v))return;lang=v;try{localStorage.setItem(KEY,v);}catch{}document.documentElement.lang=v==='zh'?'zh-CN':v;busy=true;
  try{walk(document.body);reword();}finally{busy=false;}for(const b of document.querySelectorAll('.megulit-pick'))syncPick(b);for(const l of document.querySelectorAll('[data-megulit-lang-label]'))l.textContent=LABEL[v];
  dispatchEvent(new Event('megulit-language-change'));}
 const LABEL={zh:'界面语言',en:'Language',ja:'表示言語'};
 // Custom dropdown that matches MeguLit's own select (the native one renders a grey system list).
 function picker(){
  const box=document.createElement('div');box.className='megulit-pick';box.dataset.megulitLang='1';box.dataset.noI18n='';
  const btn=document.createElement('button');btn.type='button';btn.className='megulit-pick-btn';btn.setAttribute('aria-haspopup','listbox');btn.setAttribute('aria-expanded',
   'false');
  const cur=document.createElement('span');const chev=document.createElementNS('http://www.w3.org/2000/svg','svg');chev.setAttribute('viewBox','0 0 24 24');chev.innerHTML='<path d="m6 9 6 6 6-6"/>';
   btn.append(cur,chev);
  const list=document.createElement('ul');list.className='megulit-pick-list';list.setAttribute('role','listbox');list.hidden=true;
  for(const [k,t] of LANGS){const li=document.createElement('li');li.setAttribute('role','option');li.dataset.value=k;li.tabIndex=-1;li.innerHTML='<span></span><svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';
   li.firstChild.textContent=t;li.onclick=()=>{close();setLang(k);btn.focus();};li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();li.click();
   }else if(e.key==='ArrowDown'){e.preventDefault();(li.nextElementSibling||list.firstElementChild).focus();}else if(e.key==='ArrowUp'){e.preventDefault();(li.previousElementSibling||list.lastElementChild).focus();
   }else if(e.key==='Escape'){close();btn.focus();}};list.append(li);}
  const outside=e=>{if(!box.contains(e.target))close();};
  function open(){list.hidden=false;btn.setAttribute('aria-expanded','true');box.classList.add('open');document.addEventListener('pointerdown',outside,true);(list.querySelector('[aria-selected=true]')||list.firstElementChild).focus();
   }
  function close(){list.hidden=true;btn.setAttribute('aria-expanded','false');box.classList.remove('open');document.removeEventListener('pointerdown',outside,true);
   }
  btn.onclick=()=>list.hidden?open():close();btn.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();open();}};
  box.append(btn,list);syncPick(box);return box;
 }
 function syncPick(box){const t=(LANGS.find(([k])=>k===lang)||LANGS[0])[1];box.querySelector('.megulit-pick-btn span').textContent=t;for(const li of box.querySelectorAll('li'))li.setAttribute('aria-selected',
  String(li.dataset.value===lang));}
 // MeguLit Settings > General: add a row above "Theme"; MeguLit menu > 外观: add a row at the top.
 function findText(root,src){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))if((source.get(n)??n.nodeValue).trim()===src)return n;
  return null;}
 function placePicker(){
  const settings=document.querySelector('.settings-page');
  if(settings&&!settings.querySelector('.megulit-lang-row')){const theme=findText(settings,'Theme'),user=findText(settings,'Username');
   if(theme&&user){let a=theme.parentElement;while(a&&!a.contains(user))a=a.parentElement;if(a){let row=theme.parentElement;while(row.parentElement!==a)row=row.parentElement;
    const mine=document.createElement(row.tagName);mine.className=row.className+' megulit-lang-row';mine.dataset.noI18n='';const label=document.createElement('span');
     label.dataset.megulitLangLabel='';label.textContent=LABEL[lang];const first=row.firstElementChild;if(first)label.className=first.className;mine.append(label,picker());
     a.insertBefore(mine,row);}}}
  // Alt+T: the language picker lives on the About page (user, 2026-11-02), not among the appearance settings.
  const misc=document.querySelector('.megulit-cn-dialog [data-menu-category=about]')||document.querySelector('.megulit-cn-dialog [data-menu-category=misc]');
  for(const old of document.querySelectorAll('.megulit-cn-dialog .megulit-lang-misc'))if(misc&&!misc.contains(old))old.remove();
  if(misc&&!misc.querySelector('.megulit-lang-misc')){const box=document.createElement('label');box.className='megulit-lang-misc';box.dataset.noI18n='';const t=document.createElement('span');
   t.dataset.megulitLangLabel='';t.textContent=LABEL[lang];box.append(t,picker());misc.prepend(box);}
 }
 const style=document.createElement('style');style.textContent=`
 /* No spin arrows on number fields anywhere; just type the number. */
 input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none!important;margin:0}
 input[type=number]{-moz-appearance:textfield;appearance:textfield}
 .megulit-speaker-pick{display:flex;gap:8px;align-items:center;margin-top:8px}
 .megulit-speaker-select{flex:1;min-width:0;margin:0!important}
 .megulit-speaker-pick:has(.megulit-speaker-select[hidden]){margin-top:0}
 .megulit-speaker-try{flex:none;margin:0!important;padding:8px 14px!important;border-radius:8px!important;white-space:nowrap;font-weight:600}
 .megulit-speaker-hint{display:block;margin:-6px 0 10px;font-size:12px;line-height:1.6;color:var(--theme-textSecondary,#999)}
 /* Statistics page: let numbers and labels adapt to the window instead of being cut with "…". */
 .stat-grid.svelte-d07ngg{grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))!important}
 .stat-value.svelte-d07ngg{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:anywhere;font-size:clamp(1.05rem,1.7vw,1.5rem)!important}
 .stat-label.svelte-d07ngg,.profile-stat.svelte-d07ngg .meta-label,.profile-stat.svelte-d07ngg .meta-value{white-space:normal!important;overflow:visible!important;text-overflow:clip!important}
 .center-value.svelte-1w3qdrw{overflow:visible!important;text-overflow:clip!important;font-size:clamp(1rem,1.6vw,1.45rem)!important}
 .cover-title.svelte-d07ngg,.mb-title.svelte-d07ngg{white-space:normal!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
 .megulit-lang-row{display:flex;align-items:center;justify-content:space-between}
 .megulit-pick{position:relative;min-width:160px}
 .megulit-pick-btn{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:9px 12px 9px 14px;border-radius:10px;border:1px solid var(--theme-border,#3a3a40);background:var(--theme-surface,#16161a);color:var(--theme-text,#eee);font-size:14px;font-weight:600;cursor:pointer;transition:border-color .15s}
 .megulit-pick-btn:hover,.megulit-pick.open .megulit-pick-btn{border-color:color-mix(in srgb,var(--theme-text,#eee) 30%,transparent)}
 .megulit-pick-btn:focus-visible{outline:2px solid var(--theme-primary,#e0495a);outline-offset:2px}
 .megulit-pick-btn svg{width:14px;height:14px;fill:none;stroke:var(--theme-textSecondary,#aaa);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;transition:transform .15s}
 .megulit-pick.open .megulit-pick-btn svg{transform:rotate(180deg)}
 .megulit-pick-list{position:absolute;top:calc(100% + 6px);right:0;left:0;z-index:2000;margin:0;padding:5px;list-style:none;border-radius:12px;border:1px solid var(--theme-border,#3a3a40);background:var(--theme-surface,#16161a);box-shadow:0 14px 34px rgba(0,0,0,.45)}
 .megulit-pick-list li{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:8px;font-size:14px;color:var(--theme-text,#eee);cursor:pointer;outline:none;white-space:nowrap}
 .megulit-pick-list li:hover,.megulit-pick-list li:focus{background:color-mix(in srgb,var(--theme-text,#eee) 8%,transparent)}
 .megulit-pick-list li[aria-selected=true]{background:color-mix(in srgb,var(--theme-primary,#e0495a) 16%,transparent);color:var(--megulit-picture-accent,var(--theme-primary,#e0495a));font-weight:700}
 .megulit-pick-list li svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;visibility:hidden}
 .megulit-pick-list li[aria-selected=true] svg{visibility:visible}
 .megulit-lang-misc{display:flex!important;align-items:center;justify-content:space-between;gap:12px;margin:4px 0 14px!important}`;
 (document.head||document.documentElement).appendChild(style);
 // Original (untranslated) text of an element, so other scripts can find UI by its source wording.
 const srcText=el=>{let t='';const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))t+=source.get(n)??n.nodeValue;return t.trim();
  };
 window.__megulitI18n={set:setLang,get:()=>lang,src:srcText,follow,EN,ZH};
 if(document.body)start();else document.addEventListener('DOMContentLoaded',start,{once:true});
})();
