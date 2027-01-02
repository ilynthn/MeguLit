// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用法：node tools/build-word-decks.cjs <来源文件夹> <输出文件夹> [发音文件夹]
   用公开许可的词表和词典做英语词汇卡组，每副中文、日语释义各一版。来源文件和它们的 SHA-256 在 word-deck-sources.json，对不上就停。
   先不带发音跑一次得到 words.json，用 word-deck-audio.py 读出发音，再带着发音文件夹跑第二次。需要 bzip2。
   卡组文件不进仓库。 */
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { createHash } = require('node:crypto'), { spawn } = require('node:child_process'), { DatabaseSync } = require('node:sqlite');
const readline = require('node:readline');
const unzip = require('../core/zip-extract.cjs'), { hans } = require('../services/chinese-script.cjs'), { ipa } = require('../core/study-tools/english.cjs');
const { zipWriter } = require('../services/anki-package-legacy.cjs'), { table: parseTable } = require('./word-deck-tables.cjs');
const pick = require('./word-deck-meanings.cjs'), manifest = require('./word-deck-sources.json'), recipes = require('./word-decks.json');

const sha256 = data => createHash('sha256').update(data).digest('hex');
function verify(folder) {
  for (const [name, pin] of Object.entries(manifest)) {
    const data = fs.readFileSync(path.join(folder, name));
    if (data.length !== pin.size || sha256(data) !== pin.sha256) throw Error('来源文件和登记的不一样：' + name);
  }
}
const csv = (folder, name) => {
  const data = fs.readFileSync(path.join(folder, name));
  let text = data.toString('utf8');
  if (text.includes('\ufffd')) text = new TextDecoder('windows-1252').decode(data);
  return parseTable(text.replace(/^\ufeff/, ''));
};
/* xlsx 里只要前两列文字 */
async function sheet(folder, name) {
  const entries = await unzip.entries(path.join(folder, name)), read = async member => (await unzip.readMember(path.join(folder, name), entries.find(entry => entry.name === member), 20 << 20)).toString('utf8');
  const plain = xml => xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(found => plain(found[1])), rows = new Map();
  for (const row of (await read('xl/worksheets/sheet1.xml')).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const cell of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) { const value = /<v>([\s\S]*?)<\/v>/.exec(cell[3])?.[1]; if (value !== undefined) cells[cell[1]] = / t="s"/.test(cell[2]) ? shared[+value] : plain(value); }
    if (cells.A && cells.B) rows.set(cells.A.trim().toLowerCase(), cells.B.trim());
  }
  return rows;
}
async function bzipLines(folder, name, each) {
  const child = spawn('bzip2', ['-dc'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true }), done = new Promise((yes, no) => { child.on('error', no); child.on('close', code => code ? no(Error('bzip2 读不了 ' + name)) : yes()); });
  fs.createReadStream(path.join(folder, name)).pipe(child.stdin);
  for await (const line of readline.createInterface({ input: child.stdout, crlfDelay: Infinity })) each(line.split('\t'));
  await done;
}

/* Tatoeba：一句英文和它直接对应的译文，两边都要有作者 */
async function loadPairs(folder, lang, english) {
  const links = new Map(), texts = new Map();
  await bzipLines(folder, lang + '-eng.bz2', ([other, one]) => { if (english.has(one)) links.set(other, [...(links.get(other) || []), one]); });
  await bzipLines(folder, lang + '.tsv.bz2', ([id, , text, by]) => { if (by && by !== '\\N' && links.has(id)) texts.set(id, { id, text, by }); });
  const list = [...texts.values()];
  if (lang === 'cmn') { for (const item of list) item.text = await hans(item.text); }
  const pairs = [];
  for (const item of list) for (const id of links.get(item.id)) pairs.push({ en: english.get(id), other: item });
  return pairs.sort((a, b) => a.en.id - b.en.id || a.other.id - b.other.id);
}
const tokens = text => text.toLowerCase().replace(/[’]/g, "'").match(/[a-z]+(?:[-'][a-z]+)*/g) || [];
/* 每个译文片段在整个语料里有多常见，用来分清「这个词的译文里才有」和「哪儿都有」 */
function corpus(pairs, families) {
  const byWord = new Map(), grams = new Map();
  let sampled = 0;
  pairs.forEach((pair, at) => {
    const words = tokens(pair.en.text);
    pair.words = words;
    for (const word of new Set(words.flatMap(token => families.get(token) || [token]))) (byWord.get(word) || byWord.set(word, []).get(word)).push(pair);
    if (at % Math.ceil(pairs.length / 60000)) return;
    sampled++;
    const marks = [...pair.other.text], seen = new Set();
    for (let i = 0; i < marks.length; i++) for (let size = 1; size <= 5 && i + size <= marks.length; size++) seen.add(marks.slice(i, i + size).join(''));
    for (const gram of seen) grams.set(gram, (grams.get(gram) || 0) + 1);
  });
  return word => {
    const list = byWord.get(word) || [];
    return { list, used(stem) {
      if (!stem || list.length < 3) return 0;
      const hit = list.filter(pair => pair.other.text.includes(stem)).length / (list.length + 3), base = (grams.get([...stem].slice(0, 5).join('')) || 0) / sampled;
      return hit > base * 3 ? Math.max(0, hit - base) : 0;
    } };
  };
}
function example(found, family, meanings, stem, { common, native, taken }) {
  const wanted = meanings.flatMap(item => item.terms.map(stem)).filter(text => [...text].length > 1 || /[\u4e00-\u9fff]/.test(text));
  let best = null;
  for (const pair of found.list) {
    const size = pair.words.length;
    if (size < 4 || size > 15 || taken.has(pair.en.id) || !pair.words.some(word => family.has(word)) || !pair.en.text.split(/\s+/).some((word, i) => family.has(tokens(word)[0]) && (!i || word === word.toLowerCase())) || /\b(?:kill|sex|suicid|rape|murder|drunk|nazi|hitler|damn|shit|fuck|whore|naked|corpse|terroris)/i.test(pair.en.text)) continue;
    const at = wanted.findIndex(text => pair.other.text.includes(text));
    if (at < 0) continue;
    const hard = pair.words.filter(word => !common.has(word) && !family.has(word)).length;
    const score = 10 - Math.abs(size - 8) * 0.4 - hard * 1.5 - at * 0.6 + (native.has(pair.en.by) ? 2 : 0) + (/^[A-Z].*[.?!]$/.test(pair.en.text) ? 0.5 : -1);
    if (!best || score > best.score) best = { ...pair, score };
  }
  if (!best || best.score < 4) return null;
  taken.add(best.en.id);
  return { en: best.en.text, text: best.other.text, ids: [[best.en.id, best.en.by], [best.other.id, best.other.by]] };
}

async function loadLists(folder) {
  const lists = {};
  for (const name of ['NGSL', 'TSL', 'NAWL']) {
    const order = csv(folder, name + '_12_stats.csv').slice(1).map(row => [row[0].trim(), +row[1]]).filter(row => row[0]).sort((a, b) => a[1] - b[1]);
    const families = new Map(csv(folder, name + '_12_lemmatized_for_teaching.csv').filter(row => row[0] && !row[0].startsWith('#')).map(row => [row[0].trim().toLowerCase(), row.map(item => item.trim().toLowerCase()).filter(Boolean)]));
    lists[name] = { order, families };
  }
  lists.NGSL.definitions = await sheet(folder, 'NGSL_12_with_English_definitions.xlsx');
  lists.TSL.definitions = await sheet(folder, 'TSL_12_definitions.xlsx');
  const rows = csv(folder, 'NAWL_12_with_en_definitions.csv').slice(1).filter(row => row[0]);
  lists.NAWL.definitions = new Map(rows.map(row => [row[0].trim().toLowerCase(), row[1].trim()]));
  lists.NAWL.given = new Map(rows.map(row => [row[0].trim().toLowerCase(), { pos: pick.posOf(row[2]), ja: row[3].split(/[；;、，,]/).map(item => item.trim()).filter(item => /[\u3040-\u9fff]/.test(item)) }]));
  return lists;
}
async function loadDictionaries(folder) {
  const scratch = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'word-decks-')), file = path.join(scratch, 'study.sqlite'), pack = path.join(folder, 'study-en.zip');
  fs.writeFileSync(file, await unzip.readMember(pack, (await unzip.entries(pack)).find(entry => entry.name.endsWith('study.sqlite')), 200 << 20));
  const db = new DatabaseSync(file, { readOnly: true }), entry = db.prepare("SELECT e.source, e.data FROM terms t JOIN entries e ON e.id=t.entry WHERE t.lang='en' AND t.term=? ORDER BY e.id"), base = db.prepare("SELECT lemma FROM forms WHERE lang='en' AND form=?"), equal = db.prepare('SELECT words FROM equivalents WHERE ili=?');
  const japanese = new Map(), cedict = new Map(), jmdict = new Map();
  const zip = path.join(folder, 'ejdict.zip');
  for (const member of (await unzip.entries(zip)).filter(item => /\/src\/[a-z]\.txt$/.test(item.name))) for (const line of (await unzip.readMember(zip, member, 20 << 20)).toString('utf8').split(/\r?\n/)) {
    const cut = line.indexOf('\t');
    if (cut > 0) for (const word of line.slice(0, cut).split(',')) { const key = word.trim().toLowerCase(); japanese.set(key, [...(japanese.get(key) || []), ...(word.trim() === key ? pick.readJapanese(line.slice(cut + 1)) : [])]); }
  }
  for (const line of zlib.gunzipSync(fs.readFileSync(path.join(folder, 'cedict.gz'))).toString('utf8').split(/\r?\n/)) {
    const found = /^\S+ (\S+) \[[^\]]*\] \/(.*)\/$/.exec(line);
    if (found) found[2].split('/').forEach((sense, i) => { for (const gloss of sense.split(';')) { const key = gloss.replace(/\([^)]*\)/g, '').trim().toLowerCase(); if (key) cedict.set(key, [...(cedict.get(key) || []), [found[1], i]]); } });
  }
  const jm = path.join(folder, 'jmdict-eng.json.zip');
  for (const word of JSON.parse((await unzip.readMember(jm, (await unzip.entries(jm)).find(item => item.name.endsWith('.json')), 400 << 20)).toString('utf8')).words) {
    const common = [...word.kanji, ...word.kana].some(item => item.common), kanji = word.kanji.find(item => item.common) || word.kanji[0];
    word.sense.slice(0, 3).forEach((sense, i) => sense.gloss.forEach(gloss => { const key = gloss.text.replace(/\([^)]*\)/g, '').trim().toLowerCase(); jmdict.set(key, [...(jmdict.get(key) || []), { text: (sense.misc.includes('uk') || !kanji ? word.kana[0] : kanji).text, pos: sense.partOfSpeech, order: i, common }]); }));
  }
  return { japanese, cedict, jmdict, lemmas: word => [...new Set(base.all(word).map(row => row.lemma))], entry: word => entry.all(word).map(row => ({ source: row.source, ...JSON.parse(row.data) })), equal: ili => JSON.parse(ili && equal.get(ili)?.words || '[]'), close() { db.close(); fs.rmSync(scratch, { recursive: true, force: true }); } };
}
const JM = tags => tags.some(tag => /^v/.test(tag)) ? 'v' : tags.some(tag => /^adj/.test(tag)) ? 'adj' : tags.includes('adv') ? 'adv' : tags.includes('n') ? 'n' : '';

function chineseRows(word, books, definition, given) {
  const rows = [], kinds = new Set(), place = {};
  for (const entry of books.entry(word)) {
    const pos = pick.posOf(entry.pos);
    if (entry.source === 'oewn') kinds.add(pos);
    if (entry.source === 'enwiktionary') entry.definitions.forEach((sense, order) => rows.push({ pos, gloss: sense.gloss, terms: (sense.zh || []).flatMap(pick.splitChinese), order, weight: 1, source: 'wiktionary' }));
    if (entry.source === 'zhwiktionary') entry.definitions.forEach((sense, order) => rows.push({ pos, gloss: '', terms: pick.splitChinese(sense.zh || sense.gloss), order, weight: 1.2, source: 'zhwiktionary' }));
    if (entry.source === 'oewn') entry.definitions.forEach(sense => { const order = place[pos] = (place[pos] ?? -1) + 1; rows.push({ pos, gloss: sense.gloss, terms: books.equal(sense.ili).flatMap(pick.splitChinese), order, weight: 0.6, source: 'cow' }); });
  }
  for (const [key, verb] of [[word, false], ['to ' + word, true]]) for (const [term, order] of books.cedict.get(key) || []) {
    const pos = verb ? 'v' : kinds.size === 1 ? [...kinds][0] : /地$/.test(term) ? 'adv' : /的$/.test(term) ? 'adj' : pick.guessPos(word, definition, kinds, given);
    if (pos) rows.push({ pos, gloss: '', terms: pick.splitChinese(term), order, weight: 0.5, source: 'cedict' });
  }
  return pick.knownPos(word, rows.filter(row => row.terms.length), kinds);
}
/* 有常用词就只看常用词 */
const usual = list => list.some(item => item.common) ? list.filter(item => item.common) : list;
function japaneseRows(word, books) {
  const rows = books.japanese.get(word) || [], reverse = [];
  for (const key of [word, 'to ' + word]) for (const item of usual(books.jmdict.get(key) || [])) { const pos = key === word ? JM(item.pos) : 'v'; if (pos) reverse.push({ pos, terms: [item.text], order: item.order, weight: 1, source: 'jmdict' }); }
  const kinds = new Set(books.entry(word).filter(entry => entry.source === 'oewn').map(entry => pick.posOf(entry.pos)));
  return { rows: pick.knownPos(word, rows.length ? rows : reverse, kinds), known: new Set(reverse.map(row => row.terms[0])) };
}

async function compile(folder) {
  const lists = await loadLists(folder), books = await loadDictionaries(folder), native = new Set(), english = new Map(), linked = new Set(), families = new Map(), common = new Set();
  for (const line of fs.readFileSync(path.join(folder, 'user_languages.csv'), 'utf8').split('\n')) { const [lang, level, user] = line.split('\t'); if (lang === 'eng' && level === '5') native.add(user); }
  for (const list of Object.values(lists)) for (const [head, forms] of list.families) for (const form of forms) { common.add(form); if (!families.get(form)?.includes(head)) families.set(form, [...(families.get(form) || []), head]); }
  for (const lang of ['cmn', 'jpn']) await bzipLines(folder, lang + '-eng.bz2', ([, id]) => linked.add(id));
  await bzipLines(folder, 'eng.tsv.bz2', ([id, , text, by]) => { if (linked.has(id) && by && by !== '\\N' && text.length < 110) english.set(id, { id: +id, text, by }); });
  const spoken = { zh: corpus(await loadPairs(folder, 'cmn', english), families), ja: corpus(await loadPairs(folder, 'jpn', english), families) }, decks = [];
  for (const recipe of recipes) for (const lang of ['zh', 'ja']) {
    const taken = new Set(), missing = [], words = [], seen = new Set();
    for (const part of recipe.parts) for (const [head, rank] of lists[part.list].order) {
      if (rank < (part.from || 1) || seen.has(head.toLowerCase())) continue;
      const word = head.toLowerCase(), definition = lists[part.list].definitions.get(word) || '', family = new Set(lists[part.list].families.get(word) || [word]), given = lists.NAWL.given.get(word), found = spoken[lang](word);
      seen.add(word);
      const choose = form => {
        const options = { given: given?.pos || '', used: found.used };
        if (lang === 'zh') return pick.chooseChinese(form, definition, chineseRows(form, books, definition, given?.pos), options);
        const source = japaneseRows(form, books);
        return pick.chooseJapanese(form, definition, source.rows, { ...options, known: source.known, translated: given?.ja || [] });
      };
      /* 词表把 headquarters 记成 headquarter：词典里只有复数那个词形时，卡片也写那个词形 */
      let shown = head, meanings = choose(word);
      if (!meanings.length) for (const form of family) if (form !== word && form.endsWith('s') && (meanings = choose(form)).length) { shown = form; break; }
      /* bacteria、criteria 这种词条在单数那边 */
      if (!meanings.length && !/ly$|[^a-z]/.test(word)) for (const lemma of books.lemmas(word)) if (lemma !== word && (meanings = choose(lemma)).length) break;
      if (!meanings.length) { missing.push(head); continue; }
      const sounds = books.entry(shown.toLowerCase()).filter(entry => entry.source === 'cmudict').map(entry => entry.phones), phones = pick.pronunciation(sounds, meanings[0].pos);
      words.push({ word: shown, forms: [...family].sort((a, b) => b.length - a.length), part: part.name[lang], list: part.list, rank, phones, ipa: phones ? ipa(phones) : '', meanings, definition, example: example(found, family, meanings, lang === 'zh' ? pick.chineseStem : pick.japaneseStem, { common, native, taken }) });
    }
    decks.push({ id: `${recipe.id}-${lang}`, name: recipe.name[lang], lang, lists: [...new Set(recipe.parts.map(part => part.list))], words, missing });
  }
  books.close();
  return decks;
}

const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stable = (text, size = 12) => parseInt(sha256(text).slice(0, size), 16);
const CSS = `.card{font:20px/1.5 "Segoe UI Variable","Microsoft YaHei UI","Yu Gothic UI",-apple-system,"PingFang SC","Hiragino Sans",sans-serif;color:#26211d;background:#fbf9f6;text-align:center;padding:24px 16px}
.nightMode.card,.night_mode .card{color:#ece5dc;background:#1f1b18}.word{font-size:40px;font-weight:700}.ipa{opacity:.7}.meaning{margin:20px auto 0;font-size:24px;max-width:34em}.meaning i{font-style:normal;font-size:16px;opacity:.6;margin-right:8px}
.definition{margin-top:8px;font-size:16px;opacity:.75}.example{margin-top:28px}.example b{font-weight:700}.translation{font-size:17px;opacity:.8}.source{margin-top:36px;font-size:12px;opacity:.5}.source a{color:inherit}hr{border:0;border-top:1px solid currentColor;opacity:.15;margin:20px auto;max-width:28em}`;
const FIELDS = ['Word', 'Sound', 'IPA', 'Meaning', 'Definition', 'Example', 'Translation', 'Source'];

function notices(deck, audio) {
  const text = fs.readFileSync(path.join(__dirname, '..', 'THIRD-PARTY.md'), 'utf8').split(/\r?\n/), credit = name => { const line = text.find(row => row.startsWith('- ' + name)); if (!line) throw Error('THIRD-PARTY.md 里没有 ' + name); return line.slice(2); };
  const names = ['Browne word lists', 'CMUdict', 'Tatoeba sentences', ...(deck.lang === 'zh' ? ['Open English Wordnet', 'Chinese Open Wordnet', 'Chinese Wiktionary', 'CC-CEDICT'] : ['EJDict-hand', 'JMdict word deck meanings']), ...(audio ? ['LJ Speech voice'] : [])];
  return [`${deck.name} · made by MeguLit from open data, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Not affiliated with any exam or its publisher.`, ...names.map(credit)];
}
/* 旧格式的 .apkg（schema 11），AnkiConnect 直接读得进。同样的输入写出同样的字节 */
function writePackage(deck, file, audioFolder) {
  const scratch = file + '.anki2', stamp = 1767225600, model = stable(deck.id + ' model', 10), media = {}, files = [];
  fs.rmSync(scratch, { force: true });
  const db = new DatabaseSync(scratch);
  db.exec(`PRAGMA page_size=4096; CREATE TABLE col(id integer primary key,crt integer not null,mod integer not null,scm integer not null,ver integer not null,dty integer not null,usn integer not null,ls integer not null,conf text not null,models text not null,decks text not null,dconf text not null,tags text not null);
    CREATE TABLE notes(id integer primary key,guid text not null,mid integer not null,mod integer not null,usn integer not null,tags text not null,flds text not null,sfld integer not null,csum integer not null,flags integer not null,data text not null);
    CREATE TABLE cards(id integer primary key,nid integer not null,did integer not null,ord integer not null,mod integer not null,usn integer not null,type integer not null,queue integer not null,due integer not null,ivl integer not null,factor integer not null,reps integer not null,lapses integer not null,left integer not null,odue integer not null,odid integer not null,flags integer not null,data text not null);
    CREATE TABLE revlog(id integer primary key,cid integer not null,usn integer not null,ease integer not null,ivl integer not null,lastIvl integer not null,factor integer not null,time integer not null,type integer not null); CREATE TABLE graves(usn integer not null,oid integer not null,type integer not null);
    CREATE INDEX ix_notes_usn on notes(usn); CREATE INDEX ix_cards_usn on cards(usn); CREATE INDEX ix_revlog_usn on revlog(usn); CREATE INDEX ix_cards_nid on cards(nid); CREATE INDEX ix_cards_sched on cards(did,queue,due); CREATE INDEX ix_revlog_cid on revlog(cid); CREATE INDEX ix_notes_csum on notes(csum); BEGIN`);
  const parts = [...new Set(deck.words.map(item => item.part))], about = notices(deck, !!audioFolder).map(escape).join('<br><br>'), decks = { 1: deckRow(1, 'Default', '') };
  function deckRow(id, name, desc) { return { id, name, mod: stamp, usn: 0, desc, dyn: 0, conf: 1, collapsed: false, browserCollapsed: false, extendNew: 0, extendRev: 0, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] }; }
  const top = stable(deck.id + ' deck', 10), where = new Map(parts.map((name, i) => [name, parts.length < 2 ? top : top + i + 1]));
  decks[top] = deckRow(top, deck.name, about);
  if (parts.length > 1) parts.forEach((name, i) => { decks[top + i + 1] = deckRow(top + i + 1, `${deck.name}::${i + 1} ${name}`, ''); });
  const back = '{{FrontSide}}<hr id=answer><div class="ipa">{{IPA}}</div><div class="meaning">{{Meaning}}</div><div class="definition">{{Definition}}</div>{{#Example}}<div class="example">{{Example}}</div><div class="translation">{{Translation}}</div><div class="source">{{Source}}</div>{{/Example}}';
  const models = { [model]: { id: model, name: 'MeguLit ' + deck.name, type: 0, mod: stamp, usn: 0, sortf: 0, did: top, css: CSS, latexPre: '', latexPost: '', req: [[0, 'any', [0]]], tags: [], vers: [], flds: FIELDS.map((name, ord) => ({ name, ord, sticky: false, rtl: false, font: 'Arial', size: 20, media: [] })), tmpls: [{ name: 'Card 1', ord: 0, qfmt: '<div class="word">{{Word}}</div>{{Sound}}', afmt: back, bqfmt: '', bafmt: '', did: null }] } };
  const conf = { nextPos: deck.words.length + 1, estTimes: true, activeDecks: [1], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newSpread: 0, dueCounts: true, curModel: null, collapseTime: 1200, schedVer: 2 };
  const options = { id: 1, mod: 0, name: 'Default', usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false, new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 }, rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 }, lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 } };
  db.prepare('INSERT INTO col VALUES(1,?,?,?,11,0,0,0,?,?,?,?,?)').run(stamp, stamp * 1000, stamp * 1000, JSON.stringify(conf), JSON.stringify(models), JSON.stringify(decks), JSON.stringify({ 1: options }), '{}');
  const note = db.prepare('INSERT INTO notes VALUES(?,?,?,?,-1,?,?,?,?,0,\'\')'), card = db.prepare('INSERT INTO cards VALUES(?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,\'\')'), first = stamp * 1000 + stable(deck.id, 8);
  deck.words.forEach((item, i) => {
    const name = audioFolder && item.phones ? sha256(item.phones).slice(0, 16) + '.mp3' : '', has = name && fs.existsSync(path.join(audioFolder, name)), label = 'megulit-' + name, family = new RegExp(`\\b(${(item.forms || [item.word]).map(form => form.replace(/[^\w' -]/g, '')).join('|')})\\b`, 'gi');
    if (has && !files.includes(name)) { media[files.length] = label; files.push(name); }
    const sentence = item.example, source = sentence ? 'Tatoeba ' + sentence.ids.map(([id, by]) => `<a href="https://tatoeba.org/sentences/show/${id}">#${id}</a> ${escape(by)}`).join(' · ') + ' · CC BY 2.0 FR' : '';
    const values = [escape(item.word), has ? `[sound:${label}]` : '', item.ipa ? `/${item.ipa}/` : '', item.meanings.map(one => `<div><i>${one.pos}.</i>${escape(one.text)}</div>`).join(''), escape(item.definition), sentence ? escape(sentence.en).replace(family, '<b>$1</b>') : '', sentence ? escape(sentence.text) : '', source];
    note.run(first + i, sha256(`megulit ${deck.id} ${item.word.toLowerCase()}`).slice(0, 16), model, stamp, ` ${item.list} `, values.join('\x1f'), item.word, parseInt(createHash('sha1').update(item.word).digest('hex').slice(0, 8), 16));
    card.run(first + i, first + i, where.get(item.part), stamp, i + 1);
  });
  db.exec('COMMIT; VACUUM');
  db.close();
  const zip = zipWriter(file);
  try {
    zip.add('collection.anki2', fs.readFileSync(scratch));
    zip.add('media', Buffer.from(JSON.stringify(media)));
    files.forEach((name, i) => zip.add(String(i), fs.readFileSync(path.join(audioFolder, name))));
    zip.end();
  } finally { zip.close(); fs.rmSync(scratch, { force: true }); }
  const data = fs.readFileSync(file);
  return { file: path.basename(file), words: deck.words.length, examples: deck.words.filter(item => item.example).length, sounds: files.length, size: data.length, sha256: sha256(data), missing: deck.missing };
}
async function build(folder, output, audioFolder) {
  verify(folder);
  fs.mkdirSync(output, { recursive: true });
  const decks = await compile(folder), version = recipes[0].version;
  fs.writeFileSync(path.join(output, 'words.json'), JSON.stringify(decks, null, 1) + '\n');
  return decks.map(deck => writePackage(deck, path.join(output, `MeguLit-${deck.id}-v${version}.apkg`), audioFolder));
}
if (require.main === module) {
  const [, , folder, output, audio] = process.argv;
  if (!folder || !output) throw Error('用法：node tools/build-word-decks.cjs <来源文件夹> <输出文件夹> [发音文件夹]');
  build(path.resolve(folder), path.resolve(output), audio && path.resolve(audio)).then(rows => console.log(JSON.stringify(rows, null, 1)), error => { console.error(error); process.exitCode = 1; });
}
module.exports = { build, compile, writePackage, verify };
