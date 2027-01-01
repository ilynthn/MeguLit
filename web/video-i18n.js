// SPDX-License-Identifier: GPL-3.0-or-later
/* 看视频的全部界面文字（中 / 英 / 日），和错误代码的说法 */
const WORDS = {
  zh: {
    kind: '影视', paste: '把视频链接粘贴到这里', play: '播放', opening: '正在打开…', file: '打开文件', folder: '打开文件夹', server: '媒体服务器', service: '视频服务', recent: '最近在看', drop: '松手就能播', untitled: '未命名视频', addServer: '添加来源', signedIn: '已连接', phonetics: '单词上面标音标', filling: '后面的还在读，边看边补上',
    back: '返回', search: '搜索', noResults: '没有找到', empty: '这里还没有视频', loadMore: '再加载一些', loading: '正在读取…', retry: '再试一次', home: '全部',
    connect: '连接', connecting: '正在连接…', cancel: '取消', disconnect: '断开', address: '服务器地址', link: '地址', addressHint: '例如 192.168.1.10:8096', username: '用户名', password: '密码',
    kept: '密码只用来登录这一次，不会保存。', insecure: '这个地址没有加密，密码和画面在网络上是明文。只在自己家里的网络这样用。', serviceAddress: '服务地址', serviceHint: '例如 http://127.0.0.1:8765/', serviceNote: '照 MeguLit 的接口写的视频服务。在外网的要用 https。', serviceDocs: '接口说明',
    watch: '播放', resume: '接着看', restart: '从头播放', episodes: '分集', episodeCount: n => `共 ${n} 集`, all: '全部分集', less: '收起', here: '看到这里', watched: '看完了', left: text => `还剩 ${text}`, unwatched: '还没开始看', percent: p => `${p}%`, lastWatched: '上次观看', synopsis: '简介', rename: '改名', renamePrompt: '新的名字', save: '保存', relink: '换一条链接', remove: '移出库', removed: '已移出库，看到哪里还会记着',
    pause: '暂停', previous: '上一句', next: '下一句', again: '再听一遍这句', volume: '音量', mute: '静音', unmute: '取消静音', speed: '播放速度', subtitles: '字幕', audio: '音轨', quality: '清晰度', fullscreen: '全屏', exitFullscreen: '退出全屏', nextEpisode: '下一集', replay: '从头再看', progress: '进度',
    views: { all: '勾选的都显示', first: '只看第一行', none: '全部隐藏' }, viewLabel: '显示', shownLines: '正在显示的字幕', translateTo: '翻译成别的语言', lineStyle: '这一行的样子', drag: '拖动排顺序', moveUp: '往上挪', moveDown: '往下挪', hideLine: '不显示这一行', peek: '平时藏着，停上去才显示', arrangeLines: '选字幕、排顺序', autoTo: name => `${name} · 自动翻译`, loop: '循环这一句', slow: '重听时放慢', gaps: '没人说话时快放', on: '开', turnedOff: '关', findLine: '搜台词', noMatch: '没有找到', keepLine: '收藏这一句', saved: '已收藏这一句', savedBefore: '这一句收藏过了', unsaved: '已取消收藏', notSaved: '没能收藏，再试一次', undo: '撤销', places: { bottom: '都在下面', split: '译文放上面' }, backs: { none: '描边', shade: '半透明', glass: '毛玻璃' },
    tracks: '声音和字幕', lines: '字幕列表', noLines: '这一集还没读到字幕', skipIntro: '跳过片头', close: '关闭', settings: '更多设置', frame: { minimize: '最小化', maximize: '最大化', close: '关闭窗口' }, display: '显示', playing: '播放', placeLabel: '位置', backLabel: '底色', size: '大小', opacity: '深浅', placeReset: '放回原位', eachLine: '每句停一下', pauseOnLookup: '点词时暂停，看完接着放', offsetLabel: '字幕推后（秒）', noLookup: name => `${name}还不能点词，字幕照样看`, lookup: '点读设置', back5: '后退 5 秒', on5: '前进 5 秒', loadFile: '打开字幕文件', loadLink: '粘贴字幕链接', subtitleLink: '字幕链接', graphic: '图形字幕，没有文字，不能点词', noSubtitles: '这一集没带字幕。把字幕文件拖进来就能点词。', offset: '字幕时间', earlier: '提前 0.1 秒', later: '推后 0.1 秒', seconds: text => `${text} 秒`, reset: '归零', ruby: '注音', goOn: '关掉点读框后接着放', own: '自己载入的', track: n => `字幕 ${n}`, audioTrack: n => `音轨 ${n}`, silent: '放不出声音', noTranslator: '自动翻译还没选用哪个服务', useGoogle: '用谷歌翻译', otherTranslator: '选别的',
    expired: '链接过期了，重新复制一条', newLink: '新的链接', goOnWith: '接着播', stopped: '放不下去了', loaded: name => `已载入字幕：${name}`, noSeek: '对方不支持从中间播，只能从头往后看',
    keepWatching: '接着看', mine: '片单', atEpisode: n => `看到第 ${n} 集`, fromServer: name => `来自 ${name}`, forms: { all: '全部', anime: '动画', series: '电视剧', film: '电影' }, form: '类型',
    sameShow: (one, other) => `「${one}」和「${other}」好像是同一部`, group: '放到一起', apart: '不是同一部', addToLibrary: '加入库', added: '已加入库', seasons: '哪一季', tooMany: '太多了，先列到这里。搜一下名字更快', component: '网页视频组件', componentAsk: mb => `播放网页里的视频需要一个小组件（yt-dlp），约 ${mb} MB。从它的官方发布页下载，不用时可以删掉。`,
    download: '下载', downloading: p => `正在下载 ${p}%`, update: '更新', updated: '更新好了', uninstall: '删掉', latest: '已经是最新的', reconnect: '重新登录', automatic: '自动生成', about: '作品资料', words: '关联单词', sentences: '收录句子', find: '查资料', findHint: '片名', episodeNumber: n => `第 ${n} 集`, nextUp: '下一集', minutes: n => `${n} 分钟`, matched: '是哪一部', found: '资料换好了', join: '放进另一部', joinTo: '放进哪一部', joinNumber: '第几集', joined: '放好了', relocate: '重新选文件', relocated: '找到了', more: n => `还有 ${n} 条`,
    videoFile: '视频文件', videoLink: '视频链接',
    davHint: '例如 https://nas.example.com/dav/', listHint: 'https:// 开头的地址，或者一个文件', pageHint: 'https:// 开头的网页地址', listNote: '写着许多视频名字和地址的 M3U 或 M3U8 列表。', pageNote: '在 MeguLit 的窗口里打开这个网页。能读到网页的字幕就可以点词，读不到会告诉你。要登录就在网页里自己登。', keptHere: '地址和密码加密存在这台电脑上，不会发到别处。', optional: '没有就空着', choose: '选文件', openPage: '打开', webPage: '网页', inPage: '在网页里看', webWaiting: '在左边的网页里点开要看的视频', webReading: '正在找字幕…', webSilent: '这个网页的字幕读不到，点不了词，视频照常看。网页里有字幕开关的话，打开它试试。', seasonNumber: n => `第 ${n} 季`, searchHere: '在这个文件夹里找'
  },
  en: {
    kind: 'Shows & films', paste: 'Paste a video link here', play: 'Play', opening: 'Opening…', file: 'Open a file', folder: 'Open a folder', server: 'Media server', service: 'Video service', recent: 'Watching lately', drop: 'Drop to play', untitled: 'Untitled video', addServer: 'Add a source', signedIn: 'Connected', phonetics: 'Show phonetics above words', filling: 'Still reading the rest. It fills in while you watch.',
    back: 'Back', search: 'Search', noResults: 'Nothing found', empty: 'No videos here yet', loadMore: 'Load more', loading: 'Loading…', retry: 'Try again', home: 'All',
    connect: 'Connect', connecting: 'Connecting…', cancel: 'Cancel', disconnect: 'Disconnect', address: 'Server address', link: 'Address', addressHint: 'For example 192.168.1.10:8096', username: 'User name', password: 'Password',
    kept: 'The password is used to sign in once and is never saved.', insecure: 'This address is not encrypted: the password and the video travel in plain text. Only use it on your own home network.', serviceAddress: 'Service address', serviceHint: 'For example http://127.0.0.1:8765/', serviceNote: 'A video service written for MeguLit. One outside your network has to use https.', serviceDocs: 'How to write one',
    watch: 'Play', resume: 'Continue', restart: 'Play from the start', episodes: 'Episodes', episodeCount: n => n === 1 ? '1 episode' : `${n} episodes`, all: 'All episodes', less: 'Show less', here: 'You are here', watched: 'Watched', left: text => `${text} left`, unwatched: 'Not started', percent: p => `${p}%`, lastWatched: 'Last watched', synopsis: 'Synopsis', rename: 'Rename', renamePrompt: 'New name', save: 'Save', relink: 'Use another link', remove: 'Remove from library', removed: 'Removed. Your place is remembered.',
    pause: 'Pause', previous: 'Previous line', next: 'Next line', again: 'Hear this line again', volume: 'Volume', mute: 'Mute', unmute: 'Unmute', speed: 'Speed', subtitles: 'Subtitles', audio: 'Audio', quality: 'Quality', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen', nextEpisode: 'Next episode', replay: 'Watch again', progress: 'Progress',
    views: { all: 'Everything ticked', first: 'First line only', none: 'Hide all' }, viewLabel: 'Show', shownLines: 'Subtitles on screen', translateTo: 'Translate into another language', lineStyle: 'How this line looks', drag: 'Drag to reorder', moveUp: 'Move up', moveDown: 'Move down', hideLine: 'Hide this line', peek: 'Hidden until you point at it', arrangeLines: 'Choose and order subtitles', autoTo: name => `${name} · translated`, loop: 'Repeat this line', slow: 'Replay lines slower', gaps: 'Speed through silence', on: 'on', turnedOff: 'off', findLine: 'Search the lines', noMatch: 'Nothing found', keepLine: 'Save this line', saved: 'Line saved', savedBefore: 'Already saved', unsaved: 'No longer saved', notSaved: 'Could not save it. Try again.', undo: 'Undo', places: { bottom: 'All at the bottom', split: 'Translation on top' }, backs: { none: 'Outline', shade: 'Shaded', glass: 'Frosted' },
    tracks: 'Audio and subtitles', lines: 'Transcript', noLines: 'No subtitles read for this one yet', skipIntro: 'Skip intro', close: 'Close', settings: 'More settings', frame: { minimize: 'Minimize', maximize: 'Maximize', close: 'Close window' }, display: 'Display', playing: 'Playback', placeLabel: 'Position', backLabel: 'Background', size: 'size', opacity: 'opacity', placeReset: 'Back to its usual place', eachLine: 'Pause after each line', pauseOnLookup: 'Pause while looking up a word', offsetLabel: 'Subtitle delay (s)', noLookup: name => `Word lookup does not cover ${name} yet. Subtitles still show.`, lookup: 'Lookup settings', back5: 'Back 5 seconds', on5: 'Forward 5 seconds', loadFile: 'Open a subtitle file', loadLink: 'Paste a subtitle link', subtitleLink: 'Subtitle link', graphic: 'Picture subtitles: no text, so words cannot be clicked', noSubtitles: 'This episode has no subtitles. Drop a subtitle file here to look words up.', offset: 'Subtitle timing', earlier: '0.1 s earlier', later: '0.1 s later', seconds: text => `${text} s`, reset: 'Reset', ruby: 'Furigana', goOn: 'Keep playing after closing a word', own: 'Your own file', track: n => `Subtitles ${n}`, audioTrack: n => `Audio ${n}`, silent: 'no sound here', noTranslator: 'No translation service chosen yet', useGoogle: 'Use Google Translate', otherTranslator: 'Choose another',
    expired: 'This link has expired. Copy a new one.', newLink: 'New link', goOnWith: 'Continue', stopped: 'Playback stopped', loaded: name => `Subtitles loaded: ${name}`, noSeek: 'The other side cannot start from the middle, so this plays from the start only',
    keepWatching: 'Continue watching', mine: 'My list', atEpisode: n => `Episode ${n}`, fromServer: name => `From ${name}`, forms: { all: 'All', anime: 'Animation', series: 'TV series', film: 'Films' }, form: 'Type',
    sameShow: (one, other) => `“${one}” and “${other}” look like the same show`, group: 'Put together', apart: 'Different shows', addToLibrary: 'Add to library', added: 'Added to your library', seasons: 'Which season', tooMany: 'That is a lot, so the list stops here. Searching by name is faster.', component: 'Web video add-on', componentAsk: mb => `Playing videos from web pages needs a small add-on (yt-dlp), about ${mb} MB. It comes from its official release page, and you can delete it any time.`,
    download: 'Download', downloading: p => `Downloading ${p}%`, update: 'Update', updated: 'Updated', uninstall: 'Delete', latest: 'Already up to date', reconnect: 'Sign in again', automatic: 'auto-generated', about: 'About', words: 'Linked words', sentences: 'Saved sentences', find: 'Look up details', findHint: 'Title', episodeNumber: n => `Episode ${n}`, nextUp: 'Next up', minutes: n => `${n} min`, matched: 'Which one is it', found: 'Details updated', join: 'Move into another show', joinTo: 'Which show', joinNumber: 'Episode number', joined: 'Moved', relocate: 'Find the file', relocated: 'Found it', more: n => `${n} more`,
    videoFile: 'Video file', videoLink: 'Video link',
    davHint: 'For example https://nas.example.com/dav/', listHint: 'An https:// address, or a file', pageHint: 'A web page address starting with https://', listNote: 'An M3U or M3U8 list with the names and addresses of many videos.', pageNote: 'Opens the page inside MeguLit. If its subtitles can be read you can click words, and if not MeguLit tells you. Sign in on the page itself if it asks.', keptHere: 'The address and password are encrypted on this PC and sent nowhere else.', optional: 'Leave empty if there is none', choose: 'Choose a file', openPage: 'Open', webPage: 'Web page', inPage: 'Watch on the page', webWaiting: 'Open the video you want on the page to the left', webReading: 'Looking for subtitles…', webSilent: 'The subtitles on this page cannot be read, so words cannot be clicked. The video still plays. If the page has a subtitle button, try turning it on.', seasonNumber: n => `Season ${n}`, searchHere: 'Search this folder'
  },
  ja: {
    kind: 'アニメ・ドラマ', paste: '動画のリンクをここに貼り付け', play: '再生', opening: '開いています…', file: 'ファイルを開く', folder: 'フォルダーを開く', server: 'メディアサーバー', service: '動画サービス', recent: '最近見ている', drop: 'ドロップすると再生します', untitled: '無題の動画', addServer: '追加元を増やす', signedIn: '接続済み', phonetics: '単語の上に発音記号を出す', filling: '残りは読み込み中です。見ているあいだに埋まります。',
    back: '戻る', search: '検索', noResults: '見つかりませんでした', empty: 'まだ動画がありません', loadMore: 'さらに読み込む', loading: '読み込み中…', retry: 'もう一度試す', home: 'すべて',
    connect: '接続', connecting: '接続中…', cancel: 'キャンセル', disconnect: '切断', address: 'サーバーのアドレス', link: 'アドレス', addressHint: '例：192.168.1.10:8096', username: 'ユーザー名', password: 'パスワード',
    kept: 'パスワードはこのログインにだけ使い、保存しません。', insecure: 'このアドレスは暗号化されていません。パスワードも映像もそのまま流れるので、自宅のネットワークでだけ使ってください。', serviceAddress: 'サービスのアドレス', serviceHint: '例：http://127.0.0.1:8765/', serviceNote: 'MeguLit の仕様に合わせた動画サービスです。LAN の外にあるものは https が必要です。', serviceDocs: '仕様を見る',
    watch: '再生', resume: '続きを見る', restart: '最初から再生', episodes: 'エピソード', episodeCount: n => `全${n}話`, all: 'すべてのエピソード', less: '閉じる', here: 'ここまで見た', watched: '視聴済み', left: text => `残り ${text}`, unwatched: 'まだ見ていません', percent: p => `${p}%`, lastWatched: '前回の視聴', synopsis: 'あらすじ', rename: '名前を変える', renamePrompt: '新しい名前', save: '保存', relink: '別のリンクにする', remove: 'ライブラリから外す', removed: 'ライブラリから外しました。見た位置は残っています',
    pause: '一時停止', previous: '前のセリフ', next: '次のセリフ', again: 'このセリフをもう一度', volume: '音量', mute: 'ミュート', unmute: 'ミュート解除', speed: '再生速度', subtitles: '字幕', audio: '音声', quality: '画質', fullscreen: '全画面', exitFullscreen: '全画面を終了', nextEpisode: '次の話', replay: 'もう一度見る', progress: '再生位置',
    views: { all: '選んだ字幕をすべて', first: '1 行目だけ', none: 'すべて隠す' }, viewLabel: '表示', shownLines: '表示中の字幕', translateTo: 'ほかの言語に翻訳', lineStyle: 'この行の見た目', drag: 'ドラッグで並べ替え', moveUp: '上へ', moveDown: '下へ', hideLine: 'この行を表示しない', peek: 'ふだんは隠し、重ねたときだけ表示', arrangeLines: '字幕を選ぶ・並べ替える', autoTo: name => `${name} · 自動翻訳`, loop: 'このセリフを繰り返す', slow: '聞き直しはゆっくり', gaps: 'セリフのない所は早送り', on: 'オン', turnedOff: 'オフ', findLine: 'セリフを検索', noMatch: '見つかりません', keepLine: 'このセリフを保存', saved: 'セリフを保存しました', savedBefore: 'このセリフは保存済みです', unsaved: '保存を取り消しました', notSaved: '保存できませんでした。もう一度お試しください', undo: '元に戻す', places: { bottom: 'すべて下', split: '訳を上に' }, backs: { none: '縁取り', shade: '半透明', glass: 'すりガラス' },
    tracks: '音声と字幕', lines: '字幕一覧', noLines: 'この話の字幕はまだ読み込めていません', skipIntro: 'オープニングを飛ばす', close: '閉じる', settings: 'その他の設定', frame: { minimize: '最小化', maximize: '最大化', close: 'ウィンドウを閉じる' }, display: '表示', playing: '再生', placeLabel: '位置', backLabel: '背景', size: '大きさ', opacity: '濃さ', placeReset: '元の位置に戻す', eachLine: '1 文ごとに止める', pauseOnLookup: '単語を調べている間は止める', offsetLabel: '字幕の遅れ（秒）', noLookup: name => `${name}はまだ単語を調べられません。字幕は表示されます`, lookup: '単語カードの設定', back5: '5 秒戻る', on5: '5 秒進む', loadFile: '字幕ファイルを開く', loadLink: '字幕のリンクを貼り付け', subtitleLink: '字幕のリンク', graphic: '画像の字幕なので、単語をクリックできません', noSubtitles: 'この話には字幕がありません。字幕ファイルをドロップすると単語を調べられます。', offset: '字幕のタイミング', earlier: '0.1 秒早く', later: '0.1 秒遅く', seconds: text => `${text} 秒`, reset: '元に戻す', ruby: 'ふりがな', goOn: '単語カードを閉じたら再生を続ける', own: '自分で開いた字幕', track: n => `字幕 ${n}`, audioTrack: n => `音声 ${n}`, silent: '音が出ません', noTranslator: '自動翻訳に使うサービスが未選択です', useGoogle: 'Google 翻訳を使う', otherTranslator: 'ほかを選ぶ',
    expired: 'リンクの期限が切れました。もう一度コピーしてください', newLink: '新しいリンク', goOnWith: '続きを再生', stopped: '再生できなくなりました', loaded: name => `字幕を読み込みました：${name}`, noSeek: '相手側が途中からの再生に対応していないため、最初からだけ再生できます',
    keepWatching: '続きを見る', mine: 'マイリスト', atEpisode: n => `第${n}話まで`, fromServer: name => `${name} から`, forms: { all: 'すべて', anime: 'アニメ', series: 'ドラマ', film: '映画' }, form: '種類',
    sameShow: (one, other) => `「${one}」と「${other}」は同じ作品のようです`, group: 'まとめる', apart: '別の作品', addToLibrary: 'ライブラリに追加', added: 'ライブラリに追加しました', seasons: 'どのシーズン', tooMany: '多すぎるので、ここまでにします。名前で検索すると早く見つかります', component: 'ウェブ動画の部品', componentAsk: mb => `ウェブページの動画を再生するには小さな部品（yt-dlp、約 ${mb} MB）が必要です。公式の配布ページから取得し、いつでも削除できます。`,
    download: 'ダウンロード', downloading: p => `ダウンロード中 ${p}%`, update: '更新', updated: '更新しました', uninstall: '削除', latest: '最新の状態です', reconnect: 'もう一度ログイン', automatic: '自動生成', about: '作品情報', words: '関連単語', sentences: '保存した例文', find: '作品の情報を探す', findHint: '作品名', episodeNumber: n => `第${n}話`, nextUp: '次の話', minutes: n => `${n} 分`, matched: 'どの作品ですか', found: '情報を更新しました', join: '別の作品に入れる', joinTo: 'どの作品に入れますか', joinNumber: '第何話', joined: '入れました', relocate: 'ファイルを選び直す', relocated: '見つかりました', more: n => `ほか ${n} 件`,
    videoFile: '動画ファイル', videoLink: '動画のリンク',
    davHint: '例：https://nas.example.com/dav/', listHint: 'https:// で始まるアドレス、またはファイル', pageHint: 'https:// で始まるウェブページのアドレス', listNote: 'たくさんの動画の名前とアドレスが書かれた M3U・M3U8 のリストです。', pageNote: 'このページを MeguLit の中で開きます。字幕を読み取れれば単語を調べられ、読み取れないときはお知らせします。ログインが必要ならページの中で行ってください。', keptHere: 'アドレスとパスワードはこのパソコンに暗号化して保存し、ほかへは送りません。', optional: 'なければ空欄', choose: 'ファイルを選ぶ', openPage: '開く', webPage: 'ウェブページ', inPage: 'ページの中で見る', webWaiting: '左のページで見たい動画を開いてください', webReading: '字幕を探しています…', webSilent: 'このページの字幕は読み取れないため、単語を調べられません。動画はそのまま見られます。ページに字幕ボタンがあれば、オンにしてみてください。', seasonNumber: n => `第${n}期`, searchHere: 'このフォルダー内を検索'
  }
};
/* 一行一个代码：中 / 英 / 日 */
const ERRORS = {
  VIDEO_LINK_ADDRESS: ['这不是一条完整的链接，要以 http 开头', 'That is not a full link. It has to start with http.', 'リンクの形になっていません。http から始まる必要があります'],
  VIDEO_LINK_EXPIRED: [WORDS.zh.expired, WORDS.en.expired, WORDS.ja.expired],
  VIDEO_LINK_BUSY: ['对方服务器现在忙，过一会儿再试', 'The other server is busy. Try again in a moment.', '相手のサーバーが混み合っています。少し待ってからもう一度お試しください'],
  VIDEO_LINK_REFUSED: ['对方不让播这条链接', 'The other side refused this link', '相手側がこのリンクの再生を断りました'],
  VIDEO_LINK_OFFLINE: ['连不上这个地址，检查一下网络和链接', 'Could not reach that address. Check your connection and the link.', 'このアドレスにつながりません。ネットワークとリンクを確認してください'],
  VIDEO_LINK_PAGE: ['这是一个网页，不是视频本身。要复制视频文件的直链或 m3u8 地址', 'This is a web page, not the video itself. Copy the direct link to the video file or its m3u8 address.', 'これは動画ではなくウェブページです。動画ファイルの直リンクか m3u8 のアドレスをコピーしてください'],
  VIDEO_LINK_UNKNOWN: ['这条链接打开的不是视频', 'That link does not open a video', 'このリンクの中身は動画ではありません'],
  VIDEO_FORMAT_UNSUPPORTED: ['这种格式放不了。mp4、mkv、webm 和 m3u8 都可以', 'This format cannot be played. mp4, mkv, webm and m3u8 all work.', 'この形式は再生できません。mp4・mkv・webm・m3u8 に対応しています'],
  VIDEO_HEVC_UNSUPPORTED: ['这台电脑还不能放 HEVC 画面。在 Microsoft Store 装上「HEVC 视频扩展」再试', 'This PC cannot play HEVC video yet. Install “HEVC Video Extensions” from the Microsoft Store and try again.', 'このパソコンでは HEVC の映像を再生できません。Microsoft Store の「HEVC ビデオ拡張機能」を入れてからお試しください'],
  VIDEO_CONVERT_FAILED: ['转换这段视频时出错了', 'Something went wrong converting this video', '動画の変換に失敗しました'],
  VIDEO_FILE_MISSING: ['文件不在原来的位置了', 'The file is no longer where it was', 'ファイルが元の場所にありません'],
  VIDEO_FOLDER_EMPTY: ['这个文件夹里没有视频', 'There are no videos in this folder', 'このフォルダーに動画はありません'],
  VIDEO_PATH_INVALID: ['打不开这个位置', 'That location cannot be opened', 'この場所は開けません'],
  VIDEO_SUBTITLE_EMPTY: ['这个文件里没有读到字幕', 'No subtitles found in this file', 'このファイルから字幕を読み取れませんでした'],
  VIDEO_SUBTITLE_FORMAT: ['字幕只认 srt、vtt、ass', 'Subtitles have to be srt, vtt or ass', '字幕は srt・vtt・ass に対応しています'],
  VIDEO_SUBTITLE_SIZE: ['字幕文件太大了', 'The subtitle file is too large', '字幕ファイルが大きすぎます'],
  VIDEO_SUBTITLE_MISSING: ['这条字幕不在了', 'That subtitle track is gone', 'この字幕はもうありません'],
  VIDEO_SERVER_AUTH: ['用户名或密码不对，或者登录过期了。重新连接一次', 'Wrong user name or password, or the sign-in has expired. Connect again.', 'ユーザー名かパスワードが違うか、ログインの期限が切れています。もう一度接続してください'],
  VIDEO_SERVER_OFFLINE: ['连不上服务器，看看它开着没有、地址对不对', 'Could not reach the server. Check that it is running and the address is right.', 'サーバーにつながりません。起動しているか、アドレスが正しいか確認してください'],
  VIDEO_SERVER_ADDRESS: ['服务器地址不对', 'That server address is not valid', 'サーバーのアドレスが正しくありません'],
  VIDEO_SERVER_CERT: ['服务器的证书不可信，没有连接', 'The server’s certificate is not trusted, so MeguLit did not connect', 'サーバーの証明書を信頼できないため、接続しませんでした'],
  VIDEO_SERVER_INSECURE: ['外网的 http 地址不加密，换成 https 再连', 'This http address is not encrypted. Use https instead.', 'この http アドレスは暗号化されていません。https を使ってください'],
  VIDEO_SERVER_GONE: ['服务器上找不到这一项了', 'The server no longer has this', 'サーバーに見つかりませんでした'],
  VIDEO_SERVER_VAULT: ['这台电脑的密钥存储打不开，登录没能保存', 'This PC’s key store could not be opened, so the sign-in was not saved', 'このパソコンのキー保管庫を開けず、ログインを保存できませんでした'],
  VIDEO_SERVER_RESPONSE: ['服务器的回答看不懂，确认一下它是 Jellyfin 还是 Emby', 'The server’s answer made no sense. Check whether it is Jellyfin or Emby.', 'サーバーの応答を読み取れません。Jellyfin か Emby かを確認してください'],
  VIDEO_SERVER_MOVED: ['服务器把请求转到了别的地址，直接填那个地址', 'The server sent MeguLit on to another address. Enter that one instead.', 'サーバーが別のアドレスへ転送しました。転送先のアドレスを入力してください'],
  VIDEO_SERVER_SIZE: ['服务器给的内容太大了，没有再读下去', 'The server sent too much data, so MeguLit stopped reading', 'サーバーから届いたデータが大きすぎるため、読み込みを止めました'],
  VIDEO_STREAM_OFFLINE: ['和对方的连接断了，再试一次', 'The connection was lost. Try again.', '接続が切れました。もう一度お試しください'],
  VIDEO_STREAM_REFUSED: ['对方不让取这段视频', 'The other side refused to send this video', '相手がこの動画の送信を拒否しました'],
  VIDEO_STREAM_ORIGIN: ['视频地址指到了别处，没有打开', 'The video address pointed somewhere else, so it was not opened', '動画のアドレスが別の場所を指していたため、開きませんでした'],
  VIDEO_STREAM_TYPE: ['对方给的不是视频', 'What came back is not a video', '届いたのは動画ではありませんでした'],
  VIDEO_STREAM_SIZE: ['这个视频的分段清单太长了，放不了', 'This video’s list of segments is too long to play', 'この動画の分割リストが長すぎて再生できません'],
  VIDEO_SERVICE_ADDRESS: ['服务地址不对，要以 http 开头', 'That service address is not valid. It has to start with http.', 'サービスのアドレスが正しくありません。http から始めてください'],
  VIDEO_SERVICE_PRIVATE: ['外网的服务要用 https 开头的地址', 'A service outside your network has to use https', 'LAN の外のサービスには https のアドレスが必要です'],
  VIDEO_SERVICE_OFFLINE: ['连不上这个视频服务，看看它开着没有', 'Could not reach the video service. Check that it is running.', '動画サービスにつながりません。起動しているか確認してください'],
  VIDEO_SERVICE_TIMEOUT: ['视频服务太久没有回答', 'The video service took too long to answer', '動画サービスの応答がありませんでした'],
  VIDEO_SERVICE_PROTOCOL: ['这个地址上不是 MeguLit 的视频服务', 'There is no MeguLit video service at that address', 'このアドレスには MeguLit 用の動画サービスがありません'],
  VIDEO_SERVICE_VERSION: ['这个服务的协议版本对不上，更新 MeguLit 或者这个服务', 'The service speaks a different protocol version. Update MeguLit or the service.', 'サービスのプロトコルのバージョンが合いません。MeguLit かサービスを更新してください'],
  VIDEO_SERVICE_ORIGIN: ['服务给的地址指到了别处，没有打开', 'The service pointed somewhere else, so it was not opened', 'サービスが別の場所を指していたため、開きませんでした'],
  VIDEO_SERVICE_SIZE: ['服务返回的内容太大了', 'The service sent too much data', 'サービスから届いたデータが大きすぎます'],
  VIDEO_SERVICE_RESPONSE: ['服务返回的内容看不懂', 'The service’s answer made no sense', 'サービスの応答を読み取れません'],
  VIDEO_DAV_RESPONSE: ['这个地址上没有 WebDAV，确认一下路径', 'There is no WebDAV at that address. Check the path.', 'このアドレスに WebDAV がありません。パスを確認してください'],
  VIDEO_LIST_ADDRESS: ['填一个 http 开头的地址，或者选一个文件', 'Enter an address starting with http, or choose a file', 'http で始まるアドレスを入力するか、ファイルを選んでください'],
  VIDEO_LIST_FORMAT: ['这里面不是 M3U 列表', 'That is not an M3U list', 'M3U のリストではありません'],
  VIDEO_LIST_STREAM: ['这是一个视频，不是列表。直接贴到上面的框里播', 'That is one video, not a list. Paste it into the box at the top to play it.', 'リストではなく 1 本の動画です。上の欄に貼り付けて再生してください'],
  VIDEO_LIST_SIZE: ['这份列表太大了，没有读', 'That list is too large, so it was not read', 'リストが大きすぎるため、読み込みませんでした'],
  VIDEO_LIST_GONE: ['列表里没有这一条了', 'The list no longer has this one', 'リストにこの項目はもうありません'],
  VIDEO_LINK_M3U: ['这是一份视频列表，从「添加来源」里的 M3U 加进来', 'That is a list of videos. Add it under “Add a source”, M3U.', '動画のリストです。「追加元を増やす」の M3U から追加してください'],
  VIDEO_NO_EPISODES: ['这一部里没有能播的分集', 'There is nothing to play in this one', '再生できるエピソードがありません'],
  VIDEO_NOT_FOUND: ['这部视频已经不在库里了', 'This video is no longer in your library', 'この動画はもうライブラリにありません'],
  VIDEO_EPISODE_NOT_FOUND: ['这一集找不到了', 'That episode could not be found', 'このエピソードは見つかりません'],
  VIDEO_LINK_LIST: ['这是一串视频的列表，贴其中一集的链接', 'That is a list of videos. Paste the link of one episode.', '動画の一覧のリンクです。見たい話のリンクを貼り付けてください'],
  VIDEO_SOURCE_PAUSED: ['这个地方连着出错，先停一下。想再试就点一下', 'It kept failing, so MeguLit stopped asking. Try again when you like.', 'エラーが続いたので、いったん止めました。もう一度試すときは押してください'],
  VIDEO_SOURCE_SLOW: ['对方太久没有回应', 'The other side took too long to answer', '相手からの応答が遅すぎます'],
  VIDEO_SOURCE_BROKEN: ['对方给的内容不对，没有再读下去', 'The other side sent something broken, so MeguLit stopped reading', '相手から届いた内容が壊れているため、読み込みを止めました'],
  VIDEO_RELOCATE_MISMATCH: ['这里没有原来那几集', 'The episodes are not in there', '元のエピソードが見つかりません'],
  VIDEO_JOIN_INVALID: ['这一条放不进去', 'This one cannot be moved there', 'この動画は入れられません'],
  VIDEO_INFO_OFFLINE: ['现在查不到资料，过一会儿再试', 'Could not look it up right now. Try again later.', '今は情報を取得できません。しばらくしてからお試しください'],
  VIDEO_PAGE_UNKNOWN: ['没能从这个网页里认出视频', 'No video could be found on that page', 'このページから動画を見つけられませんでした'],
  VIDEO_PAGE_LOGIN: ['这个网页要登录才能看', 'You have to be signed in to watch that page', 'このページはログインしないと見られません'],
  VIDEO_PAGE_DRM: ['这个视频有版权保护，这里放不了', 'This video is copy-protected and cannot be played here', 'この動画は著作権保護されているため、再生できません'],
  VIDEO_PAGE_REGION: ['这个视频在你所在的地区看不了', 'This video is not available in your region', 'お住まいの地域では見られない動画です'],
  VIDEO_PAGE_GONE: ['这个视频已经不在了', 'This video is gone', 'この動画はもうありません'],
  VIDEO_PAGE_TIMEOUT: ['认了很久没认出来，再试一次', 'That took too long. Try again.', '時間がかかりすぎました。もう一度お試しください'],
  VIDEO_PAGE_SIZE: ['这个网页给的内容太大了', 'That page sent too much data', 'ページから届いたデータが大きすぎます'],
  VIDEO_PAGE_COMPONENT: ['播放网页里的视频需要先装一个小组件', 'Playing videos from web pages needs a small add-on first', 'ウェブページの動画を再生するには小さな部品が必要です'],
  VIDEO_PAGE_COMPONENT_SYSTEM: ['这台电脑运行不了这个组件', 'This PC cannot run the add-on', 'このパソコンでは部品を実行できません'],
  VIDEO_PAGE_COMPONENT_OFFLINE: ['组件没下载下来，检查一下网络', 'The add-on could not be downloaded. Check your connection.', '部品をダウンロードできませんでした。ネットワークを確認してください'],
  VIDEO_PAGE_COMPONENT_BROKEN: ['下载的组件和官方的不一样，没有装', 'The download did not match the official one, so it was not installed', 'ダウンロードした部品が公式のものと一致しないため、入れませんでした'],
  VIDEO_PAGE_COMPONENT_BUSY: ['组件正在用，看完再试', 'The add-on is in use. Try again after watching.', '部品を使用中です。見終わってからお試しください'],
  VIDEO_TITLE_INVALID: ['名字不能空着', 'The name cannot be empty', '名前を入力してください']
};
const LOCALES = ['zh', 'en', 'ja'];
const FALLBACK = ['没能播出来，再试一次', 'Could not play it. Try again.', '再生できませんでした。もう一度お試しください'];
const localeOf = locale => LOCALES.includes(locale) ? locale : 'zh';
export const videoWords = locale => WORDS[localeOf(locale)];
export const videoError = (error, locale) => (ERRORS[typeof error === 'string' ? error : error?.message] || FALLBACK)[LOCALES.indexOf(localeOf(locale))];
const LANGUAGES = {};
/* 语言的名字：日语、英语… */
export function languageName(tag, locale) {
  try { return (LANGUAGES[localeOf(locale)] ??= new Intl.DisplayNames([localeOf(locale) === 'zh' ? 'zh-Hans' : localeOf(locale)], { type: 'language' })).of(tag); } catch { return tag; }
}
export const videoTexts = { WORDS, ERRORS };

export function clock(value) {
  const all = Math.max(0, Math.floor(Number(value) || 0)), hours = Math.floor(all / 3600), pad = number => String(number).padStart(2, '0');
  return (hours ? hours + ':' + pad(Math.floor(all / 60) % 60) : Math.floor(all / 60)) + ':' + pad(all % 60);
}
/* 轨道名字：服务给的名字优先，没有名字写语言，再没有就写第几条 */
export function trackName(track, locale, index, kind = 'track') {
  const w = videoWords(locale), language = track.language ? languageName(track.language, locale) : '', name = track.label || track.name || '';
  /* 名字本身就是语言名（日本語、Japanese）时不再注一遍 */
  if (/^(日本語|日语|日語|Japanese|中文|汉语|漢語|国语|國語|简体中文|繁體中文|Chinese|English|英语|英語|한국어|Korean)$/i.test(name)) return language || name;
  return [language || name || w[kind](index + 1), language && !language.includes(name) ? name : ''].filter(Boolean).join(' · ');
}
/* 一集的名字：界面语言的（Bangumi 查到的）优先，没有才用来源自己写的。前面带着的序号去掉；贴的链接和本地文件写的是文件名，有集数就只说第几集 */
const SAID = { zh: 'cn', ja: 'name' };
const entryOf = (one, work) => Number.isFinite(one.number) && work.info?.episodes?.find(row => row.n === one.number);
export function episodeName(one, work, locale) {
  const known = entryOf(one, work)?.[SAID[locale]], numbered = Number.isFinite(one.number);
  if (known) return known;
  if (numbered && ['link', 'local', 'dav', 'list'].includes(work.source)) return videoWords(locale).episodeNumber(one.number);
  return numbered ? one.title.replace(new RegExp(`^0*${one.number}\\s*[.．、:：-]\\s*`), '') || one.title : one.title;
}
const chinese = text => /\p{Script=Han}/u.test(text) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
const inOwn = (own, found, locale) => locale === 'zh' && found && !chinese(own) && (chinese(found) || !own) ? found : own;
export const episodeAbout = (one, work, locale) => inOwn(one.about, entryOf(one, work)?.about, locale);
export const workSummary = (work, locale) => inOwn(work.summary, work.info?.summary, locale);
