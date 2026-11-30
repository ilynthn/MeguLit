'use strict';
/* #483 fallback: two quick silent vanishes in a row put the game in the safe mode (read only, no GPU layer, said in the UI) */
const test=require('node:test');
test('two early exits without text select read-only safe mode and keep the GPU layer out',t=>{
 require('./helpers/hook-bridge-replay.cjs').replay(t,'quick-vanish');
});
