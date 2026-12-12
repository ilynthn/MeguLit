# 模拟器读码表（按作品）

本文件由 `node tools/emu-readcode-table.cjs <LunaHook 树>/LunaHook/emulators` 从固定版本的 LunaHook 各游戏表和 YuzuGuestText.h 的已核实参数生成，不要手改；说明见 [engine-emulator-embed.md](engine-emulator-embed.md)。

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
| ピオフィオーレの晩鐘 -Ricordo- | 01005F700DC56000 | 1.0.0 `800141D0` UTF-8 x0 写回（handlerMsg）<br>1.0.0 `8004CE20` UTF-8 x2 写回（handlerName）<br>1.0.0 `8002BE90` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002BF50` UTF-8 x0 写回（handlerPrompt）<br>1.0.0 `8002BFA0` UTF-8 x0 写回（handlerPrompt） | 未实机 |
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

## PPSSPP（PSP）

340 部作品、415 条钩子；其中 304 部作品的 376 条钩子可写回。

| 作品 | 光盘号 | 钩子：客户机地址 · 编码 · 参数 · 写回 | 状态 |
|---|---|---|---|
| マリッジロワイヤル | ULJS00273 | `8808764` UTF-16 a0 只读（自带读法 ULJS00273mes） | 只读 |
| ソラユメportable | ULJS00203 | `8828924` Shift-JIS a1 写回 | 未实机 |
| Ｌの季節 ダブルポケット | ULJM05555 | `887B6E8` Shift-JIS a0 写回 | 未实机 |
| あかね色に染まる坂ぽ～たぶる | ULJM05589 | `8832594` Shift-JIS a0 只读（逐字） | 只读 |
| AKB1/149 恋愛総選挙 | NPJH50654<br>NPJH50655 | `89DB26C` UTF-8 a15 只读（自带读法 NPJH50654） | 只读 |
| 桜花センゴク Portable | NPJH50627 | `881441C` Shift-JIS a1 写回 | 未实机 |
| 学園ヘタリア Portable | ULJM05839<br>ULJM05840 | `88113B0` Shift-JIS a0 只读（自带读法 ULJM05840） | 只读 |
| 恋愛0キロメートル Portable | NPJH50715 | `881F154` Shift-JIS a1 写回 | 未实机 |
| 文明開華 葵座異聞録 再演 | NPJH50560 | `886A55C` Shift-JIS a0 写回<br>`886A600` Shift-JIS a12 写回（name） | 未实机 |
| サイファーPORTABLE | ULJM05491 | `880FF80` Shift-JIS a3 写回（不可以快进） | 未实机 |
| 花と乙女に祝福を　～春風の贈り物～　portable | ULJM05962 | `8814B08` Shift-JIS a0 写回 | 未实机 |
| Starry☆Sky ～in Spring～ Portable | ULJM05683 | `88649A0` Shift-JIS a0 写回 | 未实机 |
| Starry☆Sky～in Summer～Portable | ULJM05740 | `88653D4` Shift-JIS a0 写回 | 未实机 |
| Starry☆Sky～in Autumn～Portable | ULJM05809 | `8835E10` Shift-JIS a13 只读（逐字） | 只读 |
| Starry☆Sky～in Winter～Portable | ULJM05861 | `8835DD0` Shift-JIS a13 只读（逐字） | 只读 |
| しろくまベルスターズ♪ ハッピー・ホリデーズ！ | ULJM06111 | `88547A8` Shift-JIS a1 写回 | 未实机 |
| 恋花デイズ | ULJM06286 | `883EA4C` Shift-JIS a0 写回 | 未实机 |
| 雨格子の館 PORTABLE 一柳和、最初の受難 | ULJS00216 | `8861058` Shift-JIS a4 写回<br>`8861044` Shift-JIS a4 写回 | 未实机 |
| 奈落の城 PORTABLE 一柳和、2度目の受難 | ULJS00230 | `8869404` Shift-JIS a4 写回 | 未实机 |
| 氷の墓標　一柳和、３度目の受難 | NPJH50186 | `8826668` Shift-JIS a0 写回 | 未实机 |
| 黄昏のシンセミア portable | ULJM06192 | `8852D04` UTF-16 a2 写回 | 未实机 |
| 俺の彼女のウラオモテ ～Pure Sweet Heart～ | NPJH50836 | `8821550` Shift-JIS a13 写回<br>`88208F8` Shift-JIS a0 写回 | 未实机 |
| 越えざるは紅い花　大河は未来を紡ぐ | NPJH50867 | `8871340` Shift-JIS a5 写回（需要自行将自定义人名占位符替换成自定义人名） | 未实机 |
| 下天の華 | ULJM06234 | `8915BB0` Shift-JIS a0 只读（自带读法 ULJM05428） | 只读 |
| 下天の華 夢灯り | NPJH50864 | `8841B70` Shift-JIS a0 只读（自带读法 ULJM05428） | 只读 |
| 忍び、恋うつつ | ULJM06353 | `88A3E28` Shift-JIS a3 写回<br>`8890858` Shift-JIS a0 写回 | 未实机 |
| 蘭島物語 レアランドストーリー 少女の約定 | ULJM05387 | `880E840` UTF-16 a1 写回<br>`881542C` UTF-16 a1 写回 | 未实机 |
| Solomon's Ring ～風の章～  //ULJM06202 | ULJM06202<br>ULJM06203<br>ULJM06204 | `88052C0` Shift-JIS a2 写回 | 未实机 |
| Solomon's Ring ～火の章～ | ULJM06200 | `88061B0` Shift-JIS a2 写回 | 未实机 |
| 神なる君と | ULJM05975 | `88F6660` Shift-JIS a3 写回<br>`88F6648` Shift-JIS a0 写回 | 未实机 |
| DEARDROPS DISTORTION | ULJM05819 | `8814110` Shift-JIS a4 只读（逐字） | 只读 |
| 流行り神ＰＯＲＴＡＢＬＥ | ULJS00035 | `88081CC` Shift-JIS a7 只读（自带读法 ULJS00035）（1&3会有少量字符缺失） | 只读 |
| 流行り神２ＰＯＲＴＡＢＬＥ | ULJS00149 | `883EAD0` Shift-JIS a0 只读（自带读法 ULJS00149） | 只读 |
| 流行り神３ | ULJS00204 | `885CB50` Shift-JIS a3 只读（自带读法 ULJS00204） | 只读 |
| 死神と少女 | ULJS00403 | `883BF34` Shift-JIS a1 写回 | 未实机 |
| アマガミ | ULJS00339 | `0886775C` Shift-JIS a0 只读（自带读法 ULJS00339）（String.length()） | 只读 |
| 世界でいちばんNG（だめ）な恋 | ULJM05878 | `8814ADC` Shift-JIS a0 写回（name + dialouge）<br>`8850B2C` Shift-JIS a0 写回（onscreen toast） | 未实机 |
| Dunamis15 | ULJM06119 | `0891D72C` UTF-8 a0 写回 | 未实机 |
| 金色のコルダ | ULJM05054 | `886162C` Shift-JIS a1 只读（自带读法 ULJM05428）（dialogue: 0x886162c (x1), 0x889d5fc-0x889d520(a2) fullLine）<br>`8899E90` Shift-JIS a0+0x3c 写回（name 0x88da57c, 0x8899ca4 (x0, oneTime), 0x8899e90） | 未实机 |
| 金色のコルダ2 f | ULJM05428 | `89B59DC` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ２ f アンコール | ULJM05508 | `89D9FB0` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ３ | ULJM05624 | `896C3B8` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ３ フルボイス Special | NPJH50821 | `8A731B0` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ３ AnotherSky feat.神南 | NPJH50845 | `883C940` Shift-JIS a0 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ３ AnotherSky feat.至誠館 | NPJH50846 | `8A99BD8` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| 金色のコルダ３ AnotherSky feat.天音学園 | NPJH50847 | `8AAB770` Shift-JIS a1 只读（自带读法 ULJM05428） | 只读 |
| Sol Trigger | NPJH50619 | `8952CFC` UTF-8 a0 写回（dialog）<br>`884AAD4` UTF-8 a0 写回（description）<br>`882E1B0` UTF-8 a0 写回（system）<br>`88BB108` UTF-8 a2 写回（battle tutorial）<br>`89526A0` UTF-8 a0 写回（battle info）<br>`88BCEF8` UTF-8 a1 写回（battle talk） | 未实机 |
| Fate/EXTRA CCC | NPJH50505 | `8958490` Shift-JIS a0 写回 | 未实机 |
| Fate/EXTRA | ULUS10576 | `882F980` Shift-JIS a0 写回 | 未实机 |
| Fate/EXTRA | NPJH50247 | `88B87F0` Shift-JIS a6 写回 | 未实机 |
| 神々の悪戯 | NPJH50809 | `88663FC` Shift-JIS a0 只读（自带读法 NPJH50809）（缺少自定义人名） | 只读 |
| 神々の悪戯 InFinite | NPJH50909 | `088630F8` Shift-JIS a0 只读（自带读法 QNPJH50909）（text, choice (debounce trailing 400ms), TODO: better hook）<br>`0887813C` Shift-JIS a3+4 写回（Question YN） | 未实机 |
| アンジェリーク ルトゥール | NPJH50908 | `88A4970` UTF-16 a1 写回 | 未实机 |
| 月華繚乱ROMANCE | ULJM05943 | `88EEBA4` Shift-JIS a0 写回（a0 - monologue text）<br>`8875E0C` Shift-JIS a1+6 写回（a1 - dialogue text） | 未实机 |
| My Merry May with be | ULJM05603 | `886F014` Shift-JIS a3 写回 | 未实机 |
| コープスパーティー -THE ANTHOLOGY- サチコの恋愛遊戯♥Hysteric Birthday 2U | ULJM06114 | `88517C8` Shift-JIS a1 写回 | 未实机 |
| 向日葵の教会と長い夏休み | ULJM06321 | `881C444` Shift-JIS a0 写回（name+text,sjit,FULL_STRING to split name and text） | 未实机 |
| ましろ色シンフォニー *mutsu-no-hana | ULJM05889 | `8868AB8` Shift-JIS a0 写回 | 未实机 |
| シャイニング・ブレイド | NPJH50530 | `8AA3B70` Shift-JIS a12 写回（text only）<br>`884DB44` Shift-JIS a1 写回（text+name） | 未实机 |
| ティアーズ・トゥ・ティアラ 外伝 アヴァロンの謎 ＰＯＲＴＡＢＬＥ | NPJH50243 | `890A4BC` UTF-16 a1 写回 | 未实机 |
| 薔薇ノ木ニ薔薇ノ花咲ク | ULJM05802 | `881E560` Shift-JIS a1 写回 | 未实机 |
| D.C. Girl's Symphony Pocket ～ダ・カーポ～ ガールズシンフォニーポケット | ULJM05690 | `883C77C` Shift-JIS a0 写回 | 未实机 |
| D.C.III Plus ～ダ・カーポIII～プラス | ULJM06239 | `881301C` Shift-JIS a1 写回 | 未实机 |
| Ever17 -the out of infinity- Premium Edition | ULJM05437 | `881AD64` Shift-JIS a13 写回 | 未实机 |
| Never7 -the end of infinity- | ULJM05433 | `88196F0` Shift-JIS a14 写回 | 未实机 |
| 24時の鐘とシンデレラ～Halloween Wedding～ | ULJM06168 | `8838304` Shift-JIS a0 写回 | 未实机 |
| １２時の鐘とシンデレラ～Halloween Wedding～ | ULJM06023 | `882A650` Shift-JIS a1 写回 | 未实机 |
| 0時の鐘とシンデレラ～Halloween Wedding～ | ULJM06272 | `8855CA0` Shift-JIS a1 写回 | 未实机 |
| セブンスドラゴン２０２０ | NPJH50459 | `88847A0` UTF-8 a1 写回 | 未实机 |
| セブンスドラゴン２０２０-Ⅱ | NPJH50716 | `8889CCC` UTF-8 a1 写回（会有两三条后续文本都被一次性提取到。） | 未实机 |
| マイナスエイト | ULJM06341 | `88DC218` Shift-JIS a0 写回 | 未实机 |
| ときめきメモリアル4 | NPJH50127 | `899A510` Shift-JIS a2 写回<br>`88719DC` Shift-JIS a1 写回 | 未实机 |
| ときめきメモリアル Girl's Side Premium 3 | ULJM05976 | `88F09F4` UTF-16 a0 写回 | 未实机 |
| オメルタ～沈黙の掟～ THE LEGACY | ULJM06393 | `88861C8` Shift-JIS a3 写回<br>`8885FD8` Shift-JIS a0 写回<br>`88AC3A8` Shift-JIS a1 写回 | 未实机 |
| S・Y・K ～新説西遊記～ ポータブル | ULJM05697 | `88DD918` Shift-JIS a0 写回 | 未实机 |
| S.Y.K ～蓮咲伝～ Portable | ULJM05867 | `88FB080` Shift-JIS a0 写回（TEXT）<br>`88FB0B8` Shift-JIS a0 写回（NAME） | 未实机 |
| L.G.S～新説 封神演義～ | ULJM06131 | `888A358` Shift-JIS a0 写回（NAME+TEXT）<br>`88AF9AC` Shift-JIS a1 写回（PROLOG+NAME+TEXT） | 未实机 |
| 源狼 GENROH | ULJM06145 | `888E494` Shift-JIS a0 写回（TEXT）<br>`890D51C` Shift-JIS a0 写回（交易物语） | 未实机 |
| 十鬼の絆 関ヶ原奇譚 | ULJM06129 | `891AAAC` Shift-JIS a0 写回（text）<br>`886E094` Shift-JIS a0 写回（name+text） | 未实机 |
| 十鬼の絆 花結綴り | ULJM06301 | `886E354` Shift-JIS a0 写回（name+text）<br>`88F878C` Shift-JIS a0 写回 | 未实机 |
| ティンクル☆くるせいだーす STARLIT BRAVE!! | ULJS00315 | `88A94BC` Shift-JIS a4 写回（text） | 未实机 |
| ティンクル☆くるせいだーす GoGo! | ULJS00316 | `8822F24` Shift-JIS a14 写回（text） | 未实机 |
| 明治東亰恋伽 | NPJH50808 | `886CA94` Shift-JIS a0 写回（text） | 未实机 |
| 明治東亰恋伽 トワヰライト・キス | NPJH50900 | `884DE44` Shift-JIS a0 写回（text） | 未实机 |
| 青春はじめました！ | ULJM06302<br>ULJM06303<br>ULJM06307 | `880A744` Shift-JIS a0 写回<br>`8804094` Shift-JIS a1 写回 | 未实机 |
| アーメン・ノワール ポータブル | ULJM06064 | `883B6A8` Shift-JIS a0 写回 | 未实机 |
| デス・コネクション　ポータブル | ULJM05823 | `8855594` Shift-JIS a0 写回 | 未实机 |
| しらつゆの怪 | ULJM06289 | `888A26C` Shift-JIS a0 写回<br>`8919E30` Shift-JIS a0 写回<br>`8962EA0` Shift-JIS a1 写回 | 未实机 |
| ジョーカーの国のアリス～Wonderful Wonder World～ | ULJM05973 | `880F8F0` Shift-JIS a0 写回 | 未实机 |
| ダイヤの国のアリス～Wonderful Wonder World～ | ULJM06216 | `8857E3C` Shift-JIS a0 写回 | 未实机 |
| ダイヤの国のアリス～ Wonderful Mirror World ～ | ULJM06295 | `8855AE4` Shift-JIS a1 写回 | 未实机 |
| ハートの国のアリス～Wonderful Twin World～ | NPJH50872 | `8881CAC` Shift-JIS a1 写回 | 未实机 |
| おもちゃ箱の国のアリス～Wonderful Wonder World～ | ULJM05995 | `8884A0C` UTF-16 a5 写回<br>`88831BC` UTF-16 a12 写回 | 未实机 |
| 新装版 ハートの国のアリス～Wonderful Wonder World～ | ULJM06332 | `886B610` Shift-JIS a1 写回 | 未实机 |
| 新装版クローバーの国のアリス～Wonderful Wonder World～ | NPJH50894 | `8875E50` Shift-JIS a1 写回 | 未实机 |
| Glass Heart Princess | ULJM06196 | `885FA30` Shift-JIS a0 写回<br>`8921A74` Shift-JIS a0 写回 | 未实机 |
| Glass Heart Princess:PLATINUM | ULJM06309 | `885D4F0` Shift-JIS a0 写回<br>`8921BF8` Shift-JIS a0 写回 | 未实机 |
| ウィル・オ・ウィスプ ポータブル | ULJM05447 | `885DD04` Shift-JIS a0 写回 | 未实机 |
| 華鬼 ～恋い初める刻 永久の印～ | ULJM05847 | `8829F14` Shift-JIS a4 写回<br>`886D270` Shift-JIS a0 写回 | 未实机 |
| 華鬼 ～夢のつづき～ | ULJM06048 | `885B7BC` Shift-JIS a0 写回（name+text）<br>`8912534` Shift-JIS a0 写回 | 未实机 |
| サモンナイト３ | NPJH50380 | `89DCF90` Shift-JIS a6 写回 | 未实机 |
| サモンナイト４ | NPJH50410 | `89E7760` Shift-JIS a6 写回 | 未实机 |
| サモンナイト５ | NPJH50696 | `88C44CC` UTF-8 a1 写回 | 未实机 |
| STEINS;GATE | ULJM05887 | `8870320` Shift-JIS a3 写回 | 未实机 |
| Steins;Gate 比翼恋理のだーりん | ULJM06040 | `8856968` Shift-JIS a4 写回<br>`889AD70` Shift-JIS a1 写回 | 未实机 |
| 鋼鉄のガールフレンド特別編ポータブル | ULJM05456 | `882AAA4` Shift-JIS a1 写回 | 未实机 |
| 鋼鉄のガールフレンド2ndポータブル | ULJM05477 | `8807FAC` Shift-JIS a1 写回 | 未实机 |
| アイドルマスターSP パーフェクトサン | ULJS00167 | `8951A7C` Shift-JIS a1 写回 | 未实机 |
| アイドルマスターSP ワンダリングスター | ULJS00168 | `8955E54` Shift-JIS a0 写回 | 未实机 |
| アイドルマスターSP ミッシングムーン | ULJS00169 | `8951AE0` Shift-JIS a1 写回 | 未实机 |
| カヌチ 二つの翼 | ULJM05796<br>ULJM05797 | `88158A0` Shift-JIS a0 写回 | 未实机 |
| うたわれるもの PORTABLE | ULJM05458 | `881CC54` Shift-JIS a0 写回 | 未实机 |
| とある科学の超電磁砲 | ULJS00354 | `88363A8` Shift-JIS a1 写回 | 未实机 |
| とある魔術の禁書目録 | ULJS00329 | `882BB24` Shift-JIS a0 写回 | 未实机 |
| とある魔術と科学の群奏活劇 | NPJH50700 | `882A0C4` Shift-JIS a1 写回 | 未实机 |
| 幻想水滸伝　紡がれし百年の時 | NPJH50535 | `893FF00` Shift-JIS a0 写回 | 未实机 |
| アンチェインブレイズ レクス | ULJM05756 | `88FD624` UTF-8 a4 写回 | 未实机 |
| 密室のサクリファイス | NPJH50224 | `88057D4` Shift-JIS a13 写回 | 未实机 |
| 密室のサクリファイス　～イトカ：ある閉鎖施設からの脱出～ | NPJH00065 | `8861A08` Shift-JIS a1 写回 | 未实机 |
| ココロコネクト ヨチランダム | NPJH50682 | `8837BB8` Shift-JIS a1 写回 | 未实机 |
| 俺の妹がこんなに可愛いわけがない ポータブル が続くわけがない Ｄｉｓｃ１ | NPJH50568 | `88608B8` UTF-16 a2 写回 | 未实机 |
| 俺の妹がこんなに可愛いわけがない ポータブル が続くわけがない Ｄｉｓｃ２ | NPJH50569 | `8860724` UTF-16 a2 写回 | 未实机 |
| AIR | ULJM05282 | `880C774` UTF-16 a0 写回 | 未实机 |
| 蝶の毒 華の鎖～大正艶恋異聞～ | ULJM06343 | `883451C` Shift-JIS a0 写回 | 未实机 |
| Black Robinia | NPJH50394 | `8850800` Shift-JIS a0 写回 | 未实机 |
| ワンド　オブ　フォーチュン　ポータブル | ULJM05689 | `88878A0` Shift-JIS a0 写回 | 未实机 |
| Remember11 -the age of infinity- | ULJM05444 | `881BECC` Shift-JIS a0 写回 | 未实机 |
| のーふぇいと！ ～only the power of will～ | ULJM05610 | `889A888` Shift-JIS a0 写回 | 未实机 |
| 薄桜鬼 随想録 ポータブル | ULJM05726 | `8874288` Shift-JIS a4 写回 | 未实机 |
| 薄桜鬼 黎明録 ポータブル | ULJM05917 | `88AA0FC` Shift-JIS a0 写回<br>`88ABC14` Shift-JIS a0 写回 | 未实机 |
| 薄桜鬼 遊戯録 | ULJM05663 | `8850720` Shift-JIS a0 写回<br>`884AB78` Shift-JIS a0 写回 | 未实机 |
| 薄桜鬼 遊戯録弐　祭囃子と隊士達 | ULJM06165 | `883E84C` Shift-JIS a1 写回 | 未实机 |
| 裏語 薄桜鬼 | ULJM06281 | `885DECC` Shift-JIS a0 写回 | 未实机 |
| 裏語 薄桜鬼～暁の調べ～ | ULJM06373 | `88BDFB0` Shift-JIS a1 写回 | 未实机 |
| メモリーズオフ ゆびきりの記憶 ふたりの風流庵 | ULJM05874 | `8863D5C` Shift-JIS a3 写回 | 未实机 |
| メモリーズオフ ゆびきりの記憶 | ULJM05875 | `88A50B0` Shift-JIS a1 写回 | 未实机 |
| Memories Off ～それから～ | ULJM05350 | `89435F8` Shift-JIS a0 写回 | 未实机 |
| ユア・メモリーズオフ | ULJM05435 | `88EF260` Shift-JIS a1 写回 | 未实机 |
| CLANNAD | ULJM05338<br>ULJM05339 | `880F240` UTF-16 a0 写回 | 未实机 |
| ＣＬＡＮＮＡＤ　光見守る坂道で　上巻 | NPJH50266 | `8850950` Shift-JIS a12 写回 | 未实机 |
| ＣＬＡＮＮＡＤ　光見守る坂道で　下巻 | NPJH50273 | `8853844` Shift-JIS a12 写回 | 未实机 |
| 東京鬼祓師　鴉乃杜學園奇譚 | NPJH50215 | `89F25C8` Shift-JIS a1 写回 | 未实机 |
| 雅恋 ～MIYAKO～ | ULJM05770 | `8812514` Shift-JIS a1 写回 | 未实机 |
| 雅恋 ～MIYAKO～ あわゆきのうたげ | ULJM06070 | `8811368` UTF-8 a1 写回 | 未实机 |
| ナルキッソス～もしも明日があるなら～Portable | ULJM05674 | `8857B28` Shift-JIS a1 写回 | 未实机 |
| 未来日記　－１３人目の日記所有者－ | ULJM05565 | `884C30C` Shift-JIS a0 写回（切换场景时会有很多辣鸡文本） | 未实机 |
| 未来日記　１３人目の日記所有者　ＲＥ：ＷＲＩＴＥ | ULJM06052 | `8816BFC` Shift-JIS a0 写回（只能在下一句时提取到上一句） | 未实机 |
| CHAOS;HEAD らぶChu☆Chu! | ULJM05821 | `88B5AD8` Shift-JIS a14 写回 | 未实机 |
| 涼宮ハルヒの追想 | ULJS00371 | `881AAD8` UTF-16 a1 写回 | 未实机 |
| 涼宮ハルヒの約束 | ULJS00123<br>ULJS00124 | `882C6B4` Shift-JIS a6 写回 | 未实机 |
| code_18 | ULJM05936 | `884B8B8` Shift-JIS a0 写回 | 未实机 |
| 華ヤカ哉、我ガ一族 | ULJM05691 | `885138C` Shift-JIS a1 写回 | 未实机 |
| 華ヤカ哉、我ガ一族 キネマモザイク | ULJM05998 | `8816CE0` Shift-JIS a1 写回 | 未实机 |
| 華ヤカ哉、我ガ一族 黄昏ポウラスタ | ULJM06263 | `889DD34` Shift-JIS a3 写回 | 未实机 |
| マザーグースの秘密の館～Nursery Rhymes for you～ | ULJM05892 | `8815B34` Shift-JIS a1 写回 | 未实机 |
| マザーグースの秘密の館～BLUE LABEL～ | ULJM05950 | `8831BB4` Shift-JIS a1 写回 | 未实机 |
| 百鬼夜行～怪談ロマンス～ | ULJM06184 | `884A634` Shift-JIS a1 写回 | 未实机 |
| 逢魔時～怪談ロマンス～ | ULJM06039 | `8833C64` Shift-JIS a1 写回 | 未实机 |
| 百物語～怪談ロマンス～ | ULJM06323 | `8843458` Shift-JIS a1 写回 | 未实机 |
| 黄昏時～怪談ロマンス～ | ULJM06235 | `8841A98` Shift-JIS a8 写回 | 未实机 |
| アブナイ★恋の捜査室 | ULJM06050 | `8842F84` Shift-JIS a1 写回 | 未实机 |
| ネオ アンジェリークSpecial | ULJM05374 | `8867018` Shift-JIS a1 写回 | 未实机 |
| 遙かなる時空の中で～八葉抄～ | ULJM06252 | `88C1290` Shift-JIS a2 写回（必须按一下按钮，才能显示） | 未实机 |
| 遙かなる時空の中で２ | ULJM05019 | `88C0410` Shift-JIS a2 写回 | 未实机 |
| 遙かなる時空の中で３ with 十六夜記 愛蔵版 | ULJM05441 | `89024C8` Shift-JIS a0 只读（自带读法 ULJM05441） | 只读 |
| 遙かなる時空の中で３ 運命の迷宮 愛蔵版 | ULJM05547 | `89081F4` Shift-JIS a0 只读（自带读法 ULJM05441） | 只读 |
| 遙かなる時空の中で４ 愛蔵版 | ULJM05810 | `8955CE0` Shift-JIS a0 只读（自带读法 ULJM05810） | 只读 |
| 遙かなる時空の中で５ | ULJM05843 | `8A13278` Shift-JIS a0 只读（自带读法 ULJM05428） | 只读 |
| 遙かなる時空の中で５ 風花記 | ULJM06025 | `8B0449C` Shift-JIS a1 写回 | 未实机 |
| 遙かなる時空の中で６ | NPJH50901 | `89FD41C` Shift-JIS a15 写回 | 未实机 |
| SNOW BOUND LAND | ULJM06328 | `88D6180` Shift-JIS a0 写回（t）<br>`888AD68` Shift-JIS a0 写回（n+t） | 未实机 |
| Confidential Money ～300日で3000万ドル稼ぐ方法～ | ULJM06143 | `881BD00` UTF-16 a1 只读（自带读法 ULJM06143）<br>`882555C` UTF-16 a2 只读（自带读法 ULJM06143_1） | 只读 |
| アルカナ・ファミリア フェスタ・レガーロ | ULJM06187 | `881A318` Shift-JIS a0 写回 | 未实机 |
| アルカナ・ファミリア －La storia della Arcana Famiglia－ | ULJM05956 | `8817914` Shift-JIS a0 写回 | 未实机 |
| アルカナ・ファミリア 幽霊船の魔術師 | ULJM06032 | `881A214` Shift-JIS a0 写回 | 未实机 |
| アルカナ・ファミリア ２ | ULJM06291 | `887493C` Shift-JIS a0 写回 | 未实机 |
| 里見八犬伝　八珠之記 | NPJH50858 | `887FF84` Shift-JIS a1 写回 | 未实机 |
| 里見八犬伝～村雨丸之記～ | NPJH50899 | `88750C0` Shift-JIS a1 写回 | 未实机 |
| 里見八犬伝～浜路姫之記～ | NPJH50885 | `886C750` Shift-JIS a1 写回 | 未实机 |
| 大正鬼譚～言ノ葉櫻～ | NPJH50886 | `88851E8` Shift-JIS a1 写回 | 未实机 |
| 大正鬼譚 | NPJH50833 | `88487A4` Shift-JIS a1 写回 | 未实机 |
| 大正メビウスライン PORTABLE | NPJH50863 | `887EA6C` Shift-JIS a1 写回 | 未实机 |
| 魔法使いとご主人様～New Ground～ | ULJM05951 | `8844208` Shift-JIS a0 写回 | 未实机 |
| 魔女王 | NPJH50879 | `88644D4` Shift-JIS a1 写回 | 未实机 |
| 白華の檻～緋色の欠片４～ | ULJM06167 | `88FE8C0` Shift-JIS a0 写回<br>`88FE8D8` Shift-JIS a1 写回 | 未实机 |
| 白華の檻 ～緋色の欠片４～ 四季の詩 | ULJM06314 | `8851EA0` Shift-JIS a0 写回<br>`89082AC` Shift-JIS a0 写回 | 未实机 |
| 蒼黒の楔 緋色の欠片３ ポータブル | NPJH50609 | `888ACD4` Shift-JIS a0 写回<br>`8885390` Shift-JIS a4 写回 | 未实机 |
| 蒼黒の楔 緋色の欠片3 明日への扉 | ULJM06072 | `894C93C` Shift-JIS a1 写回 | 未实机 |
| 真・翡翠の雫 緋色の欠片２ ポータブル | ULJM05725 | `887CEAC` Shift-JIS a0 写回<br>`8876794` Shift-JIS a0 写回 | 未实机 |
| 緋色の欠片ポータブル | ULJM05399 | `88665E4` Shift-JIS a0 写回<br>`8858770` Shift-JIS a4 写回 | 未实机 |
| ヒイロノカケラ 新玉依姫伝承 ポータブル | ULJM05741 | `883FA7C` Shift-JIS a4 写回<br>`8813130` Shift-JIS a12 写回 | 未实机 |
| ヒイロノカケラ-Piece of Future- | ULJM05913 | `88FAF08` Shift-JIS a0 写回<br>`88FAF20` Shift-JIS a1 写回 | 未实机 |
| アラビアンズ・ロスト | ULJM06104 | `884E020` Shift-JIS a15 写回（这个只是补充部分sceFontGetCharInfo提取不到的。仍需要sceFontGetCharInfo） | 未实机 |
| アラビアンズ・ダウト | NPJH50834 | `8846CF4` Shift-JIS a1 写回 | 未实机 |
| いざ、出陣！恋戦 第二幕 ～甲斐編～ | ULJM06346 | `8945C20` UTF-16 a1 写回 | 未实机 |
| いざ、出陣！恋戦 第二幕 ～甲斐編～ | ULJM06347 | `8804950` UTF-16 a1 写回 | 未实机 |
| AMNESIA | ULJM05931 | `88DABC4` Shift-JIS a0 写回<br>`88C9D44` Shift-JIS a1 写回 | 未实机 |
| AMNESIA LATER | ULJM06044 | `8880448` Shift-JIS a1 写回<br>`88F44B4` Shift-JIS a1 写回 | 未实机 |
| AMNESIA CROWD | ULJM06266 | `8912D30` Shift-JIS a0 写回<br>`890088C` Shift-JIS a1 写回 | 未实机 |
| 宵夜森ノ姫 | ULJM06394 | `884C7C8` Shift-JIS a1 只读（自带读法 ULJS00124_1） | 只读 |
| CLOCK ZERO ～終焉の一秒～ Portable | ULJM05945 | `886F114` Shift-JIS a3 写回 | 未实机 |
| BLACK WOLVES SAGA -Last Hope- | ULJM06220 | `883131C` Shift-JIS a1 写回<br>`8831324` Shift-JIS a1 写回 | 未实机 |
| クロノスタシア | ULJM06359 | `8812600` Shift-JIS a1 写回 | 未实机 |
| フォトカノ | ULJS00378 | `88F2030` Shift-JIS a1 写回 | 未实机 |
| マーメイド・ゴシック | NPJH50892 | `888557C` Shift-JIS a1 写回 | 未实机 |
| your diary+ | NPJH50831 | `884D740` Shift-JIS a1 写回<br>`8829364` Shift-JIS a1 写回 | 未实机 |
| シャイニング・ハーツ | NPJH50342 | `895A470` UTF-16 a1 写回 | 未实机 |
| スクールランブル ～姉さん事件です！～ | ULJS00019 | `882C1C0` Shift-JIS a1 写回 | 未实机 |
| 水平線まで何マイル？ - ORIGINAL FLIGHT - | NPJH50711 | `8922D2C` Shift-JIS a3 写回 | 未实机 |
| ガーネット・クレイドル ポータブル ～鍵の姫巫女～ | ULJM05858 | `88970F4` Shift-JIS a0 写回<br>`8873EB4` Shift-JIS a3 写回 | 未实机 |
| さかあがりハリケーン Portable | ULJM05891 | `880AF50` Shift-JIS a0 写回 | 未实机 |
| 快盗天使ツインエンジェル～時とセカイの迷宮～ | ULJM05908 | `880838C` Shift-JIS a1 写回 | 未实机 |
| テガミバチ　こころ紡ぐ者へ | ULJM05587 | `883172C` UTF-16 a1 写回<br>`88316F8` UTF-16 a1 写回 | 未实机 |
| 闇からのいざない TENEBRAE I | ULJM06147 | `88143A0` UTF-16 a2 写回 | 未实机 |
| ＧＡ 芸術科アートデザインクラス Slapstick WONDERLAND | ULJM05672 | `8858E44` Shift-JIS a0 写回 | 未实机 |
| この部室は帰宅しない部が占拠しました。ぽーたぶる　学園ドッグ・イヤー編 | ULJM06110 | `88F91DC` Shift-JIS a2 写回 | 未实机 |
| 夏空のモノローグ portable | ULJM06261 | `88756D0` Shift-JIS a3 写回 | 未实机 |
| 月影の鎖　～狂爛モラトリアム～ | ULJS00599 | `882CAE8` Shift-JIS a4 写回 | 未实机 |
| 月影の鎖　～錯乱パラノイア～ | ULJS00579 | `882C010` Shift-JIS a4 写回 | 未实机 |
| リアルロデ PORTABLE | ULJM05657 | `886A92C` Shift-JIS a0 写回 | 未实机 |
| Princess Evangile | ULJM06036 | `88506D0` UTF-16 a2 写回 | 未实机 |
| Princess Arthur | ULJM06258 | `8841D10` Shift-JIS a14 写回（name+text,显示完后）<br>`88A844C` Shift-JIS a1 写回（text） | 未实机 |
| アルコバレーノ！ポータブル | ULJM05609 | `88AFECC` Shift-JIS a4 写回 | 未实机 |
| 十三支演義 ～偃月三国伝～ | ULJM06090 | `891BC1C` Shift-JIS a0 写回 | 未实机 |
| 十三支演義 偃月三国伝2 | ULJM06367 | `88CF2A4` Shift-JIS a0 写回 | 未实机 |
| さくらさくら-HARU URARA- | ULJM05758 | `8817C98` Shift-JIS a1 写回 | 未实机 |
| どきどきすいこでん | ULJS00380 | `88A8FC8` Shift-JIS a1 写回 | 未实机 |
| Jewelic Nightmare | ULJM06326 | `888BF24` Shift-JIS a0 写回 | 未实机 |
| 怪盗アプリコット ポータブル | ULJM05276 | `8823474` Shift-JIS a1 写回<br>`8823DF0` Shift-JIS a1 写回 | 未实机 |
| EtudePrologue ポータブル | ULJM05252 | `881D160` Shift-JIS a0 写回<br>`8822894` Shift-JIS a0 写回<br>`881CA64` Shift-JIS a6 写回 | 未实机 |
| for Symphony ポータブル | ULJM05258 | `8821B50` Shift-JIS a1 写回<br>`881C354` Shift-JIS a0 写回<br>`881BC74` Shift-JIS a1 写回 | 未实机 |
| Kanon | ULJM05203 | `880B6E8` UTF-16 a0 写回 | 未实机 |
| Ｌｉｔｔｌｅ　Ａｉｄ　ポータブル | ULJM05249 | `8822B6C` Shift-JIS a1 写回<br>`8823314` Shift-JIS a1 写回 | 未实机 |
| とびたて！超時空トラぶる花札大作戦 | NPJH00122 | `8842E48` Shift-JIS a2 写回 | 未实机 |
| ふしぎ遊戯 玄武開伝 外伝 鏡の巫女 | ULJM05175 | `884FC48` Shift-JIS a0 写回<br>`889B8D4` Shift-JIS a0 写回 | 未实机 |
| サクラ大戦１＆２ | ULJM05109 | `8A7F814` Shift-JIS a6 写回（其一。不支持其二） | 未实机 |
| 白銀のカルと蒼空の女王 | ULJM05954 | `8859358` Shift-JIS a3 写回<br>`884F338` Shift-JIS a0 写回 | 未实机 |
| カレイドイヴ | ULJM06397 | `8837E98` Shift-JIS a3 写回 | 未实机 |
| 天神乱漫 Happy Go Lucky !! | ULJM05634 | `885C730` Shift-JIS a14 写回 | 未实机 |
| 学園K -Wonderful School Days- | ULJM06378 | `887F838` Shift-JIS a1 写回 | 未实机 |
| 学☆王 -THE ROYAL SEVEN STARS- +METEOR | NPJH50754 | `880E458` Shift-JIS a0 写回 | 未实机 |
| 黒雪姫～スノウ・マジック～ | NPJH50888 | `8886480` Shift-JIS a1 写回 | 未实机 |
| 黒雪姫～スノウ・ブラック～ | NPJH50866 | `887FBF0` Shift-JIS a1 写回 | 未实机 |
| ロミオVSジュリエット | ULJM06318 | `887B4A4` Shift-JIS a1 写回 | 未实机 |
| ロミオ＆ジュリエット | NPJH50862 | `88696AC` Shift-JIS a1 写回 | 未实机 |
| うたの☆プリンスさまっ♪ | NPJH50269 | `8854F28` Shift-JIS a0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪Repeat | NPJH50446 | `8853A34` Shift-JIS a0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪All Star | NPJH50734 | `88789BC` Shift-JIS a2 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪All Star After Secret | NPJH50902 | `885DF08` Shift-JIS a0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪-Amazing Aria- | NPJH50381 | `88545C4` Shift-JIS a0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪Debut | NPJH50500 | `8851D20` Shift-JIS a0 只读（逐字） | 只读 |
| うたの☆プリンスさまっ♪-Sweet Serenade- | NPJH50393 | `8854694` Shift-JIS a0 只读（逐字） | 只读 |
| スカーレッドライダーゼクス | ULJM06006 | `8863104` Shift-JIS a1 写回 | 未实机 |
| スカーレッドライダーゼクス　スターダストラバーズ | ULJM06007 | `8862D80` Shift-JIS a1 写回 | 未实机 |
| エルクローネのアトリエ ～Dear for Otomate～ | ULJM06046 | `8893418` Shift-JIS a0 写回 | 未实机 |
| 放課後colorful＊step～うんどうぶ！～ | ULJM06344 | `882BDAC` Shift-JIS a1 写回 | 未实机 |
| 放課後colorful＊step～ぶんかぶ！～ | ULJM06363 | `8817AD0` Shift-JIS a1 写回 | 未实机 |
| お菓子な島のピーターパン～Sweet Never Land～ | ULJM05949 | `8883EE0` UTF-16 a0 只读（逐字） | 只读 |
| NORN9 ノルン＋ノネット | ULJM06276 | `88AF7DC` Shift-JIS a0 写回<br>`8852B38` Shift-JIS a0 写回 | 未实机 |
| 官能昔話 ポータブル | ULJM06015 | `88764EC` Shift-JIS a12 写回<br>`88764D4` Shift-JIS a12 写回 | 未实机 |
| Wand of Fortune2 | ULJM05834 | `890EC60` Shift-JIS a3 写回 | 未实机 |
| ワンド オブ フォーチュン2 FD ～君に捧げるエピローグ～ | ULJM06194 | `888B11C` Shift-JIS a0 写回 | 未实机 |
| ワンド オブ フォーチュン ～未来へのプロローグ～ ポータブル | ULJM05783 | `887F2C0` Shift-JIS a0 写回<br>`88D4844` Shift-JIS a0 写回 | 未实机 |
| グリム・ザ・バウンティハンター | ULJM06116 | `88385E0` Shift-JIS a1 写回 | 未实机 |
| デザート・キングダム ポータブル | ULJM06249 | `88274D0` Shift-JIS a1 写回<br>`88730AC` Shift-JIS a1 写回 | 未实机 |
| 猛獣使いと王子様 Portable | ULJM05895 | `88FFEF0` Shift-JIS a0 写回<br>`8879C38` Shift-JIS a0 写回 | 未实机 |
| 猛獣使いと王子様　～Snow Bride～　Portable | ULJM06030 | `88220A8` Shift-JIS a1 写回 | 未实机 |
| 恋戦隊LOVE＆PEACE　THE Ｐ.Ｓ.Ｐ. | ULJM06073 | `8819D18` Shift-JIS a1 写回 | 未实机 |
| 智代アフター ～It's a Wonderful Life～CS Edition | ULJM05411 | `880ED98` UTF-16 a0 写回 | 未实机 |
| Enkeltbillet | ULJM06375 | `8922460` Shift-JIS a1 写回 | 未实机 |
| 乙女的恋革命★ラブレボ!!　100kgからはじまる→恋物語 | ULJM06237 | `887FC28` UTF-16 a7 写回 | 未实机 |
| 11eyes CrossOver | ULJM05574 | `89A7C2C` Shift-JIS a0 写回 | 未实机 |
| 1/2summer+ | NPJH50737 | `88225D4` Shift-JIS a1 写回 | 未实机 |
| TIGER & BUNNY ～HERO'S DAY～ | NPJH50753 | `88434E0` Shift-JIS a13 写回 | 未实机 |
| スーパーダンガンロンパ２　さよなら絶望学園 | NPJH50631 | `88D1A24` UTF-16 a0 写回 | 未实机 |
| ダンガンロンパ　希望の学園と絶望の高校生　PSP® the Best | NPJH50515 | `88540B0` UTF-16 a0 写回 | 未实机 |
| 12Riven　-the Ψcliminal of integral- | ULJM05445 | `8942AD4` Shift-JIS a0 写回 | 未实机 |
| リトルウィッチ パルフェ　黒猫魔法店物語 | ULJM06019 | `8840D18` Shift-JIS a0 写回 | 未实机 |
| ＢＬＡＣＫ ＣＯＤＥ　ブラック・コード | NPJH50877 | `88733E4` Shift-JIS a1 写回 | 未实机 |
| 紫影のソナーニルRefrain | ULJS00600 | `88126C4` UTF-8 a1 写回 | 未实机 |
| スズノネセブン！ Portable | NPJH50796 | `883002C` Shift-JIS a1 写回（有人名，但要显示完才输出）<br>`8849710` Shift-JIS a3 写回 | 未实机 |
| シークレット オブ エヴァンゲリオン ポータブル | ULJM05251 | `883F774` Shift-JIS a13 写回 | 未实机 |
| 学園ヘヴン BOY'S LOVE SCRAMBLE! | ULJM05562<br>ULJM05563 | `8811044` UTF-16 a0 写回 | 未实机 |
| 学園ヘヴン　おかわりっ！ | ULJM05729 | `8813880` UTF-16 a0 写回 | 未实机 |
| 咎狗の血 T B P | ULJM05795 | `8836918` Shift-JIS a13 写回 | 未实机 |
| いっしょにごはん。PORTABLE | ULJM06231 | `883E550` Shift-JIS a0 写回 | 未实机 |
| 鬼ごっこ！Portable | NPJH50714 | `881D500` UTF-16 a3 写回 | 未实机 |
| そらのおとしもの　－ドキドキサマーバケーション－ | ULJM05639 | `88196C0` Shift-JIS a2 写回 | 未实机 |
| 俺の妹めいかぁEX | ULJS00357 | `88CFDA0` Shift-JIS a0 写回 | 未实机 |
| VitaminX Detective B6 | ULJS00471 | `892BC1C` Shift-JIS a12 写回 | 未实机 |
| VitaminX Evolution Plus | ULJS00325 | `884A210` Shift-JIS a1 写回<br>`884A698` Shift-JIS a1 写回 | 未实机 |
| VitaminXtoZ | ULJS00347 | `88A5278` Shift-JIS a1 写回 | 未实机 |
| VitaminR | ULJS00592 | `885C180` Shift-JIS a0 写回 | 未实机 |
| VitaminZ Graduation | ULJS00561 | `88E4490` Shift-JIS a1 写回<br>`88C04C4` Shift-JIS a1 写回 | 未实机 |
| VitaminZ Revolution | ULJS00278 | `88A9330` Shift-JIS a1 写回<br>`88A674C` Shift-JIS a1 写回 | 未实机 |
| あの日見た花の名前を僕達はまだ知らない。 | ULJM06115 | `8821DBC` Shift-JIS a1 写回<br>`8821F58` Shift-JIS a1 写回 | 未实机 |
| 青の祓魔師 幻刻の迷宮 | NPJH50489 | `88282D8` Shift-JIS a2 写回 | 未实机 |
| 断罪のマリア　～ラ･カンパネラ～ | ULJM06078 | `8884610` Shift-JIS a3 写回（缺少自定义人名，sceFontGetCharInfo有人名但有别的乱七八糟的东西） | 未实机 |
| 夜明け前より瑠璃色な PORTABLE | ULJM05625 | `8864438` Shift-JIS a0 写回 | 未实机 |
| To LOVEる-とらぶる-　ドキドキ！臨海学校編 | ULJS00154 | `8863424` Shift-JIS a0 写回 | 未实机 |
| うみねこのなく頃に Portable 1 | ULJM05968 | `884B138` Shift-JIS a0 写回 | 未实机 |
| うみねこのなく頃に Portable 2 | ULJM05969 | `885DF94` Shift-JIS a0 写回 | 未实机 |
| 死神稼業～怪談ロマンス～ | ULJM06259 | `8842490` Shift-JIS a1 写回 | 未实机 |
| Stellar☆Theater Portable | ULJM06224 | `88817F4` Shift-JIS a0 写回 | 未实机 |
| 英国探偵ミステリア | ULJS00563 | `887AE48` Shift-JIS a3 写回 | 未实机 |
| 変態王子と笑わない猫。 | ULJM06305 | `8964190` UTF-16 a2 写回 | 未实机 |
| Are you Alice? | ULJM05848 | `897B7F4` Shift-JIS a0 写回 | 未实机 |
| 加奈～いもうと～ | ULJM05768 | `8849070` Shift-JIS a1 写回 | 未实机 |
| さくら荘のペットな彼女 | NPJH50745 | `8855888` UTF-8 a1 写回 | 未实机 |
| DIABOLIK LOVERS MORE,BLOOD | ULJM06311 | `8837004` Shift-JIS a3 写回<br>`883AB80` Shift-JIS a1 写回 | 未实机 |
| DIABOLIK LOVERS | ULJM06163 | `8837608` Shift-JIS a0 写回 | 未实机 |
| 僕は友達が少ない　ぽーたぶる | ULJS00459 | `8816FD4` UTF-16 a2 写回 | 未实机 |
| あさき、ゆめみし | ULJM05870 | `881F514` Shift-JIS a0 写回 | 未实机 |
| BEYOND THE FUTURE - FIX THE TIME ARROWS - | ULJM05988 | `8909E64` UTF-8 a14 写回 | 未实机 |
| デュラララ!! 3way standoff | ULJS00318 | `8858BA4` Shift-JIS a2 写回 | 未实机 |
| Ｒ－１５ ぽーたぶる | ULJM05960 | `8820570` Shift-JIS a13 写回 | 未实机 |
| キサラギGOLD★STAR - NONSTOP GO GO!! - | ULJM06296 | `897AFB0` Shift-JIS a0 写回 | 未实机 |
| スクール・ウォーズ | ULJM06191 | `883EE30` Shift-JIS a1 写回 | 未实机 |
| スクール・ウォーズ～卒業戦線～ | ULJM06283 | `885E3A0` Shift-JIS a1 写回 | 未实机 |
| BROTHERS CONFLICT  Brilliant Blue | ULJM06316 | `88E7100` Shift-JIS a0 写回<br>`89781F4` Shift-JIS a0 写回 | 未实机 |
| BROTHERS CONFLICT Passion Pink | ULJM06066 | `88D85C8` UTF-16 a0 写回 | 未实机 |
| 暁の護衛 トリニティ | ULJM06174<br>ULJM06175 | `8920768` UTF-16 a0 写回 | 未实机 |
| 三国恋戦記 | ULJM06123<br>ULJM06124 | `8896A0C` Shift-JIS a0 写回 | 未实机 |
| グリザイアの果実 -LE FRUIT DE LA GRISAIA- | ULJM06232<br>ULJM06233 | `8840324` Shift-JIS a4 写回 | 未实机 |
| Dies irae ～Amantes amentes～ | ULJM06107<br>ULJM06108 | `88E08D0` Shift-JIS a3 写回 | 未实机 |
| 花帰葬 | ULJM05701 | `88139F4` UTF-16 a0 写回 | 未实机 |
| 死神所業～怪談ロマンス～ | ULJM06334 | `8857390` Shift-JIS a1 写回 | 未实机 |
| 二世の契り | ULJM05703 | `888D34C` Shift-JIS a3 写回 | 未实机 |
| 二世の契り　想い出の先へ | ULJM05915 | `88744A8` Shift-JIS a3 写回 | 未实机 |
| 君が主で執事が俺で～お仕え日記～ぽーたぶる | ULJM06183 | `882135C` Shift-JIS a1 写回 | 未实机 |
| 探偵オペラ ミルキィホームズ | ULJS00343 | `88AF23C` UTF-8 a15 写回 | 未实机 |
| 探偵オペラ　ミルキィホームズ　２ | ULJS00520 | `88B3848` UTF-8 a15 写回 | 未实机 |
| TOKYOヤマノテBOYS Portable DARK CHERRY DISC | ULJM06173 | `8856FC8` Shift-JIS a0 写回<br>`887666C` Shift-JIS a0 写回 | 未实机 |
| TOKYOヤマノテBOYS Portable HONEY MILK DISC | ULJM06171 | `8856C80` Shift-JIS a0 写回<br>`88761A4` Shift-JIS a0 写回 | 未实机 |
| TOKYOヤマノテBOYS Portable SUPER MINT DISC | ULJM06172 | `8856FC0` Shift-JIS a0 写回<br>`8876508` Shift-JIS a0 写回 | 未实机 |
| アンジェリーク 魔恋の六騎士 | ULJM05986 | `889CBC8` Shift-JIS a1 写回 | 未实机 |
| MISSINGPARTS the TANTEI stories Complete | NPJH50689 | `883F9F4` Shift-JIS a1 只读（自带读法 TNPJH50689） | 只读 |
| Canvas3 ～七色の奇跡～ | ULJM05659 | `886000C` Shift-JIS a0 写回 | 未实机 |
| どこでもいっしょ | UCJS10002 | `8819C88` Shift-JIS a1 写回 | 未实机 |
| テイルズ オブ ファンタジア なりきりダンジョンX | ULJS00293 | `88F45D0` Shift-JIS a5 写回 | 未实机 |

## Vita3K（PS Vita）

186 部作品、307 条钩子；其中 167 部作品的 276 条钩子可写回。

| 作品 | 标题 ID | 钩子：客户机地址 · 编码 · 参数 · 写回 | 状态 |
|---|---|---|---|
| 下天の華 with 夢灯り 愛蔵版 | PCSG00921 | `80129BE0` Shift-JIS r0 只读（自带读法 PCSG01124）（下天の華）<br>`8014C56C` Shift-JIS r0 只读（自带读法 PCSG01124）（下天の華 with 夢灯り） | 只读 |
| 金色のコルダ オクターヴ | PCSG01245 | `8000854A` Shift-JIS r0 只读（自带读法 PCSG01124） | 只读 |
| 金色のコルダ２ff フォルテッシモ | PCSG01124 | `80202CA6` Shift-JIS r0 只读（自带读法 PCSG01124） | 只读 |
| 金色のコルダ３ AnotherSky feat.神南/至誠館/天音学園 | PCSG01212 | `8020BE6E` Shift-JIS r0 只读（自带读法 PCSG01124）（神南）<br>`8020E876` Shift-JIS r0 只读（自带读法 PCSG01124）（至誠館）<br>`80218E4A` Shift-JIS r0 只读（自带读法 PCSG01124）（天音学園） | 只读 |
| 金色のコルダ３ フルボイス Special | PCSG01211 | `801F64CE` Shift-JIS r0 只读（自带读法 PCSG01124） | 只读 |
| 薔薇に隠されしヴェリテ | PCSG00708 | `81558104` UTF-16 r0+0xc 写回<br>`81558264` UTF-16 r0+0xc 写回（1.01） | 未实机 |
| 遙かなる時空の中で Ultimate | PCSG01157 | `800608F0` Shift-JIS r4 写回<br>`80060980` Shift-JIS r4 写回（1.01） | 未实机 |
| 遙かなる時空の中で３ Ultimate | PCSG00992 | `800A927E` Shift-JIS r1 只读（自带读法 PCSG00992） | 只读 |
| ソラユメ | PCSG00401 | `8000C1C8` Shift-JIS r0 写回 | 未实机 |
| Princess Arthur | PCSG00271 | `80065554` Shift-JIS r0 写回 | 未实机 |
| 冴えない彼女の育てかた -blessing flowers- | PCSG00543 | `80014426` UTF-16 r11 写回（这作可以用来锚定不同版本模拟器的偏移量。搜索后这条很明显。然后再用任意另一作验证即可。） | 未实机 |
| ToLOVEる ダークネス トゥループリンセス | PCSG00689 | `8097D494` UTF-16 r1 写回 | 未实机 |
| オメルタ CODE:TYCOON 戒 | PCSG00789 | `800BB456` Shift-JIS r5 写回<br>`800BC462` Shift-JIS r3 写回 | 未实机 |
| 大図書館の羊飼い -Library Party- | PCSG00505 | `80031B24` Shift-JIS r0 写回 | 未实机 |
| TOKYOヤマノテBOYS for V FAN DISC | PCSG01049 | `81F38A40` UTF-16 r0+0xc 写回 | 未实机 |
| なないろ リンカネーション | PCSG00664 | `80035C34` Shift-JIS r0 写回 | 未实机 |
| 白と黒のアリス | PCSG00944 | `80039656` UTF-8 r0 写回<br>`80012DFE` UTF-8 r0 写回 | 未实机 |
| 白と黒のアリス -Twilight line- | PCSG01192 | `80013B9A` UTF-8 r0 写回<br>`800381E6` UTF-8 r0 写回 | 未实机 |
| ROOT∞REXX | PCSG00458 | `8009F048` Shift-JIS r1 写回<br>`8000F3E0` Shift-JIS r11 写回 | 未实机 |
| Rear pheles | PCSG00663 | `80BB4F70` UTF-16 r1 只读（逐字）<br>`83CB10D4` UTF-16 r1 只读（逐字）（1.00）<br>`80848520` UTF-16 r1 只读（逐字）（1.02） | 只读 |
| TIME TRAVELERS | PCSG00062 | `8119ADDA` Shift-JIS r7 写回<br>`811A6052` Shift-JIS r8 写回 | 未实机 |
| ヴァルプルガの詩 | PCSG00768 | `8003345A` Shift-JIS r1 写回 | 未实机 |
| アブナイ☆恋の捜査室 ～Eternal Happiness～ | PCSG00591 | `800151A4` UTF-16 r4 写回 | 未实机 |
| 絶対迷宮　秘密のおやゆび姫 | PCSG00611 | `800B9DEA` Shift-JIS r3 写回 | 未实机 |
| フォトカノ Kiss | PCSG00139 | `81161B0E` Shift-JIS r0 写回 | 未实机 |
| POSSESSION MAGENTA | PCSG00509 | `80016C76` Shift-JIS r0 写回 | 未实机 |
| 極限脱出ＡＤＶ 善人シボウデス | PCSG00020 | `810DE344` UTF-8 r6 写回 | 未实机 |
| イケメン戦国◆時をかける恋　新たなる出逢い | PCSG01063 | `8009B496` UTF-8 r8 写回 | 未实机 |
| ニル・アドミラリの天秤 帝都幻惑綺譚 | PCSG00766 | `80073862` Shift-JIS r0 写回 | 未实机 |
| ニル・アドミラリの天秤 クロユリ炎陽譚 | PCSG01014 | `80030CC8` Shift-JIS r5 写回<br>`80074F2A` Shift-JIS r0 写回 | 未实机 |
| BROTHERS CONFLICT　Precious Baby | PCSG00755 | `800B2C66` Shift-JIS r5 写回<br>`800B4548` Shift-JIS r1 写回 | 未实机 |
| CLOCK ZERO ～終焉の一秒～ ExTime | PCSG00469 | `8002BA9C` UTF-8 r0 写回 | 未实机 |
| Collar×Malice | PCSG00866 | `80030250` UTF-8 r0 写回 | 未实机 |
| Side Kicks! | PCSG01001 | `80020C78` UTF-8 r0+8 写回 | 未实机 |
| 俺たちに翼はない | PCSG00299 | `8003EC88` Shift-JIS r7 写回 | 未实机 |
| シルヴァリオ トリニティ -Beyond the Horizon- | PCSG01259 | `800B7702` Shift-JIS r3 写回 | 未实机 |
| 追放選挙 | PCSG01023 | `8002E176` Shift-JIS r0 写回<br>`8003B256` Shift-JIS r0 写回<br>`8003B4A0` Shift-JIS r0 写回 | 未实机 |
| 死神と少女 | PCSG01282 | `800204BA` Shift-JIS r2 写回（dialogueNVL,sjis）<br>`8000F00E` Shift-JIS r1 写回（dialogue main）<br>`80011F1A` Shift-JIS r0 写回（Name）<br>`8001EBAC` Shift-JIS r1 写回（choices） | 未实机 |
| 神凪ノ杜 五月雨綴り | PCSG01268 | `828BB50C` UTF-16 r0 只读（自带读法 ReadU16TextAndLenDW）（dialogue）<br>`828BA9B6` UTF-16 r0 只读（自带读法 ReadU16TextAndLenDW）（name）<br>`8060D376` UTF-8 r0 写回（vita3k v0.2.0 can't find 0x828bb50c && 0x828ba9b6, unknown reason.） | 未实机 |
| 参千世界遊戯 ~MultiUniverse Myself~ | PCSG01194 | `8005AE24` Shift-JIS r0 写回（dialouge+name,sjis,need remap jis char,to complex） | 未实机 |
| Marginal #4 Road to Galaxy | PCSG01008 | `8002FF90` UTF-8 r0 写回（text） | 未实机 |
| MARGINAL#4 IDOL OF SUPERNOVA | PCSG00448 | `800718F8` Shift-JIS r0 写回（dialogue,sjis） | 未实机 |
| BLACK WOLVES SAGA  -Weiβ und Schwarz- | PCSG00935 | `800581A2` UTF-8 r0 写回（text）<br>`800644F6` UTF-8 r8 写回<br>`800259DC` UTF-8 r1 写回（过场prolog） | 未实机 |
| New Game! The Challenge Stage! | PCSG00903 | `8012674C` UTF-8 r0 只读（自带读法 TPCSG00903） | 只读 |
| 喧嘩番長 乙女 | PCSG00829 | `80009722` UTF-16 r0 写回<br>`800086C0` UTF-16 r0 写回（缺少部分） | 未实机 |
| アルカナ・ファミリア -La storia della Arcana Famiglia- Ancora | PCSG00751 | `80070E30` Shift-JIS r2 写回（all,sjis）<br>`80070CDC` Shift-JIS r1 写回（text） | 未实机 |
| もし、この世界に神様がいるとするならば。 | PCSG00706 | `80C1F270` UTF-16 r0 只读（自带读法 ReadU16TextAndLenDW）（dialogue）<br>`80D48BFC` UTF-16 r1 只读（自带读法 ReadU16TextAndLenDW）（Dictionary1）<br>`80D48C20` UTF-16 r0 只读（自带读法 ReadU16TextAndLenDW）（Dictionary2） | 只读 |
| アンジェーリーク ルトゥール | PCSG00696 | `8008BD1A` Shift-JIS r1 写回（text1,sjis）<br>`8008CD48` Shift-JIS r0 写回（text2）<br>`8008F75A` Shift-JIS r0 写回（choice） | 未实机 |
| 月に寄りそう乙女の作法 | PCSG00648 | `8002AEFA` Shift-JIS r2 写回（dialogue,sjis） | 未实机 |
| 熱血異能部活譚 Trigger Kiss | PCSG00410 | `8004E44A` Shift-JIS r0 写回（dialogue,sjis） | 未实机 |
| バイナリースター | PCSG00389 | `800B85C6` Shift-JIS r0 写回（1.00）<br>`800B849A` Shift-JIS r0 写回（1.01） | 未实机 |
| アマガミ | PCSG00291 | `80070658` Shift-JIS r0 只读（自带读法 TPCSG00291） | 只读 |
| るいは智を呼ぶ | PCSG00216 | `81003DB0` UTF-8 r1 写回（dialogue） | 未实机 |
| レンドフルール | PCSG00405 | `8001BFF2` Shift-JIS r0 写回（dialogue,sjis） | 未实机 |
| Muv-Luv | PCSG00776 | `80118F10` Shift-JIS r5 写回（dialogue, choices）<br>`80126E7E` Shift-JIS r0 写回（dialogue） | 未实机 |
| Re:BIRTHDAY SONG～恋を唄う死神～ | PCSG00911 | `80033AF6` Shift-JIS r0+2 写回（dialogue） | 未实机 |
| Un:BIRTHDAY SONG ～愛を唄う死神～ | PCSG00912 | `80038538` Shift-JIS r0 只读（自带读法 PCSG00912）<br>`80033D66` Shift-JIS r3+4 写回 | 未实机 |
| ソラ*ユメ | PCSG00401 | `8000BAD4` Shift-JIS r1 写回 | 未实机 |
| 天涯ニ舞ウ、粋ナ花 | PCSG01180 | `8006808E` UTF-8 r0 写回<br>`80089408` UTF-8 r0 写回 | 未实机 |
| 黒蝶のサイケデリカ | PCSG00468 | `80043538` UTF-8 r1 写回 | 未实机 |
| 灰鷹のサイケデリカ | PCSG00812 | `80022C06` UTF-8 r4 写回 | 未实机 |
| 悠久のティアブレイド -Lost Chronicle- | PCSG00808 | `8003542A` UTF-8 r10 写回<br>`8002A95A` UTF-8 r6 写回<br>`801A98AA` UTF-8 r9 写回<br>`801A42BC` UTF-8 r9 写回<br>`801A42D0` UTF-8 r7 写回 | 未实机 |
| 悠久のティアブレイド -Fragments of Memory- | PCSG01075 | `80035F44` UTF-8 r10 写回<br>`8000D868` UTF-8 r9 写回<br>`8004598E` UTF-8 r0 写回<br>`801B1D16` UTF-8 r9 写回<br>`801AC31E` UTF-8 r9 写回<br>`801AC33A` UTF-8 r7 写回<br>`801B879A` UTF-8 r5 写回<br>`8009F570` UTF-8 r5 写回 | 未实机 |
| マジきゅんっ！ルネッサンス | PCSG00852 | `8008375A` Shift-JIS r1 写回<br>`8001C194` Shift-JIS r1 写回 | 未实机 |
| 蝶々事件ラブソディック | PCSG01066 | `8008DEA2` UTF-8 r4 写回<br>`8008EB38` UTF-8 r0 写回 | 未实机 |
| 百華夜光 | PCSG00477 | `80032B30` Shift-JIS r8 写回<br>`80019C5A` Shift-JIS r5 写回<br>`80031A46` Shift-JIS r6 写回<br>`8003A49A` Shift-JIS r0 写回<br>`80182532` Shift-JIS r7 写回<br>`8017D1DA` Shift-JIS r5 写回<br>`8017D478` Shift-JIS r4 写回<br>`8017A6AA` Shift-JIS r6 写回 | 未实机 |
| 花朧 ～戦国伝乱奇～ | PCSG00855 | `80037600` UTF-8 r6 写回<br>`80036580` UTF-8 r6 写回<br>`801A2ADA` UTF-8 r0 写回<br>`801A2BA8` UTF-8 r0 写回<br>`801A2D9E` UTF-8 r0 写回<br>`801A2E68` UTF-8 r0 写回<br>`80024C08` UTF-8 r5 写回<br>`8000D544` UTF-8 r0 写回 | 未实机 |
| サイキックエモーション ムー | PCSG00815 | `80035948` UTF-8 r9 写回<br>`80034580` UTF-8 r6 写回 | 未实机 |
| Code：Realize ～創世の姫君～ | PCSG00402 | `800879DE` Shift-JIS r0 写回<br>`8001A39A` Shift-JIS r0+0x1c 写回 | 未实机 |
| Code：Realize ～祝福の未来～ | PCSG00805 | `8008E566` UTF-8 r1 写回<br>`80024DE0` UTF-8 r11+0x1c 写回 | 未实机 |
| Code:Realize ～白銀の奇跡～ | PCSG01110 | `80015BCC` UTF-8 r0+0x1c 写回<br>`80038E76` UTF-8 r8 写回 | 未实机 |
| 紅色天井艶妖綺譚 二藍 | PCSG01221 | `8003F554` Shift-JIS r4 写回 | 未实机 |
| 絶対迷宮 秘密のおやゆび姫 | PCSG00611 | `8003F554` Shift-JIS r5 写回 | 未实机 |
| 鏡界の白雪 | PCSG00787 | `810286C8` UTF-8 r0 写回（VPK版手动复制安装）<br>`8002BB78` UTF-8 r0 写回（zip安装版）<br>`80025F0E` UTF-8 r5 写回<br>`80141978` UTF-8 r1 写回<br>`8001D862` UTF-8 r4 写回 | 未实机 |
| ニセコイ　ヨメイリ！？ | PCSG00397 | `8189E60C` UTF-8 r4 写回 | 未实机 |
| DIABOLIK LOVERS DARK FATE | PCSG00530 | `8002CF8E` Shift-JIS r1 写回 | 未实机 |
| DIABOLIK LOVERS VANDEAD CARNIVAL | PCSG00472 | `8007300E` Shift-JIS r5 写回 | 未实机 |
| DIABOLIK LOVERS LOST EDEN | PCSG00910 | `8007443E` Shift-JIS r0 写回 | 未实机 |
| DIABOLIK LOVERS LUNATIC PARADE | PCSG00826 | `800579EE` Shift-JIS r0 写回 | 未实机 |
| DIABOLIK LOVERS LIMITED V EDITION | PCSG00272 | `8105A176` Shift-JIS r5 写回（prologue+text）<br>`8103416C` Shift-JIS r0 写回（name+text） | 未实机 |
| DIABOLIK LOVERS MORE,BLOOD LIMITED V EDITION | PCSG00476 | `800285BE` Shift-JIS r8 写回<br>`80033F0E` Shift-JIS r0 写回 | 未实机 |
| Norn9 ~Norn + Nonette~ Act Tune | PCSG00833 | `8001E288` UTF-8 r0 写回 | 未实机 |
| NORN9 VAR COMMONS | PCSG00431 | `80019DFA` Shift-JIS r4 写回<br>`800338AA` Shift-JIS r13 写回 | 未实机 |
| 空蝉の廻 | PCSG01011 | `82535242` UTF-16 r1 只读（逐字）（后缀有人名，需要额外过滤）<br>`801AE35A` UTF-8 r7 只读（自带读法 PCSG01011） | 只读 |
| 真紅の焔 真田忍法帳 | PCSG01158 | `80025064` UTF-8 r0 写回 | 未实机 |
| 月影の鎖　～狂爛モラトリアム～ | PCSG00991 | `8007AA94` Shift-JIS r1 写回 | 未实机 |
| 月影の鎖　～錯乱パラノイア～ | PCSG00794 | `8000E8E0` Shift-JIS r0 写回 | 未实机 |
| 源氏恋絵巻 | PCSG00619 | `8002C640` UTF-8 r1 写回 | 未实机 |
| Starry☆Sky ~Spring Stories~ / Starry Sky ~Spring Stories~ | PCSG00510 | `8003542E` Shift-JIS r3 写回<br>`80033F2E` Shift-JIS r0 写回<br>`8002C5B8` Shift-JIS r0+8 写回 | 未实机 |
| Starry☆Sky ~Summer Stories~ / Starry Sky ~Summer Stories~ | PCSG00916 | `80035634` Shift-JIS r3 写回<br>`80034114` Shift-JIS r0 写回<br>`8002C77A` Shift-JIS r0+8 写回 | 未实机 |
| Starry☆Sky ~Autumn Stories~ / Starry Sky ~Autumn Stories~ | PCSG00917 | `80035B10` Shift-JIS r3 写回（1.00）<br>`800345F0` Shift-JIS r0 写回<br>`8002CC56` Shift-JIS r0+8 写回<br>`80035B2C` Shift-JIS r3 写回（1.01）<br>`8003460C` Shift-JIS r0 写回<br>`8002CC72` Shift-JIS r0+8 写回 | 未实机 |
| Starry☆Sky ~Winter Stories~ / Starry Sky ~Winter Stories~ | PCSG00918 | `80035A20` Shift-JIS r3 写回<br>`80034500` Shift-JIS r0 写回<br>`8002CB66` Shift-JIS r0+8 写回 | 未实机 |
| ワンドオブフォーチュン R | PCSG00917 | `8008128A` UTF-8 r0 写回（1.00）<br>`800345F0` UTF-8 r0 写回<br>`8002CC56` UTF-8 r8 写回<br>`8008134E` UTF-8 r0 写回（1.01）<br>`80081378` UTF-8 r0 写回<br>`8002CB8C` UTF-8 r8 写回 | 未实机 |
| ワンド オブ フォーチュン Ｒ２ ～時空に沈む黙示録～ | PCSG00938 | `8006C986` UTF-8 r0 写回<br>`8006C9B0` UTF-8 r0 写回<br>`8001A860` UTF-8 r8 写回<br>`80022BD2` UTF-8 r4+0x14 写回<br>`80022BF0` UTF-8 r5 写回 | 未实机 |
| ワンド オブ フォーチュン Ｒ２ ＦＤ ～君に捧げるエピローグ～ | PCSG01208 | `80035B80` UTF-8 r6 写回 | 未实机 |
| I DOLL U | PCSG00592 | `8000AC70` UTF-8 r0 写回（需要自己替换#Name[1] #Name[2]）<br>`8000AE7E` UTF-8 r4 写回 | 未实机 |
| ピリオドキューブ～鳥籠のアマデウス～ | PCSG00853 | `8000BDF2` UTF-8 r5 写回 | 未实机 |
| ロミオVSジュリエット 全巻パック | PCSG00618 | `80017F50` UTF-8 r1 写回 | 未实机 |
| １２時の鐘とシンデレラ～シンデレラシリーズ　トリプル全巻パック～ | PCSG00561 | `8001701C` UTF-8 r1 写回 | 未实机 |
| ハートの国のアリス～Wonderful Wonder World～ | PCSG00614 | `8100F0CA` UTF-8 r1 写回（手动解压）<br>`8001290A` UTF-8 r1 写回 | 未实机 |
| 新装版魔法使いとご主人様～Wizard and The Master～ | PCSG00580 | `8001733C` UTF-8 r1 写回 | 未实机 |
| 円環のメモーリア -カケラ灯し- | PCSG01167 | `80029AB2` Shift-JIS r0 写回 | 未实机 |
| ネオ アンジェリーク 天使の涙 | PCSG01068 | `8005426C` UTF-8 r0 写回 | 未实机 |
| スカーレッドライダーゼクス Rev. | PCSG00745 | `800BEE38` UTF-8 r0 写回 | 未实机 |
| 緋色の欠片 ～おもいいろの記憶～ | PCSG01036 | `8007838C` UTF-8 r5 写回<br>`8001154C` UTF-8 r8 写回<br>`800879EE` UTF-8 r2 写回 | 未实机 |
| 嘘月シャングリラ | PCSG01046 | `81E1F5C8` UTF-16 r0 只读（自带读法 PCSG01046）<br>`81E4A514` UTF-16 r0 只读（自带读法 PCSG01046） | 只读 |
| 罪喰い～千の呪い、千の祈り～ for V | PCSG01019 | `80080CD0` Shift-JIS r0 写回<br>`8001C73E` Shift-JIS r1 写回 | 未实机 |
| LOVE:QUIZ ~恋する乙女のファイナルアンサー~ | PCSG00667 | `8003ACBA` UTF-16 r0 写回<br>`80016DD6` UTF-16 r1 写回 | 未实机 |
| DRAMAtical Murder | PCSG00420 | `8004630A` Shift-JIS r0 写回<br>`8003EED2` Shift-JIS r0 写回 | 未实机 |
| GALTIA V Edition | PCSG01151 | `8001B7AA` Shift-JIS r0 写回 | 未实机 |
| ハナヤマタ　よさこいLIVE！ | PCSG00451 | `810789EE` UTF-16 r3 写回<br>`81078B22` UTF-16 r1 写回 | 未实机 |
| sweet pool | PCSG01196 | `8003D5B6` Shift-JIS r0 写回 | 未实机 |
| 学園CLUB ～ヒミツのナイトクラブ～ | PCSG01065 | `80029854` Shift-JIS r1 写回 | 未实机 |
| 学園K -Wonderful School Days- V  Edition | PCSG00654 | `80059946` UTF-8 r5 写回 | 未实机 |
| 学園ヘヴン BOY'S LOVE SCRAMBLE! | PCSG00535 | `80060E58` Shift-JIS r2 写回<br>`80083A94` Shift-JIS r2 写回 | 未实机 |
| 学園ヘヴン2 ～DOUBLE SCRAMBLE!～ | PCSG00585 | `80036616` Shift-JIS r12 写回 | 未实机 |
| デュラララ!! 3way standoff -alley- V | PCSG00370 | `80053BD0` Shift-JIS r0 写回 | 未实机 |
| デュラララ!! Relay | PCSG00482 | `80086798` UTF-8 r1 写回<br>`8005F0C4` UTF-8 r1 写回 | 未实机 |
| 神咒神威神楽 | PCSG00172 | `810A2486` Shift-JIS r0 写回 | 未实机 |
| ツキトモ。 TSUKIUTA. １２memories | PCSG01025 | `8004D078` UTF-8 r0 写回 | 未实机 |
| アイドリッシュセブン　Twelve Fantasia! | PCSG01094 | `8011E570` UTF-8 r4 写回（或0x8011e580。映射地址会发生切换，导致用特殊码搜索搜不到，且有好几个杂乱线程，但我也不想改框架了，很烦） | 未实机 |
| VARIABLE BARRICADE | PCSG01159 | `80031CDE` UTF-8 r6 写回<br>`80038874` UTF-8 r6 写回 | 未实机 |
| ワールドエンド・シンドローム | PCSG01114 | `80029E5C` UTF-8 r4 写回 | 未实机 |
| 添いカノ ～ぎゅっと抱きしめて～ | PCSG01254 | `8007D250` Shift-JIS r0 写回 | 未实机 |
| アイキス | PCSG01325 | `80322DDA` UTF-8 r5 写回<br>`801B8F9A` UTF-8 r5 写回 | 未实机 |
| スキとスキとでサンカク恋愛 | PCSG01250 | `80013ED6` Shift-JIS r4 写回<br>`80013EE6` Shift-JIS r4 写回 | 未实机 |
| 戦場の円舞曲 | PCSG00428 | `8006C08C` Shift-JIS r5 写回<br>`8002B1DE` Shift-JIS r7 写回 | 未实机 |
| ピオフィオーレの晩鐘 | PCSG01139 | `80034656` UTF-8 r0 写回 | 未实机 |
| 千の刃濤、桃花染の皇姫 | PCSG01127 | `802D44D4` UTF-8 r6 写回（有注音时有乱码） | 未实机 |
| Panic Palette～パニック パレット～ | PCSG01247 | `80010C96` Shift-JIS r0 写回 | 未实机 |
| ノラと皇女と野良猫ハート2 | PCSG01235 | `80027620` UTF-8 r11 只读（自带读法 PCSG01235）（开头少十几句） | 只读 |
| IxSHE Tell | PCSG01297 | `80027EB0` UTF-8 r11 只读（自带读法 PCSG01235）（少很多句） | 只读 |
| NG | PCSG01204 | `80063E54` Shift-JIS r0 写回 | 未实机 |
| Making*Lovers | PCSG01284 | `808E1530` Shift-JIS r6 写回 | 未实机 |
| LOVE CLEAR | PCSG01314 | `8031BFA2` UTF-8 r5 写回 | 未实机 |
| アマツツミ | PCSG01198 | `800785C8` Shift-JIS r2 写回 | 未实机 |
| Cafe Cuillere ～カフェ キュイエール～ | PCSG01197 | `8000DF58` Shift-JIS r0 写回<br>`800104FC` Shift-JIS r1 写回 | 未实机 |
| CharadeManiacs | PCSG01150 | `800A0264` UTF-8 r2 写回 | 未实机 |
| Collar×Malice -Unlimited- | PCSG01162 | `8000D3A4` UTF-8 r0 写回 | 未实机 |
| D.S.-Dal Segno- | PCSG01122 | `80014AEC` Shift-JIS r0 写回 | 未实机 |
| ダンジョンに出会いを求めるのは間違っているだろうか インフィニト・コンバーテ | PCSG01002 | `8232D5C0` UTF-16 r2 写回 | 未实机 |
| ダンジョントラベラーズ２－２ 闇堕ちの乙女とはじまりの書 | PCSG00841 | `800BE808` UTF-8 r3 写回 | 未实机 |
| DYNAMIC CHORD feat.apple-polisher V edition | PCSG00915 | `80033F6C` Shift-JIS r0 写回<br>`8003C61E` Shift-JIS r0 写回（prolog1）<br>`80035924` Shift-JIS r6 写回（prolog2+name2）<br>`8003548C` Shift-JIS r3 写回（prolog2） | 未实机 |
| フローラル・フローラブ | PCSG01202 | `80022C9C` Shift-JIS r7 写回 | 未实机 |
| EVE rebirth terror | PCSG01249 | `80030CAA` Shift-JIS r1 写回 | 未实机 |
| フルキス | PCSG01260 | `801B28C8` UTF-8 r5 写回<br>`801B1FC0` UTF-8 r0 写回 | 未实机 |
| アオナツライン | PCSG01283 | `8031E464` UTF-8 r5 写回 | 未实机 |
| 軍靴をはいた猫 | PCSG01289 | `800647D0` Shift-JIS r1 写回 | 未实机 |
| グリザイア ファントムトリガー ０３＆０４ | PCSG01218 | `80052EFE` Shift-JIS r4 写回 | 未实机 |
| かりぐらし恋愛 | PCSG01253 | `800444CC` Shift-JIS r0 写回<br>`800443B8` Shift-JIS r0 写回 | 未实机 |
| カタハネ -An' call Belle- | PCSG01153 | `8005D784` Shift-JIS r1 写回 | 未实机 |
| 金色ラブリッチェ | PCSG01318 | `800154CC` Shift-JIS r0 写回<br>`800158B8` Shift-JIS r4 写回 | 未实机 |
| 幕末Rock 超魂 | PCSG00425 | `8000BF18` Shift-JIS r4 写回 | 未实机 |
| your diary + | PCSG01267 | `800482CE` Shift-JIS r0 写回 | 未实机 |
| 絶対絶望少女　ダンガンロンパ Another Episode | PCSG00433 | `80086CB8` UTF-16 r1 写回 | 未实机 |
| 夢現Re:Master | PCSG01266 | `8000CD76` UTF-8 r2 写回 | 未实机 |
| 結城友奈は勇者である　樹海の記憶 | PCSG00502 | `800E954E` UTF-16 r0 写回 | 未实机 |
| 終わりのセラフ　運命の始まり | PCSG00728 | `8028394A` UTF-8 r4 写回 | 未实机 |
| Dance with Devils My Carol | PCSG01152 | `82303AB0` UTF-16 r0 写回（会超前读取） | 未实机 |
| ひめひび　-Princess Days- | PCSG01092 | `80C5A6EA` Shift-JIS r4 写回<br>`80020EA0` Shift-JIS r1 写回 | 未实机 |
| ひめひび 続！二学期-New Princess Days!!- | PCSG01144 | `815F96EA` Shift-JIS r4 写回<br>`8000D3C2` Shift-JIS r8 写回 | 未实机 |
| カエル畑 ＤＥ つかまえて・夏　千木良参戦！ | PCSG00534 | `80014488` Shift-JIS r6 写回<br>`80011E7A` Shift-JIS r0 写回 | 未实机 |
| カレイドイヴ | PCSG00520 | `80018748` Shift-JIS r0 写回 | 未实机 |
| 神々の悪戯 InFinite | PCSG00595 | `8009730E` Shift-JIS r0+0x20 只读（自带读法 PCSG00595） | 只读 |
| 神さまと恋ゴコロ | PCSG00449 | `8000E47A` Shift-JIS r0 写回<br>`80015842` Shift-JIS r1 写回 | 未实机 |
| キミの瞳にヒットミー | PCSG01087 | `8006080E` Shift-JIS r0 写回 | 未实机 |
| 古書店街の橋姫 々 | PCSG01213 | `8000C74A` Shift-JIS r0 写回 | 未实机 |
| ナデレボ！ | PCSG01178 | `80043D1A` Shift-JIS r0 写回 | 未实机 |
| 猛獣たちとお姫様 ～in blossom～ | PCSG01096 | `8001DD9E` UTF-8 r0 写回 | 未实机 |
| クロガネ回姫譚 －閃夜一夜－ | PCSG00417 | `8003979C` Shift-JIS r0 写回 | 未实机 |
| スクール・ウォーズ～全巻パック　本編＆卒業戦線～ //PCSG00574 | PCSG00574<br>PCSG00618<br>PCSG00574 | `80017628` UTF-8 r1 写回 | 未实机 |
| 猛獣使いと王子様 ～Flower ＆ Snow～ | PCSG00604 | `80071E3C` UTF-8 r0 写回<br>`80080BAA` UTF-8 r7 写回 | 未实机 |
| 新装版お菓子な島のピーターパン～Sweet Never Land～ | PCSG00526 | `80027140` UTF-8 r1 写回 | 未实机 |
| タユタマ２ -you're the only one- | PCSG01203 | `8004C0CA` Shift-JIS r0 写回 | 未实机 |
| 戦極姫７～戦雲つらぬく紅蓮の遺志～ | PCSG01034 | `8276B2CE` UTF-16 r9 写回 | 未实机 |
| 新装版クリムゾン・エンパイア | PCSG00481 | `800125AE` UTF-8 r1 写回 | 未实机 |
| うたの☆プリンスさまっ♪Repeat LOVE | PCSG00914 | `8005A534` Shift-JIS r1+0x20 只读（自带读法 PCSG00914） | 只读 |
| うたの☆プリンスさまっ♪Amazing Aria & Sweet Serenade LOVE | PCSG01081 | `80052B34` Shift-JIS r0+0x24 只读（自带读法 PCSG00595） | 只读 |
| スカーレッドライダーゼクス | PCSG00745 | `8000C2D4` UTF-8 r12+8 写回 | 未实机 |
| 東京喰種トーキョーグール JAIL | PCSG00615 | `800714BC` UTF-16 r4 写回（时断时续） | 未实机 |
| PSYCHO-PASS MANDATORY HAPPINESS | PCSB00985 | `8004D360` UTF-16 r0 只读（自带读法 PCSB00985） | 只读 |
| 逢魔が刻～かくりよの縁～ | PCSG00769 | `8003CA08` Shift-JIS r3 只读（自带读法 PCSG00769） | 只读 |
| Goes! | PCSG00367 | `8004D4A0` UTF-16 r14 写回（1.01）<br>`8004D2D4` UTF-16 r14 写回（1.00） | 未实机 |
| RE:VICE[D] | PCSG00382 | `8002D4CA` Shift-JIS r0 写回 | 未实机 |
| SA7 -Silent Ability Seven- | PCSG00640 | `800291B2` UTF-16 r2 写回<br>`80045C48` UTF-16 r1 写回 | 未实机 |
| 赤い砂堕ちる月 | PCSG00780 | `8006DF02` Shift-JIS r1 写回 | 未实机 |

## PCSX2（PS2）

379 部作品、398 条钩子；其中 121 部作品的 126 条钩子可写回。

| 作品 | 光盘号 | 钩子：客户机地址 · 编码 · 参数 · 写回 | 状态 |
|---|---|---|---|
| 召しませ浪漫茶房 | SLPM-65737 | `19FD30` Shift-JIS reg 0 只读（自带读法 SLPM65737add）（EvMsgWin_AddStr a0=JIS串）<br>`1A0010` Shift-JIS reg 0 只读（自带读法 SLPM65737add）（EvMsgWin_SetNameStr a0=名）<br>`1A1590` Shift-JIS reg 0 只读（自带读法 SLPM65737add）（EvSelector_AddItem a0=项文本） | 只读 |
| うるるんクエスト恋遊記 | SLPM-66028 | `129B40` Shift-JIS reg 0 只读（自带读法 SLPM65737add） | 只读 |
| 幕末恋華・花柳剣士伝 | SLPS-25818 | `1A3FC0` UTF-16 reg 0 只读（逐字） | 只读 |
| 緋色の欠片 ～あの空の下で～ | SLPM-66687 | `1056D0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 緋色の欠片 ～玉依姫奇譚～ | SLPM-66453<br>SLPM-66454 | `16C960` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 緋色の欠片 愛蔵版 ～玉依姫奇譚～ | SLPM-55216 | `12BBC0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 翡翠の雫 ～緋色の欠片2～ | SLPM-66824<br>SLPM-66825 | `1AAB60` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 真翡翠の雫 ～緋色の欠片2～ | SLPM-55217 | `172990` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| ウィル・オ・ウィスプ | SLPM-66841<br>SLPM-66842 | `1056E8` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| THE 鑑識官 | SLPM-62586 | `118958` UTF-16 PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| Darling Special Backlash ～恋のエキゾースト・ヒート～ | SLPM-65653 | `1890C0` UTF-16 reg 0 只读（逐字） | 只读 |
| ガイザード・レボリューション ～ 僕らは想いを身に纏う ～ | SLPM-65886 | `11AC90` UTF-16 reg 0 只读（自带读法 SLPM65886） | 只读 |
| 少年陰陽師 翼よいま、天へ還れ |  | `1A4A40` UTF-16 reg 0 只读（逐字） | 只读 |
| フタコイ オルタナティブ 恋と少女とマシンガン | SLPS-25516 | `1902D0` UTF-16 reg 0 只读（逐字） | 只读 |
| 俺の下でAGAKE | SLPS-25796 | `119D68` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| D・N・ANGEL TV Animation Series ～紅の翼～ | SLPM-65368 | `139F6C` UTF-16 reg 0 只读（逐字）<br>`13A194` UTF-16 reg 0 只读（逐字） | 只读 |
| リトルアンカー |  | `1C2C60` UTF-16 reg 0 只读（自带读法 SLPS25868<5） | 只读 |
| デビルサマナー 葛葉ライドウ対超力兵団 | SLPM-66246 | `17E928` UTF-16 PCSX2_REG_OFFSET(a1) 只读（逐字） | 只读 |
| デビルサマナー 葛葉ライドウ 対 アバドン王 Plus | SLPM-66679 | `193720` UTF-16 PCSX2_REG_OFFSET(a1) 只读（逐字） | 只读 |
| テニスの王子様 ドキドキサバイバル 山麓のMystic | SLPM-66608 | `15E1B0` UTF-16 PCSX2_REG_OFFSET(a3) 只读（逐字） | 只读 |
| テニスの王子様 ～学園祭の王子様～ | SLPM-66219 | `1558E0` UTF-16 PCSX2_REG_OFFSET(a3) 只读（逐字） | 只读 |
| かしまし ～ガールミーツガール～「初めての夏物語。」 | SLPS-25621 | `1C1E60` UTF-16 reg 0 只读（自带读法 SLPS25621fff0） | 只读 |
| EVE ~new generation~ | SLPM-66338 | `10C7F0` UTF-16 reg 0 只读（自带读法 SLPM66338print） | 只读 |
| 少女義経伝 | SLPM-65363 | `19AE64` UTF-16 PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| 少女義経伝・弐 ～刻を超える契り～ | SLPM-65988 | `1AA180` UTF-16 PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| DEAR My SUN！！ ～ムスコ★育成★狂騒曲～ | SLPS-25804<br>SLPS-25810 | `1DAD5C` Shift-JIS PCSX2_REG_OFFSET(a0) 写回<br>`115FA0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| SNOW | SLPS-25332 | `2D7870` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 灼眼のシャナ |  | `1C1DE0` UTF-16 reg 0 只读（自带读法 SLPS25868<3） | 只读 |
| Under the Moon ～クレセント～ | SLPM-55175 | `133E98` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（逐字） | 只读 |
| ダブルリアクション！ プラス | SLPM-65703 | `1814B0` Shift-JIS reg 0 只读（自带读法 SLPM65703init） | 只读 |
| ななついろ★ドロップス Pure！！ |  | `1A8990` UTF-16 reg 0 只读（自带读法 SLPS25868<2） | 只读 |
| デザート・キングダム | SLPM-55259 | `106220` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| キミキス [eb!コレ+] | SLPS-25850 | `17F1E0` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPS25850a1c） | 只读 |
| キミキス | SLPS-25643 | `108B10` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（自带读法 SLPS25850a0c） | 只读 |
| 花宵ロマネスク 愛と哀しみ−それは君のためのアリア |  | `13B3E0` UTF-16 reg 0 只读（自带读法 SLPS25868<1） | 只读 |
| フラグメンツ・ブルー | SLPM-66203 | `1B2C50` UTF-16 reg 0 只读（自带读法 SLPM66203） | 只读 |
| Erde ～ネズの樹の下で～ | SLPS-25188 | `1062F8` UTF-16 reg 0 只读（自带读法 SLPS25188） | 只读 |
| そしてこの宇宙にきらめく君の詩 | SLPM-66351 | `12B1D0` Shift-JIS reg 0 只读（自带读法 SLPM66351<0x1d8fd40>） | 只读 |
| そしてこの宇宙にきらめく君の詩 XXX | SLPM-66659 | `1B6B70` Shift-JIS reg 0 只读（自带读法 SLPM66351<0x1e7d400>） | 只读 |
| 暴れん坊プリンセス | SLPM-65054 | `2D6490` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| ギャラクシーエンジェルⅡ 無限回廊の鍵 | SLPM-66779<br>SLPM-66780 | `284D08` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 漢のためのバイブル THE 友情アドベンチャー ～炎多留・魂～ | SLPM-65393 | `12FC50` Shift-JIS PCSX2_REG_OFFSET(v0) 写回<br>`12FE80` Shift-JIS PCSX2_REG_OFFSET(v0) 写回 | 未实机 |
| 学園ヘヴン おかわりっ！ | SLPM-62597 | `138950` Shift-JIS reg 0 只读（自带读法 SLPM62597） | 只读 |
| プリンセス・プリンセス 姫たちのアブナい放課後 | SLPS-25693 | `14F0C8` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPS25693） | 只读 |
| モノクローム・ファクター cross road | SLPM-55103 | `1B9120` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 桜蘭高校ホスト部 | SLPM-66737 | `1056F8` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| Love Songs アイドルがクラスメ～ト | SLPM-65016<br>SLPM-65017 | `14A4E8` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| S.Y.K ～新説西遊記～ | SLPM-55206 | `1D8F90` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| 咎狗の血 True Blood | SLPM-66855<br>SLPM-66856 | `1424F8` Shift-JIS PCSX2_REG_OFFSET(v0) 写回（@mills） | 未实机 |
| 風色サーフ | SLPM-55166 | `10A328` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| 悠久ノ桜 | SLPM-66845 | `13DDC0` Shift-JIS PCSX2_REG_OFFSET(s2) 写回<br>`12A630` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| WHITE CLARITY ～And The tears became you.～ | SLPM-66214 | `16AC58` Shift-JIS PCSX2_REG_OFFSET(v0) 写回 | 未实机 |
| 学園ヘヴン BOY'S LOVE SCRAMBLE！ | SLPS-25282 | `1D39B4` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 不確定世界の探偵紳士 ～悪行双麻の事件ファイル～ | SLPM-55121 | `114128` Shift-JIS PCSX2_REG_OFFSET(s2) 只读（逐字） | 只读 |
| 第2次スーパーロボット大戦α | SLPS-25228 | `1C3A2C` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| スーパーロボット大戦Ｚ | SLPS-25887 | `1A0D88` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| スーパーロボット大戦Z スペシャルディスク | SLPS-25920 | `1A5238` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| はかれなはーと ～君がために輝きを～ | SLPM-66882 | `1053D8` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 花帰葬 | SLPM-66471 | `15DAC0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| Cherry blossom ～チェリーブロッサム～ | SLPS-25444 | `128B78` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 薔薇ノ木ニ薔薇ノ花咲ク -Das Versprechen- | SLPM-66390 | `1231C8` Shift-JIS PCSX2_REG_OFFSET(t7) 写回 | 未实机 |
| ピヨたん ～お屋敷潜入大作戦～ | SLPM-55032 | `12396C` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| Fragrance Tale ～フレグランス テイル～ | SLPS-25494 | `128B7C` Shift-JIS PCSX2_REG_OFFSET(a1) 写回（也是128b78，但是退让一下）<br>`4A47A0` Shift-JIS reg 0 只读（轮询固定地址） | 未实机 |
| そして僕らは、・・・and he said | SLPM-65971 | `134A6C` Shift-JIS reg 0 只读（自带读法 SLPM65971） | 只读 |
| Apocripha/0 | SLPM-65710 | `1222C8` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（自带读法 SLPM65710） | 只读 |
| Angel's Feather |  | `31B880` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Angel's Feather −黒の残影− | SLPM-65943 | `12D940` Shift-JIS PCSX2_REG_OFFSET(t7) 写回 | 未实机 |
| 銀のエクリプス | SLPM-66980 | `112858` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| カフェ・リンドバーグ -summer season- | SLPM-65910 | `211E08` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 裏切りは僕の名前を知っている ～黄昏に堕ちた祈り～ | SLPM-55274 | `B424B6` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| きみスタ ～きみとスタディ～ | SLPM-66376 | `1A37A4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| オレンジハニー 僕はキミに恋してる | SLPS-25766 | `6FC7FA` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 紫の焔 | SLPM-55053 | `D68412` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ヘルミーナとクルス | SLPM-62122 | `12E374` Shift-JIS PCSX2_REG_OFFSET(s1) 写回 | 未实机 |
| 君が望む永遠 ～Rumbling hearts～ | SLPM-65154 | `230D00` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| エンジェリック・コンサート | SLPM-65239 | `A2B038` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Canvas～セピア色のモチーフ～ | SLPS-25223 | `1940C8` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| Never7 ～the end of infinity～ | SLPS-25256 | `1A0DD0` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| カナリア～この想いを歌に乗せて～ | SLPS-25219 | `1C6BE4` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（自带读法 SLPS25219） | 只读 |
| 探偵学園Q ～奇翁館の殺意～ | SLPM-65450 | `158040` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| トライアングルアゲイン2 | SLPM-65273 | `16598C` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| EVE burst error PLUS | SLPM-65320 | `49B590` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| あいかぎ ～ぬくもりとひだまりの中で～ | SLPS-25274 | `4F263C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| My Merry May | SLPS-25192<br>SLPS-25193 | `1293C0` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| My Merry Maybe | SLPS-25238 | `1598B0` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| My Merry May with be | SLPM-66045 | `1DB7DC` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| とらかぷっ！だーっしゅ！！でらっくすぱっく | SLPM-65301 | `A5E964` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| カフェ・リトルウィッシュ ～魔法のレシピ～ | SLPM-65295 | `11A9B8` Shift-JIS PCSX2_REG_OFFSET(v0) 写回 | 未实机 |
| ゆめりあ | SLPS-25235 | `227374` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 最終兵器彼女 | SLPM-65275 | `AF4351` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| D→A:BLACK | SLPS-25292 | `177298` Shift-JIS PCSX2_REG_OFFSET(v0) 只读（逐字） | 只读 |
| ビストロ・きゅーぴっと2 特別版 | SLPM-65255 | `14A3FC` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| ファンタスティックフォーチュン2 ☆☆☆ | SLPS-25396 | `36DA10` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ビストロ・きゅーぴっと2 特別版 | SLPM-65347 | `F61D20` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| トゥルーラブストーリー サマーデイズ アンド イエット... | SLPS-25245 | `168B1C` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| SAKURA～雪月華～ | SLPM-65306 | `25B5C0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| キノの旅 -the Beautiful World- | SLPS-25248 | `12920C` Shift-JIS PCSX2_REG_OFFSET(s1) 只读（逐字） | 只读 |
| グリーングリーン ～鐘の音ロマンティック～ | SLPM-65281<br>SLPM-65282 | `94B318` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| カンブリアンQTS ～化石になっても～ | SLPM-65448 | `159E10` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| アラビアンズ・ロスト ～The engagement on desert～ | SLPM-66847 | `3A2F70` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| INTERLUDE | SLPS-25283 | `572040` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| てんたま -1st Sunny Side- | SLPS-25298 | `1DFD630` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| てんたま2wins | SLPM-65520 | `4A3A60` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Remember11 ～the age of infinity～ | SLPM-65550 | `AFCF80` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 宇宙のステルヴィア | SLPS-25294 | `4CDE54` Shift-JIS PCSX2_REG_OFFSET(s1) 写回 | 未实机 |
| ステディ×スタディ | SLPM-65557 | `194EA40` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ロスト・アヤ・ソフィア | SLPM-65592 | `1992960` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ふぁいなる・アプローチ | SLPM-65676 | `21298C` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| W ～ウィッシュ～ | SLPM-65671 | `1107C0` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| D→A:WHITE | SLPS-25438 | `1769BC` Shift-JIS PCSX2_REG_OFFSET(v0) 只读（逐字） | 只读 |
| Princess Holiday～転がるりんご亭千夜一夜～ | SLPM-65585 | `13C208` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPM65585） | 只读 |
| おしえて！ ぽぽたん | SLPM-65535 | `B116A4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| メンアットワーク！3 愛と青春のハンター学園 | SLPM-65764 | `16FD1C` Shift-JIS PCSX2_REG_OFFSET(s0) 只读（逐字） | 只读 |
| DESIRE | SLPS-25392 | `1072D0` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| セイント・ビースト ～螺旋の章～ | SLPS-25807 | `1056DC` Shift-JIS PCSX2_REG_OFFSET(s0) 写回 | 未实机 |
| てのひらをたいように ～永久の絆～ | SLPM-65559 | `211590` Shift-JIS reg 0 只读（自带读法 SLPM65559） | 只读 |
| パティシエなにゃんこ ～初恋はいちご味～ | SLPM-65639 | `147A70` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 水月 ～迷心～ | SLPM-65751 | `1E6A20` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 夏少女 Promised Summer | SLPM-65634 | `BBBA70` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 十六夜れんか ～かみふるさと～ | SLPM-65545 | `112F2C` Shift-JIS PCSX2_REG_OFFSET(v1) 只读（逐字） | 只读 |
| オレンジポケット -リュート- | SLPM-65524 | `12AF28` Shift-JIS PCSX2_REG_OFFSET(v0) 只读（逐字） | 只读 |
| 3LDK ～幸せになろうよ～ | SLPM-65607 | `15562C` Shift-JIS reg 0 只读（自带读法 SLPM65607） | 只读 |
| 帝国千戦記 | SLPS-25433 | `1DB228` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| サクラ大戦 ～熱き血潮に～ | SLPM-67003 | `1F1420` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| サクラ大戦Ⅴ ～さらば愛しき人よ～ | SLPM-67009 | `1F6E550` Shift-JIS reg 0 只读（轮询固定地址）<br>`645CC0` Shift-JIS reg 0 只读（轮询固定地址）<br>`1F6E790` Shift-JIS reg 0 只读（轮询固定地址）（不知道为什么地址变成这个了，可能不是很稳定） | 只读 |
| 月は東に日は西に -Operation Sanctuary- | SLPM-65717 | `131890` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| うたう♪タンブリング・ダイス ～私たち3人、あ・げ・る～ | SLPM-65641 | `122A60` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| CROSS+CHANNEL ～To all people～ | SLPM-65546 | `198500` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| THE 恋愛ホラーアドベンチャー～漂流少女～ | SLPM-62343 | `1A1640` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| THE 外科医 |  | `22BF40` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| THE 娘育成シミュレーション | SLPM-62375 | `132234` Shift-JIS reg 0 只读（自带读法 SLPM62375） | 只读 |
| THE 恋愛アドベンチャー ～BITTERSWEET FOOLS～ | SLPM-62207 | `16C798` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| THE 呪いのゲーム | SLPS-25581 | `128D58` Shift-JIS PCSX2_REG_OFFSET(s1) 只读（逐字）（@mills） | 只读 |
| ドラゴンクエストⅤ 天空の花嫁 | SLPM-65555 | `745A7C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| プリンセスナイトメア | SLPM-66973 | `3E1960` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Routes PE | SLPS-25727 | `175D48` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（逐字） | 只读 |
| Drastic Killer | SLPS-25870<br>SLPS-25871 | `1AC6040` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| カラフルBOX ～to LOVE～ | SLPM-65589 | `D1A970` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| PIZZICATO POLKA ～縁鎖現夜～ | SLPM-65611 | `1DA6C0` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| なついろ ～星屑のメモリー～ | SLPM-65785 | `16D22C` Shift-JIS PCSX2_REG_OFFSET(s0) 只读（逐字） | 只读 |
| こころの扉 初回限定版 [コレクターズエディション] | SLPS-25348 | `12A508` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| センチメンタルプレリュード | SLPS-25395 | `1653680` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 蒼のままで・・・・・・ | SLPM-65736 | `2DB2B0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 片神名 ～喪われた因果律～ | SLPM-65762 | `1CF65C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 双恋—フタコイ— | SLPS-25409 | `18A4F8` Shift-JIS reg 0 只读（逐字） | 只读 |
| ラブルートゼロ KissKiss☆ラビリンス | SLPM-55149 | `2E8368` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ふしぎ遊戯 朱雀異聞 | SLPM-66998<br>SLPM-66999 | `F7294C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ふしぎ遊戯 玄武開伝 外伝 鏡の巫女 | SLPM-66023<br>SLPM-66024 | `17975E5` Shift-JIS reg 0 只读（轮询固定地址）（&&） | 只读 |
| きまぐれストロベリーカフェ |  | `2151F0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Yo-Jin-Bo ～運命のフロイデ～ | SLPM-66543 | `20EE28` Shift-JIS PCSX2_REG_OFFSET(t4) 写回 | 未实机 |
| 永遠のアセリア −この大地の果てで− | SLPS-25468 | `141A80` Shift-JIS PCSX2_REG_OFFSET(t7) 写回 | 未实机 |
| IZUMO コンプリート | SLPM-65832 | `12DD1C` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| 新世紀エヴァンゲリオン 綾波育成計画 with アスカ補完計画 | SLPM-65334 | `F2AA20` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 新世紀エヴァンゲリオン 鋼鉄のガールフレンド2nd | SLPM-65867 | `126BC4` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 何処へ行くの、あの日 ～光る明日へ…～ | SLPM-65866 | `219A2C` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 月は切り裂く ～探偵 相楽恭一郎～ | SLPM-65895 | `19722F5` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| すい～とし～ずん | SLPS-25483 | `20B810` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ナチュラル2 -DUO- 桜色の季節 DXパック | SLPM-65771 | `132150` Shift-JIS PCSX2_REG_OFFSET(s3) 写回 | 未实机 |
| マビノ×スタイル | SLPM-65941 | `4DC238` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Dear My Friend ～Love like powdery snow～ | SLPM-65918 | `16EA9C` Shift-JIS PCSX2_REG_OFFSET(s0) 写回 | 未实机 |
| 初恋-first kiss- 初回限定版 | SLPM-66026 | `2133F8` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| for Symphony ～with all one's heart～ | SLPS-25506 | `2AFEF0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ホームメイド ～終の館～ | SLPM-65962 | `16CBB4` Shift-JIS PCSX2_REG_OFFSET(s0) 写回 | 未实机 |
| まじかる☆ている ～ちっちゃな魔法使い～ | SLPM-65964 | `17F3A8` Shift-JIS reg 0 只读（轮询固定地址）<br>`110DA0` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| Like Life an hour | SLPM-65887 | `1AE51C` Shift-JIS PCSX2_REG_OFFSET(t0) 写回 | 未实机 |
| らぶドル ～Lovely Idol～ | SLPM-65968 | `190888` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| スクールランブル ねる娘は育つ。 | SLPS-25540 | `18C0A0` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 巫女舞 ～永遠の想い～ | SLPM-66052 | `165E38` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| 雪語り リニューアル版 | SLPS-25482 | `4152C0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ラムネ ～ガラスびんに映る海～ 初回限定版 | SLPM-66083 | `256070` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 双恋島 恋と水着のサバイバル！ | SLPS-25543 | `15C5E8` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| 極上生徒会 | SLPM-66086 | `1DB1A60` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| しろがねの鳥籠 | SLPM-66150 | `424710` UTF-8 reg 0 只读（轮询固定地址） | 只读 |
| 星界の戦旗 |  | `60300C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ふしぎの海のナディア |  | `330D08` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ルーンプリンセス 初回限定版 | SLPM-66157 | `11AA2C` Shift-JIS PCSX2_REG_OFFSET(t5) 只读（逐字） | 只读 |
| 式神の城 七夜月幻想曲 | SLPM-66069 | `1722E8` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| ふぁいなりすと | SLPM-66254 | `167428` Shift-JIS PCSX2_REG_OFFSET(s2) 只读（逐字） | 只读 |
| メタルウルフREV | SLPM-65552 | `125830` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| ジュエルスオーシャン Star of Sierra Leone | SLPM-66245 | `115CB8` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| 闇夜にささやく ～探偵 相楽恭一郎～ | SLPM-66296 | `186AB6C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 魔法先生ネギま！ 課外授業 乙女のドキドキ・ビーチサイド | SLPM-66329 | `2A1CF8` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| e'tude prologue ～揺れ動く心のかたち～ | SLPS-25617 | `2EF2C0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 高円寺女子サッカー 1st stage限定版 | SLPM-66331 | `53FA10` UTF-8 reg 0 只读（轮询固定地址） | 只读 |
| つよきす ～Mighty Heart～ | SLPM-66408 | `99A124` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ローゼンメイデン ドゥエルヴァルツァ | SLPM-66357 | `2178C4` Shift-JIS PCSX2_REG_OFFSET(t0) 写回 | 未实机 |
| F～ファナティック～ | SLPM-65296<br>SLPM-65297 | `102748` Shift-JIS PCSX2_REG_OFFSET(t2) 只读（逐字）（@mills） | 只读 |
| 想いのかけら ～Close to ～ | SLPS-25257 | `C28066` Shift-JIS reg 0 只读（轮询固定地址）（@mills） | 只读 |
| 舞-HiME 運命の系統樹 | SLPS-25508 | `4AEE40` Shift-JIS reg 0 只读（轮询固定地址）（@mills） | 只读 |
| 桜華 ～心輝かせる桜～ | SLPM-66406 | `16AABC` Shift-JIS PCSX2_REG_OFFSET(s1) 写回 | 未实机 |
| ギャラクシーエンジェルⅡ ～絶対領域の扉～ | SLPM-66243 | `1529DC3` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 魂響 ～御霊送りの詩～ | SLPM-66433 | `1D344D0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| あそびにいくヨ！ ～ちきゅうぴんちのこんやくせんげん～ | SLPM-66457 | `1A80F42` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| スクールランブル二学期 恐怖の(?)夏合宿！ 洋館に幽霊現る！？ お宝を巡って真っ向勝負!!!の巻 | SLPS-25669 | `19C8D4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| あやかしびと -幻妖異聞録- | SLPM-66491 | `23F138` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Strawberry Panic！ | SLPS-25612 | `1E53908` UTF-16 reg 0 只读（轮询固定地址） | 只读 |
| パルフェ Chocolat Second Style | SLPM-66398 | `1E0C7FB` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| レッスルエンジェルス SURVIVOR | SLPM-66239 | `7EA530` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| _summer## | SLPM-66460 | `15EDDC` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| 鳥篭の向こうがわ | SLPS-25668 | `12B96C` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 龍刻 Ryu-Koku | SLPM-66534 | `1E15280` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 夢見師 | SLPM-66618 | `1AD96C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 乙女の事情 | SLPM-66507 | `1B090C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 神様家族 応援願望 | SLPM-66499 | `1293AC` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| Gift -prism- | SLPM-66530 | `4B5A50` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 女子高生 GAME'S-HIGH！ | SLPM-66495 | `12A5445` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 世界ノ全テ ～two of us～ | SLPM-66544 | `1C0F98` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| ホワイトブレス～絆～ | SLPM-66607 | `1EC6018` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 保健室へようこそ | SLPM-66440 | `1A0510` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| I”s Pure | SLPM-66570 | `DADAF8` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| REC☆ドキドキ声優パラダイス☆ | SLPM-66565 | `16BA7B2` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| すくぅ～る らぶっ！～恋と希望のメトロノーム～ | SLPM-66641 | `14FE48` Shift-JIS reg 0 只读（自带读法 SLPM66641） | 只读 |
| 「ラブ★コン ～パンチDEコント～」[通常版] | SLPM-66470 | `18B810` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| 蒼い空のネオスフィア ～ナノカ・フランカ発明工房記2～ | SLPS-25749 | `1AEEB4B` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 智代アフター ～It's a Wonderful Life～ CS Edition | SLPM-66611 | `58E7C5` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| はぴねす！でらっくす | SLPS-25719 | `1A13B4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ひぐらしのなく頃に祭 | SLPM-66620 | `1E0697C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| きると ～貴方と紡ぐ夢と恋のドレス～ | SLPM-66734 | `113470` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| シムーン 異薔薇戦争 封印のリ・マージョン | SLPS-25689 | `1D3D178` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| お嬢様組曲 -Sweet Concert- | SLPM-66726 | `116E34` Shift-JIS PCSX2_REG_OFFSET(t5) 写回 | 未实机 |
| まじしゃんず・あかでみい | SLPS-25775 | `2DB307` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 許嫁 | SLPM-66732 | `1B22E4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 魔女っ娘ア・ラ・モードⅡ ～魔法と剣のストラグル～ | SLPM-66755 | `549F50` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Que ～エンシェントリーフの妖精～ | SLPM-66757 | `8A2488` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| IZUMO零 ～横濱あやかし絵巻～ | SLPM-66764 | `657790` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 夜刀姫斬鬼行 -剣の巻- | SLPM-66598 | `10BC0C` Shift-JIS PCSX2_REG_OFFSET(t0) 只读（逐字） | 只读 |
| キャッスルファンタジア アリハト戦記 | SLPM-66605 | `127184` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| 月面兎兵器ミーナ -ふたつのPROJECT M- | SLPM-66754 | `394E3C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| プリンセスコンチェルト | SLPM-66285 | `389920` Shift-JIS reg 0 只读（自带读法 SLPM66285） | 只读 |
| 妖鬼姫伝 ～あやかし幻灯話～ | SLPM-66826 | `D103A2` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| StarTRain -your past makes your future- | SLPM-66879 | `18E980` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| カラフルアクアリウム～My Little Mermaid～ | SLPM-66805 | `9D9804` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 熱帯低気圧少女 | SLPM-66861 | `1B4044` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ぷりサガ～プリンセスをさがせ～ | SLPM-66890 | `114128` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| 水夏A.S+ Eternal Name //SLPM-66787 | SLPM-66809<br>SLPM-66787 | `1FFE8C0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| プリンセスメーカー5 | SLPM-66918 | `19B5D4` Shift-JIS PCSX2_REG_OFFSET(v0) 写回 | 未实机 |
| School Days L×H | SLPM-67015 | `1421AC` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| IZUMO2 学園狂想曲 ダブルタクト | SLPM-66908 | `DDC80E` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 君が主で執事が俺で～お仕え日記～ | SLPM-66933 | `1EF66E0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Φなる・あぷろーち 2 ～1st priority～ | SLPM-66942 | `1B64F4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 12RIVEN - the Ψcliminal of integral - | SLPM-66901 | `1D3DDB0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 吸血奇譚 ムーンタイズ | SLPM-66919 | `2B1780` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| true tears～トゥルーティアーズ～ | SLPM-66935 | `564568` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| プリズム・アーク -AWAKE- | SLPM-66846 | `173F94` Shift-JIS PCSX2_REG_OFFSET(s1) 写回 | 未实机 |
| 終末少女幻想アリスマチック Apocalypse | SLPM-66997 | `1BCA7D0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ほしがりエンプーサ | SLPM-66969 | `3649D0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ほしフル～星の降る街～ |  | `6F0B28` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| H2Oプラス | SLPM-66921 | `D88890` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Lの季節2 ～Invisible Memories～ | SLPM-55009 | `1D43970` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| アオイシロ | SLPM-66958 | `B2F560` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| よつのは ～a journey of sincerity～ | SLPM-55016 | `114218` Shift-JIS PCSX2_REG_OFFSET(s2) 写回 | 未实机 |
| 白銀のソレイユ Contract to the future 未来への契約 | SLPM-55026 | `1FFD934` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Sugar+Spice！ ～あの子のステキな何もかも～ | SLPM-55047 | `64508E` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| シークレットゲーム -KILLER QUEEN- | SLPM-55028 | `1BC90C0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| レッスルエンジェルス サバイバー2 | SLPM-55058 | `EAC080` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 夢見白書 ～Second Dream～ | SLPM-55071 | `1B3EC4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Scarlett ～日常の境界線～ | SLPM-55079 | `4906D9` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 恋する乙女と守護の楯 | SLPM-55098 | `13294C` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 大奥記 | SLPM-66441 | `1BF050` Shift-JIS reg 0 只读（自带读法 SLPM66441） | 只读 |
| Piaキャロットへようこそ！！G.P. ～学園プリンセス～ | SLPM-55102 | `23AF40` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Piaキャロットへようこそ！！3 ～round summer～ | SLPS-25221 | `11F960` Shift-JIS reg 0 只读（自带读法 SLPS025221） | 只读 |
| Clear ～新しい風の吹く丘で～ | SLPM-55136 | `1D0C580` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ヒャッコ よろずや事件簿！ | SLPM-55159 | `17B6D4` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| トリガーハート エグゼリカ エンハンスド | SLPM-55052 | `324694` Shift-JIS PCSX2_REG_OFFSET(s0) 写回 | 未实机 |
| Memories Off Duet ～1st & 2nd Stories～ | SLPS-25226 | `A929BC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off ～それから～ | SLPM-65610 | `B9B400` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off ～それから again～ | SLPM-66352 | `1E03CF0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off AfterRain vol.1 折鶴 | SLPM-65857 | `C49B80` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off AfterRain Vol.2 想演 | SLPM-65903 | `C49D00` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off #5 とぎれたフィルム | SLPM-66146<br>SLPM-66147 | `1F34FE0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off #5 encore | SLPM-66791 | `1D4E270` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Memories Off 6 ～T-Wave～ | SLPM-66988 | `1A1528` Shift-JIS PCSX2_REG_OFFSET(s3) 写回 | 未实机 |
| Memories Off 6 Next Relation | SLPM-55197 | `17F334` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| メモオフみっくす | SLPS-25278 | `1943860` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| メルティブラッド アクトレスアゲイン | SLPM-55184 | `853710` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| つよきす2学期 ～Swift Love～ | SLPM-55154 | `19E41C` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| Sweet Honey Coming [DXパック] | SLPM-55185 | `1DDB4D0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| お掃除戦隊くりーんきーぱー H | SLPM-55220 | `14658A4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 顔のない月 Select story | SLPM-62784 | `B3FCDC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ef - A Fairy Tale of the Two. | SLPM-55240 | `A10588` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| スズノネセブン！～Rebirth Knot～ | SLPM-55243 | `1FF9A70` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 萌え萌え2次大戦（略）☆デラックス | SLPS-25896 | `1ACF30` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| 萌え萌え2次大戦(略)2[chu～♪] | SLPS-25956 | `1A2690` Shift-JIS PCSX2_REG_OFFSET(t4) 写回 | 未实机 |
| ストライクウィッチーズ あなたとできること | SLPM-55174 | `10A948` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（逐字） | 只读 |
| 恋姫†夢想 ～ドキッ☆乙女だらけの三国志演義～ | SLPM-55068 | `66C5C0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 真・恋姫†夢想 ～乙女繚乱☆三国志演義～ | SLPM-55288 | `BC9740` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 神曲奏界ポリフォニカ | SLPM-66743 | `1239C8` Shift-JIS PCSX2_REG_OFFSET(s0) 写回 | 未实机 |
| 神曲奏界ポリフォニカ 0～4話フルパック | SLPM-66977 | `3B56F0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 神曲奏界ポリフォニカ THE BLACK -EPSODE 1 & 2 BOX EDITION- | SLPM-55095 | `309570` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 神曲奏界ポリフォニカ ３&４話完結編 | SLPM-66909 | `38A8B0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 神曲奏界ポリフォニカ アフタースクール | SLPM-55270 | `32A3F0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 戦極姫 ～戦乱に舞う乙女達～ | SLPM-55225 | `13C16C` Shift-JIS reg 0 只读（自带读法 SLPM55225） | 只读 |
| 戦極姫2・炎 ～百華、戦乱辰風の如く～ | SLPM-55278 | `1C5D7C` Shift-JIS PCSX2_REG_OFFSET(v0) 写回 | 未实机 |
| 花と乙女に祝福を ～春風の贈り物～ | SLPM-55263 | `109C5C` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（逐字） | 只读 |
| Monochrome (モノクローム) | SLPM-65682 | `4B7A60` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Missing Blue | SLPS-25039<br>SLPS-25051 | `12A80C` Shift-JIS reg 0 只读（自带读法 SLPS25051）（@mills） | 只读 |
| 四八 （仮） | SLPS-25759 | `17529C` Shift-JIS reg 0 只读（自带读法 SLPS25759）（@mills） | 只读 |
| かまいたちの夜2 ～監獄島のわらべ唄～ | SLPS-25135 | `111C78` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（逐字）（@mills） | 只读 |
| かまいたちの夜x3 三日月島事件の真相 | SLPM-66452 | `112830` Shift-JIS PCSX2_REG_OFFSET(v0) 只读（逐字）（@mills） | 只读 |
| 桃華月憚 ～光風の陵王～ | SLPM-55200 | `29AB3C` Shift-JIS reg 0 写回 | 未实机 |
| 夏色の砂時計 | SLPM-65136<br>SLPM-65125<br>SLPS-25026 | `205554` Shift-JIS PCSX2_REG_OFFSET(v1) 只读（逐字） | 只读 |
| なついろ ～星屑のメモリー～ | SLPM-65786 | `16D230` Shift-JIS PCSX2_REG_OFFSET(s0) 只读（逐字） | 只读 |
| 夏色小町【一日千夏】 | SLPM-65355<br>SLPM-65356 | `2AB318` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| SDガンダム - G GENERATION WARS | SLPS-25941 | `4BF474` Shift-JIS PCSX2_REG_OFFSET(a1) 写回<br>`51B59C` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| 風雨来記 | SLPM-66458 | `1FFACA0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 風雨来記2 | SLPM-66163 | `259400` Shift-JIS PCSX2_REG_OFFSET(a2) 写回 | 未实机 |
| あかね色に染まる坂 ぱられる | SLPM-55006 | `126660` Shift-JIS PCSX2_REG_OFFSET(v1) 写回 | 未实机 |
| 赤川次郎ミステリー月の光　 ～沈める鐘の殺人～ | SLPS-20196 | `118150` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（逐字）（@mills） | 只读 |
| 最終電車 | SLPS-25081 | `1264EC` Shift-JIS reg 0 只读（自带读法 SLPS25081）（@mills） | 只读 |
| 夏夢夜話 | SLPS-25276 | `7689BC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| マイネリーベ 優美なる記憶 | SLPM-65684 | `19BF230` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| マイネリーベⅡ ～誇りと正義と愛～ | SLPM-66247 | `1FFD0DC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 幻想水滸伝V | SLPM-66286<br>SLPM-66170<br>SLPM-74238 | `24CB94` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| セパレイトハーツ (Separate Hearts) | SLPM-66298 | `1F63320` Shift-JIS reg 0 只读（轮询固定地址）（@mills） | 只读 |
| アカイイト | SLPM-65732 | `136800` Shift-JIS PCSX2_REG_OFFSET(t0) 写回 | 未实机 |
| Nana | SLPM-65914 | `15036C` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| CLANNAD - ゲオオンラインストア | SLPM-66302 | `14AC38` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| 苺ましまろ | SLPS-25547 | `1439F4` Shift-JIS PCSX2_REG_OFFSET(s1) 写回 | 未实机 |
| ブラッドプラス ワン ナイト キス | SLPS-25677 | `267B58` Shift-JIS PCSX2_REG_OFFSET(a3) 写回<br>`268260` Shift-JIS PCSX2_REG_OFFSET(a3) 写回 | 未实机 |
| プリンセスラバー！ Eternal Love For My Lady | SLPM-55195 | `92748C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 破滅のマルス | SLPM-65997 | `308460` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| フレンズ ～青春の輝き～ | SLPS-25385 | `456048` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| SAMURAI 7 | SLPM-66399 | `190FDAC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 高円寺女子サッカー | SLPM-66332 | `53FA10` UTF-8 reg 0 只读（轮询固定地址） | 只读 |
| 銀魂 銀さんと一緒！ボクのかぶき町日記 | SLPS-25809 | `8DA13A` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 好きなものは好きだからしょうがない！！ -FIRST LIMIT & TARGET†NIGHTS- Sukisho！ Episode ＃01+＃02 |  | `268CE9` Shift-JIS reg 0 只读（轮询固定地址）（[ディスク 1]） | 只读 |
| 好きなものは好きだからしょうがない！！ -FIRST LIMIT & TARGET†NIGHTS- Sukisho！ Episode ＃01+＃02 | SLPS-20353 | `1010DC` Shift-JIS PCSX2_REG_OFFSET(a2) 写回（[ディスク 2]） | 未实机 |
| 好きなものは好きだからしょうがない！！ -RAIN- Sukisyo！ Episode #03 |  | `2AF161` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ドラスティックキラー | SLPS-25871 | `1AC5D40` Shift-JIS reg 0 只读（轮询固定地址）<br>`1AC6970` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| うたわれるもの 散りゆく者への子守唄 | SLPS-25678<br>SLPS-25679 | `50574C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Only you リベルクルス ドラマCD付き | SLPS-25150 | `461F38` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| D.C.P.S. ～ダ・カーポ～ プラスシチュエーション | SLPM-65400 | `114384` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| D.C.Ⅱ P.S. ～ダ・カーポⅡ～ プラスシチュエーション DXパック | SLPM-66922 | `10DAF8` Shift-JIS PCSX2_REG_OFFSET(a1) 写回 | 未实机 |
| D.C. ～ダ・カーポ～ the Origin | SLPM-66905 | `517688` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| D.C.I.F. ～ダ・カーポ～イノセント・フィナーレ～ | SLPM-55156 | `114068` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| D.C.F.S. ～ダ・カーポ～ フォーシーズンズ DXパック | SLPM-66225 | `112A98` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
| Soul Link EXTENSION | SLPM-66437 | `1E14A3C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| デ・ジ・キャラット ファンタジー エクセレント | SLPM-65396 | `10E2C80` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| I/O | SLPM-66272 | `F0BF80` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| シークレット・オブ・エヴァンゲリオン | SLPM-66569 | `842E48` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| PANDORA ～君の名前を僕は知る～ | SLPM-55269 | `1690C50` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 学園アリス ～きらきら★メモリーキッス～ | SLPM-66293 | `711FC0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| After...～忘れえぬ絆～ | SLPM-65481 | `15DA4C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ゼロの使い魔 夢魔が紡ぐ夜風の幻想曲 //SLPS-25830 | SLPM-66858<br>SLPS-25830 | `1FFD900` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ゼロの使い魔 迷子の終止符と幾千の交響曲 | SLPS-25897 | `1FFD934` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ゼロの使い魔 小悪魔と春風の協奏曲 | SLPS-25709 | `1C0E38` Shift-JIS reg 0 只读（自带读法 SLPS25709） | 只读 |
| スキップ・ビート | SLPM-55170 | `1CF70F0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Myself;Yourself | SLPM-66891<br>SLPM-66892 | `1443E8` Shift-JIS reg 0 只读（自带读法 SLPM66892）（&&）<br>`13F1F8` Shift-JIS reg 0 只读（自带读法 SLPM66892_1）（&&） | 只读 |
| Myself; Yourself それぞれのfinale | SLPM-55163 | `1C785A8` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ARIA The ORIGINATION ～蒼い惑星のエルシエロ～ | SLPM-55014 | `10F8488` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ARIA The NATURAL ～遠い記憶のミラージュ～ | SLPM-66536 | `1137428` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 猛獣使いと王子様 | SLPM-55264 | `16681E0` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 120円の春 | SLPM-65843 | `1CEAF56` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ゲームになったよ！ドクロちゃん～健康診断大作戦～ | SLPM-66186 | `1B9BBEC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 地獄少女 澪縁 | SLPM-55213 | `2A078F` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| エーデルブルーメ | SLPM-66975 | `46631C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| セキレイ ～未来からのおくりもの～ | SLPM-55227 | `4639C5` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Fate/stay night[Realta Nua] | SLPM-66513 | `2C0DD5` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| アルトネリコ 世界の終わりで詩い続ける少女 | SLPS-25604 | `C3FC8C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| アルトネリコ 世界の終わりで詩い続ける少女 [PlayStation2 the Best] | SLPS-73249 | `C3F6CC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| アルトネリコ2 世界に響く少女たちの創造詩 | SLPS-25819 | `AF15BC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| アルトネリコ2 世界に響く少女たちの創造詩 [PlayStation2 the Best] | SLPS-73263 | `AF1B3C` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| CLOCK ZERO ～終焉の一秒～ | SLPM-55281 | `1A07855` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| ToHeart2 | SLPS-25414 | `20AB10` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 仔羊捕獲ケーカク！ スイートボーイズライフ | SLPM-66582 | `911CA2` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| Palais de Reine | SLPM-66817 | `B9DDC4` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 東京魔人學園外法帖血風録 | SLPS-25378<br>SLPS-25379 | `FA73EC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| エリュシオン～永遠のサンクチュアリ～ | SLPS-25220 | `312FDC` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 純情ロマンチカ ～恋のドキドキ大作戦 | SLPS-25902 | `83907A` Shift-JIS reg 0 只读（轮询固定地址） | 只读 |
| 今日からマ王！はじマりの旅 [プレミアムBOX] | SLPS-25662 | `356FB0` UTF-8 reg 0 只读（轮询固定地址） | 只读 |
| 今日からマ王！ 眞マ国の休日 | SLPS-25801 | `3428D0` UTF-8 reg 0 只读（轮询固定地址） | 只读 |
| 遙かなる時空の中で ～八葉抄～ | SLPM-65957 | `1AD28C` Shift-JIS PCSX2_REG_OFFSET(a0) 只读（自带读法 SLPM66127X） | 只读 |
| 遙かなる時空の中で 夢の浮橋 | SLPM-55138 | `1ECF7C` Shift-JIS PCSX2_REG_OFFSET(s4) 写回 | 未实机 |
| 遙かなる時空の中で 舞一夜 | SLPM-66548 | `1C04EC` Shift-JIS PCSX2_REG_OFFSET(a3) 只读（逐字） | 只读 |
| 遙かなる時空の中で3 | SLPM-65834<br>SLPM-65849<br>SLPM-65850 | `24CAE8` Shift-JIS PCSX2_REG_OFFSET(t7) 只读（逐字）<br>`24CA50` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPM66127X） | 只读 |
| 遙かなる時空の中で3 運命の迷宮 | SLPM-66344<br>SLPM-66347<br>SLPM-66348 | `1FD73C` Shift-JIS PCSX2_REG_OFFSET(t7) 只读（逐字）（开场）<br>`1FD6A0` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPM66127X） | 只读 |
| 遙かなる時空の中で3 十六夜記 Harukanaru Toki no Naka de 3 - Izayoiki | SLPM-66099<br>SLPM-66100<br>SLPM-66127 | `25882C` Shift-JIS PCSX2_REG_OFFSET(t7) 只读（逐字）<br>`258790` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPM66127X） | 只读 |
| 遙かなる時空の中で4 | SLPM-66952 | `1B043C` Shift-JIS PCSX2_REG_OFFSET(s1) 只读（逐字）<br>`1B0360` Shift-JIS PCSX2_REG_OFFSET(a1) 只读（自带读法 SLPM66127X） | 只读 |
| 空色の風琴 ～Remix～ | SLPM-65848 | `1A9238` Shift-JIS reg 0 只读（轮询固定地址）<br>`10C324` Shift-JIS PCSX2_REG_OFFSET(a0) 写回 | 未实机 |
