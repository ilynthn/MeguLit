'use strict';
// "译文行用游戏自己画" (user, 2026-11-09): with the per-work switch on, the hook bridge holds a
// dialogue line, MeguLit translates it and the translation is written back so the game draws Chinese in its own box.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs');

/* 2026-12-10 (owner: the game never draws MeguLit's text): the 译文由游戏自己显示 switch is gone. A work saved with it on is read and the
   value dropped; the line is still hidden while MeguLit draws (cover on), and the bridge is never told to translate. */
test('an old saved embedTranslation is read and dropped; nothing is left that writes a translation into the game',()=>{
 for(const file of ['../core/game-style.js','../web/reader/modules/game-style.js']){const s=require(file);assert.equal(s.clean({embedTranslation:true}).embedTranslation,undefined);}
 for(const file of ['../core/game-profile.js','../web/reader/modules/game-profile.js'])assert.ok(!require(file).embedKeys.includes('embedTranslation'));
 const {h}=hook();assert.equal(h.embedReply,undefined);assert.equal(h.syncEmbedMode,undefined);
 const {Reader}=require('../services/reader.cjs');assert.equal(Reader.prototype.embedTranslate,undefined);assert.equal(Reader.prototype.drawEmbed,undefined);
});

function hook(){const events=[],sent=[];const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>0);h.trace=()=>{};h.send=m=>sent.push(m);return {h,events,sent};}

test('the native bridge holds the line, answers with the translation, and lets the original through on timeout',()=>{
 const cs=fs.readFileSync(path.join(__dirname,'..','native','HookBridge.cs'),'utf8');
 assert.match(cs,/Emit\(new\{type="embedRequest",id=id,text=text\}\)/);
 assert.match(cs,/new Timer\(_=>FinishEmbed\(id,null,true\),null,\(int\)TranslateGiveUpMs,Timeout\.Infinite\)/);
 assert.match(cs,/type=="embedReply"/);assert.match(cs,/TranslateMode\?TranslateWaitMs:HideWaitMs/);assert.match(cs,/const uint TranslateWaitMs=150,TranslateGiveUpMs=110;/,'translate mode never holds the game thread longer than a short budget (2026-11-20 lip sync)');assert.match(cs,/new Timer\(_=>FinishEmbed\(id,null,true\),null,\(int\)TranslateGiveUpMs/,'a late translation hides the line instead of freezing the game');assert.doesNotMatch(cs,/4000u:HideWaitMs|,3700,Timeout/);assert.match(cs,/embed answer ms <1:/,'bridge answer time is reported');assert.match(cs,/const uint HideWaitMs=100;/,'hide mode waits at most about 100 ms (2026-11-19 embed wait)');
});

// Chinese-patched game read in Japanese (original-text import): the patch's own line becomes the translation, ready
// before the page asks, with no translation service call (zero-latency bilingual from an existing 汉化).
test('a matched patch line is cached as the translation of its Japanese original',async()=>{
 const {h,events}=hook();h.originalText={resolve:()=>({status:'exact',method:'unique',indices:[3],japanese:'おはよう、春希',captured:'早上好，春希',alreadyJapanese:false})};
 assert.equal(h.originalTextFor('早上好，春希'),'おはよう、春希');
 assert.deepEqual(events.find(e=>e.type==='hookPatchTranslation'),{type:'hookPatchTranslation',japanese:'おはよう、春希',chinese:'早上好，春希'});
 const {Reader}=require('../services/reader.cjs'),r=Object.create(Reader.prototype);let calls=0;
 Object.assign(r,{root:'Z:/no-root',runtime:{},translator:()=>({translate:async()=>{calls++;return 'x';}})});
 r.embedCached('おはよう、春希','早上好，春希');
 assert.equal(r.embedCached('おはよう、 春希'),'早上好，春希','whitespace does not matter');assert.equal(calls,0);
});

test('CLANNAD diagnostic script labels with no pairing result do not throw, and the next paired line still resolves',()=>{
 const {h,events}=hook(),traces=[];h.trace=t=>traces.push(t);h.originalText={kind:'patch',resolve:text=>text==='雪…'?{status:'exact',indices:[9094],translation:'雪…'}:null};
 for(const text of ['tret','seen0414','《渚の名前》《秋生の名前》《'])assert.equal(h.originalTextFor(text),text);
 assert.deepEqual(events.filter(e=>e.type==='hookPatchTranslation'),[]);
 assert.equal(traces.some(t=>t.startsWith('original-text error ')),false);
 assert.equal(h.originalTextFor('雪…'),'雪…');
 assert.deepEqual(events.find(e=>e.type==='hookPatchTranslation'),{type:'hookPatchTranslation',japanese:'雪…',chinese:'雪…',machine:false});
});
