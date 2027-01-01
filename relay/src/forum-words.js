// SPDX-License-Identifier: GPL-3.0-or-later
/* 2027-01-02 words for 交流 posts and replies. The nickname list (validate.js BLOCKED) is matched by fragments, which is right for
   a 16-character name and wrong for a sentence: カロリー contains a blocked fragment, and so do questions about a game's rating
   or about what a line in it means. A sentence is read by two lists here:
   - REFUSED is refused before anything else: abuse, soliciting, ads that leave a contact, obscene words, sexual content about
     minors, and the political words the nickname list already refused. Short on purpose; context is left to the AI check.
   - needsReview() is the nickname list again, by whole words. Such a text may be published only after the AI has answered
     (forum.js moderateText); with the AI down it waits, so a shorter local list never means nobody looked.
   No I/O; validation/forum-words.test.cjs runs both lists. */
import {BLOCKED,NAME_ONLY} from './validate.js';

const MINOR='(?:未成年|幼女|萝莉|正太|儿童|小学生|初中生|中学生|児童|幼児|ロリ|ショタ|loli|shota|child|underage|teen)';
const SEXUAL='(?:色情|裸照|裸体|全裸|做爱|性交|性爱|黄片|ポルノ|セックス|エロ|ヘンタイ|porn|hentai|nudes?|sex)';
const SELLING='(?:低价|代充|代刷|刷单|兼职|日赚|包赚|博彩|出售|激安|販売中|副業)';
const REFUSED=[
 /\b(?:mother)?fuck/,/\bnigg(?:er|a)/,/\bfaggot/,/\bcunts?\b/,/\b(?:cnm|nmsl|kys)\b/,
 /傻逼|煞笔|傻b(?![a-z])|肏|操你[妈媽大]|草你[妈媽大]|日你[妈媽]|妈逼|你妈死/,
 /约炮|裸聊|招嫖|操逼|鸡巴|(?<![がじ])まんこ|(?<!ぱ)ちんこ/,
 new RegExp(MINOR+'[的の人者女孩]{0,2}'+SEXUAL),new RegExp('\\b'+MINOR+'[ _-]?'+SEXUAL),
 new RegExp(SELLING+'.{0,60}(?:微信|薇信|vx|wx|qq|telegram|line)[号id:： ]{0,4}[\\w-]{5,}','s'),
 /习近平|共产党|法轮|台独(?!立)/
];
/* whole words. Latin: the word and its plain endings (Dickens, sexton are other words). Katakana: a run of katakana is one word
   (カロリー, フロリダ, エロゲ). Kanji and hiragana have no word marks: a fragment, minus the longer words known to contain it. */
const LONGER={'你妈':'妈','台独':'立'};
const KANA='[ァ-ヺー]';
const whole=word=>/^[a-z]+\d*$/.test(word)?`(?<![a-z])${word}(?:s|es|ed|er|ers|ing|y)?(?![a-z])`:/^[ァ-ヺー]+$/.test(word)?`(?<!${KANA})${word}(?!${KANA})`:word+(LONGER[word]?`(?!${LONGER[word]})`:'');
/* compounds the fragments used to catch and a whole katakana word does not */
const COMPOUNDS=['ロリコン','ショタコン','エロ動画','エロ画像'];
const REVIEW=new RegExp(BLOCKED.filter(w=>!NAME_ONLY.includes(w)&&!/^[a-z]{1,2}$/.test(w)).map(whole).concat(COMPOUNDS).join('|'));

/* the text as typed, and with the marks people put between letters taken out (傻 逼) */
const views=text=>{const lower=String(text||'').normalize('NFKC').toLowerCase();return [lower,lower.replace(/(?<![a-z0-9])[\s._\-*·・]+|[\s._\-*·・]+(?![a-z0-9])/g,'')];};
const hit=(rule,text)=>views(text).some(v=>rule.test(v));
export const refused=text=>REFUSED.some(rule=>hit(rule,text));
export const needsReview=text=>hit(REVIEW,text);
