// SPDX-License-Identifier: GPL-3.0-or-later
//! Siglus compiled message operands. The read-flag directory links output and selection
//! commands to their original .ss source lines, including commands expanded from macros.
use crate::frame::read;
use crate::model::{Choice, ChoiceOption, ColorSpan, Control, Effect, Kind, Line, MessageWindow, RubySpan, Script};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::io::BufRead;

#[path="siglus_semantics.rs"]
mod fields;

const INT: i32 = 10;
const STR: i32 = 20;
fn word(bytes: &[u8], at: usize) -> Option<i32> {
    Some(i32::from_le_bytes(bytes.get(at..at+4)?.try_into().ok()?))
}
fn natural(bytes: &[u8], at: usize) -> Option<usize> {word(bytes,at)?.try_into().ok()}

struct Scene<'a> {
    code: &'a [u8],
    labels: &'a [u8],
    strings: Vec<String>,
    names: HashSet<usize>,
    flags: Vec<usize>,
    source: Vec<&'a str>,
}
impl<'a> Scene<'a> {
    fn open(data: &'a [u8], source: &'a str) -> Option<Self> {
        let field=|i| natural(data,4*i);
        let array=|i,n| data.get(field(i)?..field(i)?.checked_add(field(n)?.checked_mul(4)?)?);
        let code=data.get(field(1)?..field(1)?.checked_add(field(2)?)?)?;
        let index=data.get(field(3)?..field(3)?.checked_add(field(4)?.checked_mul(8)?)?)?;
        let pool=data.get(field(5)?..)?;
        let mut strings=Vec::new();
        for (i,entry) in index.chunks_exact(8).enumerate() {
            let pos=natural(entry,0)?.checked_mul(2)?;
            let raw=pool.get(pos..pos.checked_add(natural(entry,4)?.checked_mul(2)?)?)?;
            let words:Vec<u16>=raw.chunks_exact(2).map(|p|u16::from_le_bytes([p[0],p[1]]) ^
                (i as u16).wrapping_mul(0x7087)).collect();
            strings.push(String::from_utf16(&words).ok()?);
        }
        let names=array(29usize,30usize)?.chunks_exact(4).filter_map(|b|natural(b,0)).collect();
        let flags=array(31usize,32usize)?.chunks_exact(4).map(|b|natural(b,0)).collect::<Option<_>>()?;
        let labels=array(7usize,8usize).unwrap_or_default();
        Some(Self{code,labels,strings,names,flags,source:source.lines().collect()})
    }
    fn source_line(&self, flag: i32) -> Option<(usize,&str)> {
        let &n=self.flags.get(usize::try_from(flag).ok()?)?;
        let line=self.source.get(n.checked_sub(1)?)?.trim();
        if line.is_empty() || line.starts_with([';', '#']) || line.starts_with("//") {return None;}
        Some((n,line))
    }
}

// CD_COMMAND carries a separate source/read-flag index on message commands.
// It is an operand, not the player's read state and not another opcode.
fn has_flag(id:i32)->bool {
    matches!(id,12|18|19|76|77|90|91|100..=102|127|157)
}

// Parameter lists include nested lists of argument forms. Count the outstanding
// forms iteratively so a malformed scene cannot force unbounded recursion.
fn form_end(code:&[u8], mut p:usize)->Option<usize> {
    let mut count=natural(code,p)?; p+=4;
    while count>0 {
        let form=word(code,p)?; p+=4;
        count-=1;
        if form == -1 {
            count=count.checked_add(natural(code,p)?)?;
            p+=4;
        }
    }
    Some(p)
}

// Walk the instructions outside the literal message subset, including nested
// expressions. Never resume a search inside an operand or a truncated command.
fn skip(code:&[u8], at:usize, elements:&mut Vec<Option<i32>>)->Option<(usize,Option<i32>)> {
    let mut p=at+1;
    let mut dynamic=None;
    match code[at] {
        0|6|9|50..=52=>{}
        1=>{elements.clear();p+=4;}
        2|7=>p+=8,
        3|4|16..=18|49=>p+=4,
        5=>{elements.pop();}
        8=>{
            let id=if code.get(p)==Some(&2) && word(code,p+1)==Some(INT) {word(code,p+5)} else {None};
            elements.push(id);
        }
        19|20=>p=form_end(code,p+4)?,
        21=>p=form_end(code,p)?,
        32=>{elements.pop();p+=12;}
        33=>p+=5,
        34=>p+=9,
        48=>{
            dynamic=elements.pop().flatten();
            p=form_end(code,p+4)?;
            let named=natural(code,p)?;
            p=p.checked_add(8)?.checked_add(named.checked_mul(4)?)?;
            if dynamic.is_some_and(has_flag) {p=p.checked_add(4)?;}
        }
        _=>return None, // CD_EOF, or unsupported bytecode
    }
    (p<=code.len()).then_some((p,dynamic))
}

// A direct call has an element point, the global element code and typed literal pushes.
// Require the call's own (reversed) argument forms. Only the offline
// SELBTN decoder also accepts its named arguments and checks their forms.
struct Call { id:i32, member:Option<i32>, args:Vec<(i32,i32)>, end:usize }
fn call(code:&[u8], at:usize, detailed:bool) -> Option<Call> {
    if code.get(at..at+2)?!=[8,2] || word(code,at+2)?!=INT {return None;}
    let id=word(code,at+6)?;
    if !matches!(id, 8|11..=19|21|61|62|68|76|77|90|91|93|100..=102|115|156)
        && !(detailed && matches!(id,0|1|54|55|74|85|99|145)) {return None;}
    let mut p=at+10;
    let member=if id==145 {
        if code.get(p)!=Some(&2)||word(code,p+1)!=Some(INT){return None;}
        p+=9;
        Some(word(code,p-4)?)
    } else {None};
    let mut args=Vec::new();
    while code.get(p)==Some(&2) {
        args.push((word(code,p+1)?,word(code,p+5)?)); p+=9;
    }
    if code.get(p)!=Some(&48) || natural(code,p+5)?!=args.len() {return None;}
    let variant=natural(code,p+1)?;
    let shape=match id {
        8=>variant==1 && matches!(args.as_slice(),[(INT,_)]),
        11|13..=15|21|62|93|115=>variant==0 && args.is_empty(),
        12=>matches!((variant,args.as_slice()),(0,[(INT,_)])|(1,[(STR,_)])),
        16|17|68=>variant==args.len() && variant<=if id==16 {2} else {1} && args.iter().all(|a|a.0==INT),
        18|90|91=>variant<=1 && args.len()==variant+1 && args.iter().all(|a|a.0==INT),
        61=>matches!((variant,args.as_slice()),(0,[])|(1,[(STR,_)])),
        156=>variant==0 && matches!(args.as_slice(),[(STR,_)]),
        _=>true,
    };
    if !shape {return None;}
    p+=9;
    for (form,_) in args.iter().rev() {if word(code,p)?!=*form {return None;} p+=4;}
    let named=natural(code,p)?;
    if named!=0 {
        if !detailed||!matches!(id,76|77)||named>args.len()||named>5 {return None;}
        let mut seen=0u8;
        for (form,_) in args.iter().rev().take(named) {
            p+=4;
            let key=word(code,p)?;
            let expected=match key {0|1|3=>INT,2=>STR,4 if id==76=>INT,_=>return None};
            if *form!=expected||seen&(1<<key)!=0 {return None;}
            seen|=1<<key;
        }
        args.truncate(args.len()-named);
    }
    let result=word(code,p+4)?;
    if detailed&&!fields::valid_call(id,member,variant,&args,result){return None;}
    if has_flag(id) {word(code,p+8)?;}
    Some(Call{id,member,args,end:p+8})
}

#[derive(Deserialize,Default)]
#[serde(default)]
struct Settings {names:HashMap<String,String>,gameexe:String,fields:bool}
fn palette(ini:&str) -> HashMap<i32,String> {
    let mut colors=HashMap::new();
    for line in ini.lines() {
        let Some((key,values))=line.split("//").next().unwrap_or("").split_once('=') else {continue;};
        let Some(i)=key.trim().strip_prefix("#COLOR_TABLE.").and_then(|v|v.parse().ok()) else {continue;};
        let rgb:Vec<_>=values.split(',').map(|v|v.trim().parse::<u8>()).collect();
        if let [Ok(r),Ok(g),Ok(b)]=rgb.as_slice() {colors.insert(i,format!("#{r:02x}{g:02x}{b:02x}"));}
    }
    colors
}

#[derive(Clone,Default)]
struct Window { geometry:MessageWindow, size:Option<u32> }

fn windows(ini:&str)->HashMap<i32,Window> {
    let mut result=HashMap::<i32,Window>::new();
    for line in ini.lines() {
        let Some((key,value))=line.split("//").next().unwrap_or("").split_once('=') else {continue;};
        let Some((id,field))=key.trim().strip_prefix("#MWND.").and_then(|s|s.split_once('.')) else {continue;};
        let Ok(id)=id.parse::<i32>() else {continue;};
        let window=result.entry(id).or_default();
        match field {
            "WINDOW_POS"=>{
                if let Some((x,y))=value.split_once(',') {
                    window.geometry.x=x.trim().parse().ok();
                    window.geometry.y=y.trim().parse().ok();
                }
            }
            "WINDOW_SIZE"=>{
                if let Some((w,h))=value.split_once(',') {
                    window.geometry.w=w.trim().parse().ok();
                    window.geometry.h=h.trim().parse().ok();
                }
            }
            "MOJI_SIZE"=>window.size=value.trim().parse().ok().filter(|s|*s>0),
            "NOVEL_MODE"=>window.geometry.kind=(value.trim()=="1").then(||"nvl".to_owned()),
            _=>{}
        }
    }
    result
}

#[derive(Default)]
struct Page {
    line:Line,
    pending_voice:Option<(i32,Option<i32>)>,
    len:usize,
    // Inherit the window default, explicitly set a size, or invalidate it on a dynamic SIZE.
    size:Option<Option<u32>>,
    color:Option<String>,
    ruby:Option<(usize,String)>,
    timed:bool,
    after:Vec<Line>,
}
impl Page {
    fn append(&mut self, text:&str, window:Option<&Window>) {
        if text.is_empty(){return;}
        let geometry=window.map(|w|&w.geometry);
        if self.len==0 {
            self.line.window=geometry.cloned();
        } else if self.line.window.as_ref()!=geometry {
            self.line.window=None;
        }
        let end=self.len+text.encode_utf16().count();
        if let Some(size)=self.size.unwrap_or_else(||window.and_then(|w|w.size)) {
            let value=size.to_string();
            match self.line.effects.last_mut() {
                Some(span) if span.end==self.len && span.kind=="size" && span.value==value=>span.end=end,
                _=>self.line.effects.push(Effect{start:self.len,end,kind:"size".into(),value}),
            }
        }
        if let Some(color)=&self.color {
            self.line.colors.push(ColorSpan{start:self.len,end,color:color.clone()});
        }
        self.line.text.push_str(text); self.len=end;
    }
    fn end_ruby(&mut self) {
        let Some((start,reading))=self.ruby.take() else {return;};
        if start>=self.len {return;}
        let base:Vec<_>=self.line.text.encode_utf16().skip(start).collect();
        self.line.ruby.push([String::from_utf16_lossy(&base),reading.clone()]);
        self.line.readings.push(RubySpan{start,end:self.len,reading});
    }
    fn control(&mut self,kind:&str) {
        if self.len>0 {self.line.controls.push(Control::new(self.len, kind));}
    }
    fn set_name(&mut self,script:&mut Script,tag:&str,settings:&Settings) {
        // A KOE can precede CD_NAME when the previous line had no R. Its voice
        // belongs to the following CD_TEXT, never to the text being flushed here.
        if self.len>0 {
            let pending=self.pending_voice.take();
            self.finish(script);
            self.pending_voice=pending;
        }
        self.line.speaker_id=settings.names.contains_key(tag).then(||tag.to_owned());
        let shown=settings.names.get(tag).map_or(tag,String::as_str);
        self.line.speaker=(!shown.is_empty() && !shown.contains(['％','%'])).then(||shown.to_owned());
    }
    fn message(&mut self,text:&str,window:Option<&Window>,source:&str) {
        let source_voice=voice(source);
        if let Some((id,owner))=self.pending_voice.take() {
            // Source annotations may retain leading zeros. Keep them only for
            // the same recording, so they cannot reassign the compiled owner.
            self.line.voice=Some(source_voice.filter(|v|v.parse().ok()==Some(id)).unwrap_or_else(||id.to_string()));
            self.line.voice_owner=owner.map(|n|n.to_string());
        } else if let Some(v)=source_voice {
            if self.line.voice.as_ref().and_then(|s|s.parse::<u32>().ok())!=v.parse().ok() {
                self.line.voice_owner=None;
            }
            self.line.voice=Some(v);
        }
        self.append(text,window);
        self.timed=!text.is_empty();
    }
    fn finish(&mut self,script:&mut Script) {
        if !self.line.text.trim().is_empty() {
            if let [span]=self.line.effects.as_slice() {
                if span.kind=="size" && span.start==0 && span.end==self.len {
                    self.line.size=span.value.parse().ok();
                    self.line.effects.clear();
                }
            }
            self.line.index=script.lines.len() as u32;
            self.line.kind=Some(if self.line.speaker.is_some() || self.line.text.starts_with(['「','『']) {
                Kind::Dialogue
            } else {Kind::Narration});
            if let Some(name)=&self.line.speaker {
                self.line.aliases.push(format!("【{name}】{}",self.line.text));
            }
            script.lines.push(std::mem::take(&mut self.line));
        }
        for mut line in self.after.drain(..) {
            line.index=script.lines.len() as u32;
            script.lines.push(line);
        }
        *self=Self::default();
    }
}

fn voice(line:&str) -> Option<String> {
    let n=line.trim_start_matches('@').split_once('(')?;
    if !n.0.eq_ignore_ascii_case("koe") && !n.0.eq_ignore_ascii_case("exkoe"){return None;}
    let value=n.1.split([',',')']).next()?.trim();
    (!value.is_empty() && value.bytes().all(|b|b.is_ascii_digit())).then(||value.to_owned())
}

// For a decorated selbtn list, the immediate switch on its result names the authored
// button indices. Titles can append layout-only labels to position the visible buttons.
fn targets(source:&[&str], n:usize) -> Option<Vec<(usize,String)>> {
    let (var,_)=source.get(n-1)?.split_once('=')?;
    let var=var.trim();
    let mut cases=Vec::new();
    let mut found=false;
    for raw in &source[n..] {
        let t=raw.split("//").next()?.trim();
        if !found {
            if t.starts_with('#') || t.starts_with('}') {return None;}
            if let Some((cmd,rest))=t.split_once('(') {
                if cmd.trim().eq_ignore_ascii_case("switch") {
                    if rest.split_once(')')?.0.trim()!=var{return None;}
                    found=true;
                }
            }
        } else if t.starts_with('}') {break;}
        else if let Some(t)=t.strip_prefix("case(") {
            let (idx,body)=t.split_once(')')?;
            cases.push((idx.trim().parse().ok()?,body.trim().strip_prefix("goto")?.trim().to_owned()));
        } else if !t.is_empty(){return None;}
    }
    (!cases.is_empty()).then_some(cases)
}

// Some menus use ordinary buttons followed by repeated, positioned placeholders.
// Unlike a switch, an IF dispatch can leave one of the real buttons as fallthrough.
fn layout_if_target(source:&[&str], n:usize, buttons:usize)->Option<(usize,String)> {
    let (var,_)=source.get(n-1)?.split_once('=')?;
    let mut rows=source[n..].iter().map(|raw|raw.split("//").next().unwrap_or("").trim());
    rows.find(|row|*row==")")?;
    let first=rows.find(|row|!row.is_empty())?;
    let (cmd,test)=first.split_once('(')?;
    if !cmd.trim().eq_ignore_ascii_case("if") {return None;}
    let (test,block)=test.split_once(')')?;
    let (lhs,index)=test.split_once("==")?;
    let index=index.trim().parse::<usize>().ok()?;
    if lhs.trim()!=var.trim() || block.trim()!="{" || index>=buttons {return None;}
    let mut depth=1;
    for row in rows {
        if row.starts_with('}') {
            depth-=1;
            if depth==0 {break;}
        }
        if depth==1 {
            if let Some(label)=row.strip_prefix("goto ").map(str::trim).filter(|label|label.starts_with('#')) {
                return Some((index,label.to_owned()));
            }
        }
        if row.ends_with('{') {depth+=1;}
    }
    None
}

fn options(call:&Call,scene:&Scene,n:usize)->Option<Vec<ChoiceOption>> {
    let labels:Vec<_>=call.args.iter().filter(|a|a.0==STR).map(|a|scene.strings.get(a.1 as usize)).collect::<Option<_>>()?;
    if labels.is_empty(){return None;}
    let branches=targets(&scene.source,n);
    if let Some(first_position)=call.args.iter().position(|a|a.0!=STR).filter(|_|branches.is_none()) {
        let buttons=first_position.checked_sub(1)?;
        let tail=&call.args[buttons..];
        let chunks=tail.chunks_exact(3);
        if buttons==0 || chunks.len()<2 || !chunks.remainder().is_empty() || !chunks.into_iter().all(|chunk|
            chunk[0].0==STR && scene.strings.get(chunk[0].1 as usize)==Some(labels[buttons]) &&
            chunk[1].0==INT && chunk[2].0==INT && chunk[1..]==tail[1..3]) {return None;}
        let (index,destination)=layout_if_target(&scene.source,n,buttons)?;
        return Some(labels[..buttons].iter().enumerate().map(|(i,label)|ChoiceOption{
            text:(*label).clone(),target:(i==index).then(||destination.clone()),..Default::default()
        }).collect());
    }
    let mut result=Vec::new();
    for (i,label) in labels.into_iter().enumerate() {
        let target=branches.as_ref().and_then(|cases|cases.iter().find(|(id,_)|*id==i)).map(|(_,s)|s.clone());
        if branches.is_none()||target.is_some(){result.push(ChoiceOption{text:label.clone(),target,..Default::default()});}
    }
    (!result.is_empty()).then_some(result)
}

fn parse_scene(name:String,scene:&Scene,settings:&Settings,colors:&HashMap<i32,String>,windows:&HashMap<i32,Window>)->Option<Script> {
    let code=scene.code;
    let mut script=Script{name,active:true,..Default::default()};
    let mut page=Page::default();
    let mut window:Option<Window>=None;
    let mut elements=Vec::new();
    let mut history=fields::History::default();
    // A branch may enter halfway through a sequence of history writes or
    // skip the message a following wait would otherwise belong to.
    let joins:HashSet<_>=if settings.fields {
        scene.labels.chunks_exact(4).filter_map(|b|natural(b,0)).collect()
    } else {HashSet::new()};
    let mut statement=0;
    let mut p=0;
    while p<code.len() {
        if settings.fields && joins.contains(&p) {
            history=fields::History::default();
            page.timed=false;
        }
        if code[p]==8 {
            if let Some(call)=call(code,p,settings.fields) {
                if settings.fields {
                    history.command(&mut page,&mut script,scene,&call,p);
                }
                let value=call.args.first().copied();
                match call.id {
                    8=>{
                        window=match call.args.as_slice() {
                            [(INT,n)] if *n>=0=>{
                                let mut chosen=windows.get(n).cloned().unwrap_or_default();
                                chosen.geometry.id=Some(n.to_string());
                                Some(chosen)
                            }
                            _=>None,
                        };
                        page.size=None;
                    }
                    11|14|93|115=>{
                        if matches!(call.id,14|115) {page.control("wait");}
                        if call.id==115 {page.control("page");}
                        if call.id!=93 {page.control("clear");}
                        page.finish(&mut script);
                    }
                    12=>{
                        let flag=word(code,call.end)?;
                        if let Some((_,line))=scene.source_line(flag) {
                            let text=match value {
                                Some((STR,i))=>scene.strings.get(i as usize).cloned(),
                                Some((INT,n))=>Some(n.to_string()),
                                _=>None,
                            };
                            if let Some(t)=text {
                                if page.line.id.is_empty() {page.line.id=format!("{}#{flag}@{p}",script.name);}
                                page.message(&t,window.as_ref(),line);
                            }
                        }
                    }
                    13|21=>page.control("wait"),
                    15|62 if page.len>0=>page.append("\n",window.as_ref()),
                    16=>page.size=match call.args.as_slice() {
                        []=>None,
                        [(INT,n)] if *n>0=>Some(Some(*n as u32)),
                        _=>Some(None),
                    },
                    17 => page.color=value.and_then(|(f,v)|(f==INT).then(||colors.get(&v).cloned()).flatten()),
                    61 => {
                        page.end_ruby();
                        if let Some((STR,id))=value {page.ruby=Some((page.len,scene.strings.get(id as usize)?.clone()));}
                    }
                    // KOE(koe_no, chara_no) identifies a character, not a mixer channel.
                    18|90|91=>page.pending_voice=match call.args.as_slice() {
                        [(INT,v)] if *v>=0=>Some((*v,None)),
                        [(INT,v),(INT,owner)] if *v>=0=>Some((*v,(*owner>=0).then_some(*owner))),
                        _=>None,
                    },
                    68=>page.pending_voice=None,
                    156=>if let Some((STR,i))=value {
                        if let Some(tag)=scene.strings.get(i as usize) {page.set_name(&mut script,tag,settings);}
                    },
                    19|76|77|100..=102 => {
                        page.finish(&mut script);
                        let flag=word(code,call.end)?;
                        if let Some(options)=scene.source_line(flag).and_then(|(n,_)| {
                            if settings.fields && matches!(call.id,76|77) {
                                fields::buttons(&call,scene,n,statement,p,&script.name)
                            } else {options(&call,scene,n)}
                        }) {
                            script.choices.push(Choice{id:format!("{}#{flag}@{p}/choices",script.name),
                                after:script.lines.len() as i64-1,options,..Default::default()});
                        }
                    }
                    _=>{}
                }
                p=call.end+if has_flag(call.id) {4} else {0};continue;
            }
        }
        if settings.fields {
            if code[p]==1 {statement=p+5;}
            else if code[p]!=3||word(code,p+1)!=Some(0) {history=fields::History::default();}
            if matches!(code[p],16..=21) {page.timed=false;}
        }
        if code[p]==2 && word(code,p+1)==Some(STR) {
            match (code.get(p+9),natural(code,p+5)) {
                (Some(50),Some(id)) if scene.names.contains(&id) && id<scene.strings.len() => {
                    page.set_name(&mut script,scene.strings.get(id)?,settings);
                    p+=10;continue;
                }
                (Some(49),Some(id)) if id<scene.strings.len() => {
                    let flag=word(code,p+10)?;
                    if let Some((_,line))=scene.source_line(flag) {
                        if page.line.id.is_empty() {page.line.id=format!("{}#{flag}@{p}",script.name);}
                        page.message(&scene.strings[id],window.as_ref(),line);
                    }
                    page.pending_voice=None;
                    p+=14;continue;
                }
                _=>{}
            }
        }
        // A branch can skip the last window assignment. Do not carry that number
        // across a transfer of control or an unresolved set_mwnd(expression).
        if matches!(code[p],16..=21) {window=None;page.pending_voice=None;}
        if code[p]==49 {page.pending_voice=None;}
        let Some((next,dynamic))=skip(code,p,&mut elements) else {break;};
        match dynamic {
            Some(8)=>{window=None;page.size=None;}
            Some(16)=>page.size=Some(None),
            Some(17)=>page.color=None,
            Some(12|18|68|90|91)=>page.pending_voice=None,
            Some(61)=>page.end_ruby(),
            _=>{}
        }
        p=next;
    }
    page.finish(&mut script);
    Some(script)
}

pub fn parse(mut input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    let settings:Settings=serde_json::from_slice(&read(&mut input)?)?;
    let colors=palette(&settings.gameexe);
    let windows=windows(&settings.gameexe);
    let mut scripts=Vec::new();
    while !input.fill_buf()?.is_empty(){
        let name=String::from_utf8(read(&mut input)?)?;
        let dat=read(&mut input)?;
        let source=String::from_utf8(read(&mut input)?)?;
        let Some(scene)=Scene::open(&dat,&source) else{continue;};
        let Some(script)=parse_scene(name,&scene,&settings,&colors,&windows) else{continue;};
        if !script.lines.is_empty()||!script.choices.is_empty(){scripts.push(script);}
    }
    Ok(scripts)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn siglus_name_tag_remains_separate_from_a_hidden_label() {
        let mut code=Vec::new();
        for (i,op) in [(0i32,50),(1,49)] {
            code.push(2);code.extend(STR.to_le_bytes());code.extend(i.to_le_bytes());code.push(op);
        }
        code.extend(0i32.to_le_bytes());
        let scene=Scene{code:&code,labels:&[],strings:vec!["tag".into(),"夜です".into()],names:HashSet::from([0]),
            flags:vec![1],source:vec!["test"]};
        let mut settings=Settings::default();
        settings.names.insert("tag".into(),"？？？".into());
        let script=parse_scene("test".into(),&scene,&settings,&HashMap::new(),&HashMap::new()).unwrap();
        assert_eq!(script.lines[0].speaker_id.as_deref(),Some("tag"));
        assert_eq!(script.lines[0].speaker.as_deref(),Some("？？？"));
    }
    #[test]
    fn siglus_palette_colors_use_utf16_offsets_and_end_at_reset() {
        let colors=palette("#COLOR_TABLE.002 = 255, 0, 0 // red");
        let mut code=Vec::new();
        for i in 0i32..3 {
            code.extend([2]); code.extend(STR.to_le_bytes()); code.extend(i.to_le_bytes());
            code.extend([49]); code.extend(i.to_le_bytes());
            if i==2 {break;}
            code.extend([8,2]); code.extend(INT.to_le_bytes()); code.extend(17i32.to_le_bytes());
            if i==0 {code.extend([2]); code.extend(INT.to_le_bytes()); code.extend(2i32.to_le_bytes());}
            code.push(48);code.extend((1-i).to_le_bytes());code.extend((1-i).to_le_bytes());
            if i==0 {code.extend(INT.to_le_bytes());}
            code.extend([0;8]);
        }
        let scene=Scene{code:&code,labels:&[],strings:["🌸","花","！"].map(String::from).to_vec(),names:HashSet::new(),
            flags:vec![1,1,1],source:vec!["test"]};
        let script=parse_scene("test".into(),&scene,&Settings::default(),&colors,&HashMap::new()).unwrap();
        assert_eq!(script.lines[0].colors,[ColorSpan{start:2,end:3,color:"#ff0000".into()}]);
    }
}
