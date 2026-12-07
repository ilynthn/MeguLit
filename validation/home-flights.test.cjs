/* 2026-11-13 the home card hand (web/home-hand.js, ten hand/field flights) was retired for the cover strip; this guard keeps it from coming back */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

test('the home page picks games from the cover strip again, not from a card hand',()=>{
 const W=path.join(__dirname,'..','web'),tv=fs.readFileSync(path.join(W,'home-tv.js'),'utf8');
 assert.ok(!tv.includes('createHand')&&!tv.includes('tv-hand'),'no card hand on the home page');assert.ok(tv.includes('tv-chip')&&tv.includes('.tv-rail'),'the strip of covers is the selector');
});
