// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.engineLines (2026-12-23, games nobody calibrated: Ren'Py, Unity): the engine reader reports every sentence with the
   place of each of its characters (ToMe_CHARS), so what the engine laid out is the line. The text streams only carry the same
   words earlier, as script templates or one keystroke at a time. A stream that only repeats what the engine reported is dropped;
   a sentence of another component, or one the engine reader lost, still reaches the reader through its stream. Streams run ahead
   of the screen, so other words wait HOLD_MS for the engine to report them. Until the engine reported its first sentence the
   streams are read as before, and again from the moment it stops: its reader says it cannot follow a sentence (or the game's
   screens at all, ToMe_RENPY lost / miss), or a stream's words went unreported (a scene whose text stands somewhere else).
   2026-12-25 source.engineLinesFirst: an engine whose reader said it is in place is waited for from the start. Ren'Py formats the script's
   coming sentences while the title or a loading picture is up; the stream handed them over in one piece (816 to 4000 characters), and the
   page of a game started again showed that and its translation before the first line. lost ends the wait at once; so does the EARLY'th
   piece the engine did not report, unless it is far longer than any sentence. Such a piece is no line later either: back on the title and
   begun again, the first sentence stood right and 1.2 s later the page (1387 characters) took its place.
   RPG Maker (rgss) is waited for before its script is in place too: it goes in with the first text the game draws after the hook, and
   until then the menu of the title and the names of the fonts were read as lines. Only a piece with a mark of a sentence in it counts
   there; a game the script cannot go into says so (ToMe_RGSSLINE off).
   RPG Maker XP, VX and VX Ace (RGSS) are the exception to that last rule: the script in the game reports every message, and what else
   the streams carry there is one letter drawn five times over (a shadow, the 国 the engine measures a row with) and the names of
   fonts. 2026-12-24 such a string took the place of the sentence on the screen in two games.
   Unity's own text components are watched one by one (native/megulithook/UnityLines.h): the hook follows the one that speaks, and what
   the same setters say beside it is a notice, a menu or a page of the log (live 2026-12-24, a file's 「資料が更新されました」 read as a line). */
const Profiles = require('./profiles/index.cjs');
const { spansForLine } = require('./source-color-spans.cjs');
const OWN = Symbol('a sentence the engine laid out'), WAITED = Symbol('the engine had its time to report these words');
const SOLE = 'rgss', WATCHED = /^(?:TMP_Text|TextMeshPro(?:UGUI)?|Text):/;
const KEPT = 64, RECENT = 8, HOLD_MS = 400, EARLY = 3, LONGEST = 300, PLAIN = 24;
/* the sentence as a stream has it that leaves the words out the game sets a reading over, or says the reading in their place. 2027-01-01 (an Artemis
   game nobody calibrated, cloud run: 「…沖縄が誇る美ら海。」 with チュラ over three characters came as 「…沖縄が誇る。」 0.4 s later and took its place) */
const withoutReadings = ({ text, ruby }) => {
  if (!ruby?.length) return [];
  const chars = [...text].filter(c => c !== '\n'), cut = put => {
    const out = [...chars];
    for (const [start, count, reading] of ruby) out.fill('', start, start + count)[start] = put ? reading : '';
    return out.join('');
  };
  /* of a sentence that is nearly all such words too little is left to know it by */
  return [cut(false), cut(true)].filter(line => flat(line).length * 2 >= flat(text).length);
};
/* what the engine writes to its own log, in a game whose sentences are Japanese */
const LATIN = /[a-z]{3}/i, plain = (state, text) => LATIN.test(text) && !JAPANESE.test(text) && [...state.said.values()].some(line => JAPANESE.test(line));
const KANA = /[ぁ-ヺｦ-ﾝ]/, JAPANESE = /[ぁ-ヺｦ-ﾝ一-鿿]/;
const flat = text => String(text || '').replace(/[\s\u200b\ufeff]/gu, '');
/* the words of a stream's text without its tags, the readings Ren'Py sets over a word ({rt}, {art}) and the places a script fills in */
const words = text => String(text || '').replace(/\{(rt|art)\}.*?\{\/\1\}/gsu, '').split(/<[^<>]*>|\{[^{}]*\}|\[[^\[\]]*\]|%(?:\(\w+\))?[sdr]/u).map(flat).filter(Boolean);

/* a Ren'Py stream carries the script's own string: no tag of it is a word, and what {rt} or {art} holds is a reading */
const RENPY_TAG = /\{\{|\{(rt|art)\}.*?\{\/\1\}|\{\/?[a-z_#][^{}]*\}|\{=[^{}]*\}/gsu;
const spoken = (hooks, text) => typeof text === 'string' && text.includes('{') && enabled(hooks) && Profiles.engineId(hooks.profile.engine) === 'renpy'
  ? text.replace(RENPY_TAG, tag => tag === '{{' ? '{' : '') : text;

const enabled = hooks => Profiles.get(hooks.profile, 'source.engineLines', false) === true;
/* the engine reports the sentences now, or is still expected to: the older ways to a line (HookNative.pageLine) stand back */
const active = hooks => enabled(hooks) && !(hooks.engineLineRun?.lost && hooks.engineLineRun.pid === hooks.gamePid?.());

function run(hooks) {
  const pid = hooks.gamePid?.();
  return pid > 0 && enabled(hooks) && hooks.engineLineRun?.pid === pid ? hooks.engineLineRun : null;
}

/* 2026-12-24 (Artemis live): the game's log lays every sentence out in a text layer of its own. Three of them were taken for the options of a
   choice, and drawn over the game after the log was closed, in the line's place. A sentence that was read is no option (past), and options
   that were found while the line was away belong to the page that is closed when the line comes back (receive). */
const PAST = 4096;
function note(hooks, text) {
  if (!enabled(hooks)) return;
  const pid = hooks.gamePid?.(), past = hooks.enginePast?.pid === pid ? hooks.enginePast : hooks.enginePast = { pid, texts: new Set() };
  past.texts.add(flat(text));
  if (past.texts.size > PAST) past.texts.delete(past.texts.values().next().value);
}
const past = (hooks, text) => enabled(hooks) && hooks.enginePast?.pid === hooks.gamePid?.() && hooks.enginePast?.texts.has(flat(text)) === true;

/* the colours of single words, in the form the streams' colour tags have (hook-native.cjs spansForLine) */
const colored = (hooks, record) => record.engine === 'unity' && hooks.unityLines?.colors?.spans.length ? { colorSource: hooks.unityLines.colors } : {};
/* the line that is read got its colours after its words (a text revealed by recolouring it) */
function recolor(hooks, record) {
  if (record.engine !== 'unity' || !hooks.unityLines?.colors || flat(hooks.state?.hookSource) !== flat(record.text)) return;
  const spans = spansForLine(hooks.unityLines.colors, hooks.state.hookSource);
  if (JSON.stringify(spans) === JSON.stringify(hooks.state.hookSourceColors || [])) return;
  hooks.notify({ hookColorSequence: hooks.state.hookSequence, hookSourceColors: spans });
}

/* A parsed record. The same sentence is reported again when it moves, is hidden or comes back after a menu: it is read once,
   and once more when it grew (a click wait inside the sentence). */
function receive(hooks, record) {
  const pid = hooks.gamePid?.();
  if (!(pid > 0) || !enabled(hooks) || record.engine === 'gpu') return;
  if (!record.rects?.length || !record.text?.trim()) {
    const state = hooks.engineLineRun;
    if (state?.pid === pid && record.role !== 'name') state.away = { choices: !!hooks.state?.hookChoices };
    return;
  }
  if (hooks.engineLineRun?.pid !== pid) hooks.engineLineRun = { pid, said: new Map() };
  const { said } = hooks.engineLineRun, key = record.engine + ':' + record.line, before = said.get(key);
  (hooks.engineLineRun.cut ||= new Map()).set(key, withoutReadings(record));
  hooks.engineLineRun.quiet = false; hooks.engineLineRun.sole = record.engine === SOLE; hooks.engineLineRun.watched = record.engine === 'unity'; hooks.engineLineRun.undrawn = record.hidden === true;
  if (hooks.engineLineRun.lost !== 'run') hooks.engineLineRun.lost = '';
  const away = hooks.engineLineRun.away; hooks.engineLineRun.away = null;
  if (before === record.text) {
    if (!away) { recolor(hooks, record); return; }
    const colors = colored(hooks, record);
    const state = hooks.engineLineRun;
    if (hooks.state?.receivedText === false) hooks.notify({ receivedText: true });
    if (!away.choices && hooks.state?.hookChoices) hooks.clearChoices('the line is back on the screen');
    /* what a stream said meanwhile (the hint of a button on the settings page) is not the line; the last sentence of the page is */
    drop(state); state.back = record;
    queueMicrotask(() => {
      if (state.back !== record || hooks.engineLineRun !== state) return;
      state.back = null;
      if (flat(hooks.lastSource) !== flat(record.text)) hooks.deliverSource(hooks.originalTextFor(record.text), 'live', '', 0, { [OWN]: true, ...colors });
    });
    return;
  }
  hooks.engineLineRun.back = null; hooks.engineLineRun.choice = null;
  /* 2026-12-26 (a Ren'Py game started again): what the engine writes to its own log had passed for three lines without Japanese, so nothing was
     hidden, and the sentences the engine told after it never said otherwise: only the streams' lines were asked */
  if (KANA.test(record.text)) { hooks.languageCheck?.(record.text); hooks.japaneseGuard?.(record.text); }
  said.delete(key); said.set(key, record.text);
  if (said.size > KEPT) { const oldest = said.keys().next().value; said.delete(oldest); hooks.engineLineRun.cut.delete(oldest); }
  const { held } = hooks.engineLineRun;
  if (held && runsOn(hooks.engineLineRun, held.message.text)) drop(hooks.engineLineRun);
  if (held && says(hooks.engineLineRun, held.message.text, key)) drop(hooks.engineLineRun);
  const grew = before && record.text.startsWith(before) ? before.length : 0;
  hooks.deliverSource(hooks.originalTextFor(record.text), 'live', '', 0, { [OWN]: true, ...colored(hooks, record), ...(grew ? { continues: grew } : {}) });
}

/* the hook that follows the game's text component has the line on the screen, and says itself when it goes */
function standing(hooks) { const state = run(hooks); return !!state && state.watched === true && !state.away && !state.lost && state.said.size > 0; }

/* the engine gives this game's lines, from its first sentence until its reader loses them: what the bridge says of its own idle streams
   in the meantime is no word about the line */
function speaks(hooks) { const state = run(hooks); return !!state && !state.lost && !state.quiet && state.said.size > 0; }

/* The captions of a choice, as the engine reports them (role=choice). Their stream comes up to 1.3 s after them, in one piece or one by one. 2027-01-02
   (陰キャラブコメ, a Ren'Py game nobody calibrated): it was read as a sentence and drawn a second time in the text window, where it stayed after the answer.
   They are known until the engine tells its next sentence. */
function caption(hooks, record) {
  const state = run(hooks);
  if (!state || record.role !== 'choice' || !record.text?.trim()) return;
  if (state.choice?.line !== record.line) state.choice = { line: record.line, texts: new Map() };
  state.choice.texts.set(record.id, flat(record.text));
}
function captioned(state, text) {
  if (!state.choice) return false;
  const all = words(text).join(''), texts = [...state.choice.texts.values()];
  return all !== '' && (texts.includes(all) || texts.join('') === all);
}

/* the game took its sentence off the screen (a menu, the log): a line is not there until the engine tells one again */
function away(hooks) { const state = run(hooks); return !!state?.away; }

/* the script in an RPG Maker game tells a sentence as its window puts it up: left undrawn there, it is the reader's from that moment
   (core/immersion.cjs showWhenDrawn). The other engines lay a sentence out before its box is on the screen */
function placed(hooks) { const state = run(hooks); return speaks(hooks) && state.sole === true && state.undrawn === true && !state.away; }

/* the engine reader gave a sentence up ('line') or follows this game's screens no longer ('run'): from here on the streams are read */
function lost(hooks, what) {
  const pid = hooks.gamePid?.();
  if (!(pid > 0) || !enabled(hooks)) return;
  if (hooks.engineLineRun?.pid !== pid) hooks.engineLineRun = { pid, said: new Map() };
  const state = hooks.engineLineRun, held = state.held || (state.said.size ? null : state.early);
  state.lost = state.lost === 'run' ? 'run' : what;
  state.said.clear();
  drop(state); state.early = null;
  hooks.trace?.('engine lines lost: ' + what);
  if (held) hooks.source({ ...held.message, [WAITED]: true }, held.message.sourceName);
}

/* the stream says (a part of) this sentence, or this sentence with a little around it (a name in front) */
function repeats(text, sentence) {
  const parts = words(text), whole = flat(sentence), all = parts.join('');
  if (!parts.length || !whole) return !parts.length;
  let at = 0;
  for (const part of parts) { at = whole.indexOf(part, at); if (at < 0) break; at += part.length; }
  return at >= 0 || all.includes(whole) && whole.length * 2 >= all.length;
}

/* 2027-01-01 (逆転裁判123 成歩堂セレクション（逆转裁判123）): a typewriter's stream runs on from one page of the window into the next, so a piece of it is
   the end of one told sentence and the start of another. Where the hook watches the component itself such a piece is no line */
const runsOn = (state, text) => state.watched && flat(text) !== '' && [...state.said.values()].slice(-RECENT).map(flat).join('').includes(flat(text));
const says = (state, text, key) => [state.said.get(key), ...state.cut?.get(key) || []].some(sentence => repeats(text, sentence));

function drop(state) {
  clearTimeout(state.held?.timer); state.held = null;
}

/* the script's coming sentences in one piece, from an engine that formats them ahead */
function ahead(hooks, text) {
  if (text.length <= LONGEST || Profiles.get(hooks.profile, 'source.engineLinesFirst', false) !== true) return false;
  hooks.trace?.('stream piece of ' + text.length + ' characters, not a sentence');
  return true;
}

/* before the engine's first sentence in this run */
function waits(hooks, message, origin) {
  if (origin || message?.[WAITED] || typeof message?.text !== 'string' || Profiles.get(hooks.profile, 'source.engineLinesFirst', false) !== true) return false;
  const pid = hooks.gamePid?.();
  if (!(pid > 0) || !enabled(hooks)) return false;
  if (hooks.engineLineRun?.pid !== pid) hooks.engineLineRun = { pid, said: new Map() };
  const state = hooks.engineLineRun, text = flat(message.text);
  if (state.lost || !text) return false;
  if (ahead(hooks, text)) return true;
  if (Profiles.engineId(hooks.profile.engine) === SOLE && !/[。、！？!?…」』]/.test(text)) return true;
  /* "Screen sizes: virtual=(1280, 720)": what the program notes for itself is no sentence, neither one to count nor the one to go on with */
  if (!JAPANESE.test(text)) return (state.plain = (state.plain || 0) + 1) < PLAIN;
  const pieces = state.pieces ||= new Set();
  pieces.add(text); state.early = { message };
  return pieces.size < EARLY;
}

/* a text stream after the engine spoke for itself (core/source-gates.cjs): HookNative.source asks with the message and no origin,
   the later steps with the line's authority and origin. Picture text (title cards, pictures of text) always comes through */
function shouldBlock(hooks, message, origin) {
  if (message?.[OWN] || (origin || message?.origin) === 'ocr') return false;
  const state = run(hooks);
  if (!state?.said.size) return waits(hooks, message, origin);
  if (typeof message?.text !== 'string') return false;
  if ([...state.said.keys()].slice(-RECENT).some(key => says(state, message.text, key))) return true;
  if (captioned(state, message.text)) return true;
  if ((state.sole || state.watched && WATCHED.test(message.sourceName || message.name || '')) && !state.lost) return true;
  if (!state.lost && runsOn(state, message.text)) return true;
  if (origin || message[WAITED] || state.lost) return false;
  if (ahead(hooks, flat(message.text))) return true;
  if (state.quiet) return false;
  /* 2027-01-01 (a Ren'Py game started over, cloud run): "Cleaning stores took 0.00s / Init translation took …", 190 characters, was drawn and translated as the line */
  if (plain(state, message.text)) return true;
  drop(state);
  const held = state.held = { message, timer: null };
  held.timer = setTimeout(() => {
    if (state.held !== held) return;
    state.held = null;
    state.quiet = true;
    if (run(hooks) === state) hooks.source({ ...message, [WAITED]: true }, message.sourceName);
  }, HOLD_MS);
  held.timer.unref?.();
  return true;
}

const own = message => message?.[OWN] === true;
module.exports = { standing, speaks, away, placed, note, past, own, spoken, receive, caption, lost, shouldBlock, enabled, active, HOLD_MS };
