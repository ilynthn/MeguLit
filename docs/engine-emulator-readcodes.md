# 模拟器读码表（按作品）

本文件由 `node tools/emu-readcode-table.cjs <LunaHook 树>/LunaHook/emulators` 从固定版本的 LunaHook 各游戏表生成，不要手改；说明见 [engine-emulator-embed.md](engine-emulator-embed.md)。

「写回」= 隐藏原文时 MeguLit 把这条钩子读到的客户机字符串原地换成等长空白（`native/megulithook/GuestText.h`）；「只读」= 只能读出台词，游戏里的原文藏不掉。状态「未实机」= 只做过静态核对和回放自测；实机验证过的作品记在 engine-emulator-embed.md 的「已验证」表。

## yuzu / suyu / sudachi / sumi / citron / Eden（Switch）

429 部作品、1221 条钩子；其中 392 部作品的 1097 条钩子可写回。

| 作品 | 标题 ID | 钩子：版本 客户机地址 · 编码 · 参数 · 写回 | 状态 |
|---|---|---|---|
| Sullyland Nursery Rhyme | 01005E5023A0A000 | 1.0.0 `8001B580` UTF-8 x0 写回 | 未实机 |
| Le Mirage Mystique | 0100E81024F40000 | 1.0.0 `81D08180` UTF-16 x0+0x14 写回<br>1.0.1 `81D081B0` UTF-16 x0+0x14 写回 | 未实机 |
| BLACK WOLVES SAGA -Weiβ und Schwarz- | 010049A022BA0000 | 1.0.0 `800981B0` UTF-8 x0 写回 | 未实机 |
| PSYCHIC ECLIPSE -reload- | 0100A0001B9F0000 | 1.2.0 `81541CB4` UTF-16 x0+0x14 写回<br>1.2.0 `81544CD0` UTF-16 x0+0x14 写回 | 未实机 |
| ファミコン探偵倶楽部 笑み男 | 0100A9501759E000 | 1.0.0 `8002978C` UTF-16 x0+10 只读（自带读法 mages_readstring） | 只读 |
| CHAOS;HEAD / CHAOS;CHILD らぶChu☆Chu！ DOUBLE PACK | 0100E8B024BE6001 | 1.0.0 `80032690` UTF-16 x0+9 只读（自带读法 mages_readstring） | 只读 |
| CHAOS;HEAD / CHAOS;CHILD らぶChu☆Chu！ DOUBLE PACK | 0100E8B024BE6002 | 1.0.0 `800724E0` UTF-16 x0+9 只读（自带读法 mages_readstring） | 只读 |
| CHAOS;CHILD | 01004620180D2000 | 1.0.0 `80034450` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| CHAOS;HEAD NOAH | 0100D650180CA000 | 1.0.0 `8003A250` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| この世の果てで恋を唄う少女ＹＵ－ＮＯ | 0100B9B00C6A4000 | 1.0.0 `8003D3C4` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.3 `8003D414` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| The Charming Empire | 010006200949E000 | 1.0.0 `8019030C` UTF-16 x0+0x14 写回<br>1.1.0 `8012AA0C` UTF-16 x0+0x14 写回 | 未实机 |
| クドわふたー Converted Edition | 0100F1B01C94E000 | 1.0.0 `8016F7F0` UTF-16 x8 写回 | 未实机 |
| The House in Fata Morgana - Dreams of the Revenants Edition | 010016101100A000 | 1.0.0 `8016E390` UTF-16 x1+0x14 写回 | 未实机 |
| ハミダシクリエイティブ | 01006FF014152000 | 1.0.0 `8003F6D4` UTF-8 x1 写回 | 未实机 |
| 君に惑い、君に溺れる。 | 010079D02431E000 | 1.0.0 `8011C76C` UTF-8 x1 写回 | 未实机 |
| 千銃士:Rhodoknight | 01001D402587E000 | 1.0.0 `81EAB6B4` UTF-16 x0+0x14 写回 | 未实机 |
| Dreamin' Her -僕は、彼女の夢を見る。- | 01003000276E4000 | 1.0.0 `80126E10` UTF-8 x8 写回<br>1.0.1 `80126D44` UTF-8 x8 写回<br>1.0.0 `80195410` UTF-16 x8 写回<br>1.0.1 `801954E4` UTF-16 x8 写回 | 未实机 |
| Clover Reset | 0100C920270AA000 | 1.0.0 `80046370` UTF-8 x1 只读（逐字） | 只读 |
| sins of KALEIDO | 010090802801A000 | 1.0.0 `821838BC` UTF-16 x0+0x14 写回<br>1.0.1 `82149C44` UTF-16 x0+0x14 写回 | 未实机 |
| DRAMAtical Murder re:code | 01005E8023EEE000 | 1.0.0 `8012D9F0` UTF-8 x1 写回 | 未实机 |
| CRAZY CHA!N -エルピスの鎖- | 0100020023EB6000 | 1.0.0 `81DE2D24` UTF-16 x0+0x14 写回<br>1.0.0 `81D71180` UTF-16 x0+0x14 写回 | 未实机 |
| Dear Mirror Flower | 0100AA9025A4C000 | 1.0.0 `818F4BD4` UTF-16 x0+0x14 写回 | 未实机 |
| 魔法少女ノ魔女裁判 | 0100D20026E02000 | 2.0.0a `819AB020` UTF-16 x0+0x14 写回<br>2.0.0a `8196D4C8` UTF-16 x0+0x14 写回<br>2.0.1a `819AB4F0` UTF-16 x0+0x14 写回<br>2.0.1a `8196D998` UTF-16 x0+0x14 写回 | 未实机 |
| ハッピールートを終わらせて | 01008EC02394E000 | 1.0.0 `816A4E74` UTF-16 x0+0x14 写回<br>1.0.1 `8189D548` UTF-16 x0+0x14 写回 | 未实机 |
| Dies irae -Amantes amentes- | 0100BB900B5B4000 | 全部 `262C44` Shift-JIS x3 写回（1.0.0 & 1.0.1） | 未实机 |
| 戦国†恋姫EX～COLLECTION～ | 010079F01E36A000 | 1.0.0 `804D7FD0` UTF-8 x0 写回<br>1.0.2 `804DA920` UTF-8 x0 写回 | 未实机 |
| CARTAGRA | 01007ED02424E000 | 1.0.0 `801A24E0` UTF-16 x8 写回<br>1.0.0 `8010EFB8` UTF-8 x9 写回 | 未实机 |
| Starry☆Sky～Spring Memories～ | 0100A3D026610000 | 1.0.0 `81B951AC` UTF-16 x0+0x14 写回 | 未实机 |
| 陰キャラブコメ　インシツマシマシ | 0100D640254B0000 | 1.0 `8253DF90` UTF-16 x0+0x14 写回<br>1.0 `8253FF54` UTF-16 x0+0x14 写回 | 未实机 |
| Gakuen Club | 010052900B8EE000 | 1.0.0 `80128A00` UTF-16 x0+0x14 写回<br>1.1.0 `8012962C` UTF-16 x0+0x14 写回 | 未实机 |
| ハンサムロンダリング -the mystic lover- | 010056B024B92000 | 1.0.0 `834D665C` UTF-16 x0+0x14 写回<br>全部 `834D669C` UTF-16 x0+0x14 写回（1.1.0 & 1.1.1） | 未实机 |
| Glass Heart Princess | 01002AB02254C000 | 1.0.0 `8005D740` UTF-8 x1 写回 | 未实机 |
| この素晴らしい世界に祝福を！　この欲望の衣装に寵愛を！ | 010016C011AAA000 | 1.0.0 `803D9698` UTF-16 x0+0x14 写回 | 未实机 |
| UN:LOGICAL | 010068501FF9A000 | 1.0.2 `81BE9F48` UTF-16 x0+0x14 写回<br>1.0.2 `818ED370` UTF-16 x0+0x14 写回<br>1.0.2 `81BE889C` UTF-16 x0+0x14 写回（name）<br>全部 `818EE690` UTF-16 x0+0x14 写回（1.0.0 & 1.0.1）<br>全部 `81BEC158` UTF-16 x0+0x14 写回<br>全部 `81BECDD4` UTF-16 x0+0x14 写回（name） | 未实机 |
| KANADE | 0100A05026270000 | 1.0.0 `80050E70` UTF-16 x0 写回 | 未实机 |
| Apathy 鳴神学園 霊怪記 | 01005FE025F22000 | 1.0.0 `80074E60` UTF-16 x0 写回<br>1.0.1 `80075A60` UTF-16 x0 写回 | 未实机 |
| Neon Clash Echoes of the Lost | 0100A19025D44000 | 1.0.0 `81C3F8AC` UTF-16 x0+0x14 写回 | 未实机 |
| Please Be Happy | 01003CA01F3AE000 | 1.0.0 `82660D48` UTF-16 x0+0x14 写回<br>1.0.4 `839309D4` UTF-16 x0+0x14 写回 | 未实机 |
| 星空鉄道とシロの旅 | 010045702355C000 | 1.0.0 `81AA3B14` UTF-16 x0+0x14 写回 | 未实机 |
| 闇色の魔珠 | 010024F024250000 | 1.0.0 `8011EDA4` UTF-16 x8 只读（自带读法 t010024F024250000） | 只读 |
| かまいたちの夜×３ | 0100D8B01D4FA000 | 1.0.1 `8005E8A4` Shift-JIS x9 写回（0x8005E8AC也行） | 未实机 |
| DESIRE remaster ver. | 0100D870102BC000 | 1.0.0 `8003D3B4` Shift-JIS x0 写回 | 未实机 |
| PanicPalette ～パニックパレット～ | 010063C0212BE000 | 全部 `8001DA30` Shift-JIS x0 写回（1.0.1 1.1.0） | 未实机 |
| The Ancient Magus' Bride Midsummer Pilgrimage | 01008D101EC40000 | 1.0.0 `8006F4E0` UTF-16 x1 写回 | 未实机 |
| 白恋サクラ＊グラム | 0100EC30206AE000 | 1.0.0 `8048ECB4` UTF-8 x0 只读（自带读法 T0100EC30206AE000） | 只读 |
| もし、この世界に神様がいるとするならば | 0100B38021590000 | 1.0.0 `8177502C` UTF-16 x0+0x14 写回 | 未实机 |
| オンエア！ | 010015301DB94000 | 4.0.4 `83EF26A8` UTF-16 x0+0x14 写回<br>4.0.0 `83EECAB8` UTF-16 x0+0x14 写回 | 未实机 |
| Blackish House sideA→ -Retour- | 01005CF02300A000 | 1.0.0 `83485010` UTF-16 x0+0x14 写回<br>1.0.1 `834C1038` UTF-16 x0+0x14 写回 | 未实机 |
| Blackish House ←sideZ -Retour- | 0100BB80260C2000 | 1.0.0 `83F50518` UTF-16 x0+0x14 写回<br>1.0.1 `83F50678` UTF-16 x0+0x14 写回 | 未实机 |
| その日の獣には、 | 0100BEE01FE42000 | 全部 `804E32EC` UTF-8 x0 写回（1.0.0 1.0.2） | 未实机 |
| DistortedCode －生者の残り香－ | 0100B9701BD4E000 | 1.0.1 `80011A48` Shift-JIS x0 写回<br>1.0.1 `80020184` Shift-JIS x1 写回<br>1.0.5 `80011D5C` Shift-JIS x0 写回<br>1.0.5 `80020764` Shift-JIS x1 写回 | 未实机 |
| DYNAMIC CHORD feat.[rēve parfait] | 010076902126E000 | 1.0.0 `81A48614` UTF-8 x1 写回<br>1.0.0 `81A5D890` UTF-8 x1 写回 | 未实机 |
| DYNAMIC CHORD feat.Liar-S Remaster edition | 0100447021272000 | 1.0.0 `81B67904` UTF-16 x0+0x14 写回<br>1.0.0 `81B6796C` UTF-16 x0+0x14 写回 | 未实机 |
| DYNAMIC CHORD feat.KYOHSO Remaster edition | 010036F023A16000 | 1.0.0 `81B6D55C` UTF-16 x0+0x14 写回 | 未实机 |
| DYNAMIC CHORD feat.apple-polisher Remaster edition | 0100C32023A1A000 | 1.0.0 `81B72940` UTF-16 x0+0x14 写回 | 未实机 |
| うたの☆プリンスさまっ♪Amazing Aria & Sweet Serenade LOVE | 0100D4300EBF8000 | 1.0.0 `80038B34` Shift-JIS x0 写回 | 未实机 |
| うたの☆プリンスさまっ♪ Repeat LOVE | 010024200E00A000 | 1.0.0 `800374A0` Shift-JIS x0 写回<br>1.0.0 `8002EA08` Shift-JIS x0 写回 | 未实机 |
| うたの☆プリンスさまっ♪Debut | 010088200EFE8000 | 1.0.0 `800104C4` Shift-JIS x0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪All Star | 0100B3E0149FC000 | 1.0.0 `800102E4` Shift-JIS x0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪All Star After Secret | 01008030149FE000 | 1.0.0 `800586D4` Shift-JIS x0 只读（自带读法 T01008030149FE000） | 只读 |
| 連呪 | 01007FD0211DA000 | 1.0.0 `83700E60` UTF-16 x0+0X14 写回 | 未实机 |
| DIG-ROCK -Documentary of Youthful Sounds- | 010081D016E4E000 | 1.0.0 `80054004` UTF-8 x2 写回 | 未实机 |
| 十鬼の絆 | 010065402030A000 | 1.0.0 `8007AA98` Shift-JIS x1 写回（其一）<br>1.0.0 `80285258` Shift-JIS x1 写回（其二） | 未实机 |
| 岩倉アリア | 010061701DB38000 | 1.0.1 `80026EDC` UTF-16 x0+8 只读（自带读法 mages_readstring） | 只读 |
| 悠久のティアブレイド | 01006A60216CA000 | 1.0.0 `80017890` UTF-8 x0 写回 | 未实机 |
| 勿ノ怪契リ | 0100AAD0210B6000 | 1.0.0 `818F9200` UTF-16 x1+0X14 写回<br>1.0.0 `818F970C` UTF-16 x1+0X14 写回<br>1.0.1 `818EC3E0` UTF-16 x1+0X14 写回<br>1.0.1 `818EC5C8` UTF-16 x1+0X14 写回 | 未实机 |
| アルカナ・ファミリア Rinato (Arcana Famiglia Rinato) | 010008702297A000 | 1.0.0 `8189483C` UTF-16 x0+0X14 写回 | 未实机 |
| Side Kicks! beyond | 010087201EEA6000 | 全部 `81A16000` UTF-16 x0+0X14 写回（1.0.0 & 1.0.2） | 未实机 |
| Romance MD: Always On Call | 0100C9C01E960000 | 1.0.0 `817BC894` UTF-16 x0+0X14 写回 | 未实机 |
| ToHeart | 01003D9020854000 | 1.0.0 `8013AF1C` UTF-8 x1 写回<br>1.0.1 `8000B92C` UTF-8 x1 写回 | 未实机 |
| VIRTUAL GIRL @ WORLD'S END | 010096E021CF2000 | 1.0.0 `817E1CC8` UTF-16 x0+0X14 写回 | 未实机 |
| レッドベルの慟哭 (The Red Bells Lament) | 01006660233C6000 | 1.0.0 `81FE7C1C` UTF-16 x12+0X14 写回<br>1.0.2 `81FF40FC` UTF-16 x12+0X14 写回<br>1.0.3 `81FF61A4` UTF-16 x12+0X14 写回<br>1.0.4 `81FF65B4` UTF-16 x12+0X14 写回<br>1.1.0 `81FFC1AC` UTF-16 x12+0X14 写回 | 未实机 |
| シロガネｘスピリッツ！ | 010056401B548000 | 1.0.0 `80497710` UTF-8 x0 写回 | 未实机 |
| 花咲ワークスプリング！ | 0100E7701A40C000 | 1.0.0 `8001DFB4` Shift-JIS x0 写回 | 未实机 |
| ボク姫PROJECT | 01008D20101DE000 | 1.0.0 `810D7930` UTF-16 x0+0X14 写回<br>1.0.1 `810D5260` UTF-16 x0+0X14 写回 | 未实机 |
| リプキス | 010022E00C9D8000 | 1.0.0 `80080938` UTF-8 x0 写回<br>1.0.1 `80080918` UTF-8 x0 写回 | 未实机 |
| 甘えかたは彼女なりに。 | 01003B900C9DC000 | 1.0.0 `800A9D74` Shift-JIS x0 写回 | 未实机 |
| かけぬけ★青春スパーキング！ | 0100D1A014A4A000 | 1.0.0 `80005050` Shift-JIS x0 写回 | 未实机 |
| Paradigm Paradox | 010050E012CB6000 | 1.0.0 `801A0590` UTF-8 x1 写回（人名+文本）<br>1.0.0 `800DE554` UTF-8 x0 写回（prolog+文本） | 未实机 |
| 放課後シンデレラ２ | 0100AA301A99E000 | 1.0.0 `800B1948` UTF-8 x0 写回<br>1.0.2 `800B1950` UTF-8 x0 写回 | 未实机 |
| はつゆきさくら | 01009D3019684000 | 1.0.0 `800209CC` Shift-JIS x0 写回 | 未实机 |
| VARIABLE BARRICADE | 010045C0109F2000 | 1.0.0 `8004FEA0` UTF-8 x2 写回<br>1.0.0 `80042DF4` UTF-8 x0 写回<br>1.0.1 `800E3424` UTF-8 x0 写回（"System Messages + Choices"), //Also includes the names of characters,）<br>1.0.1 `800FB080` UTF-8 x3 写回（Main Text） | 未实机 |
| 月の彼方で逢いましょう | 010060A0161EC000 | 1.0.0 `80452B6C` UTF-8 x0 写回<br>1.0.0 `804A94C4` UTF-8 x1 写回<br>1.0.1 `804A441C` UTF-8 x9 写回<br>1.0.1 `804BAD94` UTF-8 x1 写回 | 未实机 |
| ふゆから、くるる。 //01002AF019F88000 | 01008DC019F7A000<br>01002AF019F88000 | 全部 `8047C95C` UTF-8 x0 写回（1.0.0 & 1.0.2） | 未实机 |
| 添いカノ ～ぎゅっと抱きしめて～ | 0100D4800C476000 | 1.0.0 `80081548` UTF-8 x0 写回 | 未实机 |
| 軍靴をはいた猫 | 01003FF010312000 | 1.0.0 `80095FDC` UTF-16 x1 写回 | 未实机 |
| 冥契のルペルカリア | 01003080177CA000 | 1.0.0 `803CB66C` UTF-8 x0 写回 | 未实机 |
| ――ｯ違う!!!+ | 0100E920175B0000 | 1.00 `816B68EC` UTF-16 x0+0x14 写回<br>1.02 `8172E6DC` UTF-16 x0+0x14 写回 | 未实机 |
| 数乱digit | 01009A60205DE000 | 1.0.0 `23992C` UTF-8 x7 写回<br>1.0.0 `238420` UTF-8 x7 写回 | 未实机 |
| 蒼黒の楔 ～緋色の欠片 玉依姫奇譚～ | 0100D4601FD60000 | 1.0.0 `832C63F8` UTF-16 x1+0x14 写回<br>1.0.0 `832763B0` UTF-16 x1+0x14 写回（过场独白） | 未实机 |
| 緋色の欠片 玉依姫奇譚 ～おもいいろの記憶～ | 0100EC001DE7E000 | 1.0.0 `81922CE8` UTF-16 x0+0x14 写回 | 未实机 |
| BYAKKO ～四神部隊炎恋記～ | 0100C30020F70000 | 1.0.0 `801051CC` UTF-8 x1 写回<br>1.0.0 `80034D08` UTF-8 x0 写回 | 未实机 |
| LoveR Kiss | 01007250089F8000 | 1.0.0 `80184F60` UTF-8 x0 写回 | 未实机 |
| あやかしごはん ～おおもりっ！～ for S | 01001A4021670000 | 1.0.0 `83470EA0` UTF-16 x1+0x14 写回<br>1.0.2 `83470ED0` UTF-16 x1+0x14 写回 | 未实机 |
| OVER REQUIEMZ | 0100859027B4C000 | 1.0.0 `82341D2C` UTF-16 x0+0x14 写回 | 未实机 |
| OVER REQUIEMZ | 0100E9801CAC2000 | 1.0.0 `8208F5C0` UTF-16 x0+0x14 写回<br>1.0.1 `8299E69C` UTF-16 x0+0x14 写回<br>1.0.1 `8299F9B0` UTF-16 x0+0x14 写回 | 未实机 |
| Memories Off | 0100978013276000 | 1.0.0 `8003EEAC` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `8003EEBC` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| Memories Off ～それから～ | 0100B4A01326E000 | 1.0.0 `8003FB7C` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `8003FB8C` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| メモリーズオフ それからagain | 01004B3020BFE000 | 1.0.0 `800295BC` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| Memories Off 2nd | 0100D31013274000 | 1.0.0 `8003EE0C` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `8003EE1C` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| Memories Off #5 とぎれたフィルム | 010073901326C000 | 1.0.0 `8003F6AC` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `8003F5FC` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| メモリーズオフ #5 encore | 010073A020C00000 | 1.0.0 `80051710` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| メモリーズオフ ゆびきりの記憶 | 010079C012896000 | 1.0.0 `800440EC` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| メモリーズオフ6 ～T-wave～ | 010047A013268000 | 1.0.0 `80043D7C` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `80043D5C` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| 想い出にかわる君 ～メモリーズオフ～ | 0100FFA013272000 | 1.0.0 `8003EF6C` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.1 `8003EF7C` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| シンスメモリーズ 星天の下で | 0100E94014792000 | 全部 `80048CC8` UTF-16 x0+4 只读（自带读法 mages_readstring）（line + name => join）<br>全部 `8004F44C` UTF-16 x0+4 只读（自带读法 mages_readstring）（fast trophy）<br>全部 `8004F474` UTF-16 x0+4 只读（自带读法 mages_readstring）（prompt）<br>全部 `80039DC0` UTF-16 x0+4 只读（自带读法 mages_readstring）（choice） | 只读 |
| ファミコン探偵倶楽部 消えた後継者 | 0100B4500F7AE000 | 1.0.0 `80052A10` UTF-16 x0+3 只读（自带读法 mages_readstring） | 只读 |
| ファミコン探偵倶楽部PartII うしろに立つ少女 | 010078400F7B0000 | 1.0.0 `8004CB30` UTF-16 x0+3 只读（自带读法 mages_readstring） | 只读 |
| やはりゲームでも俺の青春ラブコメはまちがっている。 | 0100E0D0154BC000 | 1.0.0 `8005DFB8` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| CHAOS;HEAD NOAH | 0100957016B90000 | 1.0.0 `80046700` UTF-16 x0 只读（自带读法 mages_readstring）<br>1.0.0 `8003A2C0` UTF-16 x0 只读（自带读法 mages_readstring）（choice）<br>1.0.0 `8003EAB0` UTF-16 x0 只读（自带读法 mages_readstring）（TIPS list (menu)）<br>1.0.0 `8004C648` UTF-16 x0 只读（自带读法 mages_readstring）（system message）<br>1.0.0 `80050374` UTF-16 x0 只读（自带读法 mages_readstring）（TIPS (red)）<br>1.0.1 `8004672C` UTF-16 x0 只读（自带读法 mages_readstring） | 只读 |
| 白と黒のアリス | 0100A460141B8000 | 1.0.0 `80013F20` UTF-8 x0 写回<br>1.0.0 `80013F94` UTF-8 x0 写回<br>1.0.0 `8001419C` UTF-8 x0 写回 | 未实机 |
| 白と黒のアリス -Twilight line- | 0100A460141B8000 | 1.0.0 `80014260` UTF-8 x0 写回<br>1.0.0 `800142D4` UTF-8 x0 写回<br>1.0.0 `800144DC` UTF-8 x0 写回 | 未实机 |
| CLANNAD | 0100A3A00CC7E000 | 1.0.0 `80072D00` UTF-16 x1 写回<br>1.0.7 `80072D30` UTF-16 x1 写回 | 未实机 |
| 蝶の毒 華の鎖～大正艶恋異聞～ | 0100A1200CA3C000 | 1.0.0 `800968BC` UTF-16 x1 写回<br>全部 `80095010` UTF-16 x1 写回（2.0.1 & 2.0.4  // Main Text + Names） | 未实机 |
| Live a Live | 0100C29017106000 | 1.0.0 `80A05170` UTF-16 x0 写回 | 未实机 |
| さくらの雲＊スカアレットの恋 | 01006590155AC000 | 1.0.0 `804E4858` UTF-8 x3+1 写回（name）<br>1.0.0 `804E4870` UTF-8 x0 写回（dialogue） | 未实机 |
| マジェスティック☆マジョリカル | 01000200194AE000 | 1.0.0 `80557408` UTF-8 x0 写回（name）<br>1.0.0 `8059EE94` UTF-8 x3 写回（player name）<br>1.0.0 `80557420` UTF-8 x0 写回（dialogue） | 未实机 |
| マツリカの炯-kEi- 天命胤異伝 | 0100EA001A626000 | 1.0.0 `8017AD54` UTF-32 x1 写回（text）<br>1.0.0 `80174D4C` UTF-32 x1 写回（name） | 未实机 |
| マツリカの炯-kEi- 天命華燭伝 | 0100DAA021616000 | 1.0.0 `8024667C` UTF-32 x0 写回<br>1.0.0 `80238084` UTF-32 x8 写回<br>1.0.0 `80245C30` UTF-32 x1 写回<br>1.0.1 `802466D4` UTF-32 x0 写回<br>1.0.1 `802384F4` UTF-32 x8 写回<br>1.0.1 `80245CF8` UTF-32 x1 写回 | 未实机 |
| 茉莉花之炯 天命胤異傳 | 0100F5A01EA12000 | 1.0.0 `80138DFC` UTF-32 x1 写回（text）<br>1.0.0 `801769CC` UTF-32 x0 写回（name） | 未实机 |
| キューピット・パラサイト | 0100F7E00DFC8000 | 1.0.1 `80057910` UTF-32 x2 写回（name + text）<br>1.0.1 `80169DF0` UTF-32 x0 写回（choice） | 未实机 |
| ラディアンテイル | 0100925014864000 | 1.0.0 `80075190` UTF-8 x1 写回（prompt）<br>1.0.0 `8002FB18` UTF-8 x0 写回（name）<br>1.0.0 `8002FD7C` UTF-8 x0 写回（text）<br>1.0.0 `8004CF28` UTF-8 x1 写回（text） | 未实机 |
| ラディアンテイル ～ファンファーレ！～ | 010088B01A8FC000 | 1.0.1 `8003A880` UTF-8 x0 写回<br>1.0.1 `8004EB08` UTF-8 x1 写回<br>1.0.1 `8005BFF4` UTF-8 x0 写回<br>1.0.1 `8005F0D4` UTF-8 x3 写回 | 未实机 |
| MUSICUS | 01000130150FA000 | 1.0.0 `80462DD4` UTF-8 x0+1 写回（name）<br>1.0.0 `80462DEC` UTF-8 x0 写回（dialogue 1）<br>1.0.0 `80480D4C` UTF-8 x0 写回（dialogue 2）<br>1.0.0 `804798E0` UTF-8 x0 写回（choice） | 未实机 |
| Story of Seasons a Wonderful Life | 0100936018EB4000 | 1.0.3 `80AC4D88` UTF-32 x0 写回（Main text）<br>1.0.3 `808F7E84` UTF-32 x0 写回（Item name）<br>1.0.3 `80BDF804` UTF-32 x0 写回（Item description） | 未实机 |
| 乙女ゲームの破滅フラグしかない悪役令嬢に転生してしまった… 〜波乱を呼ぶ海賊〜 | 0100982015606000 | 1.0.0 `81E75940` UTF-16 x1 写回（IL2CPP 字符串对象）（Hamekai.TalkPresenter$$AddMessageBacklog）<br>1.0.0 `81C9AE60` UTF-16 x1 写回（IL2CPP 字符串对象）（Hamekai.ChoicesText$$SetText）<br>1.0.0 `81EB7DC0` UTF-16 x1 写回（IL2CPP 字符串对象）（Hamekai.ShortStoryTextView$$AddText） | 未实机 |
| Death end re;Quest | 0100AEC013DDA000 | 1.0.0 `80241088` UTF-8 x8 写回（english ver） | 未实机 |
| Death end re;Quest 2 | 010001D015260000 | 1.0.0 `80225C3C` UTF-8 x8 写回 | 未实机 |
| Death end re;Quest Code Z | 010054B01BE90000 | 1.0.0 `82349188` UTF-16 x1 写回<br>1.0.2 `823DC128` UTF-16 x1 写回 | 未实机 |
| ――ッ違う!!! | 01009A401C1B0000 | 1.02 `81DD6010` UTF-16 x1+-32 写回（english ver, only long string, short string can't find.） | 未实机 |
| あかやあかしやあやかしの 綴 | 0100F7801B5DC000 | 1.0.0 `8176D78C` UTF-16 x3 写回 | 未实机 |
| 十三機兵防衛圏 | 010045C014650000 | 1.00 `80057D18` UTF-8 x0 写回（cutscene text）<br>1.00 `8026FEC0` UTF-8 x1 写回（prompt）<br>1.00 `8014EAB4` UTF-8 x0 写回（name (combat)）<br>1.00 `801528EC` UTF-8 x3 写回（dialogue (combat)）<br>1.00 `80055ACC` UTF-8 x0 写回（dialogue 2 (speech bubble)）<br>1.00 `802679C8` UTF-8 x1 写回（notification）<br>1.00 `8025E210` UTF-8 x2 写回（scene context example: 数日前 咲良高校 １年Ｂ組 教室 １９８５年５月"）<br>1.00 `8005C518` UTF-8 x0 写回（game help） | 未实机 |
| Sea of Stars | 01008C0016544000 | 1.0.45861 `83E93CA0` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.47140 `820C3FA0` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text） | 未实机 |
| Final Fantasy I | 01000EA014150000 | 1.0.1 `81E88040` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.1 `81CAE54C` UTF-16 x0 写回（IL2CPP 字符串对象）（Intro text）<br>1.0.1 `81A3E494` UTF-16 x0 写回（IL2CPP 字符串对象）（battle text）<br>1.0.1 `81952C28` UTF-16 x0 写回（IL2CPP 字符串对象）（Location） | 未实机 |
| Final Fantasy II | 01006B7014156000 | 1.0.1 `8208F4CC` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.1 `817E464C` UTF-16 x0 写回（IL2CPP 字符串对象）（Intro text）<br>1.0.1 `81FB6414` UTF-16 x0 写回（IL2CPP 字符串对象）（battle text） | 未实机 |
| Final Fantasy III | 01002E2014158000 | 1.0.1 `82019E84` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text1）<br>1.0.1 `817FFCFC` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text2）<br>1.0.1 `81B8B7E4` UTF-16 x0 写回（IL2CPP 字符串对象）（battle text）<br>1.0.1 `8192C4A8` UTF-16 x0 写回（IL2CPP 字符串对象）（Location） | 未实机 |
| Final Fantasy IV | 01004B301415A000 | 1.0.2 `81E44BF4` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.2 `819F92C4` UTF-16 x0 写回（IL2CPP 字符串对象）（Rolling text）<br>1.0.2 `81E2E798` UTF-16 x0 写回（IL2CPP 字符串对象）（Battle text）<br>1.0.2 `81B1E6A8` UTF-16 x0 写回（IL2CPP 字符串对象）（Location） | 未实机 |
| Final Fantasy V | 0100AA201415C000 | 1.0.2 `81D63E24` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.2 `81ADFB3C` UTF-16 x0 写回（IL2CPP 字符串对象）（Location）<br>1.0.2 `81A8FDA8` UTF-16 x0 写回（IL2CPP 字符串对象）（Battle text） | 未实机 |
| Final Fantasy VI | 0100AA001415E000 | 1.0.2 `81E6B350` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.2 `81AB40EC` UTF-16 x0 写回（IL2CPP 字符串对象）（Location）<br>1.0.2 `819B8C88` UTF-16 x0 写回（IL2CPP 字符串对象）（Battle text） | 未实机 |
| Final Fantasy IX | 01006F000B056000 | 1.0.1 `80034B90` UTF-16 x1 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.1 `802ADE64` UTF-16 x0 写回（IL2CPP 字符串对象）（Battle Text）<br>1.0.1 `801B1B84` UTF-16 x0 写回（IL2CPP 字符串对象）（Descriptions）<br>1.0.1 `805AA0B0` UTF-16 x0 写回（IL2CPP 字符串对象）（Key Item Name）<br>1.0.1 `805A75D8` UTF-16 x0 写回（IL2CPP 字符串对象）（Key Item Content）<br>1.0.1 `8002F79C` UTF-16 x0 写回（IL2CPP 字符串对象）（Menu）<br>1.0.1 `80CA88B0` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial1）<br>1.0.1 `80CA892C` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial2）<br>1.0.1 `80008D88` UTF-16 x1 写回（IL2CPP 字符串对象）（Location） | 未实机 |
| Norn9 Var Commons | 0100068019996000 | 1.0.0 `8003E874` UTF-8 x0 写回（English） | 未实机 |
| 薄桜鬼 真改 万葉ノ抄 | 0100EA601A0A0000 | 1.0.0 `8004E8F0` UTF-8 x1 写回 | 未实机 |
| 薄桜鬼 真改 天雲ノ抄 | 0100997017690000 | 1.0.0 `8004CACC` UTF-8 x1 写回 | 未实机 |
| 薄桜鬼 真改 銀星ノ抄 | 0100C49010598000 | 1.0.0 `80047F00` UTF-8 x1 写回 | 未实机 |
| 薄桜鬼 真改 月影ノ抄 | 0100E1E00E2AE000 | 1.0.0 `8019ECD0` UTF-8 x1 写回（Text） | 未实机 |
| 薄桜鬼　黎明録 | 0100D57014692000 | 1.0.0 `8002E94C` UTF-8 x0 写回（Text）<br>1.0.0 `8004C3F4` UTF-8 x1 写回<br>1.0.0 `8005389C` UTF-8 x0 写回<br>1.0.0 `80059B68` UTF-8 x0 写回 | 未实机 |
| 薄桜鬼SSL ～sweet school life～ | 01004EB01A328000 | 1.0.0 `8004E71C` UTF-8 x1 写回<br>1.0.1 `8004EAEC` UTF-8 x1 写回 | 未实机 |
| 薄桜鬼 真改 遊戯録　隊士達の大宴会 //三合一 | 010046601C024000 | 1.0.0 `80016730` UTF-8 x0 写回（name+text 其一）<br>1.0.0 `8013AAA0` UTF-8 x0 写回（name+text 其二）<br>1.0.0 `8009C8A0` UTF-8 x0 写回（name+text 其三）<br>1.0.0 `800167B0` UTF-8 x0 写回（name+text 其一）<br>1.0.0 `8013AFA0` UTF-8 x0 写回（name+text 其二）<br>1.0.0 `8009CCE0` UTF-8 x0 写回（name+text 其三） | 未实机 |
| Chrono Cross: The Radical Dreamers Edition | 0100AC20128AC000 | 1.0.2 `802B1254` UTF-32 x1 写回（Text） | 未实机 |
| AIR | 0100ADC014DA0000 | 1.0.1 `800A6B10` UTF-16 x1 写回（Text + Name） | 未实机 |
| 死神と少女 | 0100AFA01750C000 | 全部 `21CB08` Shift-JIS x1 写回（1.0.0&1.0.2） | 未实机 |
| Octopath Traveler II | 0100A3501946E000 | 1.0.0 `8088A4D4` UTF-16 x0 写回（main text） | 未实机 |
| NieR:Automata The End of YoRHa Edition | 0100B8E016F76000 | 1.0.2 `808E7068` UTF-16 x3 写回（Text） | 未实机 |
| レンドフルール | 0100B5800C0E4000 | 1.0.0 `80026434` UTF-8 x0 写回（Dialogue text） | 未实机 |
| Code：Realize ～彩虹の花束～ | 0100B6900A668000 | 1.0.0 `80019C14` UTF-8 x0+0x1c 写回<br>1.0.0 `80041560` UTF-8 x1 写回<br>1.0.0 `800458C8` UTF-8 x0 写回 | 未实机 |
| Diabolik Lovers Grand Edition | 0100BD700E648000 | 1.0.0 `80041080` UTF-8 x1 写回（name）<br>1.0.0 `8002886C` UTF-8 x0 写回（dialogue）<br>1.0.0 `80041040` UTF-8 x2 写回（choice1） | 未实机 |
| DIABOLIK LOVERS CHAOS LINEAGE | 010027400BD24000 | 1.0.0 `80033A00` UTF-8 x0 写回<br>1.0.2 `8001EEB8` UTF-8 x0 写回 | 未实机 |
| 忍び、恋うつつ | 0100C1E0102B8000 | 1.0.0 `8002ACA0` UTF-8 x0 写回（name）<br>1.0.0 `8002AEA4` UTF-8 x0 写回（dialogue1）<br>1.0.0 `8001CA90` UTF-8 x2 写回（dialogue2）<br>1.0.0 `80049DBC` UTF-8 x1 写回（choice） | 未实机 |
| 夜、灯す | 0100C2901153C000 | 1.0.0 `E2748EB0` UTF-32 x1 写回（text1） | 未实机 |
| Closed Nightmare | 0100D9500A0F6000 | 1.0.0 `800C0918` UTF-8 x0 写回（line + name）<br>1.0.0 `80070B98` UTF-8 x0 写回（fast trophy）<br>1.0.0 `800878FC` UTF-8 x0 写回（prompt）<br>1.0.0 `80087AA0` UTF-8 x0 写回（choice） | 未实机 |
| ゆるキャン△ Have a nice day! | 0100D12014FC2000 | 1.0.0 `816D03F8` UTF-16 x0 写回（IL2CPP 字符串对象）（dialog / backlog） | 未实机 |
| 悪役令嬢は隣国の王太子に溺愛される | 0100DA201E0DA000 | 1.0.0 `817B35C4` UTF-8 x1 写回（Dialogue） | 未实机 |
| ゆのはなSpRING！～Mellow Times～ | 0100DE200C0DA000 | 1.0.0 `80028178` UTF-8 x0 写回（name）<br>1.0.0 `8001B9D8` UTF-8 x2 写回（dialogue1）<br>1.0.0 `8001B9B0` UTF-8 x2 写回（dialogue2）<br>1.0.0 `8004B940` UTF-8 x2 写回（dialogue3）<br>1.0.0 `8004A8D0` UTF-8 x1 写回（choice） | 未实机 |
| サマータイムレンダ Another Horizon | 01005940182EC000 | 1.0.0 `818EBAF0` UTF-16 x0+0x14 写回（dialogue） | 未实机 |
| あくありうむ。 | 0100D11018A7E000 | 1.0.0 `8051A990` UTF-8 x0+1 写回（name）<br>1.0.0 `8051A9A8` UTF-8 x0 写回（dialogue）<br>1.0.0 `80500178` UTF-8 x0 写回（choice） | 未实机 |
| AKA | 0100B0601852A000 | 1.0.0 `8166EB80` UTF-16 x0 写回（IL2CPP 字符串对象）（Main text）<br>1.0.0 `817D44A4` UTF-16 x0 写回（IL2CPP 字符串对象）（Letter）<br>1.0.0 `815CB0F4` UTF-16 x0 写回（IL2CPP 字符串对象）（Mission title）<br>1.0.0 `815CDE30` UTF-16 x0 写回（IL2CPP 字符串对象）（Mission description）<br>1.0.0 `8162A910` UTF-16 x0 写回（IL2CPP 字符串对象）（Craft description）<br>1.0.0 `817FDCA8` UTF-16 x0 写回（IL2CPP 字符串对象）（Inventory item name） | 未实机 |
| Etrian Odyssey I HD | 01008A3016162000 | 1.0.2 `82D57550` UTF-16 x0 写回（IL2CPP 字符串对象）（Text）<br>1.0.2 `824FF408` UTF-16 x0 写回（IL2CPP 字符串对象）（Config Description）<br>1.0.2 `8296B4E4` UTF-16 x0 写回（IL2CPP 字符串对象）（Class Description）<br>1.0.2 `81B2204C` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Description） | 未实机 |
| Etrian Odyssey II HD | 0100B0C016164000 | 1.0.2 `82F24C70` UTF-16 x0 写回（IL2CPP 字符串对象）（Text）<br>1.0.2 `82CC0988` UTF-16 x0 写回（IL2CPP 字符串对象）（Config Description）<br>1.0.2 `8249ACD4` UTF-16 x0 写回（IL2CPP 字符串对象）（Class Description）<br>1.0.2 `81B27644` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Description） | 未实机 |
| Etrian Odyssey III HD | 0100D32015A52000 | 1.0.2 `83787F04` UTF-16 x0 写回（IL2CPP 字符串对象）（Text）<br>1.0.2 `8206915C` UTF-16 x0 写回（IL2CPP 字符串对象）（Config Description）<br>1.0.2 `82E6D1D4` UTF-16 x0 写回（IL2CPP 字符串对象）（Class Description）<br>1.0.2 `82BF5D48` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Description） | 未实机 |
| Fire Emblem Engage | 0100A6301214E000 | 1.3.0 `8248C550` UTF-16 x2 写回（IL2CPP 字符串对象）（App.Talk3D.TalkLog$$AddLog）<br>2.0.0 `820C6530` UTF-16 x2 写回（IL2CPP 字符串对象）（App.Talk3D.TalkLog$$AddLog） | 未实机 |
| AMNESIA LATER×CROWD | 0100B5700CDFC000 | 1.0.0 `800EBC34` UTF-16 x1 写回（IL2CPP 字符串对象）（waterfall）<br>1.0.0 `8014DC64` UTF-16 x1 写回（IL2CPP 字符串对象）（name）<br>1.0.0 `80149B10` UTF-16 x1 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `803ADD50` UTF-16 x1 写回（IL2CPP 字符串对象）（choice） | 未实机 |
| AMNESIA  // 1.0.0 & 1.0.1 | 0100A1E00BFEA000 | 全部 `805BBA5C` UTF-16 x2 写回（IL2CPP 字符串对象）（dialogue）<br>全部 `805E9930` UTF-16 x1 写回（IL2CPP 字符串对象）（choice）<br>全部 `805E7FD8` UTF-16 x1 写回（IL2CPP 字符串对象）（name） | 未实机 |
| AMNESIA World | 010099901461A000 | 1.0.0 `80113520` UTF-8 x3 写回（text） | 未实机 |
| Natsumon! 20th Century Summer Vacation | 0100A8401A0A8000 | 1.1.0 `80DB5D34` UTF-16 x0 写回（tutorial）<br>1.1.0 `846FA578` UTF-16 x0 写回（choice）<br>1.1.0 `8441E800` UTF-16 x0 写回（examine + dialog） | 未实机 |
| Super Mario RPG | 0100BC0018138000 | 1.0.0 `81D78C58` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.0 `81DC9CF8` UTF-16 x0 写回（IL2CPP 字符串对象）（Name）<br>1.0.0 `81C16B80` UTF-16 x1 写回（IL2CPP 字符串对象）（Cutscene）<br>1.0.0 `821281F0` UTF-16 x1 写回（IL2CPP 字符串对象）（Special/Item/Menu/Objective Description）<br>1.0.0 `81CD8148` UTF-16 x1 写回（IL2CPP 字符串对象）（Special Name）<br>1.0.0 `81FC2820` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Name Battle）<br>1.0.0 `81D08D28` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Name Off-battle）<br>1.0.0 `82151AAC` UTF-16 x0 写回（IL2CPP 字符串对象）（Shop Item Name）<br>1.0.0 `81FCC870` UTF-16 x1 写回（IL2CPP 字符串对象）（Objective Title）<br>1.0.0 `821BD328` UTF-16 x0 写回（IL2CPP 字符串对象）（Monster List - Name）<br>1.0.0 `820919B8` UTF-16 x0 写回（IL2CPP 字符串对象）（Monster List - Description）<br>1.0.0 `81F56518` UTF-16 x0 写回（IL2CPP 字符串对象）（Info）<br>1.0.0 `82134CE0` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Category）<br>1.0.0 `82134F30` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Name）<br>1.0.0 `821372E4` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Description 1）<br>1.0.0 `82137344` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Description 2）<br>1.0.0 `81D0EE80` UTF-16 x2 写回（IL2CPP 字符串对象）（Location）<br>1.0.0 `82128F64` UTF-16 x0 写回（IL2CPP 字符串对象）（Album Title）<br>1.0.0 `81F572A0` UTF-16 x3 写回（IL2CPP 字符串对象）（Load/Save Text）<br>1.0.0 `81D040A8` UTF-16 x0 写回（IL2CPP 字符串对象）（Levelup First Part）<br>1.0.0 `81D043FC` UTF-16 x0 写回（IL2CPP 字符串对象）（Levelup Second Part）<br>1.0.0 `81D04550` UTF-16 x0 写回（IL2CPP 字符串对象）（Levelup New Ability Description）<br>1.0.0 `81FBFA18` UTF-16 x0 写回（IL2CPP 字符串对象）（Yoshi Mini-Game Header）<br>1.0.0 `81FBFA74` UTF-16 x0 写回（IL2CPP 字符串对象）（Yoshi Mini-Game Text）<br>1.0.0 `81CF41B4` UTF-16 x0 写回（IL2CPP 字符串对象）（Enemy Special Attacks） | 未实机 |
| Trials of Mana | 0100D7800E9E0000 | 1.1.1 `800E8ABC` UTF-16 x1 写回（Text） | 未实机 |
| 空蝉の廻 | 0100DA101D9AA000 | 1.0.0 `821B452C` UTF-16 x0 写回（IL2CPP 字符串对象）（text1）<br>1.0.0 `821B456C` UTF-16 x0 写回（IL2CPP 字符串对象）（text2）<br>1.0.0 `821B45AC` UTF-16 x0 写回（IL2CPP 字符串对象）（text3） | 未实机 |
| バディミッション BOND | 0100DB300B996000 | 全部 `80046DD0` Shift-JIS x0 只读（自带读法 T0100DB300B996000）（1.0.0, 1.0.1,sjis）<br>全部 `80046DE0` Shift-JIS x0 只读（自带读法 T0100DB300B996000） | 只读 |
| Bravely Default II | 010056F00C7B4000 | 1.0.0 `80B97700` UTF-16 x0 写回（Main Text）<br>1.0.0 `80BB8D3C` UTF-16 x0 写回（Main Ptc Text）<br>1.0.0 `810ADD68` UTF-16 x0 写回（Secondary Text） | 未实机 |
| 探偵撲滅 | 0100CBA014014000 | 1.0.0 `8011C340` UTF-8 x1 写回（Text）<br>1.0.0 `80064F20` UTF-8 x1 写回（Choices）<br>1.0.2 `8011B9C0` UTF-8 x1 写回（Text） | 未实机 |
| Ys X: Nordics | 0100CC401A16C000 | 1.0.4 `80817758` UTF-8 x1 写回（Main Text）<br>1.0.4 `80981E3C` UTF-8 x0 写回（Secondary Text） | 未实机 |
| 9 R.I.P | 0100BDD01AAE4000 | 1.0.0 `80025360` UTF-8 x2 写回（name）<br>1.0.0 `80023C60` UTF-8 x0 写回（text）<br>1.0.0 `8005388C` UTF-8 x1 写回（choice）<br>1.0.0 `80065010` UTF-8 x0 写回（character description）<br>1.0.0 `8009C780` UTF-8 x0 写回（prompt） | 未实机 |
| 9 R.I.P. sequel | 01001010232A2000 | 1.0.0 `800250B0` UTF-8 x2 写回<br>1.0.0 `80018D60` UTF-8 x0 写回<br>1.0.0 `800242C0` UTF-8 x0 写回 | 未实机 |
| キスベル | 0100BD7015E6C000 | 1.0.0 `8049D958` UTF-8 x1 写回（text） | 未实机 |
| ピオフィオーレの晩鐘 -Ricordo-  CN | 0100C310110B4000 | 1.0.0 `80015FA0` UTF-8 x2 写回（handlerMsg）<br>1.0.0 `80050D50` UTF-8 x0 写回（handlerName）<br>1.0.0 `8002F430` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002F4F0` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002F540` UTF-8 x0 写回（handlerPrompt） | 未实机 |
| ピオフィオーレの晩鐘 -Ricordo- | 01005F700DC56000 | 1.0.0 `800141D0` UTF-8 x2 写回（handlerMsg）<br>1.0.0 `8004CE20` UTF-8 x0 写回（handlerName）<br>1.0.0 `8002BE90` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002BF50` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002BFA0` UTF-8 x0 写回（handlerPrompt） | 未实机 |
| ピオフィオーレの晩鐘 -Episodio1926- | 01009E30120F4000 | 1.0.0 `80019630` UTF-8 x2 写回（handlerMsg）<br>1.0.0 `8005B7B0` UTF-8 x0 写回（handlerName）<br>1.0.0 `80039230` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `800392F0` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `80039340` UTF-8 x0 写回（handlerPrompt） | 未实机 |
| Pokémon Let’s Go, Pikachu! | 010003F003A34000 | 1.0.2 `8067D9FC` UTF-16 x0 写回（Text） | 未实机 |
| イケメン戦国◆時をかける恋　新たなる出逢い | 01008BE016CE2000 | 1.0.0 `813E4FB4` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.0 `813E4C60` UTF-16 x0 写回（IL2CPP 字符串对象）（Name）<br>1.0.0 `813B5360` UTF-16 x0 写回（IL2CPP 字符串对象）（Choices）<br>1.0.0 `81BAB9AC` UTF-16 x1 写回（IL2CPP 字符串对象）（Info）<br>1.0.1 `812E9A44` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.1 `812E96F0` UTF-16 x0 写回（IL2CPP 字符串对象）（Name） | 未实机 |
| Shin Megami Tensei V | 01006BD0095F4000 | 1.0.2 `80CE01A4` UTF-16 x0 写回（Text） | 未实机 |
| The Legend of Zelda: Link's Awakening | 01006BB00C6F0000 | 1.0.1 `80F57910` UTF-8 x1 写回（Main Text） | 未实机 |
| Cendrillon palikA // 1.0.0 & 1.0.1 | 01006B000A666000 | 全部 `8001AB8C` UTF-8 x2 写回（name）<br>全部 `80013418` UTF-8 x0 写回（prolog+dialogue） | 未实机 |
| Crayon Shin-chan Shiro of Coal Town | 01007B601C608000 | 1.0.1 `83FAB4BC` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| 風雨来記4 | 010046601125A000 | 1.00 `80008C80` UTF-32 x1 写回（Main）<br>1.00 `80012B1C` UTF-32 x1 写回（Wordpad）<br>1.00 `80012CCC` UTF-32 x1 写回（Comments）<br>1.00 `80009F74` UTF-32 x1 写回（Choices）<br>1.00 `80023D64` UTF-32 x0 写回（Location） | 未实机 |
| 風雨来記5 | 010012601EC54000 | 1.00 `8001DAF0` UTF-8 x1 写回 | 未实机 |
| 剣が君 for S | 0100771013FA8000 | 1.0 `81476F28` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.1 `81477128` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.1 `81470E38` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| ANONYMOUS;CODE | 0100556015CCC000 | 1.0.0 `80011608` UTF-8 x1 写回（dialouge, menu） | 未实机 |
| Sugar * Style | 0100325012B70000 | 1.0.0 `800CCBC8` Shift-JIS x0 写回（ret x0 name + text (readShiftJisString), filter is to complex, quit.） | 未实机 |
| Nightshade／百花百狼 | 010042300C4F6000 | 1.0.0 `802989E4` UTF-16 x1 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.1 `802999C8` UTF-16 x1 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.1 `8015B544` UTF-16 x0 写回（IL2CPP 字符串对象）（name）<br>1.0.1 `802A2FD4` UTF-16 x1 写回（IL2CPP 字符串对象）（choice1）<br>1.0.1 `802B7900` UTF-16 x1 写回（IL2CPP 字符串对象）（choice2） | 未实机 |
| Brothers Conflict: Precious Baby | 010037400DAAE000 | 1.0.0 `8016AECC` UTF-16 x0 写回（IL2CPP 字符串对象）（name）<br>1.0.0 `80126B9C` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `80129160` UTF-16 x2 写回（IL2CPP 字符串对象）（choice） | 未实机 |
| 絶対階級学園 ~Eden with roses and phantasm~ | 010021300F69E000 | 1.0.0 `80067B5C` UTF-16 x1 写回（name+ dialogue main(ADV)+choices）<br>1.0.0 `80067CD4` UTF-16 x1 写回（dialogueNVL） | 未实机 |
| Dragon Quest Builders 2 | 010050000705E000 | 1.7.3 `805F8900` UTF-8 x1 写回（Main text textbox）<br>1.7.3 `8068A698` UTF-8 x0 写回（Not press to continue text）<br>1.7.3 `806E4118` UTF-8 x3 写回（Character creation text）<br>1.7.3 `8067459C` UTF-8 x1 写回（Objective progress1）<br>1.7.3 `800A4F90` UTF-8 x0 写回（Objective progress2）<br>1.7.3 `8060A1C0` UTF-8 x0 写回（Infos1）<br>1.7.3 `805F6130` UTF-8 x1 写回（Infos2）<br>1.7.3 `80639B6C` UTF-8 x2 写回（Item description）<br>1.7.3 `807185AC` UTF-8 x1 写回（Mission1）<br>1.7.3 `80657E4C` UTF-8 x1 写回（Mission2）<br>1.7.3 `80713BE0` UTF-8 x1 写回（Mission3）<br>1.7.3 `8076AB04` UTF-8 x1 写回（Tutorial header）<br>1.7.3 `8076AB2C` UTF-8 x1 写回（Tutorial explanation） | 未实机 |
| BUSTAFELLOWS | 010060800B7A8000 | 1.1.3 `80191B18` UTF-16 x0 写回（IL2CPP 字符串对象）（Dialogue）<br>1.1.3 `80191F88` UTF-16 x0 写回（IL2CPP 字符串对象）（Choice）<br>1.1.3 `801921A4` UTF-16 x0 写回（IL2CPP 字符串对象）（Choice 2）<br>1.1.3 `801935F0` UTF-16 x0 写回（IL2CPP 字符串对象）（option） | 未实机 |
| BUSTAFELLOWS シーズン2 | 0100874017BE2000 | 1.0.0 `819ED3E4` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `82159CD0` UTF-16 x1 写回（IL2CPP 字符串对象）（textmessage）<br>1.0.0 `81E17530` UTF-16 x0 写回（IL2CPP 字符串对象）（option）<br>1.0.0 `81E99D64` UTF-16 x0 写回（IL2CPP 字符串对象）（choice）<br>1.0.0 `8186F81C` UTF-16 x0 写回（IL2CPP 字符串对象）（archives）<br>1.0.2 `819ED7C8` UTF-16 x1 写回（IL2CPP 字符串对象） | 未实机 |
| BUSTAFELLOWS season2 | 0100F6F0207CC000 | 1.0.0 `81931BB0` UTF-16 x0+0x14 写回 | 未实机 |
| 5分後に意外な結末　モノクロームの図書館 | 010094601D910000 | 1.0.1 `81FA4890` UTF-16 x1+0X14 写回（book text）<br>1.0.1 `81FA5250` UTF-16 x1+0X14 写回（book text）<br>1.0.1 `81B1C68C` UTF-16 x0+0X14 写回（choice1）<br>1.0.1 `81B1C664` UTF-16 x0+0X14 写回（choice2）<br>1.0.1 `81B1E5B0` UTF-16 x3+0X14 写回（dialogue） | 未实机 |
| ワンド オブ フォーチュン Ｒ～ | 01000C7019E1C000 | 1.0.0 `81ED0580` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `81F96BAC` UTF-16 x0 写回（IL2CPP 字符串对象）（name）<br>1.0.0 `8250AC28` UTF-16 x0 写回（IL2CPP 字符串对象）（choice） | 未实机 |
| ワンド オブ フォーチュン Ｒ２ ～時空に沈む黙示録～ | 010088A01A774000 | 1.0.0 `821540C4` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `8353E674` UTF-16 x0 写回（IL2CPP 字符串对象）（choice）<br>1.0.0 `835015E8` UTF-16 x0 写回（IL2CPP 字符串对象）（name） | 未实机 |
| ワンド オブ フォーチュン Ｒ２ ＦＤ ～君に捧げるエピローグ～ | 010051701A7BE000 | 1.0.0 `82E85A48` UTF-16 x0+0x14 写回（name） | 未实机 |
| Yo-kai Watch 4++ | 010086C00AF7C000 | 2.2.0 `80A88080` UTF-8 x1 写回（All Text） | 未实机 |
| キューピット・パラサイト -Sweet & Spicy Darling.- | 010079C017B98000 | 1.0.0 `80138150` UTF-32 x2 写回（name + text）<br>1.0.0 `801A1BF0` UTF-32 x0 写回（choice） | 未实机 |
| DesperaDrops／デスペラドロップス | 010061A01C1CE000 | 1.0.0 `8199C95C` UTF-16 x1 写回（IL2CPP 字符串对象）（text1）<br>1.0.0 `81D5C900` UTF-16 x1 写回（IL2CPP 字符串对象）（text2）<br>1.0.0 `820D6324` UTF-16 x1 写回（IL2CPP 字符串对象）（choice）<br>1.0.2 `81F9F4D4` UTF-16 x1 写回（IL2CPP 字符串对象）（text1）<br>1.0.3 `82124B94` UTF-16 x1 写回（IL2CPP 字符串对象）（text1） | 未实机 |
| Despera Drops | 010008F020CD8000 | 1.0.0 `81F7607C` UTF-16 x1+0X14 写回 | 未实机 |
| Dragon Ball Z: Kakarot | 0100EF00134F4000 | 1.50 `812A8E28` UTF-16 x0 写回（Main Text）<br>1.50 `812A8C90` UTF-16 x0 写回（Name）<br>1.50 `80BFBFF0` UTF-16 x0 写回（Ptc Text）<br>1.50 `80BFBFD4` UTF-16 x0 写回（Ptc Name）<br>1.50 `8126A538` UTF-16 x0 写回（Info）<br>1.50 `8106FCBC` UTF-16 x0 写回（More Info）<br>1.50 `80FAD204` UTF-16 x0 写回（Hint Part1）<br>1.50 `80FAD2D0` UTF-16 x0 写回（Hint Part2）<br>1.50 `80FACF1C` UTF-16 x0 写回（Loading Title）<br>1.50 `80FAD018` UTF-16 x0 写回（Loading Description）<br>1.50 `81250C50` UTF-16 x0 写回（Tutorial h1）<br>1.50 `81250DF0` UTF-16 x0 写回（Tutorial h2）<br>1.50 `81251E80` UTF-16 x0 写回（Tutorial Description1）<br>1.50 `81252214` UTF-16 x0 写回（Tutorial Description2）<br>1.50 `810AE1C4` UTF-16 x0 写回（Config Description）<br>1.50 `812A9BB8` UTF-16 x0 写回（Menu Talk）<br>1.50 `812A9B78` UTF-16 x0 写回（Menu Name） | 未实机 |
| Harvestella | 0100EDD018032000 | 1.0.1 `80AF7ABC` UTF-16 x0 写回（Main Text）<br>1.0.1 `80C0BEB8` UTF-16 x0 写回（Tutorial + News）<br>1.0.1 `80B87F94` UTF-16 x0 写回（Tutorial Part 2）<br>1.0.1 `80E1C378` UTF-16 x0 写回（Mission Title）<br>1.0.1 `80A7D7F4` UTF-16 x0 写回（Mission Description）<br>1.0.1 `80E39130` UTF-16 x0 写回（Item Name）<br>1.0.1 `80E38F80` UTF-16 x0 写回（Item Description Part1）<br>1.0.1 `80E38EA8` UTF-16 x0 写回（Item Description Part2） | 未实机 |
| 千の刃濤、桃花染の皇姫 | 0100F8A017BAA000 | 1.0.0 `8003FC90` UTF-8 x1 写回（text1）<br>1.0.0 `8017A740` UTF-8 x0 写回（text2） | 未实机 |
| オランピアソワレ | 0100F9D00C186000 | 1.0.0 `8002AD60` UTF-8 x31 写回<br>1.0.0 `8004B9E0` UTF-8 x1 写回 | 未实机 |
| オランピアソワレ Catharsis | 0100D8002067A000 | 1.0.0 `80019C70` UTF-8 x0 写回<br>1.0.0 `8015B810` UTF-8 x0 写回<br>1.0.0 `80061E14` UTF-8 x0 写回<br>1.0.0 `80110C44` UTF-8 x1 只读（自带读法 t0100D8002067A000）<br>1.0.1 `80019CA0` UTF-8 x0 写回<br>1.0.1 `8003657C` UTF-8 x0 写回<br>1.0.1 `80112668` UTF-8 x1 只读（自带读法 t0100D8002067A000） | 未实机 |
| 月影の鎖 -錯乱パラノイア- | 0100F7401AA74000 | 1.0.0 `21801C` Shift-JIS x2 写回（text,sjis）<br>1.0.0 `228FAC` Shift-JIS x1 写回（choices）<br>1.0.0 `267F24` Shift-JIS x1 写回（dictionary） | 未实机 |
| Xenoblade Chronicles 2 | 0100F3400332C000 | 2.0.2 `8010B180` UTF-8 x1 写回（Text） | 未实机 |
| Kanon | 0100FB7019ADE000 | 1.0.0 `800DC524` UTF-16 x0 写回（Text） | 未实机 |
| Princess Arthur | 0100FC2019346000 | 1.0.0 `80066E10` Shift-JIS x2 写回（Dialogue text ,sjis）<br>1.0.0 `8001F7D0` Shift-JIS x0 写回（Name） | 未实机 |
| Layton’s Mystery Journey: Katrielle and the Millionaires’ Conspiracy | 0100FDB00AA80000 | 1.1.0 `8025D520` Shift-JIS x2 写回（All Text ,sjis） | 未实机 |
| Xenoblade Chronicles: Definitive Edition | 0100FF500E34A000 | 1.1.2 `808A5670` UTF-8 x1 写回（Main Text）<br>1.1.2 `80305968` UTF-8 x1 写回（Choices）<br>1.1.2 `8029EDC8` UTF-8 x0 写回（Item Name）<br>1.1.2 `8029EDE8` UTF-8 x0 写回（Item Description）<br>1.1.2 `8026A454` UTF-8 x0 写回（Acquired Item Name）<br>1.1.2 `803C725C` UTF-8 x0 写回（Acquired Item Notification）<br>1.1.2 `802794CC` UTF-8 x0 写回（Location Discovered） | 未实机 |
| Unicorn Overlord -国王的假日- | 01000AE01954A000 | 1.00 `805AE1F8` UTF-8 x1 写回（Text） | 未实机 |
| Octopath Traveler | 01000E200DC58000 | 1.0.0 `8005EF78` UTF-32 x0 写回（Text） | 未实机 |
| The World Ends with You: Final Remix | 01001C1009892000 | 1.0.0 `80706AB8` UTF-16 x2 写回（Text） | 未实机 |
| JackJanne | 01001DD010A2E800 | 1.0.5 `81F02CD8` UTF-16 x0 写回（IL2CPP 字符串对象）（Text）<br>1.0.5 `821DB028` UTF-16 x0 写回（IL2CPP 字符串对象）（choice） | 未实机 |
| Collar x Malice | 01002B400E9DA000 | 1.0.0 `800444C4` UTF-8 x0 写回（Text） | 未实机 |
| 神田アリスも推理スル。 | 01003BD013E30000 | 1.0.0 `80041DB0` Shift-JIS x0 写回（sjis） | 未实机 |
| Rune Factory 3 Special | 01001EF017BE6000 | 1.0.4 `81FB3364` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.4 `826C0F20` UTF-16 x1 写回（IL2CPP 字符串对象）（Aproach）<br>1.0.4 `81FB3320` UTF-16 x0 写回（IL2CPP 字符串对象）（Choices）<br>1.0.4 `821497E8` UTF-16 x1 写回（IL2CPP 字符串对象）（Calendar）<br>1.0.4 `826BA1A0` UTF-16 x1 写回（IL2CPP 字符串对象）（Info）<br>1.0.4 `823F6200` UTF-16 x0 写回（IL2CPP 字符串对象）（More Info）<br>1.0.4 `826C381C` UTF-16 x1 写回（IL2CPP 字符串对象）（Item Select Name） | 未实机 |
| 囚われのパルマ | 010044800D2EC000 | 1.0.0 `8015B7A8` UTF-16 x0 写回（IL2CPP 字符串对象）（text x0）<br>1.0.0 `8015B46C` UTF-16 x1 写回（IL2CPP 字符串对象）（name x1）<br>1.0.1 `80BEE5F4` UTF-16 x0+0x14 写回<br>1.0.1 `80C412C0` UTF-16 x1+0x14 写回 | 未实机 |
| 囚われのパルマ Refrain | 01000EA00D2EE000 | 1.0.0 `80697300` UTF-16 x1 写回（IL2CPP 字符串对象）（text x1）<br>1.0.0 `806F43C0` UTF-16 x0 写回（IL2CPP 字符串对象）（name x0）<br>1.0.0 `80D2ACA4` UTF-16 x0 写回（IL2CPP 字符串对象）（choice x0）<br>1.0.0 `804B04C8` UTF-16 x0 写回（IL2CPP 字符串对象）（alert x0）<br>1.0.0 `804B725C` UTF-16 x0 写回（IL2CPP 字符串对象）（prompt x0）<br>1.0.1 `802DABD8` UTF-16 x1+0x14 写回<br>1.0.1 `80B977A4` UTF-16 x0+0x14 写回 | 未实机 |
| 穢翼のユースティア | 01001CC017BB2000 | 1.0.0 `804BEFD0` UTF-8 x0 写回（x0 - name）<br>1.0.0 `804BEFE8` UTF-8 x0 写回（x0 - dialogue）<br>1.0.0 `804D043C` UTF-8 x0 写回（x0 - choice） | 未实机 |
| 蛇香のライラ ～Allure of MUSK～ | 010093800DB1C000 | 1.0.0 `80167100` UTF-32 x1 写回（x1 text + name (unformated), #T1 #T2, #T0  1. European night）<br>1.0.0 `801589A0` UTF-32 x1 写回（x0=x1=choice (sig=SltAdd)）<br>1.0.0 `801B4300` UTF-32 x1 写回（x1 text + name (unformated), #T1 #T2, #T0  2. Asian night）<br>1.0.0 `802A9170` UTF-32 x1 写回（x0=x1=choice (sig=SltAdd)）<br>1.0.0 `80301E80` UTF-32 x1 写回（x1 text + name (unformated), #T1 #T2, #T0  3. Arabic night）<br>1.0.0 `803F7A90` UTF-32 x1 写回（x0=x1=choice (sig=SltAdd)） | 未实机 |
| ガレリアの地下迷宮と魔女ノ旅団 | 01007010157B4000 | 1.0.1 `8002F64C` UTF-8 x0 写回（Main Text） | 未实机 |
| Dragon's Dogma: Dark Arisen | 010057E00AC56000 | 1.0.1 `81023A80` UTF-8 x1 写回（Main Text）<br>1.0.1 `8103E140` UTF-8 x1 写回（Allies + Cutscene Text）<br>1.0.1 `8103BB10` UTF-8 x1 写回（NPC Text）<br>1.0.1 `80150720` UTF-8 x0 写回（Intro Message）<br>1.0.1 `80DF90A8` UTF-8 x0 写回（Info1）<br>1.0.1 `80CE2BB8` UTF-8 x0 写回（Info2）<br>1.0.1 `80292D84` UTF-8 x0 写回（Info Popup1）<br>1.0.1 `80CFAC6C` UTF-8 x0 写回（Info Popup2）<br>1.0.1 `8102D460` UTF-8 x1 写回（Description） | 未实机 |
| Yo-kai Watch Jam - Yo-kai Academy Y: Waiwai Gakuen | 010051D010FC2000 | 4.0.0 `80DD0CEC` UTF-8 x0 写回（Dialogue text）<br>4.0.0 `80E33450` UTF-8 x3 写回（Other Dialogue text）<br>4.0.0 `80C807C0` UTF-8 x0 写回（Item description etc text）<br>4.0.0 `808D9A30` UTF-8 x0 写回（Tutorial Text）<br>4.0.0 `811B95AC` UTF-8 x3 写回（Menu screen）<br>4.0.0 `80E20290` UTF-8 x3 写回（Opening Song Text etc）<br>4.0.0 `80C43680` UTF-8 x3 写回（Cutscene Text） | 未实机 |
| NEO: The World Ends With You | 010043B013C5C000 | 1.03 `81581D6C` UTF-16 x1 写回（IL2CPP 字符串对象）（Text）<br>1.03 `818EB248` UTF-16 x0 写回（IL2CPP 字符串对象）（Objective）<br>1.03 `81DB84A4` UTF-16 x0 写回（IL2CPP 字符串对象）（Menu: Collection Item Name）<br>1.03 `81DB8660` UTF-16 x1 写回（IL2CPP 字符串对象）（Menu: Collection Item Description）<br>1.03 `81C71A48` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Title）<br>1.03 `81C71B28` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Description） | 未实机 |
| Eiyuden Chronicle: Rising | 010039B015CB6000 | 1.02 `82480190` UTF-16 x1 写回（IL2CPP 字符串对象）（Main Text）<br>1.02 `824805D0` UTF-16 x1 写回（IL2CPP 字符串对象）（Name）<br>1.02 `81F05C44` UTF-16 x0 写回（IL2CPP 字符串对象）（Intro Text）<br>1.02 `82522AC4` UTF-16 x0 写回（IL2CPP 字符串对象）（Character Info）<br>1.02 `81B715F4` UTF-16 x0 写回（IL2CPP 字符串对象）（Info）<br>1.02 `825274D0` UTF-16 x1 写回（IL2CPP 字符串对象）（Info2）<br>1.02 `825269B0` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Title）<br>1.02 `82526A0C` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Description）<br>1.02 `82523E04` UTF-16 x0 写回（IL2CPP 字符串对象）（Objective Title）<br>1.02 `82524160` UTF-16 x0 写回（IL2CPP 字符串对象）（Objective Description）<br>1.02 `81F0351C` UTF-16 x0 写回（IL2CPP 字符串对象）（Location Selection Title）<br>1.02 `81F0358C` UTF-16 x0 写回（IL2CPP 字符串对象）（Location Selection Description）<br>1.02 `81F0D520` UTF-16 x0 写回（IL2CPP 字符串对象）（Quest Title）<br>1.02 `81F0D58C` UTF-16 x0 写回（IL2CPP 字符串对象）（Quest Description）<br>1.02 `81F00318` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Title）<br>1.02 `81F00368` UTF-16 x0 写回（IL2CPP 字符串对象）（Help Description）<br>1.02 `81F0866C` UTF-16 x0 写回（IL2CPP 字符串对象）（Config Description） | 未实机 |
| Ghost Trick: Phantom Detective | 010029B018432000 | 1.0.0 `81448898` UTF-16 x0 写回（Main Text）<br>1.0.0 `80C540D4` UTF-16 x0 写回（Secondary Text）<br>1.0.0 `80E50DD4` UTF-16 x0 写回（Object Name）<br>1.0.0 `80F91C08` UTF-16 x0 写回（Language Selection）<br>1.0.0 `805C9014` UTF-16 x0 写回（Story/Character Info） | 未实机 |
| ひぐらしのなく頃に奉 |  | 0x0100F6A00A684000ull `800BD6C8` Shift-JIS x0 写回（sjis）<br>0x0100F6A00A684000ull `800C2D20` Shift-JIS x0 写回（1.2.0 && 2.0.2） | 未实机 |
| うみねこのなく頃に咲 ～猫箱と夢想の交響曲～ | 01006A300BA2C000 | 1.0.0 `800B4560` UTF-8 x0 写回（x0 name + text）<br>1.0.0 `801049C0` UTF-8 x0 写回（x0 prompt, bottomLeft）<br>1.0.0 `80026378` UTF-8 x0 写回（x0 Yes\|No）<br>1.0.0 `801049A8` UTF-8 x0 写回（x0 topLeft (double: ♪ + text)）<br>1.0.3 `800B44C0` UTF-8 x0 写回（name + text） | 未实机 |
| 殺し屋とストロベリー | 0100E390145C8000 | 1.0.0 `81322CEC` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `819B1A78` UTF-16 x2 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `81314E8C` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue） | 未实机 |
| ときめきメモリアル forever with you エモーショナル | 01005F201D534000 | 1.0.0 `819F08C0` UTF-8 x1 写回 | 未实机 |
| ときめきメモリアル Girl's Side | 0100D9A01BD86000 | 1.0.1 `822454A4` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue1）<br>1.0.1 `82247138` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue2）<br>1.0.1 `822472E0` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue3）<br>1.0.1 `82156988` UTF-16 x0 写回（IL2CPP 字符串对象）（choice）<br>1.0.1 `82642200` UTF-16 x2 写回（IL2CPP 字符串对象）（option1）<br>1.0.1 `81ECD758` UTF-16 x0 写回（IL2CPP 字符串对象）（option2）<br>1.0.1 `823185E4` UTF-16 x0 写回（IL2CPP 字符串对象）（mail）<br>1.0.1 `823F2EDC` UTF-16 x0 写回（IL2CPP 字符串对象）（roomDescript）<br>1.0.1 `821E3CF0` UTF-16 x0 写回（IL2CPP 字符串对象）（dateDescript）<br>1.0.1 `81E20050` UTF-16 x0 写回（IL2CPP 字符串对象）（characterDesc1）<br>1.0.1 `81E1FE50` UTF-16 x0 写回（IL2CPP 字符串对象）（characterDesc2）<br>1.0.1 `81E1FEB0` UTF-16 x0 写回（IL2CPP 字符串对象）（characterDesc3）<br>1.0.1 `81E1FF04` UTF-16 x0 写回（IL2CPP 字符串对象）（characterDesc4）<br>1.0.1 `821D03B0` UTF-16 x3 写回（IL2CPP 字符串对象）（news）<br>1.0.1 `82312008` UTF-16 x0 写回（IL2CPP 字符串对象）（luckyitem）<br>1.0.0 `82262BBC` UTF-16 x1+0x14 写回（text）<br>全部 `8226323C` UTF-16 x1+0x14 写回（text // 1.0.3 && 1.0.4） | 未实机 |
| ときめきメモリアル Girl’s Side 2nd Kiss | 010079201BD88000 | 1.0.1 `82058848` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue1）<br>1.0.1 `82058AA0` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue2）<br>1.0.1 `8205A244` UTF-16 x0 写回（IL2CPP 字符串对象）（dialogue3）<br>1.0.1 `826EE1D8` UTF-16 x0 写回（IL2CPP 字符串对象）（choice）<br>1.0.1 `8218E258` UTF-16 x0 写回（IL2CPP 字符串对象）（news）<br>1.0.1 `823B61D4` UTF-16 x0 写回（IL2CPP 字符串对象）（mail）<br>1.0.1 `82253454` UTF-16 x0 写回（IL2CPP 字符串对象）（luckyitem）<br>1.0.1 `82269240` UTF-16 x0 写回（IL2CPP 字符串对象）（profile1）<br>1.0.1 `82269138` UTF-16 x0 写回（IL2CPP 字符串对象）（profile2）<br>1.0.1 `822691EC` UTF-16 x0 写回（IL2CPP 字符串对象）（profile3）<br>1.0.1 `82269198` UTF-16 x0 写回（IL2CPP 字符串对象）（profile4）<br>1.0.0 `820A8760` UTF-16 x1+0x14 写回（text）<br>1.0.3 `820C31F0` UTF-16 x1+0x14 写回（极少量会遗漏，缺少某些标点）<br>1.0.3 `82208BE4` UTF-16 x1+0x14 写回（缺少自动人名替换。）<br>1.0.4 `82208BE0` UTF-16 x1+0x14 写回 | 未实机 |
| ときめきメモリアル Girl's Side 3rd Story | 010091C01BD8A000 | 1.0.0 `822D9AB8` UTF-16 x1+0x14 写回（极少量会遗漏，缺少某些标点）<br>1.0.0 `8227CCA4` UTF-16 x1+0x14 写回（缺少自动人名替换。）<br>1.0.3 `822DB300` UTF-16 x0+0x14 写回（极少量会遗漏，缺少某些标点）<br>1.0.3 `8227E330` UTF-16 x1+0x14 写回（缺少自动人名替换。）<br>1.0.4 `8227C944` UTF-16 x0+0x14 写回<br>1.0.4 `8227C914` UTF-16 x1+0x14 写回<br>1.0.1 `82270D80` UTF-16 x2 写回（IL2CPP 字符串对象）<br>1.0.1 `82270C60` UTF-16 x2 写回（IL2CPP 字符串对象）<br>1.0.1 `81B6D300` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `8208B180` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `8208B308` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `8208B360` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `8208B3B0` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `822C6534` UTF-16 x3 写回（IL2CPP 字符串对象）<br>1.0.1 `822C65AC` UTF-16 x3 写回（IL2CPP 字符串对象）<br>1.0.1 `822C7BB0` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `822C83D4` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `820EC80C` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `822CFE28` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `822CF4D4` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `81F3084C` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `81F32A40` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `822153CC` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `8221573C` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `82215584` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| ときめきメモリアル Girl's Side 4th Heart | 0100B0100E26C000 | 1.0.0 `817E7DA8` UTF-16 x2 写回（IL2CPP 字符串对象）（name (x1) + dialogue (x2)）<br>1.0.0 `81429F54` UTF-16 x0+1 写回（IL2CPP 字符串对象）（choice (x0)）<br>1.0.0 `8180633C` UTF-16 x1+2 写回（IL2CPP 字符串对象）（help (x1)）<br>1.1.0 `8154C5E0` UTF-16 x2 写回（IL2CPP 字符串对象）（但缺少自动人名替换。）<br>1.1.0 `81DB3210` UTF-16 x9 写回（IL2CPP 字符串对象） | 未实机 |
| Triangle Strategy | 0100CC80140F8000 | 1.1.0 `80AADEBC` UTF-16 x0 写回（Main Text）<br>1.1.0 `81358CE4` UTF-16 x3 写回（Secondary Text）<br>1.1.0 `80A38988` UTF-16 x0 写回（Info Contents）<br>1.1.0 `80AA4AEC` UTF-16 x0 写回（Info）<br>1.1.0 `80B1F300` UTF-16 x0 写回（Difficulty Selection Part1）<br>1.1.0 `80B1F670` UTF-16 x0 写回（Difficulty Selection Part2）<br>1.1.0 `80AA48F0` UTF-16 x0 写回（PopUp Message） | 未实机 |
| Xenoblade Chronicles 3 | 010074F013262000 | 2.2.0 `80CF6DDC` UTF-8 x0 写回（Main Text）<br>2.2.0 `80E76150` UTF-8 x0 写回（Secondary Text）<br>2.2.0 `807B4EE4` UTF-8 x1 写回（Tutorial Description）<br>2.2.0 `80850218` UTF-8 x0 写回（Objective） | 未实机 |
| CLOCK ZERO 〜終焉の一秒〜 | 01008C100C572000 | 1.0.0 `8003C290` Shift-JIS x0 写回（name,sjis）<br>1.0.0 `8003C184` Shift-JIS x0 写回（dialogue）<br>1.0.0 `8001F6D0` Shift-JIS x0 写回（prompt） | 未实机 |
| 終遠のヴィルシュ -ErroR:salvation- //1.0.0 & 1.0.1 | 01005B9014BE0000 | 1.0.0 `8001F594` UTF-8 x0+0x1C 写回（dialog）<br>1.0.0 `8001F668` UTF-8 x0+0x1C 写回（center）<br>1.0.0 `8003D540` UTF-8 x0 写回（choice） | 未实机 |
| 終遠のヴィルシュ -EpiC:lycoris- | 01004D601B0AA000 | 1.0.1 `8002BF6C` UTF-8 x0+0x1c 写回<br>1.0.1 `8004E720` UTF-8 x1 写回 | 未实机 |
| スペードの国のアリス ～Wonderful White World～ | 01003FE00E2F8000 | 1.0 `8135D018` UTF-16 x1 写回（IL2CPP 字符串对象）（Text + Name） | 未实机 |
| スペードの国のアリス ～Wonderful Black World～ | 0100AB100E2FA000 | 1.0 `819DBDC8` UTF-16 x0+0x14 写回<br>1.0 `81F8E564` UTF-16 x1+0x14 写回 | 未实机 |
| 十三支演義 偃月三国伝1・2 | 01003D2017FEA000 | 1.0.0 `82031F20` UTF-16 x2 写回（IL2CPP 字符串对象）（name）<br>1.0.0 `82EF9550` UTF-16 x1 写回（IL2CPP 字符串对象）（dialogue）<br>1.0.0 `83252E0C` UTF-16 x0 写回（IL2CPP 字符串对象）（choice） | 未实机 |
| Tales of Vesperia: Definitive Edition | 01002C0008E52000 | 1.0.2 `802DE170` UTF-8 x2 写回（Ptc Text）<br>1.0.2 `802CF170` UTF-8 x3 写回（Cutscene）<br>1.0.2 `8019957C` UTF-8 x0 写回（Conversation）<br>1.0.2 `802C0600` UTF-8 x2 写回（Info）<br>1.0.2 `801135FC` UTF-8 x0 写回（Post Battle Text） | 未实机 |
| 華ヤカ哉、我ガ一族 モダンノスタルジィ | 01008DE00C022000 | 1.0.0 `2509AC` UTF-8 x0 只读（自带读法 T0100B5500CA0C000） | 只读 |
| 華ヤカ哉、我ガ一族 幻燈ノスタルジィ | 0100B5500CA0C000 | 1.0.0 `27CA10` UTF-8 x0 只读（自带读法 T0100B5500CA0C000）（x3 (double trigged), name+text, onscreen） | 只读 |
| 超探偵事件簿 レインコード | 0100F4401940A000 | 1.3.3 `80BF2034` UTF-16 x0 写回（Dialogue text）<br>1.3.3 `80C099D4` UTF-16 x0 写回（Cutscene text）<br>1.3.3 `80CBF1F4` UTF-16 x0 写回（Menu）<br>1.3.3 `80CBC11C` UTF-16 x0 写回（Menu Item Description）<br>1.3.3 `80CACC14` UTF-16 x0 写回（Menu Item Description 2）<br>1.3.3 `80CD6410` UTF-16 x0 写回（Menu Item Description 3）<br>1.3.3 `80C214D4` UTF-16 x0 写回（Description）<br>1.3.3 `80CC9908` UTF-16 x0 写回（Mini game item description）<br>1.3.3 `80BCE36C` UTF-16 x0 写回（Tutorial）<br>1.3.3 `80BCB7D4` UTF-16 x0 写回（Loading Screen information）<br>1.3.3 `80BF32D8` UTF-16 x0 写回（Choices） | 未实机 |
| Fire Emblem: Three Houses | 010055D009F78000 | 1.2.0 `8041E6BC` UTF-8 x0 写回（Main Text）<br>1.2.0 `805CA570` UTF-8 x0 写回（Cutscene Text）<br>1.2.0 `8049F1E8` UTF-8 x0 写回（Cutscene Text Scroll）<br>1.2.0 `805EE730` UTF-8 x0 写回（Info）<br>1.2.0 `805EE810` UTF-8 x0 写回（Info Choice）<br>1.2.0 `80467A60` UTF-8 x0 写回（Location First Part）<br>1.2.0 `805F0340` UTF-8 x0 写回（Location Second Part）<br>1.2.0 `801FAAE4` UTF-8 x0 写回（Action Location）<br>1.2.0 `803375E8` UTF-8 x0 写回（Objective）<br>1.2.0 `805FD870` UTF-8 x0 写回（Tutorial）<br>1.2.0 `804022F8` UTF-8 x0 写回（Request）<br>1.2.0 `802F7DF4` UTF-8 x0 写回（Quest Description）<br>1.2.0 `8031AF0C` UTF-8 x0 写回（Aproach Text） | 未实机 |
| SWEET CLOWN ~午前三時のオカシな道化師~ | 010028D0148E6000 | 全部 `218B40` Shift-JIS x1 写回（TEXT // 1.0.1 & 1.0.3）<br>全部 `20D420` Shift-JIS x0 写回（NAME+TEXT） | 未实机 |
| アナザーコード リコレクション：２つの記憶 / 記憶の扉 | 0100CB9018F5A000 | 1.0.0 `82DCAD30` UTF-16 x1 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.0 `82F2CFB0` UTF-16 x0 写回（IL2CPP 字符串对象）（Item Description）<br>1.0.0 `82DCC5FC` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial PopUp Header）<br>1.0.0 `82DCC61C` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial PopUp Description）<br>1.0.0 `82F89E78` UTF-16 x0 写回（IL2CPP 字符串对象）（Aproach Text）<br>1.0.0 `82973300` UTF-16 x1 写回（IL2CPP 字符串对象）（Chapter）<br>1.0.0 `82DD2604` UTF-16 x0 写回（IL2CPP 字符串对象）（Location）<br>1.0.0 `82BCB77C` UTF-16 x1 写回（IL2CPP 字符串对象）（Save Message）<br>1.0.0 `828CCFEC` UTF-16 x0 写回（IL2CPP 字符串对象）（Acquired Item）<br>1.0.0 `83237B14` UTF-16 x0 写回（IL2CPP 字符串对象）（Question Options）<br>1.0.0 `82DCEE10` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Header）<br>1.0.0 `82DCEE38` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial Description）<br>1.0.0 `82E5CADC` UTF-16 x0 写回（IL2CPP 字符串对象）（Character Info Name）<br>1.0.0 `82E5CC38` UTF-16 x0 写回（IL2CPP 字符串对象）（Character Info Description）<br>1.0.0 `82871AC8` UTF-16 x0 写回（IL2CPP 字符串对象）（Letter Message）<br>1.0.0 `82E4DAD4` UTF-16 x0 写回（IL2CPP 字符串对象）（アナザーキー）<br>1.0.0 `82BD65D0` UTF-16 x0 写回（IL2CPP 字符串对象）（Message Title）<br>1.0.0 `82BD65F0` UTF-16 x0 写回（IL2CPP 字符串对象）（Message Content）<br>1.0.0 `82C1CCF0` UTF-16 x0 写回（IL2CPP 字符串对象）（Decision Header）<br>1.0.0 `82C1D218` UTF-16 x0 写回（IL2CPP 字符串对象）（Decision1）<br>1.0.0 `82C1E43C` UTF-16 x0 写回（IL2CPP 字符串对象）（Decision2） | 未实机 |
| AI：ソムニウム ファイル | 0100C7400CFB4000 | 1.0.2 `8165A9A4` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text + Tutorial）<br>1.0.2 `80320DD4` UTF-16 x1 写回（IL2CPP 字符串对象）（Menu Interface Text1）<br>1.0.2 `80320E20` UTF-16 x1 写回（IL2CPP 字符串对象）（Menu Interface Text2） | 未实机 |
| AI: ソムニウムファイル ニルヴァーナイニシアチブ | 0100BD4014D8C000 | 1.0.1 `8189AE64` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text + Tutorial）<br>1.0.1 `81813428` UTF-16 x0 写回（IL2CPP 字符串对象）（Hover Investigation Text）<br>1.0.1 `82E122B8` UTF-16 x0 写回（IL2CPP 字符串对象）（Info）<br>1.0.1 `82CFFFF8` UTF-16 x0 写回（IL2CPP 字符串对象）（Config Description）<br>1.0.1 `818C3CD8` UTF-16 x0 写回（IL2CPP 字符串对象）（File: Names）<br>1.0.1 `82EA1A38` UTF-16 x0 写回（IL2CPP 字符串对象）（File: Contents）<br>1.0.1 `82CBB1FC` UTF-16 x0 写回（IL2CPP 字符串对象）（Investigation Choices） | 未实机 |
| ファタモルガーナの館 -DREAMS OF THE REVENANTS EDITION- | 0100BE40138B8000 | 1.0.1 `8025A998` UTF-16 x0 写回（IL2CPP 字符串对象）（Main Text）<br>1.0.1 `801D6050` UTF-16 x0 写回（IL2CPP 字符串对象）（Choices） | 未实机 |
| Ni no Kuni II: Revenant Kingdom | 0100C4E013E5E000 | 1.0.0 `80AC651C` UTF-8 x0 写回（Main Text）<br>1.0.0 `80335EA0` UTF-8 x0 写回（Name） | 未实机 |
| 遙かなる時空の中で６ DX | 0100F7700CB82000 | 全部 `80193FAC` Shift-JIS x0 写回（1.0.0 & 1.0.1） | 未实机 |
| 遙かなる時空の中で7 | 0100CF400F7CE000 | 1.0.0 `800102BC` Shift-JIS x0 写回（name）<br>1.0.0 `80051F90` Shift-JIS x1 只读（自带读法 T0100CF400F7CE000）（text）<br>1.0.0 `80010B48` Shift-JIS x0 只读（自带读法 T0100CF400F7CE000）（prompt）<br>1.0.0 `80010C80` Shift-JIS x0 只读（自带读法 T0100CF400F7CE000）（choice） | 未实机 |
| アンジェリーク ルミナライズ | 0100E190117D6000 | 1.0.0 `80046C04` Shift-JIS x0 只读（自带读法 T0100CF400F7CE000）（ingameDialogue, sjis）<br>1.0.0 `80011284` Shift-JIS x0 只读（自带读法 T0100CF400F7CE000）（choice）<br>1.0.0 `80011140` Shift-JIS x0 只读（自带读法 T0100CF400F7CE000）（prompt first） | 只读 |
| Star Ocean The Second Story R | 010065301A2E0000 | 1.0.2 `81D5E4D0` Shift-JIS x1 只读（自带读法 ReadUnityString）（Main Text + Tutorial）<br>1.0.2 `81D641B4` Shift-JIS x0 只读（自带读法 ReadUnityString）（Intro Cutscene）<br>1.0.2 `824B1F00` Shift-JIS x0 只读（自带读法 ReadUnityString）（Character Selection Name）<br>1.0.2 `81D4C670` Shift-JIS x0 只读（自带读法 ReadUnityString）（Character Selection Lore）<br>1.0.2 `8203A048` Shift-JIS x0 只读（自带读法 ReadUnityString）（General Description）<br>1.0.2 `82108CD0` Shift-JIS x1 只读（自带读法 ReadUnityString）（Unique Spot Title）<br>1.0.2 `827A9848` Shift-JIS x0 只读（自带读法 ReadUnityString）（Chest Item）<br>1.0.2 `82756890` Shift-JIS x1 只读（自带读法 ReadUnityString）（Info）<br>1.0.2 `82241410` Shift-JIS x0 只读（自带读法 ReadUnityString）（Menu Talk）<br>1.0.2 `81D76404` Shift-JIS x0 只读（自带读法 ReadUnityString）（Secondary Talk）<br>1.0.2 `821112E0` Shift-JIS x0 只读（自带读法 ReadUnityString）（Location）<br>1.0.2 `82111320` Shift-JIS x0 只读（自带读法 ReadUnityString）（Location Interior）<br>1.0.2 `81D6EA24` Shift-JIS x1 只读（自带读法 ReadUnityString）（Special Arts/Spells Name）<br>1.0.2 `81D6EA68` Shift-JIS x0 只读（自带读法 ReadUnityString）（Special Arts/Spells Description）<br>1.0.2 `81D6ED48` Shift-JIS x0 只读（自带读法 ReadUnityString）（Special Arts/Spells Range）<br>1.0.2 `81D6EB3C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Special Arts/Spells Effect）<br>1.0.2 `81D6F880` Shift-JIS x0 只读（自带读法 ReadUnityString）（Special Arts/Spells Bonus）<br>1.0.2 `8246D81C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Tactics Name）<br>1.0.2 `8246D83C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Tactics Description）<br>1.0.2 `8212101C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Achievements Name）<br>1.0.2 `82121088` Shift-JIS x0 只读（自带读法 ReadUnityString）（Achievements Description）<br>1.0.2 `81D6C480` Shift-JIS x0 只读（自带读法 ReadUnityString）（Acquired Item1）<br>1.0.2 `821143F0` Shift-JIS x0 只读（自带读法 ReadUnityString）（Acquired Item2）<br>1.0.2 `81D6FB18` Shift-JIS x1 只读（自带读法 ReadUnityString）（Battle Skill Name）<br>1.0.2 `81D6FB4C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Skill Description）<br>1.0.2 `81D6FB7C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Skill Bonus Description）<br>1.0.2 `8212775C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Item Name）<br>1.0.2 `82127788` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Item Description）<br>1.0.2 `821361AC` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Ability Name）<br>1.0.2 `821361F4` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Ability Range）<br>1.0.2 `82136218` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Ability Effect）<br>1.0.2 `8238451C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Strategy Name）<br>1.0.2 `82134610` Shift-JIS x0 只读（自带读法 ReadUnityString）（Battle Acquired Item）<br>1.0.2 `824B5EAC` Shift-JIS x0 只读（自带读法 ReadUnityString）（Item Name）<br>1.0.2 `824B5F04` Shift-JIS x0 只读（自带读法 ReadUnityString）（Item Description）<br>1.0.2 `824B5F54` Shift-JIS x0 只读（自带读法 ReadUnityString）（Item Effect）<br>1.0.2 `81D71790` Shift-JIS x0 只读（自带读法 ReadUnityString）（Item Factor Title）<br>1.0.2 `824B62C0` Shift-JIS x0 只读（自带读法 ReadUnityString）（Item Factor Description）<br>1.0.2 `824C2E2C` Shift-JIS x1 只读（自带读法 ReadUnityString）（IC/Specialty Skills Name）<br>1.0.2 `824C2E54` Shift-JIS x0 只读（自带读法 ReadUnityString）（IC/Specialty Skills Description）<br>1.0.2 `824C2FBC` Shift-JIS x1 只读（自带读法 ReadUnityString）（IC/Specialty Skills Level）<br>1.0.2 `823E7230` Shift-JIS x0 只读（自带读法 ReadUnityString）（IC/Specialty Name）<br>1.0.2 `823E94BC` Shift-JIS x0 只读（自带读法 ReadUnityString）（IC/Specialty Description）<br>1.0.2 `823E9980` Shift-JIS x0 只读（自带读法 ReadUnityString）（IC/Specialty Talent）<br>1.0.2 `823EA9C4` Shift-JIS x0 只读（自带读法 ReadUnityString）（IC/Specialty Support Item）<br>1.0.2 `82243B18` Shift-JIS x1 只读（自带读法 ReadUnityString）（Enemy Info Skills）<br>1.0.2 `81D64540` Shift-JIS x0 只读（自带读法 ReadUnityString）（Guild Mission Description）<br>1.0.2 `823B4F6C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Guild Mission Reward）<br>1.0.2 `826FACD8` Shift-JIS x0 只读（自带读法 ReadUnityString）（Challenge Mission Description）<br>1.0.2 `826F98F8` Shift-JIS x0 只读（自带读法 ReadUnityString）（Challenge Mission Reward）<br>1.0.2 `8244AF2C` Shift-JIS x0 只读（自带读法 ReadUnityString）（Formation Name）<br>1.0.2 `8244AE90` Shift-JIS x0 只读（自带读法 ReadUnityString）（Formation Description） | 只读 |
| 魔法使いの夜 通常版 | 010012A017F18000 | 1.0.0 `80086BA0` UTF-8 x0 只读（自带读法 T010012A017F18000）<br>1.0.2 `80086E70` UTF-8 x0 只读（自带读法 T010012A017F18000） | 只读 |
| 月姫 -A piece of blue glass moon- | 01001DC01486A000 | 全部 `800AC290` UTF-8 x0 只读（自带读法 T010012A017F18000）（1.0.1,1.0.2）<br>1.0.0 `80076034` UTF-8 x0 只读（自带读法 T01001DC01486A000）<br>1.0.2 `80072564` UTF-8 x0 只读（自带读法 T01001DC01486A000）<br>1.0.3 `80072D88` UTF-8 x0 只读（自带读法 T01001DC01486A000） | 只读 |
| 映画 五等分の花嫁　～君と過ごした五つの思い出～ | 01005E9016BDE000 | 1.0.0 `80011688` UTF-8 x1 写回（dialogue, menu, choice, name） | 未实机 |
| FLOWERS 四季 | 01002AE00F442000 | 1.0.1 `8006F940` UTF-16 x1 写回 | 未实机 |
| 最悪なる災厄人間に捧ぐ | 01000A400AF2A000 | 1.0.0 `8034EB44` UTF-16 x8 写回（text） | 未实机 |
| 神様のような君へ | 01006B5014E2E000 | 1.0.0 `80487CD0` UTF-8 x0 写回（text） | 未实机 |
| 猛獣使いと王子様 ～Flower ＆ Snow～ | 01001B900C0E2000 | 1.0.0 `80119264` UTF-8 x1 写回 | 未实机 |
| Detective Pikachu Returns | 010007500F27C000 | 1.0.0 `81585750` UTF-16 x2 写回（IL2CPP 字符串对象）（All Text） | 未实机 |
| Dragon Quest Treasures | 0100217014266000 | 1.0.1 `80BD62C4` UTF-16 x0 写回（Cutscene）<br>1.0.1 `80A74B64` UTF-16 x0 写回（Ptc Text）<br>1.0.1 `80A36D18` UTF-16 x0 写回（Info）<br>1.0.1 `80C43878` UTF-16 x0 写回（Tutorial Title）<br>1.0.1 `80C43D50` UTF-16 x0 写回（Tutorial Description）<br>1.0.1 `80A72598` UTF-16 x0 写回（Aproach Text） | 未实机 |
| Rune Factory 4 Special | 010027100C79A000 | 1.0.1 `48B268` UTF-8 x3 写回（All Text） | 未实机 |
| The Legend of Zelda: Skyward Sword HD | 01002DA013484000 | 1.0.1 `80DC36DC` UTF-16 x3 写回（All Text） | 未实机 |
| World of Final Fantasy Maxima | 010072000BD32000 | 1.0.0 `8068FEA0` UTF-8 x0 写回（Cutscene）<br>1.0.0 `802C6A48` UTF-8 x0 写回（Action Text）<br>1.0.0 `803A523C` UTF-8 x1 写回（Location）<br>1.0.0 `8041ED64` UTF-8 x0 写回（Info）<br>1.0.0 `802C9F1C` UTF-8 x0 写回（Chapter First Part）<br>1.0.0 `802C9F6C` UTF-8 x0 写回（Chapter Second Part） | 未实机 |
| Tokyo Xanadu eX+ | 010080C01AA22000 | 1.0.0 `8025135C` UTF-8 x1 写回（Name）<br>1.0.0 `80251068` UTF-8 x0 写回（Main Text）<br>1.0.0 `802AC86C` UTF-8 x0 写回（Action Text）<br>1.0.0 `802B04B4` UTF-8 x0 写回（Choices）<br>1.0.0 `8013243C` UTF-8 x0 写回（Location）<br>1.0.0 `802B1F3C` UTF-8 x0 写回（Info）<br>1.0.0 `802AB46C` UTF-8 x0 写回（Documents） | 未实机 |
| DORAEMON STORY OF SEASONS: Friends of the Great Kingdom | 01009B50139A8000 | 1.1.1 `839558E4` UTF-16 x1 写回（IL2CPP 字符串对象）（Text）<br>1.1.1 `8202A9B0` UTF-16 x0 写回（IL2CPP 字符串对象）（Tutorial） | 未实机 |
| Monster Hunter Stories 2: Wings of Ruin | 0100CB700D438000 | 1.5.2 `8042FE60` UTF-8 x1 写回（Cutscene）<br>1.5.2 `804326C0` UTF-8 x1 写回（Ptc Text）<br>1.5.2 `804D3D44` UTF-8 x0 写回（Info）<br>1.5.2 `8045E7C8` UTF-8 x0 写回（Info Choice）<br>1.5.2 `805CEC4C` UTF-8 x0 写回（Config Header）<br>1.5.2 `8078C2D0` UTF-8 x0 写回（Config Name+）<br>1.5.2 `805D0858` UTF-8 x0 写回（Config Description）<br>1.5.2 `807612D4` UTF-8 x0 写回（Notice）<br>1.5.2 `807194A0` UTF-8 x1 写回（Update Content + Tutorial）<br>1.5.2 `804D687C` UTF-8 x0 写回（Objective Title）<br>1.5.2 `804D6A7C` UTF-8 x0 写回（Objective Description）<br>1.5.2 `80509900` UTF-8 x0 写回（Aproach Text）<br>1.5.2 `8060EE90` UTF-8 x1 写回（Acquired Item） | 未实机 |
| ２０４５、月より。 | 01005C301AC5E000 | 1.0.1 `80016334` UTF-8 x1 写回 | 未实机 |
| ヤマノススメ Next Summit ～あの山に、もう一度～ | 0100815019488000 | 1.0.0 `806E1444` UTF-8 x0 写回<br>1.0.0 `80659EE0` UTF-8 x1 写回 | 未实机 |
| プリズンプリンセス | 0100F4800F872000 | 1.0.0 `800EBA00` UTF-16 x2+0x14 写回 | 未实机 |
| 泡沫のユークロニア | 010027401A2A2000 | 1.0.0 `8180DE40` UTF-16 x0 写回（IL2CPP 字符串对象）（text box）<br>1.0.0 `816B61C0` UTF-16 x0 写回（IL2CPP 字符串对象）（dictionary）<br>1.0.0 `815FE594` UTF-16 x0 写回（IL2CPP 字符串对象）（choices）<br>1.0.1 `81836E0C` UTF-16 x1 写回 | 未实机 |
| 泡沫のユークロニア trail | 0100D2A02101C000 | 1.0.0 `81A661D8` UTF-16 x1 写回<br>1.0.0 `81A66EC8` UTF-16 x1 写回（prolog）<br>全部 `818438B0` UTF-16 x0+0x14 写回（1.0.0 & 1.0.1 & 1.0.2） | 未实机 |
| リトルバスターズ！Converted Edition | 0100943010310000 | 1.0.0 `800A97C8` UTF-8 x9 写回 | 未实机 |
| GrimGrimoire OnceMore | 01003F5017760000 | 1.0.0 `80020BD4` UTF-8 x0 写回<br>1.0.0 `800375A0` UTF-8 x2 写回（tutorial）<br>1.0.0 `800781DC` UTF-8 x0 写回（Chapter） | 未实机 |
| テミラーナ国の強運姫と悲運騎士団 | 0100A62019078000 | 1.0.1 `82457970` UTF-16 x0+0x14 写回 | 未实机 |
| 慟哭 そして… | 01007F000EB36000 | 1.0.0 `8008171C` Shift-JIS x0 写回 | 未实机 |
| ミストニアの翅望 -The Lost Delight- | 01007AD01CB42000 | 1.0.0 `8246C4AC` UTF-16 x0 写回 | 未实机 |
| even if TEMPEST 連なるときの暁 | 0100DEF01D0C2000 | 1.0.2 `80031008` UTF-8 x0 写回<br>1.0.2 `8002E2CC` UTF-8 x0 写回<br>1.0.2 `8002E2CC` UTF-8 x0 写回 | 未实机 |
| even if TEMPEST 宵闇にかく語りき魔女 | 010095E01581C000 | 1.0.8 `8001CF80` UTF-8 x0 写回<br>1.0.8 `800297D0` UTF-8 x0 写回<br>1.0.8 `8000EDCC` UTF-8 x0 写回<br>1.1.1 `8001DD00` UTF-8 x0 写回<br>1.1.1 `8002A530` UTF-8 x0 写回<br>1.1.1 `8000F564` UTF-8 x0 写回 | 未实机 |
| 大正×対称アリス all in one | 010096000CA38000 | 1.0.1 `800640DC` UTF-16 x1 写回<br>1.0.2 `80064AB8` UTF-16 x1 写回<br>1.0.2 `80064BD4` UTF-16 x1 写回<br>1.0.2 `8015F968` UTF-16 x0 写回 | 未实机 |
| 大正×対称アリス HEADS&TAILS | 0100B1F0123B6000 | 2.0.0 `8009BB3C` UTF-16 x1 只读（自带读法 T0100B1F0123B6000）<br>2.0.0 `8009BC58` UTF-16 x1 写回 | 未实机 |
| 幻想マネージュ | 010037500DF38000 | 1.0.4 `8124F690` UTF-16 x0+0x14 写回<br>1.0.4 `811F63F0` UTF-16 x0+0x14 写回<br>1.0.4 `811917F4` UTF-16 x0+0x14 写回<br>1.0.4 `81595F90` UTF-16 x0+0x14 写回 | 未实机 |
| 幻奏喫茶アンシャンテ | 010079200C26E000 | 1.0.0 `8002863C` UTF-8 x0 写回<br>1.0.0 `80044360` UTF-8 x1 写回<br>1.0.0 `8004A1A4` UTF-8 x0 写回<br>1.0.0 `8004A394` UTF-8 x0 写回 | 未实机 |
| 天獄ストラグル -strayside- | 01002C00177AE000 | 1.0.0 `801BC678` UTF-32 x0 写回<br>1.0.0 `8016A05C` UTF-32 x0 写回<br>1.0.0 `80140CAC` UTF-32 x1 写回<br>1.0.0 `800E08DC` UTF-32 x0 写回 | 未实机 |
| 明治活劇 ハイカラ流星組 －成敗しませう、世直し稼業－ | 0100EA100DF92000 | 全部 `2AB2FC` UTF-8 x6 写回（1.0.0 & 1.0.1） | 未实机 |
| 7'scarlet | 0100FA001E160000 | 1.0.0 `8177EC00` UTF-16 x0+0x14 写回<br>1.0.0 `817754AC` UTF-16 x0+0x14 写回 | 未实机 |
| 7'scarlet - US | 01004B1020AFE000 | 1.0.0 `8179816C` UTF-16 x0+0x14 写回<br>1.0.0 `817980CC` UTF-16 x0+0x14 写回 | 未实机 |
| SympathyKiss | 0100FA10185B0000 | 1.0.0 `80037D90` UTF-8 x0 写回<br>1.0.0 `80030F24` UTF-8 x0 写回<br>1.0.0 `80054804` UTF-8 x1 写回<br>1.0.0 `80054290` UTF-8 x1 写回 | 未实机 |
| 君は雪間に希う | 010021D01474E000 | 1.0.0 `8013A0F0` UTF-32 x0 写回<br>1.0.0 `800319F8` UTF-32 x0 写回<br>1.0.0 `800488E4` UTF-32 x1 写回<br>1.0.0 `800BDB84` UTF-32 x0 写回<br>1.0.0 `800E4540` UTF-32 x0 写回 | 未实机 |
| DAIROKU：AYAKASHIMORI | 010061300DF48000 | 1.0.1 `800E35EC` UTF-8 x0 写回<br>1.0.1 `800D103C` UTF-8 x0 写回<br>1.0.1 `800F1320` UTF-8 x0 只读（自带读法 T010061300DF48000） | 未实机 |
| Charade Maniacs | 0100CEF0152DE000 | 1.0.0 `8001C460` UTF-8 x0+0x5c 写回<br>1.0.0 `8004C390` UTF-8 x1 写回<br>1.0.0 `80050D60` UTF-8 x0 写回<br>1.0.0 `8007EE20` UTF-8 x0 写回 | 未实机 |
| 花笑む彼と & bloom | 0100DEF01D0C6000 | 1.0.0 `833E4D84` UTF-16 x0+0x14 写回<br>1.0.0 `8335F650` UTF-16 x0+0x14 写回<br>1.0.0 `81729520` UTF-16 x1+0x14 写回<br>1.0.0 `83375938` UTF-16 x0 只读（自带读法 T0100DEF01D0C6000_2） | 未实机 |
| Dance with Devils | 01004E5017C54000 | 1.0 `81616034` UTF-16 x0+0x14 写回<br>1.0 `8185A800` UTF-16 x0+0x14 写回 | 未实机 |
| My9Swallows TOPSTARS LEAGUE | 01003BB01DF54000 | 1.0.0 `818554AC` UTF-16 x0+0x14 写回<br>1.0.0 `817B76D4` UTF-16 x0+0x14 写回<br>1.0.1 `8187882C` UTF-16 x0+0x14 写回<br>1.0.1 `817B8F64` UTF-16 x0+0x14 写回 | 未实机 |
| 時計仕掛けのアポカリプス | 01005AF00E9DC000 | 1.0.0 `8001D9C4` UTF-8 x0+0x1c 写回<br>1.0.0 `8004CA84` UTF-8 x1 写回<br>1.0.0 `8005B304` UTF-8 x0 写回<br>1.0.0 `8005B310` UTF-8 x0 写回 | 未实机 |
| Lover Pretend | 010032300C562000 | 1.0.0 `80034AD0` UTF-8 x0 写回<br>1.0.0 `8004E950` UTF-8 x1 写回<br>1.0.0 `8002E6C4` UTF-8 x0 写回<br>1.0.0 `8005F6EC` UTF-8 x0 写回 | 未实机 |
| NORN9 ~ノルン+ノネット~ LOFN | 01001A500AD6A000 | 1.0.0 `8002B200` UTF-8 x1+0x18 写回<br>1.0.0 `8003D83C` UTF-8 x0 写回<br>1.0.0 `80047850` UTF-8 x0 写回 | 未实机 |
| 私立ベルばら学園 ～ベルサイユのばらRe*imagination～ | 010027300A660000 | 1.0.0 `8001B68C` UTF-8 x0+0x1c 写回<br>1.0.0 `800460F0` UTF-8 x1 写回 | 未实机 |
| ひめひび Another Princess Days – White or Black – | 0100E4000F616000 | 1.0.0 `219ED0` Shift-JIS x0 写回<br>1.0.0 `21A3E0` Shift-JIS x0 写回 | 未实机 |
| ひめひび -Princess Days- | 0100F8D0129F4000 | 1.0.0 `20D7B8` Shift-JIS x0 写回<br>1.0.0 `20DA9C` Shift-JIS x0 写回<br>1.0.1 `20D834` Shift-JIS x0 写回<br>1.0.1 `20DAE8` Shift-JIS x0 写回 | 未实机 |
| オホーツクに消ゆ ～追憶の流氷・涙のニポポ人形～ | 010044701E9BC000 | 1.2.0 `83D4BDA0` UTF-16 x1+0x14 写回<br>1.2.0 `83D59320` UTF-16 x0+0x14 写回<br>1.2.0 `83D22530` UTF-16 x0+0x14 写回<br>1.2.0 `83D225C0` UTF-16 x0+0x14 写回<br>1.2.0 `83D26FD8` UTF-16 x0+0x14 写回 | 未实机 |
| トラブル・マギア ～訳アリ少女は未来を勝ち取るために異国の魔法学校へ留学します～ | 01000BB01CB8A000 | 1.0.0 `8017E6B0` UTF-16 x1 只读（自带读法 T01000BB01CB8A000）<br>1.0.0 `80177AE0` UTF-16 x0 只读（自带读法 T01000BB01CB8A000）<br>1.0.0 `80122A4C` UTF-16 x0 只读（自带读法 T01000BB01CB8A000）<br>1.0.0 `800BA088` UTF-16 x0 只读（自带读法 T01000BB01CB8A000） | 只读 |
| 燃えよ！ 乙女道士 ～華遊恋語～ | 01001BA01EBFC000 | 1.0.0 `8005C698` UTF-8 x1+0x20 写回<br>1.0.0 `80051CD0` UTF-8 x1 写回 | 未实机 |
| planetarian～雪圏球～ | 010031C01F410000 | 1.0.0 `800F32A0` UTF-16 x1 写回（各种语言一起都提取出来了） | 未实机 |
| planetarian～ちいさなほしのゆめ＆雪圏球～ パッケージ版 英文版 | 0100F0A01F112000 | 全部 `801253EC` UTF-16 x10 写回（1.0.0 && 1.0.1 // 中文）<br>全部 `8012441C` UTF-16 x8 写回（1.0.0 && 1.0.1 // 日文） | 未实机 |
| 贄の町 | 0100C9001E10C000 | 1.0.0 `818B6078` UTF-16 x1 写回 | 未实机 |
| The Town of Nie Iromusubi | 0100D01021376000 | 1.0.0 `81897CD0` UTF-16 x3 写回 | 未实机 |
| Honey Vibes | 0100FB301E70A000 | 1.0.0 `81845F80` UTF-16 x1 写回 | 未实机 |
| ワールドエンド・シンドローム | 01008A30083E2000 | 1.0.0 `805F5F04` UTF-16 x2 写回<br>1.0.1 `800FBA84` UTF-16 x2 写回 | 未实机 |
| 果つることなき未来ヨリ | 0100A9B01D4AE000 | 1.0.0 `8017BE0C` UTF-8 x8 写回（英文）<br>1.0.0 `8017C0B4` UTF-16 x8 写回（日文） | 未实机 |
| 明治東亰恋伽 | 010043901E972000 | 1.0.0 `81898840` UTF-16 x3 写回（日文） | 未实机 |
| 月影の鎖～狂爛モラトリアム～ | 010076501DAEA000 | 1.0.0 `2170B4` Shift-JIS x1 写回（text）<br>1.0.0 `2179A8` Shift-JIS x2 写回（name+text）<br>1.0.0 `217950` Shift-JIS x0 写回<br>1.0.0 `217F64` Shift-JIS x0 写回 | 未实机 |
| 神々の悪戯 Unite Edition | 01006530151F0000 | 1.0.0 `812BFF40` UTF-16 x1+-2 写回（只有第一行）<br>1.0.0 `812BCEB8` UTF-16 x1+-2 写回（只有2&3行） | 未实机 |
| 新宿羅生門 ―Rashomon of Shinjuku― | 01005A401D766000 | 1.0.0 `80062158` UTF-8 x0 写回<br>1.0.0 `80062A74` UTF-8 x0 写回<br>1.0.0 `800629F4` UTF-8 x0 写回<br>1.0.0 `800EA870` UTF-8 x1 写回 | 未实机 |
| 夏空のモノローグ ～Another Memory～ | 01000E701DAE8000 | 1.0.0 `8006007C` Shift-JIS x0 写回<br>1.0.0 `800578C4` Shift-JIS x1 写回 | 未实机 |
| 真紅の焔 真田忍法帳 | 01008A001C79A000 | 1.0.0 `800170A0` UTF-8 x0 写回<br>1.0.0 `800220A0` UTF-8 x2 写回<br>1.0.0 `8004BBD0` UTF-8 x1 写回<br>1.0.0 `80062A20` UTF-8 x0 写回<br>1.0.0 `80064C48` UTF-8 x3 写回 | 未实机 |
| 神さまと恋ゴコロ | 0100612019F12000 | 1.0.0 `20D838` Shift-JIS x7 写回（name+text）<br>1.0.0 `20D030` Shift-JIS x1 写回 | 未实机 |
| KLAP!! | 0100E8E016D82000 | 1.0.0 `8004A2D0` UTF-8 x1 写回<br>1.0.0 `8004970C` UTF-8 x1 写回<br>1.0.0 `800DA5E0` UTF-8 x0 写回<br>1.0.0 `8003DFAC` UTF-8 x0 写回 | 未实机 |
| PSYCHIC ECLIPSE-サイキックイクリプス- reload | 0100A0001B9F0000 | 1.0.0 `8058ED70` UTF-8 x0 写回（text+name 少量短句提取不到）<br>1.1.0 `804FAF5C` UTF-8 x1 写回（提取不到短字符串 text+name）<br>1.1.0 `80887ABC` UTF-8 x8 写回（提取不到短字符串） | 未实机 |
| アイ★チュウ | 01006CC015ECA000 | 1.14 `824865C4` UTF-16 x3 写回 | 未实机 |
| カエル畑DEつかまえて☆彡 | 0100E5200D1A2000 | 1.0.0 `2206BC` Shift-JIS x0 写回<br>1.0.0 `220CFC` Shift-JIS x0 写回<br>1.0.0 `2372B0` Shift-JIS x1 写回 | 未实机 |
| カエル畑ＤＥつかまえて・夏　千木良参戦！ | 0100EFE0159C6000 | 1.0.0 `2210D0` Shift-JIS x0 写回<br>1.0.0 `221768` Shift-JIS x0 写回 | 未实机 |
| 片恋いコントラスト ―collection of branch― | 01007FD00DB20000 | 1.0.0 `8004BA20` UTF-32 x0 写回<br>1.0.0 `800C6EB0` UTF-32 x1 写回<br>1.0.0 `8017E560` UTF-32 x0 写回<br>1.0.0 `801F67C0` UTF-32 x1 写回<br>1.0.0 `802A76C0` UTF-32 x0 写回<br>1.0.0 `8031FC80` UTF-32 x1 写回 | 未实机 |
| ジュエリー・ハーツ・アカデミア -We will wing wonder world- | 010064701F37A000 | 1.0.0 `805B0714` UTF-8 x1 写回<br>1.0.0 `805B0704` UTF-8 x0 写回 | 未实机 |
| NG | 01009E600FAF6000 | 1.0.0 `228AA4` Shift-JIS x6 写回<br>1.0.0 `228C0C` Shift-JIS x6 写回 | 未实机 |
| アサツグトリ | 010060301588A000 | 1.0.0 `8012C824` UTF-8 x1 写回<br>1.0.2 `80095370` UTF-8 x4 写回（text only） | 未实机 |
| Money Parasite〜嘘つきな女〜 | 0100A250191E8000 | 1.0.0 `2169AC` Shift-JIS x0 写回<br>1.0.0 `217030` Shift-JIS x0 写回 | 未实机 |
| 三国恋戦記～オトメの兵法！～ | 01000EA00B23C000 | 1.0.0 `800644A0` UTF-16 x1 写回<br>1.0.1 `800644C0` UTF-16 x1 写回<br>1.0.2 `800645E0` UTF-16 x1 写回 | 未实机 |
| 三国恋戦記～思いでがえし～＋学園恋戦記 | 01003B6014B38000 | 1.0.0 `80153B20` UTF-16 x8 写回 | 未实机 |
| 殺人探偵ジャック・ザ・リッパー | 0100A4700BC98000 | 1.0.0 `8000ED30` UTF-8 x0 写回（1.0.0有漏的）<br>1.0.0 `8000ED1C` UTF-8 x0 写回<br>1.0.0 `8000ED3C` UTF-8 x0 写回<br>1.0.2 `8003734C` UTF-8 x2 写回（完整） | 未实机 |
| サスペクツルーム -警視庁門前署取調班- | 010069E01A7CE000 | 1.0.0 `81397F6C` UTF-8 x1 写回 | 未实机 |
| Dragon Quest III Hd-2D Remake | 01003E601E324000 | 1.0.1 `80C4B094` UTF-16 x0 写回 | 未实机 |
| EVE rebirth terror | 01008BA00F172000 | 1.0.0 `8002CC40` Shift-JIS x1 写回<br>1.0.2 `80045918` Shift-JIS x0 写回<br>1.0.3 `80045798` Shift-JIS x0 写回 | 未实机 |
| EVE ghost enemies | 01007BE0160D6000 | 1.0.0 `80053900` Shift-JIS x1 写回<br>全部 `80052440` Shift-JIS x1 写回（1.0.1 & 1.0.2） | 未实机 |
| ニル・アドミラリの天秤 色ドリ撫子 //二合一，其一 | 01002BB00A662000 | 1.0.0 `8000BDD0` Shift-JIS x8 写回（text）<br>1.0.0 `80019260` Shift-JIS x0 写回（name+text）<br>1.0.0 `8006BCC0` Shift-JIS x8 写回（其二 // text）<br>1.0.0 `8007C1D4` Shift-JIS x0 写回（其二 // name+text 这个两作都能提到。实际上只留这一个也行，但它显示完才有，速度慢。） | 未实机 |
| ニル・アドミラリの天秤 クロユリ炎陽譚 | 01002BB00A662000 | 1.0.0 `8005FD5C` UTF-8 x0 写回（name）<br>1.0.0 `800DB0D8` UTF-8 x0+20 写回（name） | 未实机 |
| 八剱伝 | 01007A901E728000 | 1.0.1 `819ADE74` UTF-16 x1 写回（IL2CPP 字符串对象） | 未实机 |
| 大正メビウスライン大全 //三合一 | 0100509013040000 | 1.0.0 `800C43D4` Shift-JIS x0 写回（text）<br>1.0.1 `800C4468` Shift-JIS x0 写回（text） | 未实机 |
| 猛獣たちとお姫様 //二合一 | 010035001D1B2000 | 1.0.0 `80115C70` UTF-8 x0 写回（text）<br>1.0.1 `80115F20` UTF-8 x0 写回（text） | 未实机 |
| BEAST Darling! ～けもみみ男子と秘密の寮～ | 010045F00BF64000 | 1.0.0 `80424D50` UTF-16 x8 写回（text） | 未实机 |
| 恋の花咲く百花園 | 010052300F612000 | 1.0.0 `211464` Shift-JIS x0 写回（text） | 未实机 |
| 東京24区 -祈- | 0100CF90151E0000 | 1.0.0 `8006F100` Shift-JIS x0 写回（text） | 未实机 |
| ディアマジ -魔法少年学科- | 010015600D814000 | 1.0.0 `802B1270` UTF-16 x8 写回（text）<br>1.0.1 `802B19E0` UTF-16 x8 写回（text） | 未实机 |
| デスマッチラブコメ！ | 0100AE90109A2000 | 1.0.0 `800FB41C` UTF-16 x1+-2 写回 | 未实机 |
| CROSS†CHANNEL ～For all people～ | 0100735012AAE000 | 1.0.0 `80033250` Shift-JIS x0 写回（text） | 未实机 |
| フルキス | 0100FB50156E6000 | 1.0.0 `804988A0` UTF-8 x0 写回（text）<br>1.0.0 `804FECD4` UTF-8 x1 写回（text+name->name） | 未实机 |
| フルキスS  //1.0.0 & 1.0.1 | 0100BEE0156D8000 | 全部 `804E7AF0` UTF-8 x0 写回（text）<br>全部 `804FF454` UTF-8 x1 写回（text+name->name） | 未实机 |
| アーキタイプ・アーカディア | 010019C0155D8000 | 1.0.0 `817FAC88` UTF-16 x8 写回（text+name,->name）<br>1.0.0 `817FAC90` UTF-16 x8 写回（text+name,->text）<br>1.0.2 `817E5818` UTF-16 x8 写回（text+name,->name）<br>1.0.2 `817E5820` UTF-16 x8 写回（text+name,->text） | 未实机 |
| 神凪ノ杜 五月雨綴り | 0100B5801D7CE000 | 1.0.0 `8205E150` UTF-16 x0+0x14 写回<br>1.0.0 `820E2E6C` UTF-16 x0+0x14 写回 | 未实机 |
| シェルノサージュ ～失われた星へ捧ぐ詩～ DX | 010053F0128DC000 | 1.0.0 `801A1140` UTF-8 x1 写回<br>1.0.0 `801A10A4` UTF-8 x1 写回<br>1.0.1 `801A04F4` UTF-8 x1 写回<br>1.0.1 `801A0590` UTF-8 x1 写回 | 未实机 |
| フローラル・フローラブ | 0100D8B019FC0000 | 1.0.0 `80020974` Shift-JIS x0 写回 | 未实机 |
| FANTASIAN Neo Dimension | 01001BB01E8E2000 | 1.0.0 `81719EA0` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| ハルキス | 0100EC6017FA6000 | 1.0.0 `80402DAC` UTF-8 x0 写回 | 未实机 |
| アイキス //01005A4015E66000 | 0100C800169E6000<br>01005A4015E66000 | 1.0.0 `804EC7E8` UTF-8 x10 写回 | 未实机 |
| アイキス3cute | 0100FD4016528000 | 全部 `804C18C4` UTF-8 x1 写回（1.0.0 && 1.0.2） | 未实机 |
| OZMAFIA!! VIVACE | 01002BE0118AE000 | 全部 `80058544` Shift-JIS x1 写回（1.0.0 && 1.0.1）<br>全部 `8005B1F4` Shift-JIS x0 写回 | 未实机 |
| アパシー 男子校であった怖い話 | 0100AAF020664000 | 1.0.1 `8008EB00` UTF-32 x1 写回<br>1.0.1 `80009388` UTF-32 x10 写回<br>1.0.1 `80014A64` UTF-32 x0 写回 | 未实机 |
| 吉原彼岸花 | 0100BBA00B23E000 | 1.0.0 `80081728` UTF-16 x9+2 写回<br>1.0.0 `8013AF48` UTF-16 x8 写回<br>1.0.0 `8013AF7C` UTF-16 x8 写回<br>1.0.2 `800818F8` UTF-16 x9+2 写回<br>1.0.2 `8004DEB4` UTF-16 x0 写回<br>1.0.2 `8013B498` UTF-16 x8 写回<br>1.0.2 `8013B4CC` UTF-16 x8 写回 | 未实机 |
| ラッキードッグ１ | 0100813014B3A000 | 1.0.0 `8016837C` UTF-16 x8 写回 | 未实机 |
| オメガヴァンパイア | 01005DE00CA34000 | 1.0.0 `800677AC` UTF-16 x1 写回 | 未实机 |
| ミステリーの歩き方 | 01008A401FEB6000 | 1.0.0 `818703D4` UTF-16 x2+0x14 写回<br>1.0.0 `8180D928` UTF-16 x0+0x14 写回<br>1.0.0 `8180C1E8` UTF-16 x0+0x14 写回 | 未实机 |
| 流行り神 １ | 01000A7019EBC000 | 1.0.0 `80056424` Shift-JIS x0 只读（自带读法 T01000A7019EBC000）<br>1.0.1 `800563D4` Shift-JIS x0 只读（自带读法 T01000A7019EBC000） | 只读 |
| 流行り神２ | 0100B4D019EBE000 | 1.0.0 `8004BD58` Shift-JIS x3 写回（单字符刷新一次，不可以快进，被快进的字符无法捕获） | 未实机 |
| 流行り神 ３ | 01005BB019EC0000 | 1.0.0 `800D8AA0` Shift-JIS x3 只读（自带读法 T001005BB019EC0000）（会有少量字符缺失） | 只读 |
| 流行り神 １・２・３パック | 010095B01AF94000 | 1.0.0 `800A8294` Shift-JIS x0 只读（自带读法 T01000A7019EBC000）（1）<br>1.0.0 `801CC3D0` Shift-JIS x2 写回（1&2  单字符疯狂刷新）<br>1.0.0 `801BB5A0` Shift-JIS x0 写回（3  单字符疯狂刷新） | 未实机 |
| 真 流行り神１・２パック | 010005F00E036000 | 1.0.0 `80072720` UTF-8 x1 写回 | 未实机 |
| 真流行り神3  //1.0.0 & 1.0.1 | 0100AA1013B96000 | 全部 `800A3460` UTF-8 x4 写回<br>全部 `80082F70` Shift-JIS x0 只读（自带读法 TF0100AA1013B96000） | 未实机 |
| 制服カノジョ まよいごエンゲージ //1.0.0 & 1.0.1 | 01001E601F6B8000 | 全部 `805DEB14` UTF-8 x1 写回<br>全部 `8060E3F8` UTF-8 x1 写回 | 未实机 |
| 制服カノジョ2 //1.0.0 & 1.0.1 | 010012C020B78000 | 全部 `8058B940` UTF-8 x1 写回（缺少第一句，且分段显示的缺少后半句）<br>全部 `8058B8C0` UTF-8 x1 写回 | 未实机 |
| この青空に約束を― Refine //1.0.0 & 1.0.1 | 01006E201FC0A000 | 全部 `804F2AC0` UTF-8 x1 写回<br>全部 `804F2B80` UTF-8 x0 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.1 | 010014A01ADA0000 | 1.0.0 `81C2FBE4` UTF-16 x1 写回<br>1.0.3 `81F2B984` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.2 | 01006F901ADA2000 | 1.0.0 `82D259B4` UTF-16 x1 写回<br>1.0.3 `81FCC294` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.4 //0100A2901ADA6000   存在瑕疵：[!?]符号会把句子此符号之后的内容给丢掉。 | 01002DF01ADA4000<br>0100A2901ADA6000 | 1.0.0 `82D5E904` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.4 //0100A2901ADA6000   存在瑕疵：[!?]符号会把句子此符号之后的内容给丢掉。 | 01002DF01ADA4000 | 1.0.3 `82D5E804` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.4 //0100A2901ADA6000   存在瑕疵：[!?]符号会把句子此符号之后的内容给丢掉。 | 0100A2901ADA6000 | 1.0.3 `82022244` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.5 | 0100D3601ADA8000 | 1.0.0 `82AEDA74` UTF-16 x1 写回<br>1.0.1 `82B10004` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.6 | 010073D01ADAA000 | 1.0.0 `81DFDFD4` UTF-16 x1 写回<br>1.0.1 `82AE2024` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.7 | 010085C01ADAC000 | 1.0.0 `81DFE124` UTF-16 x1 写回<br>1.0.1 `82D5E654` UTF-16 x1 写回 | 未实机 |
| 結城友奈は勇者である花結いのきらめきVol.8 | 01000DD01ADAE000 | 1.0.0 `81FEB714` UTF-16 x1 写回<br>1.0.1 `81DDD634` UTF-16 x1 写回 | 未实机 |
| 冬園サクリフィス | 0100D7E01E998000 | 1.0.0 `816CA374` UTF-16 x1 写回<br>1.0.0 `818C90D4` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| 異世界娘と婚活中 ～ Isekai Bride Hunting ～ | 0100493017C4C000 | 1.0.0 `801077A0` UTF-8 x15 写回 | 未实机 |
| 時計仕掛けのレイライン -陽炎に彷徨う魔女- | 0100983013C9A000 | 1.0.0 `80042DD8` Shift-JIS x0 写回 | 未实机 |
| ビルシャナ戦姫 ～一樹の風～ | 01004BD01639E000 | 1.0.0 `8004D480` UTF-32 x1 写回<br>1.0.0 `80181268` UTF-32 x10 写回<br>1.0.1 `8003CB94` UTF-32 x2 写回 | 未实机 |
| THE GRISAIA TRILOGY //en和ja同步，但是en会在查看历史的时候把历史也输出出来 | 01003B300E4AA000 | 1.0.0 `800A2408` UTF-8 x9 写回（en）<br>1.0.0 `800D4B80` UTF-16 x8 写回（ja）<br>1.0.2 `800A25E0` UTF-8 x8 写回（en）<br>1.0.2 `800A3EB0` UTF-16 x8 写回（ja） | 未实机 |
| りゅうおうのおしごと！ | 010033100EE12000 | 1.0 `805F5A00` UTF-16 x12 写回<br>1.0.3 `805D5710` UTF-16 x12 写回 | 未实机 |
| うたわれるもの 偽りの仮面 | 010059D020670000 | 1.0.1 `1838E34` UTF-8 x5 写回<br>1.0.1 `2AE240` UTF-8 x2 写回 | 未实机 |
| うたわれるもの 散りゆく者への子守唄 | 0100CF502066E000 | 1.0.0 `313A00` UTF-8 x5 写回<br>1.0.0 `2AF0D8` UTF-8 x0 写回<br>1.0.0 `17CA2A4` UTF-8 x0 写回 | 未实机 |
| うたわれるもの 二人の白皇 | 0100345020672000 | 1.0.0 `2D1438` UTF-8 x2 写回<br>1.0.0 `2D1418` UTF-8 x2 写回<br>1.0.0 `2E29B4` UTF-8 x0 写回 | 未实机 |
| さくら、もゆ。-as the Night's, Reincarnation- | 0100A89019EEC000 | 1.0.0 `82340E88` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| 神椿市建設中。REGENERATE | 010039F0202BC000 | 1.0.0 `820B8384` UTF-16 x0 写回（IL2CPP 字符串对象）<br>1.0.1 `81607D1C` UTF-16 x0 写回（IL2CPP 字符串对象） | 未实机 |
| ヒプノシスマイク -Alternative Rap Battle- 1st period | 01009A401E186000 | 1.0.0 `82F78350` UTF-16 x1 写回（IL2CPP 字符串对象） | 未实机 |
| D.C.4 Fortunate Departures ～ダ・カーポ4～ フォーチュネイトデパーチャーズ | 010081E0161B2000 | 1.0.0 `8043D69C` UTF-8 x0 写回 | 未实机 |
| Re;quartz零度 | 010048101D49E000 | 1.0.0 `8017F0CC` UTF-16 x8 写回<br>1.0.1 `8017F17C` UTF-16 x8 写回<br>1.0.1 `8011AEA4` UTF-16 x9 写回 | 未实机 |
| 喧嘩番長 乙女 ダブルパック | 0100B6501FE4C000 | 1.1.0 `81801C7C` UTF-16 x0+0x14 写回<br>1.1.0 `8161F640` UTF-16 x0+0x14 写回<br>1.1.0 `817F8490` UTF-16 x1+0x14 写回 | 未实机 |
| 喧嘩番長 乙女 2nd Rumble !! | 01004CA01D51E000 | 1.0.0 `81A7C250` UTF-16 x1+0x14 写回（text）<br>1.0.2 `82DEDB70` UTF-16 x1+0x14 写回（text） | 未实机 |
| 深淵のユカラ (Yukar From The Abyss) | 010008401AB4A000 | 1.0.0 `82396AFC` UTF-16 x0+0x14 写回 | 未实机 |
| 純愛聲放送 - Voice Love on Air (Voice Love on Air) | 010047E01E22A000 | 1.0.0 `83332430` UTF-16 x0 写回<br>1.0.0 `83161F9C` UTF-16 x0 写回（prologue+name） | 未实机 |
| 罪ノ光ランデヴー | 010033401FE40000 | 1.0.0 `804CC780` UTF-8 x0 写回 | 未实机 |
| 結合男子 | 0100DA2019044000 | 1.0.0 `81C49080` UTF-16 x1+0x14 写回<br>1.0.3 `81EB2470` UTF-16 x0+0x14 写回<br>1.0.3 `81EFB590` UTF-16 x0+0x14 写回 | 未实机 |
| 古書店街の橋姫 Hashihime of the Old Book Town append | 0100EA9015126000 | 1.0.0 `800670F0` UTF-8 x0 写回<br>1.0.0 `800B22A4` UTF-8 x1 写回 | 未实机 |
| Summer Pockets REFLECTION BLUE // 1.0.0 & 1.0.1 | 0100273013ECA000 | 全部 `8007A878` UTF-16 x1 写回 | 未实机 |
| 緋染めの雪 (Scarlet Snowfall) | 010057C020702000 | 1.0.0 `818D8570` UTF-16 x1+0x14 写回 | 未实机 |
| StreamLove Voyage //1.0.0 & 1.0.1 | 0100003020D46000 | 全部 `80045100` UTF-8 x1 写回 | 未实机 |
| ハイスピードエトワール パドックストーリーズ | 01003A401F75A000 | 1.0.0 `805CEEE8` UTF-8 x1 写回（TEXT）<br>1.0.0 `805CEDAC` UTF-8 x1 写回（NAME+TEXT） | 未实机 |
| たねつみの歌 (Seedsow Lullaby) | 0100EE5021C9E000 | 1.0.0 `80056A24` UTF-8 x15 写回 | 未实机 |
| 幻想牢獄のカレイドスコープ | 0100AC600EB4C000 | 1.0.0 `800C4C48` Shift-JIS x0 写回<br>1.0.2 `800C4BC8` Shift-JIS x0 写回 | 未实机 |
| 幻想牢獄のカレイドスコープ２ | 0100451020714000 | 1.0.0 `800C4C1C` UTF-8 x0 写回 | 未实机 |
| 戦場の円舞曲 | 01002080191CE000 | 1.0.0 `80040010` Shift-JIS x0 写回 | 未实机 |
| 夏目友人帳 ～葉月の記～ | 0100DC1021662000 | 1.0.0 `8187D0CC` UTF-16 x0+0X14 写回<br>1.0.1 `8188DA38` UTF-16 x0+0X14 写回 | 未实机 |
