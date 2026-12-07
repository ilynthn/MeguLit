// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* Unity frameworks: which text component of the message window is the dialogue body and which is the name plate
   (docs/engine-unity-embed.md). The reference for native/megulithook/UnityRoles.h: validation/unity-name-hide.test.cjs
   compares the two tables, and resolves this one against the class layouts recorded from the local samples
   (validation/fixtures/engine-sigs/unity-roles.json).

   A framework keeps its text components in named fields of its own component (the owner). The names are the framework's, so
   one row serves every version of it, Mono and IL2CPP alike:
     Utage      AdvUguiMessageWindow: text / textPro -> body, nameText / nameTextPro -> name. A *Pro field holds a
                TextMeshProNovelText whose field textMeshPro is the TMP_Text (Utage 4); Utage 3 has the uGUI fields only
     Naninovel  RevealableTextPrinterPanel: revealableText -> body (the RevealableText itself), authorNamePanel -> name
                (AuthorNameTMProPanel keeps its TextMeshProUGUI in textCompCache)
     Fungus     SayDialog: storyText -> body, nameText -> name (uGUI; a TextMeshPro text set through TextAdapter has no field)
     Utage      AdvUguiSelection: text / textMeshPro -> the label of one option (role choice)
   The owner is met at one of its site methods (the hook reads `this`); a text no row holds keeps the object-name rule
   (an object called name / speaker / author up to two levels above the text). */

/* [framework, assemblies (most likely first), namespace, class, {field: role}, [[site method, argument count]]] */
const OWNERS=[
 ['utage',['Utage','Assembly-CSharp'],'Utage','AdvUguiMessageWindow',{text:'line',textPro:'line',nameText:'name',nameTextPro:'name'},[['OnTextChanged',1]]],
 ['naninovel',['Elringus.Naninovel.Runtime','Naninovel.Runtime','Assembly-CSharp'],'Naninovel.UI','RevealableTextPrinterPanel',{revealableText:'line',authorNamePanel:'name'},
  [['SetMessages',1],['AddMessage',1],['AppendText',1],['SetAuthorNameText',1],['set_PrintedText',1],['set_AuthorNameText',1]]],
 ['fungus',['Assembly-CSharp','Fungus','Fungus.Runtime'],'Fungus','SayDialog',{storyText:'line',nameText:'name'},[['SetCharacterName',2],['SetActive',1]]],
 ['utage',['Utage','Assembly-CSharp'],'Utage','AdvUguiSelection',{text:'choice',textMeshPro:'choice'},[['Init',2]]],
];
/* [namespace, class, field]: a field value of this class is not the text component, its field holds it */
const WRAPPERS=[
 ['Utage','TextMeshProNovelText','textMeshPro'],
 ['Naninovel.UI','AuthorNameTMProPanel','textCompCache'],
];

/* One game's class layouts ({'<namespace>.<class>': {base, fields:[...], methods:['<name>/<argc>', ...]}}) against the table:
   which owner rows it has, the fields each resolves (through the base classes, as the runtime's field lookup does) and the
   site methods it can hook. */
function resolve(classes){
 const fieldsOf=name=>{const out=[];for(let c=classes[name],n=0;c&&n<8;c=classes[c.base],n++)out.push(...c.fields);return out;};
 const rows=[];
 for(const [framework,,ns,klass,fields,sites] of OWNERS){
  const c=classes[ns+'.'+klass];if(!c)continue;
  const have=fieldsOf(ns+'.'+klass),roles={};
  for(const [field,role] of Object.entries(fields))if(have.includes(field))(roles[role]??=[]).push(field);
  rows.push({framework,owner:ns+'.'+klass,roles,sites:sites.filter(([m,n])=>c.methods.includes(m+'/'+n)).map(([m,n])=>m+'/'+n)});
 }
 const wrappers=WRAPPERS.filter(([ns,klass,field])=>fieldsOf(ns+'.'+klass).includes(field)).map(([ns,klass,field])=>ns+'.'+klass+'.'+field);
 return {rows,wrappers};
}

module.exports={OWNERS,WRAPPERS,resolve};
