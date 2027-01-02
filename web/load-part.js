// SPDX-License-Identifier: GPL-3.0-or-later
/* Loads a part of a page that is fetched after the page itself. One failed load used to leave the part out without a word, and a
   browser answers the same address with the same failure until the app is restarted, so every new try asks under a new address.
   load(query) does the import; wanted() says whether the page still waits for it. Returns null once it does not. */
export async function loadPart(load,wanted){
 for(let n=0;wanted();n++){
  try{const part=await load(n?'?retry='+n:'');return wanted()?part:null;}
  catch(error){console.warn('page part not loaded',error);await new Promise(done=>setTimeout(done,Math.min(300*2**n,8000)));}
 }
 return null;
}
