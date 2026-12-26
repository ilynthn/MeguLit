// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-26 KiriKiri without KAG3 (オルフレール: its own cメッセージ system, native/krkrtext reports "wait kag" for good). The bridge's
   behaviour is checked by HookBridge.exe --self-test (KrkrNoKagSelfTest, run by native/Build-HookBridge.ps1); here: the gate is
   wired where the selection is decided, and a cold run leaves Cardinal's tape in its folder for tools/cardinal.cjs --tape. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const SRC=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');

test('HookBridge: the no-KAG DrawText gate decides auto-select and the rival switch, and is self-tested',()=>{
 assert.match(SRC,/static bool KrkrNoKag\(\)\{[^}]*KrkrNoKagMs/);
 assert.match(SRC,/if\(tag=="KRKR"\)KrkrKagStatus\(said\)/,'the KAG DLL status feeds the gate');
 assert.equal((SRC.match(/!AutoSkipped\(c\.name\)/g)||[]).length,1,'auto-select');
 assert.equal((SRC.match(/!AutoSkipped\(rv\.name\)/g)||[]).length,1,'rival switch');
 assert.ok(!/Regex\.IsMatch\((?:c|rv)\.name\?\?"",AutoSkip/.test(SRC),'no selection path bypasses the gate');
 assert.match(SRC,/if\(KrkrRank\(name\)>0&&KrkrNoKag\(\)\)\{string once=UndoubleChars\(text,2\);if\(once==text\)once=UndoublePrefix\(text\);text=once;/,'doubling undone before the frame is read');
 assert.match(SRC,/if\(!KrkrJoinFlush\)\{string whole=KrkrJoinPiece\(code,name,tp,text,probe\);if\(whole==null\)return;text=whole;\}/,'pieces joined into one line');
 assert.match(SRC,/krkr no-KAG: dialogue stream /,'the stream with whole lines takes the selection');
 assert.match(SRC,/if\(!KrkrNoKagSelfTest\(\)\)throw/,'--self-test covers it');});

/* 2026-12-25 (second start of a KiriKiri 2.2x game: the button hints laid out on the title were chosen as the first line and stood over
   the menu). The behaviour is in KrkrNoKagSelfTest; the pattern itself is checked here on the two texts of that log. */
test('HookBridge: button hints and name lists of a KiriKiri draw stream choose no stream',()=>{
 for(const who of ['c','rv'])assert.ok(SRC.includes('!KrkrDrawnLabels('+who+'.name,text)'),who+': auto-select and rival switch');
 assert.match(SRC,/static bool KrkrDrawnLabels\(string name,string text\)\{return KrkrRank\(name\)>0&&!KrkrNoKag\(\)&&\(EmbedTextPolicy\.Unmarked\(text\)\|\|EmbedTextPolicy\.ConfirmBox\(text\)\);\}/);
 /* 2026-12-25 (VM run, the first thing pressed was "back to the title"): the question of that box became the line and stayed on the title */
 const box=new RegExp(fs.readFileSync(path.join(__dirname,'../native/EmbedTextPolicy.cs'),'utf8').match(/Confirm = new Regex\(@"([^"]+)"\)/)[1]);
 for(const t of ['タイトル画面に戻ります。本当に宜しいですか？','クイックセーブします。宜しいですか？','ゲームを終了しますか？'])assert.ok(box.test(t),t);
 for(const t of ['「データを上書きしてもいいですか？」','いいですか？','　十月もなかばを過ぎたばかりだ。'])assert.ok(!box.test(t),t);
 const policy=fs.readFileSync(path.join(__dirname,'..','native','EmbedTextPolicy.cs'),'utf8');
 const mark=new RegExp(/SentenceMark = new Regex\(@"([^"\r\n]*)"/.exec(policy)[1]);
 for(const label of ['コンフィグを開くコンフィグを開くメッセージウィンドウを隠すセーブロードメッセージ履歴を表示','宇佐美 ハル浅井 花音美輪 椿姫白鳥 水羽浅井 権三'])assert.doesNotMatch(label,mark);
 for(const line of ['　十月もなかばを過ぎたばかりだというのに、その日は','「うん」','――そう'])assert.match(line,mark);
});

test('cold run: Cardinal\'s tape is written to the run folder when it has dialogue',async()=>{const R=require('../services/cold-test-run.cjs'),Tape=require('../core/cardinal/tape.cjs');
 const dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TMP||os.tmpdir(),'krkr-tape-'));Tape.clear();
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.kill=()=>{};
 child.stdin.on('data',b=>{if(String(b).includes('kill'))setImmediate(()=>{child.stdout.end();child.emit('exit',0);});});
 class Hook{configure(){Tape.record('hb',{type:'hookSource',text:'私も頑張らなくちゃ！',sourceName:'tTVPNativeBaseBitmap::DrawText'});}tick(){}stop(){}}
 setImmediate(()=>{child.stdout.write(JSON.stringify({type:'started',pid:7,started:'1'})+'\n');child.stdout.write(JSON.stringify({type:'window',hwnd:'9',w:10,h:10})+'\n');setTimeout(()=>child.stdout.write(JSON.stringify({type:'exited'})+'\n'),40);});
 const r=await R.runOne({exe:'C:/g/orfre.exe',runDir:path.join(dir,'run'),budgetMs:60000},{spawn:()=>child,helper:'ColdDesk.exe',Hook,layout:{native:dir},tick:10});
 assert.equal(r.tapeLines,1);const text=fs.readFileSync(path.join(dir,'run','cardinal-tape.jsonl'),'utf8'),rows=text.trim().split('\n').map(l=>JSON.parse(l));
 assert.equal(rows[0].tape,'megulit.cardinal-tape','versioned header (core/cardinal/tape-file.cjs)');assert.equal(require('../core/cardinal/tape-file.cjs').parse(text).lines,1);
 assert.ok(rows.some(x=>x.hb?.type==='hookSource'&&x.hb.text==='私も頑張らなくちゃ！'));Tape.clear();});
