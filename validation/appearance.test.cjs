const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function fixture(invoke=async()=>{}){const values=new Map(),root={dataset:{},style:{setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)},classList:{toggle(){}}};const source=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8');const fn=source.slice(source.indexOf('function setAppearance('),source.indexOf('\nfunction readerNotice'));const context={appliedUiZoom:1,invoke,torchMonument:null,document:{documentElement:root},model:{preferences:{language:'zh',accent:'#ad1539',themeMode:'dark'},background:{}},messages:{zh:{}},locales:{zh:'zh-CN'},placeBackground(){},backgroundNow:()=>context.model.background};vm.createContext(context);vm.runInContext(fn,context);return {root,values,apply:p=>context.setAppearance({...context.model.preferences,...p})};}
test('appearance selection updates theme, control accent and forced font variables',()=>{const {root,values,apply}=fixture();apply({themeMode:'light',accent:'#398775',fontFamily:'Microsoft YaHei UI'});assert.equal(root.dataset.theme,'light');assert.equal(values.get('--e-red'),'#398775');assert.equal(values.get('--g-zh'),'"Microsoft YaHei UI",sans-serif');assert.equal(values.get('--g-serif'),'"Microsoft YaHei UI",sans-serif');});
test('default font and accent clear custom overrides on a later selection',()=>{const {root,values,apply}=fixture();apply({themeMode:'black',accent:'#398775',fontFamily:'Meiryo'});apply({themeMode:'dark',accent:'#ad1539',fontFamily:''});assert.equal(root.dataset.theme,'dark');assert.equal(values.get('--e-red'),'#c8303c');assert.equal(values.has('--g-zh'),false);assert.equal(values.has('--g-serif'),false);});

test('main window zoom is restored and invoked once per changed preference',()=>{
 const calls=[];
 const {apply}=fixture(async(command,{zoom})=>calls.push([command,zoom]));
 apply({homeFontScale:1});
 apply({homeFontScale:1.3});
 apply({homeFontScale:1.3,themeMode:'light'});
 apply({homeFontScale:0.85});
 apply({homeFontScale:0.85});
 apply({homeFontScale:1});
 assert.deepEqual(calls,[['set_ui_zoom',1.3],['set_ui_zoom',0.85],['set_ui_zoom',1]]);
});

test('main window zoom keeps the legacy home font multiplier at 1',()=>{
 const {values,apply}=fixture();
 apply({homeFontScale:1.3});
 // Home CSS uses var(--home-font-scale,1) for its font multiplier.
 assert.equal(values.get('--home-font-scale')??1,1);
});
