// SPDX-License-Identifier: GPL-3.0-or-later
//! Siglus compiled message operands. The read-flag directory links output and selection
//! commands to their original .ss source lines, including commands expanded from macros.
use crate::frame::read;
use crate::model::{Choice, ChoiceOption, ColorSpan, Kind, Line, RubySpan, Script};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::io::BufRead;

const INT: i32 = 10;
const STR: i32 = 20;
fn word(bytes: &[u8], at: usize) -> Option<i32> {
    Some(i32::from_le_bytes(bytes.get(at..at+4)?.try_into().ok()?))
}
fn natural(bytes: &[u8], at: usize) -> Option<usize> {word(bytes,at)?.try_into().ok()}

struct Scene<'a> {
    code: &'a [u8],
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
        Some(Self{code,strings,names,flags,source:source.lines().collect()})
    }
    fn source_line(&self, flag: i32) -> Option<(usize,&str)> {
        let &n=self.flags.get(usize::try_from(flag).ok()?)?;
        let line=self.source.get(n.checked_sub(1)?)?.trim();
        if line.is_empty() || line.starts_with([';', '#']) || line.starts_with("//") {return None;}
        Some((n,line))
    }
}

// A direct call has an element point, the global element code and typed literal pushes.
// Require the call's own (reversed) argument forms as well as its zero named-argument count.
struct Call { id:i32, args:Vec<(i32,i32)>, end:usize }
fn call(code:&[u8], at:usize) -> Option<Call> {
    if code.get(at..at+2)?!=[8,2] || word(code,at+2)?!=INT {return None;}
    let id=word(code,at+6)?;
    if !matches!(id, 11|14|15|17|18|19|61|62|76|77|90|91|93|100..=102|115) {return None;}
    let mut p=at+10;
    let mut args=Vec::new();
    while code.get(p)==Some(&2) {
        args.push((word(code,p+1)?,word(code,p+5)?)); p+=9;
    }
    if code.get(p)!=Some(&48) || natural(code,p+5)?!=args.len() {return None;}
    p+=9;
    for (form,_) in args.iter().rev() {if word(code,p)?!=*form {return None;} p+=4;}
    if word(code,p)?!=0 {return None;}
    word(code,p+4)?;
    Some(Call{id,args,end:p+8})
}

#[derive(Deserialize,Default)]
#[serde(default)]
struct Settings {names:HashMap<String,String>,gameexe:String}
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

#[derive(Default)]
struct Page {
    line:Line,
    len:usize,
    color:Option<String>,
    ruby:Option<(usize,String)>,
}
impl Page {
    fn append(&mut self, text:&str) {
        let end=self.len+text.encode_utf16().count();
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
    fn finish(&mut self,script:&mut Script) {
        if !self.line.text.trim().is_empty() {
            self.line.index=script.lines.len() as u32;
            self.line.kind=Some(if self.line.speaker.is_some() || self.line.text.starts_with(['「','『']) {
                Kind::Dialogue
            } else {Kind::Narration});
            if let Some(name)=&self.line.speaker {
                self.line.aliases.push(format!("【{name}】{}",self.line.text));
            }
            script.lines.push(std::mem::take(&mut self.line));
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

fn parse_scene(name:String,scene:&Scene,settings:&Settings,colors:&HashMap<i32,String>)->Option<Script> {
    let code=scene.code;
    let mut script=Script{name,active:true,..Default::default()};
    let mut page=Page::default();
    let mut p=0;
    while p<code.len() {
        if code[p]==8 {
            if let Some(call)=call(code,p) {
                let value=call.args.first().copied();
                match call.id {
                    11|14|93|115 => page.finish(&mut script),
                    15|62 if page.len>0 => page.append("\n"),
                    17 => page.color=value.and_then(|(f,v)|(f==INT).then(||colors.get(&v).cloned()).flatten()),
                    61 => {
                        page.end_ruby();
                        if let Some((STR,id))=value {page.ruby=Some((page.len,scene.strings.get(id as usize)?.clone()));}
                    }
                    18|90|91 => if let Some((INT,v))=value {page.line.voice=Some(v.to_string());},
                    19|76|77|100..=102 => {
                        page.finish(&mut script);
                        let flag=word(code,call.end)?;
                        if let Some(options)=scene.source_line(flag).and_then(|(n,_)| options(&call,scene,n)) {
                            script.choices.push(Choice{id:format!("{}#{flag}@{p}/choices",script.name),
                                after:script.lines.len() as i64-1,options,..Default::default()});
                        }
                    }
                    _=>{}
                }
                p=call.end;continue;
            }
        }
        if code[p]==2 && word(code,p+1)==Some(STR) {
            match (code.get(p+9),natural(code,p+5)) {
                (Some(50),Some(id)) if scene.names.contains(&id) && id<scene.strings.len() => {
                    // KOE may precede the name on a page whose text has not started.
                    let pending_voice=if page.len==0 {page.line.voice.take()} else {None};
                    page.finish(&mut script);
                    page.line.voice=pending_voice;
                    let tag=scene.strings.get(id)?;
                    if settings.names.contains_key(tag) {page.line.speaker_id=Some(tag.clone());}
                    let shown=settings.names.get(tag).unwrap_or(tag);
                    if !shown.is_empty() && !shown.contains(['％','%']) {page.line.speaker=Some(shown.clone());}
                    p+=10;continue;
                }
                (Some(49),Some(id)) if id<scene.strings.len() => {
                    let flag=word(code,p+10)?;
                    if let Some((_,line))=scene.source_line(flag) {
                        if page.line.id.is_empty() {page.line.id=format!("{}#{flag}@{p}",script.name);}
                        if let Some(v)=voice(line){page.line.voice=Some(v);}
                        page.append(&scene.strings[id]);
                    }
                    p+=14;continue;
                }
                _=>{}
            }
        }
        p+=1;
    }
    page.finish(&mut script);
    Some(script)
}

pub fn parse(mut input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    let settings:Settings=serde_json::from_slice(&read(&mut input)?)?;
    let colors=palette(&settings.gameexe);
    let mut scripts=Vec::new();
    while !input.fill_buf()?.is_empty(){
        let name=String::from_utf8(read(&mut input)?)?;
        let dat=read(&mut input)?;
        let source=String::from_utf8(read(&mut input)?)?;
        let Some(scene)=Scene::open(&dat,&source) else{continue;};
        let Some(script)=parse_scene(name,&scene,&settings,&colors) else{continue;};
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
        let scene=Scene{code:&code,strings:vec!["tag".into(),"夜です".into()],names:HashSet::from([0]),
            flags:vec![1],source:vec!["test"]};
        let mut settings=Settings::default();
        settings.names.insert("tag".into(),"？？？".into());
        let script=parse_scene("test".into(),&scene,&settings,&HashMap::new()).unwrap();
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
        let scene=Scene{code:&code,strings:["🌸","花","！"].map(String::from).to_vec(),names:HashSet::new(),
            flags:vec![1,1,1],source:vec!["test"]};
        let script=parse_scene("test".into(),&scene,&Settings::default(),&colors).unwrap();
        assert_eq!(script.lines[0].colors,[ColorSpan{start:2,end:3,color:"#ff0000".into()}]);
    }
}
