// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 经验表 (owner-confirmed). Every number the experience service (services/xp.cjs) uses lives here and only
   here, so the values can be tuned without touching the logic. `daily` is how much experience one cap group may give
   in one local day; past it the source still counts as activity but gives nothing. Groups shared by several sources
   say so with `cap`. The 成长 page reads the same table (bridge xp_growth) to tell readers how to level up. */
const RULES={
 /* 阅读 (games and books). Characters and minutes as before (1 per 50 characters, 2 per minute); a line counts at most
    90 s of time. Past 4 h in a day time counts half, past 6 h a quarter; characters taper the same way past what 4 h /
    6 h of reading usually is (72 000 / 108 000 characters), so a day's total only ever grows. */
 read:{charsPerXp:50,xpPerMinute:2,lineSeconds:90,timeTiers:[[4*3600,1],[6*3600,.5],[Infinity,.25]],charTiers:[[72000,1],[108000,.5],[Infinity,.25]]},
 lookup:{xp:1,daily:60},                       /* 点读查词 / 词典查到: one per word per day */
 word:{xp:10,ankiCard:2,daily:300},            /* a word saved; +2 when it also got an Anki card; Anki imports give nothing */
 reveal:{xp:1,daily:20},                       /* opening a hidden translation in the game */
 chapter:{xp:30,minSeconds:300},               /* a book chapter left behind after at least 5 min in it */
 bookDone:{xp:300,percent:.98,minSeconds:1800},  /* read to 98 %, with at least 30 min spent in the book */
 gameDone:{xp:500,ratio:.95,minSeconds:1800},  /* 95 % of the script read as MeguLit saw it (never the game's own save), and at least 30 min read here */
 anki:{ease:{1:0,2:3,3:4,4:3},synced:2,cooldownHours:20,minSeconds:2,daily:300},  /* Again gives nothing; Easy one less than Good */
 review:{xp:2,cooldownHours:20,minSeconds:3,daily:150},                           /* the built-in word review */
 kana:{xp:1,streakFrom:5,streakXp:1,minSeconds:.4,daily:150,mastered:5,row:30,lesson:20},
 grammar:{answer:2,streak:[[3,1],[5,2]],repeatMinutes:10,find:1,practice:6,daily:200,learned:20,clear:50},
 album:{xp:3,daily:60},                        /* a line from your own games joins the line collection */
 wordStatus:{xp:3,daily:120},                  /* a word moves up one step (学习中 → 熟悉 → 已掌握 → 熟练), each step once */
 sentence:{xp:3,daily:60},
 first:{word:50,anki:100,finish:200,grammar:30,kana:30},
 streak:{base:20,perDay:5,max:70,minSeconds:600,studyXp:30}  /* a day counts with 10 min of reading or 30 experience of study */
};
/* the section each kind of entry belongs to: the learning tabs, the reading side and the bonuses */
const SECTION={read:'read',lookup:'read',word:'read',reveal:'read',chapter:'read',bookDone:'read',gameDone:'read',
 dict:'dictionary',insight:'insights',anki:'review',ankiSync:'review',review:'review',kana:'kana',kanaMastered:'kana',kanaRow:'kana',kanaLesson:'kana',
 grammar:'grammar',grammarLearned:'grammar',grammarClear:'grammar',album:'grammar',wordStatus:'words',sentence:'sentences',first:'bonus',streak:'bonus',carry:'bonus'};
const SECTIONS=['read','review','kana','grammar','words','insights','sentences','dictionary','bonus'];
module.exports={RULES,SECTION,SECTIONS};
