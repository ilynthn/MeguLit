// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

// Private 1920x1080 captures, with x > 1330 masked before replay.
const frames=process.env.MEGULIT_CALIBRATION_FRAMES;
const probe=process.env.MEGULIT_CALIBRATION_PROBE;
for(const [file,source] of [
 ['yume-pink.png','「んしょっ……ばり重か〜。ライト、ここでよかかな？」'],
 ['koga-orange.png','「はい！　お二人とも、ありがとうございます」'],
])test('current sentence includes its first glyph on '+file,{skip:!frames||!probe},()=>{
 const output=execFileSync(probe,['--image',path.join(frames,file),source],{encoding:'utf8',windowsHide:true});
 const sample=JSON.parse(output.replace(/^\uFEFF/,''));
 assert.equal(sample.valid,true,sample.reason);
 assert.ok(sample.inkLeft>=365&&sample.inkLeft<=395,'first glyph x='+sample.inkLeft);
 assert.ok(sample.inkTop>=880&&sample.inkTop<=900,'first row y='+sample.inkTop);
 assert.ok(sample.inkLeft+sample.width*sample.style.width/100>1200,'matched through the visible end of the line');
 assert.equal(sample.rows,1);
});
