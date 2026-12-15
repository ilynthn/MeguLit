// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs=require('node:fs'),path=require('node:path');
const rpg=require('./rpgmaker.cjs');

// The name box, Actors, System.locale, plugin parameters and voice names can all
// have a language of their own. Parse the bare event files so \N[n] stays empty.
function* eventFiles(dir){
 for(const name of fs.readdirSync(dir).filter(rpg.test)){
  yield {name,...rpg.parse(fs.readFileSync(path.join(dir,name)))};
 }
}

// These are positive clues in dialogue, not a list of allowed game languages.
// In particular, the Latin, Cyrillic, Arabic and Han scripts alone do not name a
// language. Use separate words in context, not substrings of names or filenames.
const clues={
 en:'the this that these those my your you we they our their them us here there where what when why how who she did if and but are have has were will would must should can please now hello yes leave stay go back with from into welcome morning world return want help door open close enter',
 fr:'je vous nous il ils elles elle et est sont suis avez avons où ici maintenant dans une pas pour avec cette mon votre notre les des aux bonjour merci oui partir chemin monde veux faire allons voulez porte',
 es:'los las tú yo dónde están estoy eres hay aquí ahora nosotros ellos una del qué cómo tienes puedo quiero gracias hola sí salida quieres hacer pueblo puerta volver buscar',
 de:'ich wir ihr sie mir mich dich uns ist sind bist habe haben jetzt nicht nach wo wie und der die das den ein eine mit für gehen danke nein guten tag hallo welt zurück',
 pt:'você vocês nós são estou onde aqui agora não muito uma com quero obrigado obrigada olá sim voltar',
 it:'io noi voi sono siamo sei dove adesso questo questa gli della mondo cosa voglio andare grazie ciao sì',
 nl:'ik wij jij jullie mijn jouw dit dat zijn heb waar wat niet het een van naar met voor gaan dank nee',
 pl:'jest jestem jesteśmy gdzie teraz tutaj nie tak już się mnie żeby jak mogę możemy proszę dziękuję wrócić',
 tr:'sen biz siz nerede şimdi burada için nasıl değil bir yok daha geri gitmek istiyorum evet hayır teşekkür',
 id:'aku kamu kita saya anda mereka tidak ini itu sudah apa dimana mana sekarang sini pergi kembali dengan yang iya ya terima kasih',
 vi:'tôi bạn chúng ta không này đó đang là có đi về ở đâu bây giờ hãy được một rồi cảm ơn',
 ru:'привет мир я ты куда идём всегда теперь это что как где здесь сейчас нам мне тебя мы она он уже надо можно пора да нет домой спасибо здравствуй',
 uk:'привіт світ це що як тут зараз мені тобі вам ми він вона треба можна вже так ні додому дякую',
 ar:'أنا نحن هذا هذه أين هنا الآن ماذا كيف هناك إلى على من في لا نعم شكرا',
 fi:'minä sinä me on missä mitä voin nyt täällä tämä ei kyllä kiitos olen päivä takaisin',
 sv:'jag vi är det här och ska inte nu nej tack tillbaka',
 hi:'मैं तुम हम यहाँ कहाँ क्या अब है हैं हो नहीं हाँ चलो जाना मुझे तुम्हें',
};
// These words can corroborate an explicit clue, even when the small lists
// above have no entry for another language that also uses the word.
const context={
 en:'i am it he do to of in for or is was no village come',
 fr:'tu le la du de un non en qui que village',
 es:'el la de no un y en por al mi es está estamos con para vamos mundo ir',
 de:'du hier was ja',pt:'está estamos vamos para que como posso mundo de',
 it:'qui non per con come posso',nl:'is ben hier de',tr:'ben var',sv:'du var ja',
};
const words=new Map();
for(const table of [clues,context]){
 for(const [lang,list] of Object.entries(table))for(const word of list.split(' ')){
  if(!words.has(word))words.set(word,[]);
  words.get(word).push({lang,clue:table===clues});
 }
}

const resource=/^[a-z0-9]+_[\w-]+$|\.(?:ogg|wav|mp3|m4a|png|jpe?g|webp|json)\b|^(?:[a-z]:|https?:|\.{0,2}|audio|img|data|movies|fonts|vo)[/\\]/i;
const kana=/[\p{Script=Hiragana}\p{Script=Katakana}]/u;
function observe(text,found){
 for(const row of text.normalize('NFKC').split(/\r?\n/)){
  const line=row.replace(/<[^<>]*>/g,' ').split(/\s+/).filter(w=>!resource.test(w)).join(' ');
  if(/[\p{Script=Hiragana}\p{Script=Katakana}].*[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line))found.add('ja');
  for(const part of line.split(/[\p{P}\s]+/u)){
   if(!kana.test(part)&&/\p{Script=Han}{2}/u.test(part)&&/[你您们們吗嗎这這哪没沒说說还還谁誰吧呢谢謝请請怎]/u.test(part))found.add('zh');
  }
  if(/\p{Script=Hangul}{2}/u.test(line))found.add('ko');
  if(/\p{Script=Thai}{4}/u.test(line))found.add('th');
  if(/\p{Script=Greek}{4}/u.test(line))found.add('el');
  if(/\p{Script=Georgian}{4}/u.test(line))found.add('ka');
  if(/\p{Script=Armenian}{4}/u.test(line))found.add('hy');

  // Shared words ('la', 'con', 'non', ...) can corroborate, never decide.
  const hits=new Map(),specific=new Set();
  for(const word of new Set(line.toLowerCase().match(/[\p{L}\p{M}]+/gu))){
   const candidates=words.get(word);
   if(!candidates)continue;
   for(const {lang,clue} of candidates){
    if(clue)specific.add(lang);
    hits.set(lang,(hits.get(lang)||0)+1);
   }
  }
  for(const lang of specific)if(hits.get(lang)>=2)found.add(lang);
 }
}

// A single directory represents one installed track. Report conflicting evidence
// separately, never turn a majority language into a selectable edition. Callers
// which already compared event files may pass {dir,scenes:[{name,...parse(buf)}]}.
function evidence(input){
 const found=new Set();
 try{
  const scenes=typeof input==='string'?eventFiles(input):input.scenes;
  for(const {name,keys,lines} of scenes){
   if(!rpg.test(name))continue;
   const choices=new Map();
   for(const [i,key] of keys.entries()){
    const match=/^((?:[et]\d+\.p\d+|c\d+)):([msc])#\d+$/.exec(key);
    if(!match||typeof lines[i]!=='string')continue;
    const text=lines.unexpanded?.get(i)??lines[i];
    if(match[2]==='c'){
     const group=match[1];
     if(!choices.has(group))choices.set(group,[]);
     choices.get(group).push(text);
    }else observe(text,found);
   }
   for(const options of choices.values())observe(options.join(' '),found);
  }
 }catch{return {language:'',languages:[]};}
 const languages=[...found].sort();
 return {language:languages.length===1?languages[0]:'',languages};
}
module.exports={evidence};
