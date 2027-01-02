'use strict';
/* Words whose reading SudachiDict cannot tell from the word alone, read from the words around them (readingSource 'context').
   Run in LocalLearning.tokenize, so furigana, the speech button and lookup share the reading.

   生 (#1123, user 2026-11-24: 生に縋ろう annotated なまにすがろう, it is せいにすがろう): SudachiDict gives the lone noun 生
   its 形状詞 reading ナマ everywhere. Life (せい) is the noun taking を / に / へ (生を受ける, 生に縋る, 生への執着), or が / は / も /
   と after の (人の生は短い). Raw (なま) is 生で, 生の + noun (生の声), an order (生をもう１つ), a compound (生ビール, one token) and every other place.
   Checked on 3522 game lines with these patterns: 52 of 53 生 changes right (the order above was the one wrong).
   人気 (ひとけ): のない / の無い / の少ない / の絶えた is the presence of people (人気のない廊下); 人気がない stays にんき (not popular).
   Only these patterns: a rule that guesses more turns right readings wrong.

   Phrases (user 2026-11-26: 何時の間にか annotated なんじのあいだ, it is いつのまにか) are JMdict words; LocalLearning.dictionaryWords
   joins the tokens of any JMdict word before this runs (何時の間にか, いつの間にっ, 一寸 from 一 + 寸), so no phrase is listed here.
   何 is なに wherever it is the pronoun and nothing said with it needs なん (何を, 何か, 何、, 何その顔, 何してるの, 何食べる): see saidNan.
   SudachiDict reads the pronoun ナン everywhere. JMdict lists なにか first for 何か; a writer who means なんか writes it in kana (308,573
   lines of 11 games: なんか 2241 times, なにか 1201). 言う read ゆう by SudachiDict is いう, the reading JMdict lists first
   (って言う, と言うか); ゆう is how it is said, and a writer who means ゆう writes it in kana.
   何時 alone is いつ (when) or なんじ (what time); SudachiDict reads it イツ or ナンドキ, which is never the clock time of today.
   It is なんじ only where the time of day is plain: 今(、/は/って) 何時, 何日の / 明日の 何時, 何時？ / 何時だ。 / 何時だと思ってる,
   何時くらい, 何時に + anything but なる / も / は (何時に寝た, but 何時になったら is いつ), 何時の便 / 電車, 何時から何時まで.
   何時でも is いつ. Everything else keeps the reading SudachiDict gave (何時も, 何時か, 何時まで, 何時頃 are JMdict words read いつ…).
   Also: 彼処 アスコ is あそこ (the reading the reader knows), 矢張 ヤバリ (逆転裁判's 矢張政志) is やはり, 一寸 before たり, or の + 虫 / 光陰 / 先 / 身, is
   いっすん (一寸たりとも), 出来 シュッタイ before an ending (料理出来なくない) is でき.
   SudachiDict already reads 何処 何故 其処 此処 一寸(adverb) 兎に角 矢張り 流石 呉々も 可笑しい 出来る 所謂 暫く 勿論 成程 一体 right.
   立ち上る is たちのぼる (smoke, steam, a smell), and so SudachiDict and JMdict read it; older novels also write 立ち上がる so (私は驚いて
   立ち上った). It is たちあがる only where the subject is a person (standsUp): the nearest が / は / も before it in the sentence follows
   a person word, the verb does not modify a noun (彼は立ち上る煙を見た) and does not go on to rise or vanish (立ち上って消えてゆく).
   All 43 game lines with it stay たちのぼる, 4 of the 5 in novels become たちあがる (the fifth has a katakana name SudachiDict does not know).
   Checked on 10083 lines from 54 games (E:\MeguLit\data\original-text, every line with one of these words, 出来 lines sampled):
   263 tokens changed, none wrong (間→ま 7, 何時→なんじ 137, 何時→いつ 1, 矢張 112, 彼処 4, 一寸 1, 出来 1); the details are in
   validation/context-reading.test.cjs. */
const kanaOf = s => [...String(s || '')].map(c => { const n = c.codePointAt(0); return n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : c; }).join('');
const touches = (a, b) => !!a && !!b && (!Number.isInteger(a.end) || !Number.isInteger(b.start) || a.end === b.start);
const surf = t => String(t?.surface || '');
const fixed = t => !t || typeof t.surface !== 'string' || t.readingSource === 'name' || t.readingSource === 'number' || t.readingSource === 'game';

/* Words SudachiDict gives a reading that is not the one said today, wherever they stand: 明後日 みょうごにち, 素性 そせい, 正気 せいき,
   一物 いちぶつ; and じ where the word is written ぢ (身近 is み + ちか). Against the ruby printed in 1,636 Aozora Bunko files:
   跫音 あしおと 280 of 283, 明後日 あさって 73 of 77, 素性 すじょう 45 of 48, 一物 いちもつ 13 of 16, 頭数 あたまかず 5 of 6. */
const SAID = [
  ['間近', 'まじか', 'まぢか', [0, 1]], ['身近', 'みじか', 'みぢか', [0]], ['手近', 'てじか', 'てぢか'], ['鼻血', 'はなじ', 'はなぢ', [0]],
  ['明後日', 'みょうごにち', 'あさって', [2]], ['昼飯', 'ちゅうはん', 'ひるめし', [0]], ['正気', 'せいき', 'しょうき', [0, 1]],
  ['一物', 'いちぶつ', 'いちもつ'], ['跫音', 'きょうおん', 'あしおと', [0, 3, 4]], ['転生', 'てんしょう', 'てんせい', [0]], ['近々', 'ちかじか', 'ちかぢか'],
].map(([surface, from, to, pitch]) => ({ surface, from, to, pitch, alone: true, when: () => true }));
/* 城内, inside the castle: SudachiDict takes it for the surname きうち before は, の, で, a mark or nothing (城内の兵士, 城内は騒然), and has じょうない only before に, へ, を.
   It is the surname where a person is plainly meant: 城内さん, 城内君, 城内先生, 城内 + a given name. A character of that name comes with the game's own reading. */
const CALLED = /^(?:さん|ちゃん|くん|君|様|さま|氏|殿|先生|先輩|後輩|教授|博士|課長|部長|社長|家)$/;
const CASTLE = { surface: '城内', from: 'きうち', to: 'じょうない', pitch: [1], alone: true, when: (prev, next) => !CALLED.test(surf(next)) && next?.grammar?.[2] !== '人名',
  as: { pos: '名詞', grammar: ['名詞', '普通名詞', '一般', '*', '*', '*'] } };

/* 西館, the west building: SudachiDict has it only as the surname にしだて (and 北館 as きただて), beside 東館 ひがしかん and 南館 みなみかん. It is the surname
   where a person is plainly meant, like 城内 */
const WINGS = [['東館', 'ひがしだて', 'ひがしかん'], ['西館', 'にしだて', 'にしかん'], ['南館', 'みなみだて', 'みなみかん'], ['北館', 'きただて', 'きたかん']]
  .map(([surface, from, to]) => ({ ...CASTLE, surface, from, to, pitch: [] }));

/* 何 stays なん:
   - before a counter or a noun (何匹, 何種類; 何色 is a word of its own), also where SudachiDict takes the counter for a verb (何｜回し｜た,
     何｜発し｜た) or an adjective (何クール), and in 何か国語;
   - before a particle or an ending that starts with t / d / n (何で, 何だ, 何の, 何と, 何つった), before じゃ, や, っす, す, っつう and the
     particles ぞ, ば, ばい (何じゃそりゃ, 何やねん, 何やそれ, 何すか, 何ぞ), in either kana (何スか, 何ンだ);
   - before だ, です, な after a pause (何……だと, 何、ですって), and 何……でもない;
   - as a digit (3対何, 十何; not after a count: 三人何を話してた).
   何やんだ and 何やろう are 何(を)やる.
   何やかや is なにやかや. Everything else (か, を, a verb, an adjective, an adverb, a mark, the end of the line) follows なに. */
const WORDS = new Set(['動詞', '形容詞', '形状詞', '副詞', '連体詞', '代名詞', '接続詞', '補助記号']);
const PAUSE = /^[…‥．.―—─ー～〜、，,。っッ\s]*$/; // SudachiDict splits … into three tokens, two of them empty
function saidNan(tokens, i) {
  const at = k => touches(tokens[k - 1], tokens[k]) ? tokens[k] : null, prev = i > 0 && at(i) ? tokens[i - 1] : null;
  if (/^(?:対|[0-9０-９一二三四五六七八九十百千]+)$/.test(surf(prev))) return true;
  const next = at(i + 1);
  if (!next) return false;
  const [kind] = next.grammar || [], n = kanaOf(surf(next)), after = kanaOf(surf(at(i + 2)));
  if (PAUSE.test(surf(next))) {
    let k = i + 1;
    while (at(k) && PAUSE.test(surf(tokens[k]))) k++;
    const said = kanaOf(surf(at(k)));
    if (said === 'で' && kanaOf(surf(at(k + 1))) === 'も') return /^(?:な|無|ね[えぇ])/.test(kanaOf(surf(at(k + 2))));
    return at(k)?.grammar?.[0] === '助動詞' && /^(?:だ|で|な$)/.test(said);
  }
  if (/^(?:回[しせ]|点し|着し|発[しす]|倍す)/.test(n) || n === 'くーる') return true;
  // なのっ, のっ, だーっ, じゃぁ, やとっ: an ending drawn out or cut short, which SudachiDict takes for a verb, an adverb or a conjunction
  if (/^(?:な?のっ|だー|じゃ|やとっ)/.test(n)) return true;
  if (WORDS.has(kind)) return false;
  if (!['助詞', '助動詞', '感動詞'].includes(kind)) return n !== 'さ';
  if (n === 'か') return after === '国語' && surf(at(i + 3)) !== 'の';
  if (n === 'に') return /^も/.test(after); // 何に使う is なにに, 何にもない is なんにも
  if (/^か[国月所条]/.test(n) || /^[たちつてとだぢづでどなにぬねのん]/.test(n)) return true;
  if (/^(?:じゃ|っ[すつち]|ぞ$|ばい?$)/.test(n)) return true;
  if (n === 'す') return after === 'か' || after === 'よ';
  if (n === 'やろう' || n === 'や' && after === 'ん' && kanaOf(surf(at(i + 3))) === 'だ') return false;
  return /^や/.test(n) && (kind === '助動詞' || n === 'や') && !/^か/.test(after);
}

/* 中 after a place, a body part, a season or the people around one means all over it and is じゅう (教室中に響く, 部屋中, 夏中). SudachiDict
   has a few of these as words (世界中, 日本中, 一日中) and reads every other one ちゅう, which is "during" (授業中, 試合中).
   A one-kanji place that makes another word with 中 stays out: 市中 しちゅう, 館中, 車中. What one does stays ちゅう though it ends like a place
   (閉店中, 入寮中, 没頭中, 見まわり中), and so does one of so many (五クラス中四位, 全部屋中); 教室中ほど is なかほど. */
const ALL_OVER = /(?:教室|部屋|[校構店車船艦園院社室]内|校舎|校庭|廊下|屋敷|クラス|学年|学[園校院]|寮|病院|(?<![出入退全])店|商店街|広場|広間|[^開閉満空]室|(?<!オーバー)ホール|グラウンド|食堂|酒場|教会|工場|宮殿|会[場社]|公園|神社|ホテル|旅館|ビル|マンション|アパート|デパート|[書育]館|基地|隠れ里|都市|大陸|宇宙|地球|惑星|王[国都宮]|帝国|^周り|^まわり|周囲|近所|親戚|家族|背中|^頭|^[春夏秋冬])$/;
function allOver(prev, next, tokens, i) {
  if (!ALL_OVER.test(surf(prev)) || prev.grammar?.[2] === 'サ変可能' || surf(prev) === '周り' && prev.grammar?.[0] === '接尾辞' || /^(?:程|ほど)$/.test(surf(next))) return false;
  const count = tokens[i - 2];
  return !(touches(count, prev) && (/^[全在]$/.test(surf(count)) || count.grammar?.[1] === '数詞'));
}

/* 金 alone: SudachiDict reads it きん (gold) in half of the lines about money. It is かね only where a word beside it says so:
   - what is done with money comes next (金がない, 金を払う, 金が足りない, 金と女);
   - 金の before what costs or lasts, or before what money has (金のかかる, 金の話, 金の力).
   A line without such a word stays as it is: 金の髪, 金で飾る, 沈黙は金, 金は休み. So does a compound (解雇金, 金ボタン), a day of the week
   (月、水、金はない) and a line that names silver or a mine. */
const SPENT = /^(?:ない|無い|ねえ|ねぇ|無し|なし|ある|有る|いる|要る|はいる|欲しい|ほしい|払う|払える|支払う|返す|返せる|貸す|借りる|稼ぐ|渡す|くれる|貰う|もらう|やる|あげる|よこす|寄越す|寄こす|奪う|盗む|積む|出す|払い込む|振り込む|巻き上げる|貯まる|貯める|溜まる|溜める|使う|使える|かかる|掛かる|かける|足りる|困る|尽きる|失う|無くす|なくす|立て替える|立替える|入れる|下ろす|持つ|持てる|持ち逃げ|必要|大事|大切|余裕|腐る|底|積もる|ちょうだい|頂戴|借金|権力|地位|名誉|暴力|女|時間|命|頼る|買う|買える|雇う|釣る|動く)$/;
const COSTS = /^(?:かかる|掛かる|続く|ない|無い|ねえ|ねぇ|ある|要る|いる|足りる|絡む|話|力|チカラ|流れ|ため|為|無駄|無駄遣い|問題|心配|使い道|使い方|工面|貸し借り|やり取り|やりとり|出所|匂い|臭い|切れ目|管理|こと|事|価値|計算|勘定|亡者|奴隷|都合|余裕|支払い|回収|代わり|額|当て|あて|アテ)$/;
function isMoney(prev, next, after, tokens, i) {
  if (is(prev, '名詞', '接頭辞') && prev.grammar[2] !== '副詞可能' && !surf(prev).endsWith('度') || /^[月火水木土日]$/.test(surf(tokens[i - 2]))) return false;
  if (/銀(?!行)|銅|金鉱|砂金|純金|鉱[山石脈]/.test(tokens.slice(Math.max(0, i - 12), i + 12).map(surf).join(''))) return false;
  if (surf(next) === 'の') return COSTS.test(after?.base_form || '');
  if (surf(tokens[i - 2]) === '沈黙') return false;
  // the first word after 金 that is no particle or pause
  let k = i + 1;
  while (is(tokens[k], '助詞', '副詞', '助動詞', '連体詞', '接続詞') && !SPENT.test(tokens[k].base_form || '') || /^[、，…]+$/.test(surf(tokens[k]))) k++;
  // 金がいない is a person or a day (居る, not 要る), 金が使われた指輪 the metal and 金は時間ある Friday
  if (/^い$/.test(surf(tokens[k])) || /^使わ/.test(surf(tokens[k])) && /^れ/.test(surf(tokens[k + 1])) || surf(next) === 'は' && surf(tokens[k]) === '時間') return false;
  return SPENT.test(tokens[k]?.base_form || '');
}

/* 側 alone: SudachiDict always reads がわ, a side (反対側, 教える側, 弱者の側に立つ, 責任は俺の側にある). It is そば, close by, where
   - nothing says which side it is and something is, comes or leaves there (側にいて, ずっと側にいる, 顔が側にある);
   - somebody stays with one person, comes to or leaves them (俺の側にいる, 彼女の側を離れる);
   - 言った側から is そばから, no sooner than. */
const STAY = /^(?:いる|いれる|いられる|居る|居れる|おる|置く|おく|寄る|来る|くる|くれる|行く|いく|控える|座る|寝る|寄り添う|駆け寄る|歩み寄る|近寄る|近づく|近付く|いらっしゃる|仕える|付き添う|戻る)$/;
const LEAVE = /^(?:離れる|はなれる|離す)$/;
/* 駅の側に住む, 駅の側の交番: near it. 学校の側に責任がある, 店の側の都合 are the side they are on */
const LANDMARK = /^(?:駅|学校|公園|病院|神社|教会|図書館|大学|ホテル)$/, SHOP = /^(?:交番|店|喫茶店|カフェ|本屋|コンビニ|アパート|マンション)$/;
/* nothing hangs on the verb: 忘れていく。, not 食べ方, 食べる楽しさ, 食べてもらう */
function lastSaid(tokens, i) {
  while (is(tokens[i], '助動詞') || /^(?:て|いる|いく|しまう)$/.test(tokens[i]?.base_form)) i++;
  return !tokens[i] || is(tokens[i], '補助記号') || /^(?:接続|終)助詞$/.test(tokens[i].grammar?.[1]) && surf(tokens[i + 1]) !== 'と'; // 散らかすなと怒られた
}
/* 聞いた側から忘れる: no sooner heard than forgotten. 見た側から言えば, 読む側から忘れられた作家 are the side of who sees or reads */
const NO_SOONER = /^(?:(?:聞く|覚える|習う|読む)忘れる|作る食べる|(?:片付ける|片づける)(?:散らかす|散らかる)|(?:洗う|拭く)(?:汚す|汚れる)|稼ぐ使う)$/;
function closeBy(prev, next, after, tokens, i) {
  const n = surf(next), p = surf(prev), verb = after?.base_form || '';
  if (n === 'から' && surf(tokens[i - 2]) === '言っ' && !/^[をに]$/.test(surf(tokens[i - 3])) && !/^[のはも]$/.test(surf(after)) && !/^(?:する|見る|みる|言う|いう)$/.test(verb)) return true;
  if (!prev || /^[「『（(、。，…！？!?―　 ]+$/.test(p) || is(prev, '副詞', '感動詞', '接続詞') || /^(?:いつも|何時も|今|いま|昔|普段|ふだん|毎日|毎晩|一生|たら|なら|ば)$/.test(p) || is(prev, '助詞') && /^(?:が|は|も|に|て|で|を)$/.test(p))
    return n === 'に' || n === 'へ' || n === 'で' || (n === 'を' || n === 'から') && LEAVE.test(verb);
  const did = is(prev, '動詞') ? prev : /^[ただ]$/.test(p) ? tokens[i - 2] : null;
  /* 作る側から食べる側へ, 北口ではなく駅の側に住む: one side against another */
  const against = tokens.some((t, k) => k !== i && /側$/.test(surf(t))) || /(?:で|じゃ)は?なく|挟んで|はさんで|分かれ|のうち|より(?:駅|学校|公園|病院|神社|教会|図書館|大学|ホテル)の側/.test(tokens.map(surf).join(''));
  if (did && n === 'から') {
    const k = tokens.findIndex((t, j) => j > i + 1 && (is(t, '動詞') || STOP.test(surf(t))));
    return NO_SOONER.test(did.base_form + tokens[k]?.base_form) && !against && !/^(?:先|最初|はじめ|初め)$/.test(surf(tokens[i - (did === prev ? 3 : 4)])) && !/^ら?れ/.test(surf(tokens[k + 1])) && lastSaid(tokens, k + 1);
  }
  if (LANDMARK.test(surf(tokens[i - 2]))) return !against && surf(tokens[i - 3]) !== 'の' && (n === 'に' && /^(?:住む|すむ|引っ越す|建つ)$/.test(verb) || n === 'を' && /^(?:通る|通りかかる)$/.test(verb) || n === 'まで' && /^(?:来る|行く)$/.test(verb) || n === 'の' && SHOP.test(surf(after)));
  // 俺たちの側, 労働者の側: the side they are on
  const who = tokens[i - 2];
  if (p !== 'の' || !(isPerson(who) || /^(?:[こそあ]いつ|あんた|センパイ)$/.test(surf(who))) || /(?:者|家|側|[達等]|たち|ども|人間|大人|我々|我ら)$/.test(surf(who))) return false;
  if (n === 'に' || n === 'へ') return /^やっ/.test(surf(after)) || STAY.test(surf(after) === 'は' ? tokens[i + 3]?.base_form || '' : verb);
  return (n === 'を' || n === 'から') && LEAVE.test(verb);
}

/* 身体, 空 and 表 alone: SudachiDict mostly reads them しんたい, そら and ひょう. The ruby printed in Aozora Bunko's texts (1636 files) says
   身体 is からだ 528 times and しんたい 5.
   身体 is しんたい only in front of the noun it makes a word with (身体機能, 身体データ), in 分身体, and in what laws and forms say (生命・身体, 身体の
   障害); 身体全体 and 身体ごと are からだ.
   空 is から, empty, where a thing becomes, is made or is so (皿が空になる, 箱は空だった) and before a container (空の弁当箱); 青い空になる, 上の空だ,
   外は空だった and somebody called 空 (私は空です) stay そら.
   表 is おもて where one goes out or something shows (表に出る, 感情を表に出す), in 表の顔, 表の看板 and beside 裏; トーナメント表, 次の表の通り
   and データを表に出す stay ひょう. */
const ownBody = (prev, next, after, tokens, i) => surf(prev) !== '分' && !(surf(tokens[i - 2]) === '生命' && /^(?:[、・･やと]|及び)$/.test(surf(prev))) && !/^(?:(?!全)\p{Script=Han}|(?:スキャン|データ|ステータス|パラメータ|テスト|チェック|サイズ))/u.test(surf(next)) &&
  !(/^[のに]$/.test(surf(next)) && surf(after) === '障害');
const CONTAINER = /(?:箱|缶|瓶|壜|びん|ビン|ボトル|グラス|コップ|カップ|ジョッキ|皿|器|椀|碗|杯|盃|鍋|袋|籠|カゴ|かご|樽|桶|バケツ|ケース|ポット|水筒|徳利|封筒|財布|鞄|カバン|バッグ|弁当|トレイ?|トレー|お盆|薬莢|弾倉|棺)$/;
/* 空の部屋, 空の椅子 may be the sky's or a girl's named そら: only with nobody or nothing in them. 青い空のタンク, 海と空のテープ are the sky */
const HOLDS = /(?:冷蔵庫|金庫|タンク|浴槽|胃|テープ)$/, HAD = /(?:部屋|ベッド|椅子|イス|棚|引き出し|引出し|ロッカー)$/;
const ABOVE = /^(?:上|うわ|外|前|先|下|頭上|向こう|窓|天井|足元|背景|視界|戦場|敵|空|の|もの|あれ|名)$/;
/* isPerson goes by the last character */
const THING = /(?:椅子|菓子|銚子|厨子|[神宮御]殿)$/;
function empty(prev, next, after, tokens, i) {
  const n = surf(next), p = surf(prev), a = after?.base_form || '', topic = /^[はがも]$/.test(p) ? tokens[i - 2] : null;
  if (n === 'の') {
    if (CONTAINER.test(surf(after))) return true;
    if (/(?:誰も(?:い|居)|(?<!も)何も(?:入ってい?|な)|(?:家具|荷物)[もの])な?い$|がらんと(?:した)?$/.test(tokens.slice(0, i).map(surf).join(''))) return HAD.test(surf(after)) || HOLDS.test(surf(after));
    if (/^(?:から|に入っ)/.test(surf(tokens[i + 3]) + surf(tokens[i + 4]))) return false; // 空の冷蔵庫から牛乳を取り出す
    return HOLDS.test(surf(after)) && !is(prev, '形容詞', '連体詞', '動詞', '助動詞') && !/^[のとや]$/.test(p);
  }
  if (n === 'に' && p === 'を' && surf(tokens[i - 2]) === '足') return false; // 足を空に走る
  if (surf(topic) === '名前' && p === 'は' && a !== 'できる' || isPerson(topic) && !THING.test(surf(topic)) && (n !== 'に' || tokens[i + 3]?.base_form === 'たい')) return false; // 私は空です, 僕は空になりたい
  if (n === 'に' && (/^(?:なる|する)$/.test(a) || a === 'できる' && p === 'を')) return !prev || is(prev, '補助記号', '副詞') || is(prev, '助詞') && p !== 'の' || prev.grammar?.[2] === '副詞可能'; // もうほとんど空になる
  return !!topic && !ABOVE.test(surf(topic)) && is(next, '助動詞');
}
/* 風 alone: SudachiDict guesses between かぜ, the wind, and ふう, a manner, before に, と and だ (風に舞う花びら かぜ, but 花びらが風に舞う, 風に揺れる,
   「風に舞う」 ふう; 2026-12-31, サクラノ詩（樱之诗）). A manner is always said of something: こんな風に, そういう風に, 平気な風に笑う. So it is かぜ
   - with no word that describes it in front (花びらが風に舞う, まだ風に寒さが残る, そのまま風と共に);
   - after a word that could describe either (春の風に, 冷たい風に, 吹き抜ける風に) where the sentence has the wind do something: 舞う, 揺れる, 髪が靡く;
   - after a verb that only the wind does (吹きつける風に).
   こんな, そんな, どんな, あんな, いう in front stay ふう, and so does the ending (今風, 都会風に). The other way round, 風を装う and といった風 are ふう */
const BLOWN = /^(?:舞う|舞い上がる|舞い散る|舞い踊る|揺れる|揺れ動く|揺らぐ|揺らめく|揺らす|揺する|吹く|吹き飛ぶ|乗る|乗せる|流れる|流す|散る|散らす|飛ぶ|飛ばす|消える|掻き消す|かき消す|溶ける|融ける|混じる|混ざる|紛れる|攫う|さらう|靡く|なびく|はためく|はためかす|翻る|晒す|さらす|煽る|あおる|運ぶ|逆らう|そよぐ|戦ぐ|震える|膨らむ|千切れる|当たる|あたる|撫でる|嬲る|なぶる|弄ぶ|押す|抗う|踊る|たなびく|漂う)$/;
const BLOWS = /^(?:吹|ふ[いきく]|唸|うな|そよ)/, SUCH = /^(?:こんな|そんな|あんな|どんな|こういう|そういう|ああいう|どういう|ある|いう|言う|云う|いった|言った|いっ|言っ)$/;
function wind(prev, next, after, tokens, i) {
  const suffix = is(tokens[i], '接尾辞');
  if (suffix) return !!prev && (is(prev, '副詞', '補助記号', '助詞') || surf(prev) === 'そのまま'); // そのまま風と共に
  if (!prev || is(prev, '補助記号', '副詞', '感動詞', '接続詞', '空白', '記号') || is(prev, '助詞') && !/^[のな]$/.test(surf(prev))) return true;
  if (SUCH.test(surf(prev)) || is(prev, '連体詞') || surf(prev) === 'た' && /^(?:いっ|言っ)$/.test(surf(tokens[i - 2]))) return false;
  if (is(prev, '動詞') && BLOWS.test(surf(prev)) || surf(prev) === 'た' && BLOWS.test(surf(tokens[i - 2]))) return true;
  if (is(prev, '形容詞') && /^(?:だ|です|が|を|も|、)/.test(surf(next))) return true; // いい風だ
  if (surf(next) !== 'に' || surf(prev) === 'な' && is(prev, '助動詞')) return false;
  for (let k = i + 2; k < Math.min(tokens.length, i + 8) && !STOP.test(surf(tokens[k])) && surf(tokens[k]) !== '、'; k++) if (is(tokens[k], '動詞')) return BLOWN.test(tokens[k].base_form || '');
  return false;
}
const manner = (prev, next, after, tokens, i) => surf(next) === 'を' && /^(?:装|よそお)/.test(surf(after)) || surf(prev) === 'た' && /^(?:いっ|言っ)$/.test(surf(tokens[i - 2])) && surf(tokens[i - 3]) === 'と';
const LISTED = /(?:データ|結果|数値|数字|(?<!価)値|項目|一覧|集計|合計|金額|成績|エクセル|Excel)$/;
const FRONT = /^(?:顔|道|看板|張り紙|貼り紙|扉|ドア|戸|門|入口|入り口|世界|社会|舞台|稼業)$/;
/* the front of what has two sides: 封筒の表に住所を書く, コインの表が出た (封筒の表に住所を入力する may be a table) */
function faced(tokens, i) {
  const what = surf(tokens[i - 2]), p = surf(tokens[i + 1]), then = tokens[i + 2], verb = tokens[i + 4]?.base_form;
  if (surf(tokens[i - 1]) !== 'の') return false;
  if (/^(?:コイン|硬貨)$/.test(what)) return p === 'が' && then?.base_form === '出る' && !named(tokens, i + 2);
  if (!/^(?:封筒|便箋|葉書|ハガキ|はがき|絵葉書|手紙|名刺)$/.test(what) || p !== 'に') return false;
  return then?.base_form === '書く' && /^(?:れ|て)$/.test(surf(tokens[i + 3])) || /^(?:住所|宛名|宛先|差出人|名前|切手)$/.test(surf(then)) && surf(tokens[i + 3]) === 'を' && /^(?:書く|貼る)$/.test(verb);
}
/* the street before the house: 表を歩く, 表が騒がしい, 表で物音がする. Not 表は雨、グラフは…, 表に車を停めていた時間を書く */
const STREET = new Map([['が', /^(?:騒がしい|騒々しい)$/], ['を', /^(?:歩く|掃く)$/], ['から', /^(?:入る|回る)$/], ['で', /^(?:遊ぶ|騒ぐ)$/]]);
/* the verb at k, with its た and ている, says which: 停めていた時間, 騒いだ回数 */
function named(tokens, k) {
  do k++; while (is(tokens[k], '助動詞') || /^[てで]$/.test(surf(tokens[k])) || /^(?:いる|ある)$/.test(tokens[k]?.base_form));
  return is(tokens[k], '名詞');
}
const ends = t => !t || /^(?!なら|など|より)[。！？!?…」』よねなぞわ]/.test(surf(t));
function street(tokens, i) {
  const n = surf(tokens[i + 1]), after = tokens[i + 2], a = after?.base_form, then = tokens[i + 3], last = tokens[i + 4]?.base_form;
  if (surf(tokens[i - 1]) === 'の') return false;
  if (STREET.get(n)?.test(a)) return !named(tokens, i + 2);
  if (n === 'は') return /^(?:寒い|暑い)$/.test(a) && ends(then);
  if (/^(?:で|から)$/.test(n) && /^(?:声|物音)$/.test(a)) return /^(?:する|聞こえる)$/.test(last) && !named(tokens, i + 4);
  if (n === 'を') return surf(tokens[i - 1]) === 'から' && surf(tokens[i - 2]) === '窓' && /^(?:見る|眺める|覗く)$/.test(a);
  if (n !== 'に' || named(tokens, i + 4)) return false;
  if (/^[誰何]$/.test(surf(after)) && surf(then) === 'か') return last === 'いる' && ends(tokens[i + 5]);
  return /^(?:車|バイク|自転車|タクシー|トラック)$/.test(surf(after)) && surf(then) === 'を' && /^(?:止める|停める)$/.test(last);
}
function outside(prev, next, after, tokens, i) {
  const n = surf(next), a = after?.base_form || '', p = surf(prev), before = surf(tokens[i - 2]), then = surf(tokens[i + 3]);
  if (is(prev, '名詞', '接尾辞') || is(prev, '動詞') && surf(prev) !== prev.base_form) return false; // シフト表, 読み取り表
  if (surf(after) === '裏' && /^[とかもやに]$/.test(n) || before === '裏' && /^[とかもや]$/.test(p)) return true;
  if (n !== 'の' && /^(?:この|その|どの)$/.test(p) || p === 'の' && /^(?:次|下|上|左|右|以下|下記|上記|別紙)$/.test(before) || /^[をがはの]$/.test(p) && LISTED.test(before)) return false;
  if (faced(tokens, i) || street(tokens, i)) return true;
  if (n === 'に' || n === 'へ') return /^(?:出る|でる|出す|出せる|出かける|出掛ける|飛び出す|飛び出る|回る|まわる|連れ出す)$/.test(a);
  if (n === 'の' && surf(after) === '通り') return /^(?:[をがはへも]|から|まで)$/.test(then) || then === 'で' && is(tokens[i + 3], '助詞') && is(tokens[i + 4], '名詞', '代名詞', '動詞') || then === 'に' && /^(?:出る|面する)$/.test(tokens[i + 4]?.base_form || ''); // 表の通りです: as the table says
  return n === 'の' ? FRONT.test(surf(after)) : n === 'で' && a === '待つ';
}

/* 額, 縁, 傍 and 大分 alone: SudachiDict mostly reads them がく, えん, かたわら and おおいた.
   額 is ひたい, the forehead, unless it is a sum (かなりの額, 額が足りない, a line that speaks of money) or a framed picture (壁の額, 額を飾る).
   縁 is ふち, the rim, after a thing that has one (ベッドの縁, 窓の縁); 何かの縁, 縁がない stay えん.
   In 畳の縁 it is へり, the cloth along a mat.
   傍 is そば with a particle of place; 傍から is はたから of one who only looks on (fromOutside).
   大分 is だいぶ unless a particle or a mark makes it the place (大分に行く, 大分の温泉). */
const FRAMED = /^(?:壁|絵|写真|油絵|木|金縁|山門|欄間|鴨居|床の間|座敷|書|楕円|正面|本堂|堂|廟|観音堂|寺|神社|絵像)$/;
/* what is done to a forehead, whatever else the line says: 額に汗, 額を押さえる */
const BROW = /^(?:手|掌|手のひら|汗|冷や汗|脂汗|指|指先|人差し指|唇|口|口づけ|口付け|くちづけ|キス|皺|しわ|シワ|皴|青筋|血管|傷|角|前髪|髪|熱|そっと|触れる|押さえる|押える|おさえる|抑える|拭う|拭く|ぬぐう|ふく|撫でる|なでる|小突く|こづく|突く|つつく|擦る|こする|叩く|たたく|寄せる|合わせる|くっつける|打ち付ける|ぶつける|擦りつける|かかる|掛かる|垂れる|浮かぶ|張り付く|押しつける|押し付ける|預ける|当てる|つける|付ける)$/;
/* done to a sum as well: 費用の額を抑える, 額をつける */
const EITHER = /^(?:つける|付ける|預ける|合わせる|抑える|当てる|かかる|掛かる)$/;
/* the words in front of a sum: とんでもない額, 提示された額, 家賃の額 */
const SUM = /(?:かなり|半分|[一二三四五六七八九十数]?倍|相当|全部|同じ|ぴったり|多く|少し|最低|最高|請求|残り|通常|当初|予定|予想|想定|規定|目標|希望|指定|程度|ほど|くらい|ぐらい|だけ|それなり|それ相応|けっこう|結構|莫大|膨大|法外|多大|巨大|高額|大変|十分|充分|妥当|適正|適当|わずか|僅か|必要|可能|厳しそう|桁違い|一回|一月|月々|毎月|言い値|[^っ]た分|賞品|保険|損害|被害|賭け|そう|好き)[のな]$|(?:とんでもない|途方もない|ものすごい|物凄い|まとまった|決まった|欲しい|ほしい|たいした|(?:示|指定|要求|請求|記載|入金|設定)(?:された|した|されている|されていた|してきた)|言われた|書かれた|書いてある|使った|使える|出せる|払う|払える|返せる|返せない|貰える|もらえる|貰った|もらった|稼いだ|借りた|稼げる|思える)$/;
const MONEY = /(?:金(?![髪色銀属魚])|円|億(?!劫)|給料|年俸|値段|貯|稼|払|課金|借り?た|請求|予算|料金|家賃|小遣い|お年玉|慰謝料|遺産|香典|小切手|通帳|値札|バイト代|資金|費用|ドル|収入|売上|寄付|報酬|税|割引|[万千]単?位?$)/;
const BRUSHED = /(?:髪|汗|埃|ほこり|雪|塵|砂|泥|露|手|血|注意|犠牲)$/;
const spendsMoney = (t, k, tokens) => is(t, '名詞', '動詞', '接尾辞') && MONEY.test(surf(t)) && !(/払/.test(surf(t)) && BRUSHED.test(surf(tokens[k - 2])));
function forehead(prev, next, after, tokens, i) {
  const n = surf(next), p = surf(prev), then = after?.base_form || '';
  if (/^[のな]$/.test(p) && FRAMED.test(surf(tokens[i - 2])) && kanaOf(tokens[i - 2].reading) !== 'じ') return false;
  /* 北辰という額, なんという額: not 痛いという額 */
  const called = p === 'いう' && (is(tokens[i - 3], '名詞', '代名詞') || /^[」』”]$/.test(surf(tokens[i - 3])));
  let before = '';
  for (let k = i - 1; k >= 0 && touches(tokens[k], tokens[k + 1]) && !is(tokens[k], '補助記号'); k--) before = surf(tokens[k]) + before;
  if (SUM.test(before) || prev?.pos === '連体詞' && !/^(?:[こそあ]の|我が|わが|大きな|小さな)$/.test(p)) return false; // 同じ額, そんな額
  if (/^(?:目標|希望|落札)$/.test(p) || p === '大きな' && EITHER.test(then)) return false;
  if (/^[にをへの]$/.test(n) && BROW.test(then) && !(EITHER.test(then) && tokens.some(spendsMoney))) return true;
  if (called || is(prev, '名詞', '接尾辞', '接頭辞') || p === 'が' && surf(tokens[i - 2]) === '額') return false; // 請求額, 額が額だ: what a sum
  if (/^(?:大きな|小さな)$/.test(p) || /壁[にの].*(?:掛|懸|かか|かけ)/.test(before)) return false;
  if (/^(?:なら|ならば|だけ|だと|なの|分)$/.test(n) || /^[がはもでをに]$/.test(n) && /^(?:額|違う|大きい|多い|少ない|高い|低い|高|大き|足りる|合う|増える|減る|増やす|減らす|上げる|下げる|問う|数える|跳ね上がる|変わる|決まる|決める|掛かる|かかる|懸かる|飾る|掛ける|懸ける|かける|入れる|入る|はいる|収める|収まる|納める|はめる|嵌める|のぼる|上る|昇る|達する|なる|よる|応ずる|応じる|見合う|見合った|外す|はずす|仰ぐ|見上げる|聞く|訊く|確認|計算|用意|払う|支払う|提示|請求|書く|言う)$/.test(then)) return false;
  if (n === 'の' && /^(?:絵|写真|小遣い|中|字|文字|裏|うら|ガラス|大小|問題)$/.test(surf(after))) return false;
  if (surf(tokens[i - 2]) === '壁' || surf(tokens[i + 2]) === '壁') return false; // 壁に額が, 額を壁に
  return !tokens.some(spendsMoney);
}
const RIM = /(?:ベッド|ベット|寝台|窓|窓枠|階段|石段|段々|皿|碗|椀|杯|盃|カップ|グラス|コップ|器|鍋|桶|樽|箱|机|テーブル|卓|池|湖|沼|川|崖|穴|溝|井戸|プール|湯船|湯槽|浴槽|バスタブ|風呂|炎|眼鏡|メガネ|レンズ|唇|停留所|帽子|屋根|屋上|火鉢|傷|傷口|[目眼瞼]|まぶた|紙|盆|壺|鏡|噴水|ソファー?|椅子|便器|ホーム|ステージ|舞台|船|舟|ボート|布団|棺|歩道)$/;
/* 小川の縁, a name; 手紙の縁, 二度目の縁: what brings people together */
const TIE = /^(?:手紙|楽器|.*[度代]目)$/;
const rim = (prev, next, after, tokens, i) => surf(prev) === 'の' && is(tokens[i - 2], '名詞', '接尾辞') && tokens[i - 2].grammar?.[1] !== '固有名詞' && RIM.test(surf(tokens[i - 2])) && !TIE.test(surf(tokens[i - 2])) || surf(next) === 'の' && /^(?:欠け|大きな|太い|細い)/.test(surf(after));
/* the words of the sentence of i before it */
const sentenceBefore = (tokens, i) => tokens.slice(tokens.slice(0, i).findLastIndex(t => STOP.test(surf(t))) + 1, i);
const LINK = ['助詞', '副詞', '接続詞', '感動詞', '補助記号'];
/* 傍から is はたから of one who only looks on or meddles from outside (実用日本語表現辞典): 傍からは恋人に見える, 俺って傍からどう見える, 傍から口を出すな. Close by it is そば, and so it stays where the
   sentence does not say: 俺の傍から離れるな, 傍から声をかける, 月は傍からどう見える, 妹が傍から口を出した. 傍から見る is a JMdict word, はたからみる, joined before this. */
const COUPLE = /^から(?:は、?)?[^、]*(?:(?:恋人|夫婦|兄妹|姉妹|兄弟|親子|カップル|漫才)(?:同士)?(?:の(?:よう|様)|みたい)?|をして(?:い)?る(?:よう|様|みたい))に(?:しか|も)?(?:見え|映)/;
const LOOKS = /^から(?:は、?)?[そど]う(?:見え|映)/, MEDDLES = /^から(?:あれこれ|いちいち|勝手に)?口を出(?:す(?:な(?![らり])|も?んじゃ|筋合い|のは簡単)|さ(?:ないで|れたくない))/;
function fromOutside(prev, next, after, tokens, i) {
  if (/^(?:すぐ|直ぐ)$/.test(surf(prev))) return false; // すぐ傍 is すぐそば
  const before = sentenceBefore(tokens, i), rest = restOf(tokens, i);
  if (MEDDLES.test(rest)) return before.every(t => is(t, ...LINK));
  if (/^から口を出す(?:。|$)/.test(rest)) return !before.length;
  if (surf(prev) === 'の' || tokens.slice(0, i).some(t => t.base_form === '見える')) return false; // ベンチの傍から, 遠くからは兄妹に見えたけど、傍からは恋人に見える
  return COUPLE.test(rest) || LOOKS.test(rest) && isPerson(before.findLast(t => !is(t, ...LINK)));
}
/* 傍から離れるな is そばから */
const besideIt = (prev, next, after) => /^(?:に|で|へ|を|は|まで)$/.test(surf(next)) || surf(next) === 'から' && surf(prev) === 'の' && /^(?:離れる|はなれる|離す|消える|居なくなる|いなくなる|去る|立ち去る|逃げる)$/.test(after?.base_form || '');

/* 生物 is なまもの, raw food, where the sentence tells how to keep it (生物は傷みやすい, 生物なのでお早めにお召し上がりください), that it upset a stomach, or that one does not eat it in
   summer or while pregnant. せいぶつ stays where it may be what lives or a lesson: 生物を食べる, 夏は生物が増える, もうすぐ生物だから、早めに食べよう. */
const EAT_SOON = 'お?早めにお?(?:召し|食べて(?:[。ね]|くだ|下さ|$))|冷蔵庫に(?:入れて|しまって)(?:おいて)?(?:[。ね]|くだ|下さ|$)';
const KEPT = new RegExp(`^の(?:賞味|消費)期限|^[はも](?:特に)?(?:傷みやす|傷みが早|日持ち)|^は(?:${EAT_SOON})`), RAW = new RegExp(`^(?:な(?:ので|んで|んだから)|だから|ですので)、?(?:${EAT_SOON})`);
const UPSET = /^を食べ(?:て|たせいで)(?:(?:お?腹|おなか)[をが]?(?:壊|こわ|下|痛)|食中毒)/, NOT_EATEN = /^を(?:そのまま)?食べ(?:(?:られ)?ない(?!と|(?!方|様)\p{Script=Han})|るな(?!ら)|ちゃ(?!う)|ては|るのは危)/u;
const SOMETIME = /^(?:昨日|昨夜|今朝|夏|夏場|旅先|妊娠中)$/;
function rawFood(prev, next, after, tokens, i) {
  if (prev && !is(prev, ...LINK) || surf(prev) === 'の') return false; // 古代生物, その生物, 深海の生物
  const rest = restOf(tokens, i), said = sentenceBefore(tokens, i).filter(t => !is(t, '助詞', '接続詞', '感動詞', '補助記号'));
  if (KEPT.test(rest) || RAW.test(rest) && said.every(t => /^(?:これ|こちら)$/.test(surf(t)))) return !tokens.some(t => /^(?:授業|実験)$/.test(surf(t))); // not もう生物だから, 次は生物なので
  return UPSET.test(rest) ? said.every(t => isPerson(t) || SOMETIME.test(surf(t))) : NOT_EATEN.test(rest) && said.length === 1 && SOMETIME.test(surf(said[0]));
}
/* 心中 is しんちゅう, what one has at heart, where it is guessed (心中を察する, 心中お察しします), told (心中を打ち明ける) or not calm, or somebody speaks or sighs in it (心中で呟いた); and
   しんじゅう, dying together, in 心中エンド and 心中でもする. SudachiDict goes by the word on either side and has it the other way round in these.
   Where it may be the deed it stays: 二人の心中を悟った, 例の心中は複雑だ, 太宰の心中も知らないの, オチは心中で叫んで終わる. */
const GUESSED = /^(?:[をはも、]|など|なんて)?お?察[しすせさ]|^は?いかばかり/, NOT_CALM = /^[はがも、]?穏やか(?:で[はも]?|じゃ)[なあい]/, MIXED = /^複雑(?:だ|で(?:す|し))/;
const TOLD = /^を(?:打ち明け(?!られ)|吐露|推し量|思いや|汲[んまみむ])/, SEEN = /^を(?:誰にも|簡単に)?(?:明か[さしすせそ]|悟られ|見(?:抜か|透かさ)れ)/;
const MINE = /^(?:俺|僕|私|自分)$/, KNOWN = /^(?:(?:も|など|なんて)知ら(?:ず|ない(?:で|くせ))|を見(?:抜|透か))/;
const WITHIN = /^で(?:そう)?(?:呟|つぶや|叫[んびぶ]|毒づ|舌打ち|溜息|ため息|苦笑|頷|詫び|嘆[いきく]|望ん)/;
function atHeart(prev, next, after, tokens, i) {
  if (is(prev, '名詞', '接尾辞')) return false; // 一家心中
  const rest = restOf(tokens, i), of = surf(prev) === 'の' ? tokens[i - 2] : null;
  if (GUESSED.test(rest)) return true;
  if (is(prev, '動詞', '助動詞', '形容詞', '連体詞')) return surf(prev) === 'そんな' && SEEN.test(rest); // 偽装した心中, この心中
  if (surf(prev) === 'と' && is(tokens[i - 2], '名詞', '代名詞', '接尾辞')) return false; // お前と心中
  if (MINE.test(surf(of)) && (SEEN.test(rest) || KNOWN.test(rest))) return true;
  if (of) return isPerson(of) && !/^(?:太宰|近松)$|[人者]$/.test(surf(of)) && surf(tokens[i - 3]) !== 'と' && (NOT_CALM.test(rest) || TOLD.test(rest) && !/^を打ち明け/.test(rest) || MIXED.test(rest.replace(/^は/, ''))); // not 二人の, 彼と彼女の
  if (NOT_CALM.test(rest) || TOLD.test(rest) || MIXED.test(rest)) return true;
  if (SEEN.test(rest)) return !tokens.some(t => /^(?:二人|ふたり)$/.test(surf(t)));
  const who = sentenceBefore(tokens, i).findLast(t => is(t, '名詞', '代名詞', '接尾辞'));
  return WITHIN.test(rest) && (!who || isPerson(who) && surf(who) !== '二人');
}
const together = (prev, next, after, tokens, i) => (/^なん[てか]$/.test(surf(next)) ? after : surf(next) + surf(after) === 'でも' && tokens[i + 3])?.base_form === 'する' || /^(?:エンド|ごっこ)/.test(restOf(tokens, i));

/* 大分 the place: 大分に行く, 大分空港, 大分、熊本 */
const properNoun = t => t?.grammar?.[1] === '固有名詞';
const quite = (prev, next, after, tokens, i) => !!next && !is(next, '助詞', '接尾辞') && !properNoun(next) && !/^(?:[県市駅産弁港]|空港|方面|出身|生まれ|育ち|名物|名産|土産|旅行|出張|大学|高校|中学|医大|市民|中央|新聞|川|グルメ|帰り|支店|支社|本社|工場|自動車道|ローカル|[。」』）)・！？!?].*)$/.test(surf(next))
  && !(/^[、,]$/.test(surf(next)) && properNoun(after)) && !(/^[、,]$/.test(surf(prev)) && properNoun(tokens[i - 2]));

/* the men who serve a lord: 御家中, 島津家中, 尾張藩の家中, 島津の家中じゃ (but 岡崎の家中じゃなくて), 家中一同, 家中の侍 */
function retainers(prev, next, after, tokens, i) {
  if (/^[御ご]$/.test(surf(prev)) || prev?.grammar?.[1] === '固有名詞') return true;
  const lord = surf(prev) === 'の' ? tokens[i - 2] : null;
  if (/藩$/.test(surf(lord)) || lord?.grammar?.[1] === '固有名詞' && surf(next) === 'じゃ' && /^終止形/.test(next.grammar?.[5])) return true;
  return /^(?:一同|一統|一般|屈指|随一)$/.test(surf(next)) || surf(next) === 'の' && /^(?:[者侍士]|武士|家臣|家老|若侍|方々|武芸|重臣|面々)/.test(surf(after));
}
/* 人気のない廊下 is ひとけ, nobody about; 人気のない歌手, 人気のない朝の番組 is にんき: the very next noun is who or what is liked. 人気のない作家の家 may be either */
const LIKED = /(?:歌手|俳優|女優|声優|タレント|アイドル|作家|画家|選手|力士|教授|教師|先生|監督|政治家|議員|候補者?|モデル|バンド|チーム|球団|キャラ|キャラクター|ヒロイン|番組|映画|ドラマ|アニメ|漫画|マンガ|小説|雑誌|作品|曲|ゲーム|ジャンル|商品|製品|メニュー|料理|授業|科目|講義|教科|スポーツ|競技|種目|職業|職種|アプリ|ブランド|車種|デザイン|銘柄|政策|政党)$/;
const HOUR = /^(?:夜|朝|昼|夕方|深夜|早朝|今|昔|当時)$/;
function unpopular(tokens, i) {
  let k = HOUR.test(surf(tokens[i])) && surf(tokens[i + 1]) === 'の' ? i + 2 : i, noun = surf(tokens[k]);
  while (is(tokens[k], '名詞') && is(tokens[k + 1], '名詞', '接尾辞')) noun += surf(tokens[++k]);
  return LIKED.test(noun) && /^(?:[がはをと、。！？!?」』]|だ|です|なら|って|)$/.test(surf(tokens[k + 1]));
}
/* 今日 is きょう, this day; こんにち, the present age, only where the line says so: 江戸時代から今日に至るまで, 今日における, 今日の国際社会.
   今日の日本 is こんにち where it was built or thrives (戦後の復興が今日の日本を作った, 今日の日本があるのは先人のおかげ).
   What may be either stays: 昨日から今日に至るまで, 今日に至るまで目を覚まさない, 今日の世界情勢, 今日では, 今日の日本は平和だ. */
const LONG_AGO = /(?:昔|古く|古来|太古|創業|創立|建国|開国|時代|世紀|明治|大正|昭和|戦前|戦後|(?:千[一二三四五六七八九十百]*|[1１][0-9０-９]{3})年)から$/;
const OTHER_DAY = /昨日|きのう|おととい|先週|明日|あした/;
function nowadays(prev, next, after, tokens, i) {
  const n = surf(next), a = surf(after), then = surf(tokens[i + 3]), text = tokens.slice(0, i).map(surf).join('');
  if (n === 'の') return /^(?:隆盛|繁栄|国際社会|日本社会)[はがをにもでと]|^日本(?:の(?:隆盛|繁栄|発展)(?:[はが]|を(?:支え|もたら|築|生))|があるの[はも][^。！？!?]*(?:おかげ|お陰|賜物|努力|犠牲)|を(?:作(?:り上|った(?:$|[。、のん人]))|築))/.test(tokens.slice(i + 2).map(surf).join(''));
  if (n !== 'に') return false;
  if (/^(?:おい|於い)$/.test(a)) return /^[はも]$/.test(surf(tokens[i + 4])) && !OTHER_DAY.test(tokens.map(surf).join(''));
  if (/^(?:おけ|於け)$/.test(a)) return then === 'る';
  return /^(?:至る|いたる)$/.test(after?.base_form) && LONG_AGO.test(text);
}
/* 分別 is ふんべつ, good sense, only where a word beside it is about judgement: whose it is (分別のある大人, 分別のつく年), what is told apart (善悪の分別) or a
   verb said of nothing else (分別をわきまえる, 分別に欠ける). A line about sorting rubbish need not name it (うちの町は分別がない), so 分別がある, 分別もない and
   分別する stay ぶんべつ, as SudachiDict reads them, and so does a line that names rubbish (分別のない人の袋は残される). */
const SENSIBLE = /^(?:人|大人|人間|男|女|子|子供|若者|者|年頃|歳)$/, JUDGED = /^(?:善悪|是非|理非|物事|後先)$/;
function goodSense(prev, next, after, tokens, i) {
  if (/ゴミ|ごみ|袋|回収/.test(tokens.map(surf).join(''))) return false;
  if (surf(prev) === 'の' && JUDGED.test(surf(tokens[i - 2]))) return true;
  if (surf(prev) === 'の') return false; // 缶の分別のない人
  const n = surf(next), a = after?.base_form, noun = surf(tokens[i + 3]);
  if (n === 'を') return /^(?:わきまえる|弁える|失う)$/.test(a);
  if (n === 'に') return a === '欠ける';
  if (n !== 'の') return /^(?:ある|ない)$/.test(next?.base_form) && SENSIBLE.test(surf(after));
  if (!/^(?:ある|有る|ない|無い|つく|付く)$/.test(a)) return false;
  return SENSIBLE.test(noun) || noun === '年' && /く$/.test(a) || /^(?:こと|事)$/.test(noun) && /[無な]い$/.test(a) && surf(tokens[i + 4]) === 'を' && /^(?:言う|いう|する)$/.test(tokens[i + 5]?.base_form);
}

/* 外の寒気, 北からの寒気, 冬の寒気を感じる: cold air. 夜の寒気が止まらない and 早朝から寒気を感じて、仕事を休んだ are a chill */
function coldAir(prev, next, after, tokens, i) {
  const of = surf(prev) === 'の', k = surf(prev) === 'から' || of && surf(tokens[i - 2]) !== 'から' ? i - 2 : of ? i - 3 : -1, from = surf(tokens[k]);
  return /^(?:外|屋外|窓|北|上空|大陸|シベリア)$/.test(from) || of && /^(?:冬|真冬|早朝)$/.test(surf(tokens[i - 2])) && /^感[じず]る$/.test(after?.base_form);
}
/* 寒気がする, 寒気が走る, 寒気を覚える, 風邪か、寒気を感じる: a chill in the body; not 寒気がするすると南へ下りる, 寒気がさせる業, 寒気が走り抜ける, cold air */
const ILL = /(?<!から)熱[がも](?:出て(?!い[くっ])|あって|(?:出た|ある)(?:か|の[かだで]|よう|みたい|らし|せい|し|。))|風邪(?:か(?!ら|と)|だろ|ではな|気味(?!の|だった)|っぽ|(?:を|でも)?[引ひ]いた(?:か|の[かだで]|よう|みたい|らし))/;
const SHAKEN = /(?:(?:背筋|背中|首筋|体)が(?:震え|ふるえ|こわば|強張|だる|重|火照)|全身が震え|[ぞゾ][くクわワ]?[っッ]と).{0,4}$/;
function chill(prev, next, after, tokens, i) {
  const n = surf(next), verb = after?.base_form;
  return /^[がはもの]$/.test(n) && verb === 'する' && !/^(?:する|せる)$/.test(tokens[i + 3]?.base_form) ||
    n === 'が' && /^[走奔]る$/.test(verb) || n === 'を' && /^(?:覚える|憶える|催す)$/.test(verb) ||
    /^感[じず]る$/.test(verb) && !coldAir(prev, next, after, tokens, i) && (ILL.test(tokens.map(surf).join('')) || SHAKEN.test(tokens.slice(0, i).map(surf).join('')));
}

/* 生の証, 生の営み, 生の喜びを味わう: said of life. 生の声, 生の感情, 生の快感 are なま, and so may 選手の生の喜び, 舞台で見る、生の営み and ライブには生の喜びがある be */
function ofLife(tokens, i) {
  return /^の(?:証(?![拠言人明])|営み|執着|終焉|儚さ|尊さ|肯定(?!的|意見)|[喜歓]びを、?(?:しっかり)?(?:味わ|知|感じ|噛み締め|謳歌))/.test(restOf(tokens, i))
    && (tokens.some(t => /^(?:死|生と死)$/.test(surf(t))) || sentenceBefore(tokens, i).every(t => is(t, ...LINK) || /^(?:生|実感)$/.test(surf(t))));
}
const RULES = [
  /* 今日は止めにする; not 止めに入る, 止めになる, ピン止めにする */
  { surface: '止め', from: 'とめ', to: 'やめ', alone: true, when: (prev, next, after) =>
    surf(next) === 'に' && ['する', '致す', 'いたす', 'なさる'].includes(after?.base_form) && (!prev || is(prev, '助詞', '助動詞', '接頭辞', '補助記号') || surf(prev) === 'もう') && !/^[をの]$/.test(surf(prev)) },
  /* 止めの一撃, 止めは俺が刺す: the blow that finishes one off, a noun; SudachiDict takes the first for 止める */
  { surface: '止め', from: 'とめ', to: 'とどめ', pitch: [0, 3], alone: true, as: { base_form: '止め', normalized: '止め', pos: '名詞', grammar: ['名詞', '普通名詞', '一般', '*', '*', '*'] }, when: (prev, next, after, tokens, i) =>
    (!prev || is(prev, '助詞', '接続詞', '感動詞', '連体詞', '補助記号')) && surf(prev) !== 'の' && (/^の一(?:撃|太刀)/.test(restOf(tokens, i)) || surf(next) === 'は' && is(after, '代名詞') && surf(tokens[i + 3]) === 'が' && tokens[i + 4]?.base_form === '刺す') },
  { surface: '身体', from: 'しんたい', to: 'からだ', pitch: [0], alone: true, when: ownBody },
  { surface: '分別', from: 'ぶんべつ', to: 'ふんべつ', alone: true, when: goodSense },
  { surface: '空', from: 'そら', to: 'から', alone: true, when: empty },
  { surface: '表', from: 'ひょう', to: 'おもて', pitch: [3], alone: true, when: outside },
  { surface: '風', from: 'ふう', to: 'かぜ', pitch: [0], alone: true, when: wind },
  { surface: '風', from: 'かぜ', to: 'ふう', pitch: [1], alone: true, when: manner },
  { surface: '側', from: 'がわ', to: 'そば', alone: true, when: closeBy },
  { surface: '金', from: 'きん', to: 'かね', alone: true, when: isMoney },
  { surface: '生', from: 'なま', to: 'せい', when: (prev, next, after, tokens, i) => {
    const n = surf(next);
    /* an order is beer: 生をもう１つ, 生を一つ, 生をください */
    if (n === 'を' && /^(?:もう|一つ|ひとつ|二つ|ふたつ|[0-9０-９一二三]|ください|下さい|お願い|頼)/.test(surf(after))) return false;
    if (['を', 'に', 'へ'].includes(n)) return true;
    if (ofLife(tokens, i) || /^の実感/.test(restOf(tokens, i)) && tokens.some((t, k) => surf(t) === '生' && ofLife(tokens, k)) || n === 'も' && surf(after) === '死') return true;
    return ['が', 'は', 'も', 'と'].includes(n) && surf(prev) === 'の';
  } },
  { surface: '人気', from: 'にんき', to: 'ひとけ', when: (prev, next, after, tokens, i) =>
    surf(next) === 'の' && /^(?:な[いくかけ]|無[いくかけし]|少な|絶え|途絶え)/.test(surf(after)) && !unpopular(tokens, i + 3) },
  { surface: '彼処', from: 'あすこ', to: 'あそこ', alone: true, when: () => true },
  { surface: '矢張', from: 'やばり', to: 'やはり', alone: true, when: () => true },
  /* 素性 is そせい, a feature or being prime, in the words of mathematics and linguistics (素性判定, 主辞素性) */
  { surface: '素性', from: 'そせい', to: 'すじょう', alone: true, when: (prev, next, after) => !is(prev, '名詞', '接尾辞') && !/^(?:判定|テスト|抽出|ベクトル|原理|規約|文字)$/.test(surf(next)) && surf(after) !== '抽出' },
  /* 頭数 counts people; of animals it is とうすう (飼育頭数, 牛の頭数) */
  { surface: '頭数', from: 'とうすう', to: 'あたまかず', alone: true, when: prev => !(is(prev, '名詞', '接頭辞', '接尾辞') && /\p{Script=Han}/u.test(surf(prev))) && surf(prev) !== 'の' },
  /* その隙に, 隙だらけ; older novels also write ひま, free time, with it (隙な晩, 隙がない) */
  { surface: '隙', from: 'ひま', to: 'すき', pitch: [0], when: (prev, next) => /^(?:に|だらけ)$/.test(surf(next)) },
  { surface: '木偶', from: 'もくぐう', to: 'でく', when: (prev, next) => surf(next) === '人形' },
  { surface: '一寸', from: 'ちょっと', to: 'いっすん', when: (prev, next, after) => surf(next) === 'たり' || (surf(next) === 'の' && /^(?:虫|光陰|先|身)/.test(surf(after))) },
  { surface: '額', from: 'がく', to: 'ひたい', pitch: [0], alone: true, when: forehead },
  { surface: '縁', from: 'えん', to: 'ふち', pitch: [2], alone: true, when: rim },
  { surface: '縁', from: 'えん', to: 'へり', pitch: [2], alone: true, when: (prev, next, after, tokens, i) => surf(prev) === 'の' && /^(?:畳|たたみ|タタミ)$/.test(surf(tokens[i - 2])) && tokens[i - 2].grammar?.[2] !== '助数詞可能' && /^(?:[をにはも、。」]|の(?!お[か陰])|が(?:擦り|ほつ|切れ|破)|で(?:足|滑|つまず|転)|$)/.test(restOf(tokens, i)) }, // not 八畳の縁, the veranda, nor 畳の縁が取り持った仲
  { surface: '傍', from: 'かたわら', to: 'そば', pitch: [1], alone: true, when: besideIt },
  { surface: '傍', from: 'かたわら', to: 'はた', pitch: [0], alone: true, when: fromOutside },
  { surface: '傍', from: 'そば', to: 'はた', pitch: [0], alone: true, when: fromOutside },
  { surface: '大分', from: 'おおいた', to: 'だいぶ', pitch: [0], alone: true, when: quite },
  { surface: '生物', from: 'せいぶつ', to: 'なまもの', pitch: [2], alone: true, when: rawFood },
  { surface: '心中', from: 'しんじゅう', to: 'しんちゅう', pitch: [0, 1], alone: true, when: atHeart },
  { surface: '心中', from: 'しんちゅう', to: 'しんじゅう', pitch: [0], alone: true, when: together },
  { surface: '出来', from: 'しゅったい', to: 'でき', when: (prev, next) => /^[なずまたてるれよそ]/.test(surf(next)) },
  { surface: '何', from: 'なん', to: 'なに', pitch: [1], alone: true, when: (prev, next, after, tokens, i) => tokens[i].grammar?.[0] === '代名詞' && !saidNan(tokens, i) },
  /* SudachiDict reads 今日一日, 今日最後の試合 こんにち, nowadays: that is 今日市場では, 今日人情として */
  { surface: '今日', from: 'こんにち', to: 'きょう', pitch: [1], alone: true, when: (prev, next) => !/^(?!(?!一[般流種])[一二三四五六七八九十何最0-9０-９]|学校(?!教育|制度)|学園|部活|授業|日直|当番|台本|仕事|試験|試合).*\p{Script=Han}.*(?<![式祭])$/u.test(surf(next)) },
  { surface: '今日', from: 'きょう', to: 'こんにち', pitch: [1], alone: true, when: nowadays },
  { surface: '寒気', from: 'かんき', to: 'さむけ', pitch: [3], alone: true, when: chill },
  { surface: '寒気', from: 'さむけ', to: 'かんき', pitch: [1], alone: true, when: (...at) => coldAir(...at) && !chill(...at) },
  /* 明日中 is あすじゅう, like 今日中 and 今年中; 今夜中 is left alone */
  { surface: '中', from: 'ちゅう', to: 'じゅう', alone: true, when: (prev, next, after, tokens, i) => surf(prev) === '明日' || allOver(prev, next, tokens, i) },
  { surface: '身体中', from: 'しんたいじゅう', to: 'からだじゅう', alone: true, when: () => true },
  { surface: '家中', from: 'かちゅう', to: 'うちじゅう', alone: true, when: (...at) => !retainers(...at) },
  { surface: '家中', from: 'うちじゅう', to: 'かちゅう', alone: true, when: (...at) => retainers(...at) },
  { surface: '言う', from: 'ゆう', to: 'いう', alone: true, when: () => true },
  ...SAID,
  CASTLE, ...WINGS,
];

const DAYS = new Set(['何日', '明日', '今日', '昨日', '明後日', '今夜', '今晩']);
const RIDES = new Set(['便', '飛行機', '電車', '列車', 'バス', '新幹線']);
const ITSU = /^何時(?:か|まで|までも|頃|ごろ)?$/;

/* なんじ or いつ for 何時 (or a JMdict word starting with it) at i, '' where the words around do not tell */
function whatTime(tokens, i) {
  const token = tokens[i], next = tokens[i + 1], after = tokens[i + 2];
  const n = touches(token, next) ? surf(next) : '', a = n && touches(next, after) ? surf(after) : '';
  if (n === 'で' && a === 'も') return 'いつ';
  /* 今 何時, 今、何時, 今は何時, 今って、何時 */
  let k = i - 1, skipped = 0;
  while (k >= 0 && skipped < 2 && touches(tokens[k], tokens[k + 1]) && ['、', '，', ',', 'は', 'って'].includes(surf(tokens[k]))) { k--; skipped++; }
  const before = k >= 0 && touches(tokens[k], tokens[k + 1]) ? surf(tokens[k]) : '';
  if (before === '今' || before === 'いま') return 'なんじ';
  const p1 = i > 0 && touches(tokens[i - 1], token) ? surf(tokens[i - 1]) : '', p2 = p1 && i > 1 && touches(tokens[i - 2], tokens[i - 1]) ? surf(tokens[i - 2]) : '';
  if (p1 === 'の' && DAYS.has(p2)) return 'なんじ';
  if (p1 === 'から' && p2.startsWith('何時')) return 'なんじ';
  if (n === 'から' && a.startsWith('何時')) return 'なんじ';
  if (surf(token) !== '何時') return '';
  if (/^[？?！!ぃィー]/.test(n)) return 'なんじ';
  if (n === 'だ' && (!a || ['と', 'よ', 'っけ'].includes(a) || /^[？?！!。」…‥、]/.test(a))) return 'なんじ';
  if (['くらい', 'ぐらい', '位'].includes(n)) return 'なんじ';
  if (n === 'に' && a && !/^(?:な|も|は)/.test(a)) return 'なんじ';
  if (n === 'の' && RIDES.has(a)) return 'なんじ';
  /* ナンドキ is SudachiDict's noun 何時, the time; as 何時なの / 何時なんだ / 何時だろ it is the clock (何時だろうが is whenever) */
  if (kanaOf(token.reading) === 'なんどき' && (n === 'な' && /^[のん]/.test(a) || /^だろ/.test(n) && a !== 'が')) return 'なんじ';
  return '';
}

const RISE = /^立ち?上[らりるれろっつ]/;
const PERSON = /(?:さん|ちゃん|くん|君|様|氏|殿|先生|たち|達|[人男女者子娘父母兄姉弟妹])$/;
function isPerson(token) {
  const g = token?.grammar || [];
  if (g[0] === '代名詞') return !/^[こそあど此其何]/.test(surf(token)) || surf(token) === 'あなた';
  return token?.readingSource === 'name' || g[2] === '人名' || ['名詞', '接尾辞'].includes(g[0]) && PERSON.test(surf(token));
}
function standsUp(tokens, i) {
  const next = tokens[i + 1], after = tokens[i + 2];
  if (surf(tokens[i]).endsWith('る') && ['名詞', '接頭辞', '代名詞'].includes(next?.grammar?.[0])) return false;
  if (/^[てで]$/.test(surf(next)) && /^(?:消|く|来|き|ゆ|行|い[くきっ])/.test(surf(after))) return false;
  if (surf(tokens[i - 1]) === 'の') return false;
  for (let k = i - 1; k > 0; k--) {
    if (/^[。！？!?」』]/.test(surf(tokens[k]))) return false;
    if (['が', 'は', 'も'].includes(surf(tokens[k])) && tokens[k].grammar?.[0] === '助詞' && /名詞|接尾辞/.test(tokens[k - 1].grammar?.[0] || '')) return isPerson(tokens[k - 1]);
  }
  return false;
}

/* Words written alike whose reading SudachiDict always gives the same way; the words around them tell which one it is, those of the clause for most, of the
   whole sentence for some, and where they do not the usual reading stays (抱く だく, 弾く ひく, 摘む つむ).
   抱く: だく holds a person or a thing (胸に抱く, 抱いてもらう); いだく a feeling or a thought (疑問を抱く, 抱いてる気持ち, 感情すら抱かない).
   弾く: ひく plays an instrument; はじく flicks or throws off (指で軽く弾く, 後ろに弾かれる, 雨を弾く).
   瞬く: またたく for a star or a light; 目を瞬かせる stays しばたたかせる.
   摘む: つまむ takes between the fingers or chopsticks (指で摘む, 裾を摘む, 寿司を摘む) and is what a fox does (狐に摘まれる, bewitched); つむ picks a flower
   or a bud. */
const FEELING = /(?:[感心念意情望想観識欲志夢恋憎怒怨恨]|.愛|感覚|[思想憂願]い|おもい|気持ち?|キモチ|疑問|疑い|疑惑|不安|不満|不審|不信|興味|期待|印象|イメージ|嫉妬|憧れ|怒り|憎しみ|憎悪|嫌悪|恨み|恐怖|恐れ|畏れ|怯え|危惧|懸念|確信|自信|誇り|プライド|トラウマ|コンプレックス|悩み|苦悩|迷い|焦り|焦燥|苛立ち|[悲哀]しみ|悲哀|苦しみ|孤独|喜び|幸せ|感傷|興奮|敬い|尊敬|軽蔑|愛着|嬉しさ|楽しさ|考え|決意|覚悟|誤解|偏見|執着|未練|後悔|感慨|感動|憤り|祈り|秘密|謎|欲求|信頼|警戒|葛藤|衝動|ロマン|誓い|復讐|敬慕|思慕|恋慕|憐れみ|哀れみ|反発|感謝|勇気|見解|意見|主義|戸惑い|躊躇い|ためらい|親しみ|慈しみ|妬み|怖れ|驚き|望み|のぞみ|わくわく|ワクワク|心理|心境|呵責|憧憬|憂鬱|信仰|思い出|想い出|記憶|罪|闇|共感|哀愁|痛み|異論|嫌気|胸中|母性)$/;
const PLAYED = /ピアノ|ギター|エレキ|アコギ|[ヴバ][ァア]?イオリン|ヴィオラ|ベース|チェロ|ハープ|オルガン|キーボード|三味線|琴|琵琶|ウクレレ|楽器|鍵盤|弦|演奏|伴奏|楽譜|音楽|ソナタ|メロディ|旋律|和音|コード|ショパン|マンドリン|譜面|音色|低音|高音|澄んだ音|発表会|セッション|[曲歌唄]/;
const FLICKED = /^(?:雨|雨粒|雨音|水|水滴|水しぶき|汗|光|弾|銃弾|弾丸|コイン|硬貨|小石|石|身体|体|剣|刀|刃|攻撃|矢|球|ボール|額|お?でこ|乳首|突起|陰核|クリトリス|引き金|そろばん|算盤)$/;
const FLICK = /^(?:軽く|[ぴピ][んン]|[ぱパ][ちチ]|デコピン)/;
const PINCHED = /^(?:裾|袖|端|服|布|頬|鼻|耳|髪|襟|乳首|突起|陰核|クリトリス|ベル|お菓子|菓子|肉|唐揚げ|から揚げ|からあげ|寿司|すし|鮨|刺身|煮豆|ポテト|チョコ|チョコレート|クッキー|おかず|料理|塩|要点)$/;
const PICKED = /(?:[花芽葉草苺茶実枝菊桜桃梅]|バラ|薔薇|百合|スミレ|タンポポ|ミント|ハーブ|ベリー|イチゴ|いちご|蕾|つぼみ)$/;
const EYE = /(?:[目瞳眼瞼眸]|まぶた|睫毛|まつ毛|まつげ)$/;
const QUOTED = /^[”’〟）)」』]$/;
const STOP = /^[。！？!?「」『』…―]/;
const is = (token, ...kinds) => kinds.includes(token?.grammar?.[0]);
/* what follows i in its sentence */
const restOf = (tokens, i) => tokens.slice(i + 1, tokens.findIndex((t, k) => k > i && STOP.test(surf(t))) + 1 || undefined).map(surf).join('');
/* the words of the clause before i, nearest first: 彼女を見て、疑問も抱かない starts at 疑問 */
function clauseBefore(tokens, i) {
  const words = [];
  for (let k = i - 1; k >= 0; k--) {
    const t = tokens[k];
    if (STOP.test(surf(t)) && !(QUOTED.test(surf(t)) && is(tokens[k + 1], '助詞')) || t.grammar?.[1] === '接続助詞' || surf(t) === '、' && is(tokens[k - 1], '動詞', '助動詞', '形容詞')) break;
    words.push(t);
  }
  return words;
}
/* the noun a particle at before[k] follows; 寂し｜さ is one noun, “情” and 「望み」 are quoted */
function nounAt(before, k) {
  while (QUOTED.test(surf(before[k]))) k++;
  return surf(before[k]) === 'さ' && is(before[k], '接尾辞') ? '嬉しさ' : surf(before[k]);
}
/* what を marks, where no verb stands between (身体を揺らす手で弾く) */
function objectOf(before) {
  const k = before.findIndex(t => surf(t) === 'を' || is(t, '動詞'));
  if (surf(before[k]) !== 'を') return '';
  return nounAt(before, k + (is(before[k + 1], '助詞') ? 2 : 1));
}
const TOPIC = new Set(['も', 'は', 'が', 'すら', 'さえ', 'など', 'なんて', 'なんか', 'ばかり', 'だけ', 'でも', 'しか', 'くらい', 'ぐらい', 'こそ', 'なら', '、', '']);
/* 恋心みたいなもの, 疑問の一つ: the feeling is the word before */
const WRAP = /(?:もの|モノ|何か|一つ|ひとつ|欠片|カケラ|かけら)$/;
/* 抱いた時の気持ち is felt, not held */
const TIME = /(?:[時後前間夜日際]|とき|あと|瞬間|相手)$/;
/* the noun the verb phrase at i modifies: 抱いてる気持ち, 抱いたことのない感情, 抱いていた彼女への想い, 抱いた物語の印象, 抱いたのは恐怖だ */
function modified(tokens, i) {
  for (let k = i + 1, last = null; tokens[k]; last = tokens[k++]) {
    const t = tokens[k], s = surf(t);
    if (is(t, '名詞', '代名詞', '接尾辞') || FEELING.test(s)) {
      if (last ? ['て', 'で'].includes(surf(last)) : !/[くる]$/.test(surf(tokens[i]))) return '';
      let noun = s;
      while (is(tokens[k + 1], '名詞', '接尾辞')) noun += surf(tokens[++k]);
      const next = surf(tokens[k + 1]);
      if (FEELING.test(noun)) return noun;
      if (next === 'へ' && surf(tokens[k + 2]) === 'の' || next === 'と' && surf(tokens[k + 2]) === 'いう') k += 2;
      else if (next === 'という' || next === 'な' && !/^[のん]/.test(surf(tokens[k + 2])) || next === 'は' && /^(?:もの|それ|これ)$/.test(noun) || next === 'の' && !isPerson(tokens[k]) && !TIME.test(noun)) k++;
      else return noun;
      continue;
    }
    if (is(t, '助動詞') ? /^(?:れ|られ|たい|たく|たが)/.test(s) : is(t, '助詞') ? !['て', 'で', 'は', 'の'].includes(s) && !(s === 'と' && surf(last) === 'の') :
      is(t, '動詞') ? !['いる', 'いける', 'なる', 'ある', 'くる', 'しまう', 'ちゃう', '続ける', 'つづける', '始める', 'はじめる'].includes(t.base_form) : is(t, '形容詞') ? /^(?:欲し|ほし)/.test(s) : !(s === '、' && surf(last) === 'は' && surf(tokens[k - 2]) !== 'て') && !is(t, '連体詞', '形状詞', '副詞')) return '';
  }
  return '';
}
/* held in the heart only as what is held (不平を抱く, 計画を抱く); beside the verb they say something else: 抱いた感じ, 今夜抱く計画 */
const HELD = /^(?:感じ|不平|不服|不快|盲信|過信|迷信|精神|説|信条|計画|目標|秘策|戦慄|殺気|あこがれ|うらみ|怨み|鬱憤|憤慨|郷愁|共鳴|畏敬|畏怖|屈辱|錯覚|ジレンマ|矛盾|悔い|疑|恐|懼|情熱|抱負|使命|宿命|運命|責任|疑義|懐疑|ビジョン|ときめき|トキメキ|幻滅|緊張|憐憫|好悪|違和|魅力|才能|動悸)$/;
/* held as by arms that are not there: 大自然に抱かれる, 自然の懐に抱かれる */
const AROUND = /^(?:大自然|大海原|静寂|闇|宇宙|山々)$/;
/* 計画を理由に抱く, 不快を承知で抱かれる: somebody is held, for or in spite of it */
function heldAtHeart(tokens, i, before) {
  const k = before.findIndex(t => surf(t) === 'を');
  return HELD.test(objectOf(before)) && !before.slice(0, k).some((t, j) => ['に', 'で'].includes(surf(t)) && is(before[j + 1], '名詞') && (!/^[胸心内]$/.test(surf(before[j + 1])) || /^れ/.test(surf(tokens[i + 1]))))
    && !before.slice(0, k).some((t, j) => /^(?:上|うえ|まま)$/.test(surf(t)) && surf(before[j + 1]) === 'の'); // 責任を承知の上、抱いた
}
function wrapped(tokens, i, before) {
  if (!/^れ/.test(surf(tokens[i + 1])) || surf(before[0]) !== 'に') return false;
  if (AROUND.test(surf(before[1]))) return true;
  const whose = surf(before[2]) === 'の' ? surf(before[3]) : '';
  return /^大?自然$/.test(whose) && surf(before[1]) === '胸' || /^(?:懐|中)$/.test(surf(before[1])) && (AROUND.test(whose) || /^(?:自然|大地|海|山|森)$/.test(whose)); // 大地の胸 may be a boy's
}
/* 疑問を拭えず、抱いたまま: the doubt of the clause before is what is held */
function keptDoubt(tokens, i) {
  if (surf(tokens[i + 1]) !== 'た' || surf(tokens[i + 2]) !== 'まま') return false;
  let j = i - 1;
  if (surf(tokens[j]) === '、') j--;
  if (surf(tokens[j]) === 'に') j--;
  return surf(tokens[j]) === 'ず' && /^(?:拭|晴ら)/.test(surf(tokens[j - 1])) && /^(?:疑問|疑念|疑い|疑惑)$/.test(objectOf(clauseBefore(tokens, j).filter(t => !is(t, '動詞'))));
}
function holdsFeeling(tokens, i) {
  const before = clauseBefore(tokens, i), object = objectOf(before), felt = k => FEELING.test(nounAt(before, k)) || WRAP.test(surf(before[k])) && before.slice(k + 1).some(t => FEELING.test(surf(t)));
  if (wrapped(tokens, i, before) || keptDoubt(tokens, i)) return true;
  if (object && object !== '両方') return FEELING.test(object) || heldAtHeart(tokens, i, before) || WRAP.test(object) && before.some(t => FEELING.test(surf(t)));
  /* the particle after it, nearest the verb: 疑問も, 疑問とか, 畏敬の念でも */
  const topic = k => TOPIC.has(k ? surf(before[k - 1]) : '') || ['とか', 'でも'].includes(surf(before[k - 1]) + surf(before[k - 2]));
  if (before.some((t, k) => felt(k) && !QUOTED.test(surf(t)) && topic(k))) return true;
  return FEELING.test(modified(tokens, i));
}
const byFinger = (before, tool) => before.some((t, k) => surf(t) === 'で' && tool.test(surf(before[k + 1])));
/* 止める: とめる brings something to a halt (足を止める, 誰か止めて); やめる gives up what one does or was about to do. Only the clear cases are やめる:
   a thing that is done (考えるのを止めた, 冗談は止めろ), 止めにする, 止めておく, and a plea with nothing to halt (もう止めて！).
   酒を止める is left alone, one gives it up or keeps another from it, but where it is for good (forGood). */
const HABIT = '(?:お?酒|煙草|タバコ|たばこ|ギャンブル|パチンコ)', FROM = '(?:今日|明日|[今来][月年])(?:から|で)は?', CLEAN = '[きす]っぱりと?', I = '、?(?:[俺僕私]は、?)?';
const DATED = new RegExp(FROM), QUIT = new RegExp(`(?:^|[はが、]|もう)${HABIT}を$`), SINCE = /^止めて(?:から)?、?(?:もう)?[0-9０-９一二三四五六七八九十何数半]+(?:年|[かヶ]月|週間|日)(?:にな|だ|経)/;
const GIVEN_UP = new RegExp(`${FROM}${I}${HABIT}を?、?$|(?:^|[は、])${HABIT}を、?${FROM}$|${CLEAN}${I}${HABIT}[をは]?、?$|(?:^|[は、])${HABIT}[をは]?、?${CLEAN}$`);
/* who gives it up: 父は酒をきっぱり止めた. 先生はきっぱり酒を止めた may keep another from it */
const QUITTER = new RegExp(`^(?:${HABIT}|[俺僕私父兄彼])$`), PLAN = /^(?:つもり|こと|事|決心|決意|覚悟|約束|予定)$/;
/* 今日から酒を止める, 煙草はきっぱり止めた, 酒を止めてから三年になる. 父の酒 and 兄が飲む酒 are another's; 今日から酒は止めるわよ, ついに酒を止めた, 酒も煙草も止めた, 止めてくれる, 止める人 may be
   keeping one from it */
function forGood(tokens, i, before) {
  const text = before.map(surf).reverse().join('');
  if (before.some(t => OTHERS.test(surf(t)))) return false;
  if (QUIT.test(text) && SINCE.test(tokens.slice(i).map(surf).join(''))) return true;
  const next = tokens[i + 1], then = /^(?:た|ます|まし)$/.test(surf(next)) ? tokens[i + 2] : surf(tokens[i]) !== '止め' && next;
  return GIVEN_UP.test(text) && then !== false && (!then || is(then, '助詞', '助動詞', '補助記号') && surf(then) !== 'の' || PLAN.test(surf(then))) &&
    !before.some((t, k) => surf(t) === 'が' || !DATED.test(text) && /^[はも]$/.test(surf(t)) && !QUITTER.test(surf(before[k + 1])));
}
const HALTED = /(?:[手足腰指息血口涙車船音声曲火水湯雨計]|バス|動き|時間|呼吸|機械|列車|電車|エンジン|ボール|心臓|アラーム|タイマー|目覚まし|テレビ|ラジオ|ストーブ|換気扇|エレベーター|放送|BGM|ビデオ|カメラ|録画|動画|音楽|シャワー|エアコン|冷房|暖房|ガス|出血|バイク|タクシー|洗濯機|点滴|暴走|侵攻|進行|敵|戦い)$/;
/* who tells or keeps somebody from it, beside the people isPerson knows: みんなは止めろと言う */
const OTHERS = /^(?:みんな|皆|両?親|家族|周り|まわり|周囲|[先後]輩|店長|部長|会長|医者|警察)$/;
/* what runs over by itself */
const HELPLESS = /^(?:溢れ|あふれ|零れ|こぼれ|漏れ|もれ|震え|ふるえ|流れ)/;
const PLEA = /^(?:くだ|下さ|[よ。！!」っ]|$)/;
function givesUp(tokens, i) {
  const before = clauseBefore(tokens, i), said = surf(tokens[i]), next = surf(tokens[i + 1]), after = surf(tokens[i + 2]), then = tokens[i + 2]?.base_form;
  const k = ['を', 'は', 'も', 'なんて', 'なんか'].includes(surf(before[0])) ? 1 : 0, noun = surf(before[k]);
  if (forGood(tokens, i, before)) return true;
  /* 止めてくれた, 止めてくれなかった tells of somebody who held one back; 止めてくれ asks */
  const told = next === 'て' && ['くれる', 'もらう', 'くださる'].includes(then) && /^(?:た|て|なかっ|ず|なけれ)/.test(surf(tokens[i + 3]));
  /* doing it, by the one who stops. Not another's doing (俺が怒って出ていくのを止めた, 殴ろうとしているのを止めた, 飛び降りるのを止めてくれた, 喧嘩するのを
     止めに入った, 帰るのは止めないけど), nor what one cannot help (感じてしまうのを止めることができない, 涙の溢れるのを止めたい) */
  if (/^(?:の|こと|事)$/.test(noun) && is(before[k + 1], '動詞')) {
    const verb = before[k + 1].base_form, to = i - k - 1; // to: the の
    if (['いく', 'くる', 'なる', 'しまう'].includes(verb) || ['行く', '来る'].includes(verb) && /^[てで]$/.test(surf(tokens[to - 2])) || verb.endsWith('かかる') || HELPLESS.test(verb)) return false;
    /* past a て in the same breath: 妹が怒って出かけるのを止めた */
    for (let n = to - 1; n >= 0 && !STOP.test(surf(tokens[n])) && surf(tokens[n]) !== '、' && (tokens[n].grammar?.[1] !== '接続助詞' || /^[てで]$/.test(surf(tokens[n]))); n--)
      if (surf(tokens[n]) === 'が') return false;
    if (/うと(?:する|して(?:い|く).*)$/.test(tokens.slice(Math.max(0, to - 5), to).map(surf).join(''))) return false;
    if (/^(?:こと|事)$/.test(next) && /^(?:[がはもの]|さえ|すら)$/.test(after) || /^(?:術|すべ|手立て|手だて|権利|理由)$/.test(next) || next === 'は') return false;
    if (said === '止めよう' && next === 'と' && then === 'する' && !/^(?:な|ず|ま)/.test(surf(tokens[i + 3]))) return false; // 喋るのを止めようとしない is やめる
    return !/^られ|^に$/.test(next) && !told && !(next === 'て' && then === 'あげる') && !(surf(before[0]) === 'は' && next === 'ない');
  }
  const keep = next === 'て' && /^[おと置]/.test(after) || /^と[いくけこ]/.test(next);
  /* 止めようと手を伸ばす is stopping somebody */
  const plea = said === '止めろ' || said === '止めよう' && (next !== 'と' || ['いう', '言う', '決める'].includes(then)) || said === '止め' && (/^(?:なさい|ましょ)/.test(next) || next === 'な' && is(tokens[i + 1], '助詞') || keep);
  if (surf(before[0]) === 'は' || surf(before[0]) === 'なんて' || noun === '冗談' && surf(before[k + 1]) !== 'の' && !before.some(t => surf(t) === '誰'))
    return !told && (plea || next === 'て' && (PLEA.test(after) || /^(?:くれ|ほし|欲し|ちょうだい)/.test(after))) && !isPerson(before[k]) && !OTHERS.test(noun) && !HALTED.test(noun) && !/(?:時|とき)$/.test(noun);
  /* 早く止めろ, しっかり止めておけ: there is something to halt or to fasten */
  if (before.some(t => is(t, '名詞', '代名詞') || is(t, '助詞') && t.grammar[1] !== '終助詞' || /^(?:早く|すぐ|直ちに|必ず|しっかり|きちんと)$/.test(surf(t))) || /^(?:なら|たら)$/.test(surf(tokens[i - 1]) === '、' ? surf(tokens[i - 2]) : surf(tokens[i - 1]))) return false;
  /* 誰か！　止めて！ and 見てないで止めてよ call for somebody to step in */
  if (tokens.slice(Math.max(0, i - 5), i).some(t => surf(t) === '誰') || surf(tokens[i - 1]) === 'で' && surf(tokens[i - 2]) === 'ない') return false;
  return plea || next === 'て' && (PLEA.test(after) || after === 'くれ' && /^(?:[よ。！!」っ]|$)/.test(surf(tokens[i + 3])));
}
/* 吐く: つく lets out a sigh or tells a lie (ため息を吐く, 嘘は吐かない, 肩で息を吐く); はく is anything else that comes out (血を吐く, 弱音を吐く). */
const LET_OUT = /^(?:溜め?息|ため息|[嘆歎太]息|一息|大?嘘|ウソ|うそ|嘘八百|悪態|悪体)$/;
/* what may stand between it and the verb; not に, で, と: 煙を一息に吐く */
const STILL = /^(?:[はもがの]|なんて|なんか|など|とか|ばっかり|ばかり|しか|だけ|すら|さえ|くらい|ぐらい)*(?:(?:一つ|ひとつ|一度|二度|絶対|決して)[もにと]?)*$/;
const SAID_OUT = { from: 'は', to: 'つ', when: (tokens, i) => {
  if (/^(?:捨て|棄て|すて)る$/.test(surf(tokens[i + 2]))) return false; // 掃いて捨てるほど
  const before = clauseBefore(tokens, i), clause = before.map(surf).reverse().join(''), object = objectOf(before);
  if (LET_OUT.test(object) || /肩で(?:大きく|荒く|荒い)?息を$/.test(clause)) return true;
  if (surf(before[0]) === 'も' && surf(before[1]) === '息' && !is(before[2], '形容詞', '助動詞', '動詞') && surf(before[2]) !== 'の') return /^[ずせ]/.test(surf(tokens[i + 1])); // 息も吐かせぬ
  const k = before.findIndex(t => LET_OUT.test(surf(t)));
  if (k >= 0 && STILL.test(before.slice(0, k).map(surf).reverse().join(''))) return true;
  let j = i + 1;
  while (is(tokens[j], '助動詞')) j++;
  return /^(?:た|てる)$/.test(surf(tokens[j - 1])) && !object && /^(?:嘘|ウソ|うそ|溜め?息|ため息)$/.test(surf(tokens[j])) && !/^(?:みたい|よう)$/.test(surf(tokens[j + 1])) && surf(tokens[j + 2]) !== 'よう'; // 俺が吐いた嘘
} };
const HOLD = { from: 'いだ', to: 'だ', when: (tokens, i) => !holdsFeeling(tokens, i) };
/* when it is so, passed over on the way to what it is said of; 前 and 一人分 are what is free themselves (電車、前空いてる) */
const WHEN = /^(?:今|今日|昨日|最近|さっき|今朝|朝|早朝|昼|昼間|夜|深夜|平日|休日|いつも|本当)$/;
/* where the noun is that an adjective or an intransitive verb at i is said of: お腹はまだ空いてない, お腹…空いた, このカレー、辛い, 席 in 電車で席が空く.
   -1 where a verb, the end of a sentence or another particle comes first (料理に辛い) */
function saidOf(tokens, i) {
  let particle = '';
  for (let k = i - 1; k >= 0; k--) {
    const t = tokens[k], s = surf(t);
    if (/^[…―]/.test(s)) continue;
    if (STOP.test(s) || is(t, '動詞', '助動詞', '形容詞', '接続詞') && !/^すっ?ごく$/.test(s)) return -1;
    if (is(t, '助詞')) { particle = s; continue; }
    if (WHEN.test(s) || particle === 'まで' && /^(?:そこ|ここ|限界)$/.test(s)) { particle = ''; continue; } // 今日は, 本当に, そこまで, 限界まで
    if (is(t, '名詞', '接尾辞', '代名詞')) return /^(?:が|は|も|って|なんか|なんて|)$/.test(particle) ? k : -1;
  }
  return -1;
}
/* what the sentence says before the noun at k, but for the お of お茶 and the 坦々 of 坦々麺 */
const opening = (tokens, k) => tokens.slice(tokens.slice(0, k).findLastIndex(t => STOP.test(surf(t))) + 1, k).map(surf).join('').replace(/(?:お|坦々)$/, '');
/* only particles, marks, words of degree and 今日も stand between a and i: カレーは本当に辛い, not カレーは毎日は辛い; of このカレー (more) also 全然 and なかなか, not かえって */
const DEGREE = /^(?:すっ?ごく|とても|かなり|ちょっと|少し|本当|めちゃくちゃ|めっちゃ|結構|けっこう|やっぱり)$/, MORE = /^(?:全然|あんまり|あまり|割と|わりと|なかなか|相当|超|めちゃ|めちゃめちゃ|まあまあ|もっと|やはり|案外|とにかく)$/;
const close = (tokens, a, i, more) => tokens.slice(a + 1, i).every((t, k, all) => is(t, '助詞', '補助記号') || DEGREE.test(surf(t)) || more && MORE.test(surf(t)) || surf(t) === '今日' && surf(all[k + 1]) === 'も');
/* the line says nothing before k; nothing after i but the ending: 辛いよ, 辛いわけだ */
const opens = (tokens, k) => tokens.slice(0, k).every(t => is(t, '補助記号', '接頭辞', '空白'));
const closes = (tokens, i) => tokens.slice(i + 1).every(t => is(t, '助詞', '助動詞', '補助記号', '空白') || /^(?:はず|わけ)$/.test(surf(t)));
/* the noun right after an adjective or a verb in た or ている, and the word after it: 辛いカレー, 空いてる電車. Not one of the next clause:
   仕事が辛くてカレーも食べられない, 空いたら電車で行く */
function nounAfter(tokens, i) {
  let k = i + 1;
  if (surf(tokens[k]) === 'て' && tokens[k + 1]?.base_form === 'いる') k += 2;
  else if (tokens[k]?.base_form === 'てる') k++;
  if (surf(tokens[k]) === 'た') k++;
  if (surf(tokens[k]) === 'お') k++;
  let noun = '';
  while (is(tokens[k], '名詞', '接尾辞')) noun += surf(tokens[k++]);
  return [noun, surf(tokens[k])];
}
/* 空く: すく of a stomach and of what fewer people are in (お腹も空いた, 電車は空いていた); あく of a hole, a seat, a hand, an hour, and of what is cut
   open. 店が空いている may be either. */
const STOMACH = /^(?:お?腹|小腹|おなか|ハラ|はら)$/, CROWDED = /^(?:電車|地下鉄|車内|道路)$/, GAPING = /^(?:[ぱぽざ]っ[くか]り|ばっくり)$/;
const BARE = /服|衣[装裳]|ドレス|ワンピース|シャツ|コスチューム|水着|下着|デザイン|タイプ|格好|露出|へそ|胸元|背中/, WOUND = /血|傷|包帯|刺|撃|斬|裂|貫|穴|内臓/;
function emptied(tokens, i) {
  const [noun, then] = nounAfter(tokens, i), at = saidOf(tokens, i), of = surf(tokens[at]), before = clauseBefore(tokens, i);
  if (before.some(t => GAPING.test(surf(t)))) return false;
  const said = tokens.slice(0, i).map(surf).join('') + restOf(tokens, i), end = tokens[i + 2];
  const over = surf(tokens[i + 1]) === 'た' && (!end || STOP.test(surf(end)) || is(end, '助動詞') || /^(?:接続|終)助詞$/.test(end.grammar?.[1]) || surf(end) === 'ん'); // 背中、流してあげる。お腹も空いたでしょ？
  const stomach = s => STOMACH.test(s) && (over || !BARE.test(said)); // not この衣装……お腹も空いてるし, お腹も空いた大胆なドレス
  if (at >= 0 && STOMACH.test(of)) return stomach(of);
  if (!noun) return CROWDED.test(of);
  // 空いた腹を満たす, 空いてる電車に乗る; not 大きく空いた腹, 席が空いている電車, 空いている電車の席
  return then !== 'の' && (stomach(noun) && !WOUND.test(said) ? !tokens[i - 1] || is(tokens[i - 1], '補助記号') : CROWDED.test(noun) && !before.some(t => is(t, '名詞', '代名詞', '形容詞')));
}
/* 捲る: まくる rolls up a sleeve, めくる turns a page; a skirt or a blanket may be either */
const ROLLED = /^(?:袖|袖口|腕)$/, TURNED = /^(?:ページ|頁|本|資料|書類|カレンダー|手帳|ノート|アルバム|カード|トランプ|教科書|雑誌|日記)$/;
/* 潜る: くぐる goes through or under (門を潜る); もぐる goes into (布団に潜る, 海を潜る, 瀬戸を潜る) */
const GATE = /(?:(?<!鳴)門|暖簾|のれん|鳥居|トンネル|アーチ|ゲート|扉|ドア|(?<![井瀬])戸|玄関|入り?口|戸口|改札|死線|修羅場)$/;
const THROUGH = { from: 'もぐ', to: 'くぐ', when: (tokens, i) => {
  const before = clauseBefore(tokens, i), object = objectOf(before);
  // 門を背に海へ深く潜る goes into the sea; 門を一緒に潜る goes through it
  if (before.slice(0, before.findIndex(t => surf(t) === 'を')).some((t, k) => is(t, '助詞') && /^[にへ]$/.test(surf(t)) && !/^(?:一緒|一気|同時|先|真っ先|順番|最[初後])$/.test(surf(before[k + 1])))) return false;
  if (/海|湖|水[中底]|沈没/.test(before.map(surf).join(''))) return false; // 沈没船の扉を潜る
  return GATE.test(object) || before.map(surf).join(' ').startsWith('を 網 の 法');
} };
/* このカレー, うちのカレー: one that is there to be eaten or drunk */
const THIS = /^(?:[こそあ]の(?:店の)?|うちの|ここの)$/;
/* 温い: ぬるい is what should be hot or cold and is neither (スープが温い, 温いビール, お茶が温くなった, お湯が温くて風邪を引く); ぬくい is warm (温い布団). 温いお茶 may be
   either, and so may a soup of which more is said (スープが温くて、冷えた体に染みた) but that it is not good (SPOILT), a bath that warmed up, and スープが温かった, often written
   for 温かかった. */
const COLD = /(?:ビール|ジュース|コーラ)$/, DRINK = /(?:コーヒー|珈琲|茶|スープ|味噌汁|みそ汁|牛乳|ミルク|ココア)$/, BATH = /(?:湯|風呂|シャワー)$/;
const SPOILT = /まず[いくかそ]|不味|れ直|沸かし直|温め直|追い[焚炊だ]|風邪を?[引ひ]|^て、?寒い(?:[よね。]|$)/, WARMS = /ほっと|落ち着|生き返|美味|染み|冷え|かじかん|寒/;
function lukewarm(tokens, i) {
  const [noun] = nounAfter(tokens, i), at = saidOf(tokens, i), of = surf(tokens[at]), said = opening(tokens, at);
  if (COLD.test(noun || of)) return true;
  if (noun || !DRINK.test(of) && !BATH.test(of) || surf(tokens[i]) === '温かっ' || said && !THIS.test(said)) return false;
  return DRINK.test(of) && /^な[るい]$/.test(tokens[i + 1]?.base_form) && surf(tokens[i + 2]) !== 'まで' || SPOILT.test(tokens.slice(i + 1).map(surf).join('')) || (said || opens(tokens, at)) && closes(tokens, i) && !WARMS.test(tokens.slice(0, at).map(surf).join('')); // not 寒いね。このお茶、温いよ
}
/* 辛い: からい is a taste (カレーが辛い, 辛い料理, 辛いものを食べる), つらい anything hard to bear. 料理が辛い may be either, and so may a curry of which anything
   more is said, which can be hard to eat: もうカレーは辛い, 寝不足でカレーが辛い, カレーは辛いよ、お腹いっぱいで. */
const HOT = /(?:カレー|キムチ|(?:麻婆|マーボー)豆腐|トウガラシ|とうがらし|七味|わさび|ワサビ|山葵|からし|辛子|マスタード|タバスコ|チゲ|豆板醤|コチュジャン|ハバネロ|胡椒|コショウ|ラー油|スパイス|香辛料|ペペロンチーノ|明太子|^味|味付け|スープ|^ソース|^タレ|^ルー|味噌汁|みそ汁|漬物|せんべい|煎餅)$/;
const NOODLES = /(?:ラーメン|うどん|麺|炒飯|チャーハン|パスタ)$/, COOKED = /(?:料理|食べ物|弁当|(?<!真)鍋|おかず|つまみ|菓子|スナック)$/, food = s => HOT.test(s) || NOODLES.test(s) || COOKED.test(s);
const BURNS = /^.{0,6}(?:水(?!曜|分|だけ|しか)|牛乳|汗(?!だく)|(?:舌|口の中)(?!.{0,4}(?:切|噛|怪我|傷))|ひり|ヒリ)/; // 辛くて汗が出る, 辛かったら牛乳を飲む, 辛い！　水！
function tastes(tokens, i) {
  const next = tokens[i + 1], [noun, then] = nounAfter(tokens, i), depth = surf(next) === 'さ', rest = restOf(tokens, i), after = tokens.slice(i + 1).map(surf).join('');
  if (depth && (/^(?:控え|抑え)/.test(surf(tokens[i + 2])) || surf(tokens[i + 2]) === 'の' && surf(tokens[i + 3]) !== '味' && food(nounAfter(tokens, i + 2)[0]))) return true; // 辛さ控えめ, この辛さの弁当
  if (food(noun) && then !== 'の' || HOT.test(noun) && !/の修[業行]/.test(rest)) return true; // not 辛い料理の修業
  const before = clauseBefore(tokens, i);
  if (/^(?:する|作る)$/.test(next?.base_form) && food(objectOf(before))) return true; // カレーを辛くする
  if (/^のを?食(?:べ(?!物|もの|ること)|[うっ]|いた)(?!.*(?:忘れ|紛ら|誤魔化|ごまか|癒|過ご|乗り[切越]))/.test(rest) && !before.some(t => is(t, '助詞') && /^[がで]$/.test(surf(t)))) return true; // 辛いの食べたい, not 辛いのを食べて忘れる
  const at = depth ? surf(tokens[i - 1]) === 'の' ? i - 2 : -1 : saidOf(tokens, i), of = surf(tokens[at]), said = opening(tokens, at);
  if (depth) return THIS.test(said) ? food(of) : !said && (HOT.test(of) || NOODLES.test(of)); // カレーの辛さ, not 連日のカレーの辛さ
  if (/^(?:|はず|わけ)$/.test(noun)) { // not カレーは辛い思い出だ
    if (!close(tokens, at, i, THIS.test(said))) return false;
    // not このカレーは辛いな、今の胃には and もう満腹だ。このラーメンは辛い
    if (THIS.test(said)) return food(of) && !/^[^、…。！？!?]*[、…]+(?![、…。！？!?」』]|$|.{0,6}(?:美味|おいし|うま|旨|水))/.test(after) && !/腹|胃|酔い|病み上がり/.test(tokens.map(surf).join('')) && !/食べられな/.test((COOKED.test(of) ? tokens : tokens.slice(0, i)).map(surf).join(''));
    return (HOT.test(of) || NOODLES.test(of) && surf(tokens[at + 1]) === 'が') && opens(tokens, at) && (closes(tokens, i) || BURNS.test(after));
  }
  if (/^(?:方|ほう|店)$/.test(noun)) return HOT.test(of) || NOODLES.test(of);
  return /^(?:もの|物|モノ)(?:[をがはも]|とか|でも|って|ばかり|ばっかり)?(?:あまり|あんまり|結構|けっこう|割と|わりと|大|そんなに|よく|全然)?(?:食[べうっい]|好き|嫌い|好物|苦手|欲し|平気)/.test(rest);
}
const VERBS = {
  '間近い': { from: 'まじか', to: 'まぢか', when: () => true },
  '抱く': HOLD, '抱ける': HOLD,
  '吐く': SAID_OUT, '吐ける': SAID_OUT,
  '弾く': { from: 'ひ', to: 'はじ', when: (tokens, i) => {
    if (PLAYED.test(tokens.map(surf).join(''))) return false;
    const before = clauseBefore(tokens, i), thrown = surf(tokens[i]) === '弾か' && /^れ/.test(surf(tokens[i + 1]));
    if (FLICKED.test(objectOf(before))) return true;
    if (thrown && (before.some((t, k) => surf(t) === 'に' && is(before[k + 1], '名詞', '接尾辞') && !isPerson(before[k + 1]) && !/^(?:先|次|久しぶり|ため|時|最初|最後|ふう|風)$/.test(surf(before[k + 1]))) || tokens.slice(i + 2, i + 4).some(t => surf(t) === 'よう'))) return true;
    return byFinger(before, /^(?:指先?|デコピン)$/) && (thrown || before.some(t => FLICK.test(surf(t))));
  } },
  '空く': { from: 'あ', to: 'す', when: emptied },
  '空い': [{ from: 'むなしい', to: 'すい', when: emptied }, { from: 'むなしい', to: 'あい', when: () => true }], // 空いたって, which SudachiDict takes for 空しい
  '捲る': [{ from: 'めく', to: 'まく', when: (tokens, i) => { const before = clauseBefore(tokens, i); return ROLLED.test(objectOf(before)) || /を 裾 の (?:ズボン|袴|着物)/.test(before.map(surf).join(' ')); } }, { from: 'まく', to: 'めく', when: (tokens, i) => TURNED.test(objectOf(clauseBefore(tokens, i))) }],
  '潜る': THROUGH, '潜れる': THROUGH,
  '温い': { from: 'ぬく', to: 'ぬる', when: lukewarm },
  '辛い': { from: 'つら', to: 'から', when: tastes },
  '瞬く': { from: 'しばたた', to: 'またた', when: (tokens, i) => !clauseBefore(tokens, i).some((t, k, before) => k && EYE.test(surf(t)) && ['を', 'も'].includes(surf(before[k - 1]))) },
  '止める': { from: 'と', to: 'や', when: givesUp },
  '摘む': { from: 'つ', to: 'つま', when: (tokens, i) => {
    const before = clauseBefore(tokens, i), object = objectOf(before);
    if (PINCHED.test(object)) return true;
    const passive = /^れ/.test(surf(tokens[i + 1])), by = surf(before[0]) === 'も' ? 2 : 0;
    const end = tokens.findIndex((t, k) => k > i && STOP.test(surf(t))), rest = tokens.slice(i + 1, end < 0 ? undefined : end), other = rest.some(t => is(t, '名詞') && !PINCHED.test(surf(t))); // 指先で摘まれた茶葉
    if (passive && (!other || /^れた(?:よう|みたい|気分|気が|顔)/.test(rest.map(surf).join(''))) && surf(before[by]) === 'に' && /^(?:狐|きつね|キツネ)$/.test(surf(before[by + 1]))) return true; // 狐にでも摘まれたような
    return !(other && /^[れせ]/.test(surf(tokens[i + 1]))) && !before.some(t => PICKED.test(surf(t))) && byFinger(before, other || object ? /^(?:指先?|ピンセット|布|箸|トング)$/ : /^(?:指先?|[二三23２３]本|ピンセット|布|箸|トング)$/);
  } },
};

/* 今日は and 今晩は are one word, the greeting, only where they are all that is said: 「今日は」, 今晩は！. SudachiDict takes them for it after
   a mark too (……今日は天ぷら, 「今日は……すみません」), where they are きょう and は, こんばん and は. */
const GREETINGS = new Map([['今日は', ['こんにちは', 'きょう', 1]], ['今晩は', ['こんばんは', 'こんばん', 1]]]);
const GREETS = /^(?:[。．！!♪～〜☆★♡♥」』）)”’"〉》】〕］\]＞>≫]|\s*)$/;
const greets = next => GREETS.test(surf(next));
/* 今日 and は side by side are not looked up as the greeting either (core/learning-native.cjs) */
const dayAndWa = (surface, next) => GREETINGS.has(surface) && !greets(next);
function apart(tokens, i) {
  const t = tokens[i], [said, day, accent] = GREETINGS.get(surf(t)) || [];
  if (!said || fixed(t) || kanaOf(t.reading) !== said || greets(tokens[i + 1])) return null;
  const at = Number.isInteger(t.start) ? t.start + 2 : undefined, word = surf(t).slice(0, 2);
  const { subtokens, reading_source, readingSource, ...own } = t, part = { lexeme: null, reading_ambiguous: false };
  return [
    { ...own, ...part, surface: word, base_form: word, normalized: word, reading: day, readingSource: 'context', grammar: ['名詞', '普通名詞', '副詞可能'], pos: '名詞', pitch: [accent], end: at },
    { ...own, ...part, surface: 'は', base_form: 'は', normalized: 'は', reading: 'は', grammar: ['助詞', '係助詞', '*'], pos: '助詞', pitch: [], start: at },
  ];
}

function contextReadings(tokens) {
  if (!Array.isArray(tokens)) return tokens;
  const out = tokens.slice();
  /* the UniDic accent belonged to the old reading; speech estimates the new one */
  const set = (i, reading, pitch = []) => { if (kanaOf(out[i].reading) !== reading) out[i] = { ...out[i], reading, readingSource: 'context', pitch, lexeme: null, reading_ambiguous: false }; };
  for (let i = 0; i < out.length; i++) {
    const two = apart(out, i);
    if (two) out.splice(i, 1, ...two);
    const token = out[i];
    if (fixed(token) || token.readingSource === 'context') continue;
    if (ITSU.test(token.surface)) {
      const said = kanaOf(token.reading), stem = ['なんどき', 'なんじ', 'いつ'].find(r => said.startsWith(r))?.length ?? -1;
      const to = stem < 0 ? '' : whatTime(out, i);
      if (to) set(i, to + said.slice(stem));
      continue;
    }
    if (RISE.test(token.surface) && kanaOf(token.reading).startsWith('たちのぼ') && standsUp(out, i)) {
      set(i, 'たちあが' + kanaOf(token.reading).slice(4));
      out[i] = { ...out[i], base_form: '立ち上がる', normalized: '立ち上がる' };
      continue;
    }
    const verbs = Object.hasOwn(VERBS, token.base_form) && token.surface[0] === token.base_form[0] ? [VERBS[token.base_form]].flat() : [];
    // つま of 摘ま｜れる is つむ, not yet つまむ
    const said = kanaOf(token.reading), verb = verbs.find(v => said.startsWith(v.from) && !(said.startsWith(v.to) && said !== v.to) && v.when(out, i));
    if (verb) set(i, verb.to + said.slice(verb.from.length));
    const prev = out[i - 1], next = out[i + 1], after = out[i + 2];
    const rule = RULES.find(r => r.surface === token.surface && kanaOf(token.reading) === r.from && r.when(touches(prev, token) ? prev : null, next, after, out, i));
    if (!rule) continue;
    if (!rule.alone && (!touches(token, next) || (after && !touches(next, after) && rule.surface === '人気'))) continue;
    set(i, rule.to, rule.pitch);
    if (rule.as) out[i] = { ...out[i], ...rule.as };
  }
  return out;
}

module.exports = { contextReadings, dayAndWa };
