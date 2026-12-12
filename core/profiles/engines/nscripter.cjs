// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// The interpreter can also use logsp for arbitrary strings. Only the sprite
// identified as the history page in this script is eligible.
function logLayout(draw){
 const t=draw?.engineTable;
 return t?.engine==='nscripter'&&t.show==='29880'&&t.glyph==='2a4b6'&&t.ruby==='20e20'&&t.rubyGlyph==='2121e'
  &&Number.isInteger(t.logSprite)&&t.logSprite>=0&&t.logSprite<1000;
}
module.exports = {engine:'nscripter',logLayout,settings:{source:{scriptSemantics:true},placement:{scriptLayout:true}}};
