// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Keep the current line and menu short. Language evidence comes from separate
// physical rows in the same script, never the voice, name box or branch echoes.
const text={
 en:['Where are you going?','Go to the gate','Stay here'],
 fr:['Où est le village ?','Nous devons partir maintenant.','Nous ne pouvons pas rester ici.'],
 ko:['지금 떠날까요?','지금 떠난다','마을로 돌아간다'],
 es:['¿Dónde está la salida?','¿Dónde está el pueblo?','No podemos quedarnos aquí.']
};
const story={
 en:'We can go back to the village together.',
 fr:'Nous pouvons rentrer au village ensemble.',
 ko:'우리 같이 마을로 돌아갈 수 있어요.',
 es:'La salida del pueblo está al otro lado de la carretera.'
};
function commands(language,speaker){
 const [body,...choices]=text[language],cmd=(code,...parameters)=>({code,parameters,indent:0});
 return [cmd(250,{name:'日本語の音声'}),cmd(101,'勇者',0,0,2,speaker),cmd(401,body),cmd(102,choices,0),
  cmd(402,0,choices[0]),cmd(121,1,1,true),cmd(402,1,choices[1]),cmd(404),cmd(105,2,false),
  ...Array.from({length:20},()=>cmd(405,story[language])),cmd(0)];
}
module.exports={text,commands};
