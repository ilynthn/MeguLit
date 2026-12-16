// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const ED=require('../../../core/engine-draw.cjs');
const tmp=process.argv[2];if(!tmp)throw new Error('missing task temporary directory');
const t=new ED.KrkrTransport(733173,{tmp});t.flush(ED.settings({draw:{roles:true}}),new Map());process.stdout.write(t.file);
// Use the shipped version profile for the replay. The game must keep its name and backlog even when an embed reply is absent.
const {profileFor}=require('../../../core/profiles/index.cjs');
const release=profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'});
new ED.KrkrTransport(733174,{tmp}).flush(ED.settings(release));
