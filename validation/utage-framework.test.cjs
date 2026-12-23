// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const registry=require('../services/original-engines/registry.cjs');
const Profiles=require('../core/profiles/index.cjs');
const Draw=require('../core/engine-draw.cjs');
const {UnityTextPath}=require('../core/text-paths-unity.cjs');

test('an unlisted Utage game reads its scenario tables and requests choices and UI roles',t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'utage-framework-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const managed=path.join(folder,'Example_Data','Managed');
 fs.mkdirSync(managed,{recursive:true});
 fs.writeFileSync(path.join(managed,'Utage.dll'),'');
 const engine=registry.engineOf(folder).name;
 assert.equal(registry.readersFor(folder)[0],'utage');
 const profile=Profiles.profileFor({engine,exe:'NovelExample.exe'});
 const writes=[],unity=new UnityTextPath({});
 unity.sock={write:line=>writes.push(line)};
 unity.drawConfig(Draw.settings(profile));
 assert.deepEqual(writes,['DRAW roles=1 embed=0 zh=1 unityBacklog=1\n']);
 assert.equal(profile.engine,'unity');
 assert.equal(Profiles.profileFor({engine:'unity'}).draw.roles,false);
});
