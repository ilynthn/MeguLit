// SPDX-License-Identifier: GPL-3.0-or-later
//! Resolve HCB calls through each program's function and named syscall tables.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy)]
struct Op { at:usize, tag:u8, arg:usize }

fn u32_at(b:&[u8],at:usize)->Option<usize> {
    Some(u32::from_le_bytes(b.get(at..at+4)?.try_into().ok()?) as usize)
}

fn decode(b:&[u8],end:usize)->Option<Vec<Op>> {
    let mut out=Vec::new();
    let mut at=4;
    while at<end {
        let tag=b[at];
        let size=match tag {
            2|6|7|10|13=>4, 1|3|11|15|17|19|21|23=>2,
            12|16|18|22|24=>1, 14=>1+usize::from(*b.get(at+1)?),
            0..=0x27=>0, _=>return None
        };
        let param=b.get(at+1..at+1+size)?;
        let arg=match (tag,size) {
            (14,_)=>size-1, (_,4)=>u32_at(param,0)?,
            (_,2)=>u16::from_le_bytes(param.try_into().ok()?) as usize,
            (_,1)=>usize::from(param[0]), _=>0,
        };
        // Padding contains no instruction or argument.
        if tag!=0 {out.push(Op{at,tag,arg});}
        at+=1+size;
    }
    (at==end).then_some(out)
}
fn literal(b:&[u8],op:&Op)->Option<String> {
    if op.tag!=14{return None;}
    let raw=b.get(op.at+2..op.at+2+op.arg)?.strip_suffix(&[0])?;
    SHIFT_JIS.decode_without_bom_handling_and_without_replacement(raw).map(|t|t.trim().into())
}
fn display(raw:&str)->Option<Line> {
    let mut line=Line::default();
    let mut rest=raw;
    while let Some((prefix,tag))=rest.split_once('[') {
        let Some((pair,after))=tag.split_once(']') else{break;};
        line.text.push_str(prefix);
        if let Some((reading,base))=pair.split_once('|') {
            let start=line.text.encode_utf16().count();
            line.text.push_str(base);
            line.ruby.push([base.into(),reading.into()]);
            line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.into()});
        } else {
            line.text.push('[');
            line.text.push_str(pair);
            line.text.push(']');
        }
        rest=after;
    }
    line.text.push_str(rest);
    (!line.text.is_empty()).then_some(line)
}
fn syscalls(b:&[u8],end:usize)->Option<HashMap<&str,usize>> {
    let mut p=end+11+usize::from(*b.get(end+10)?);
    let count=u16::from_le_bytes(b.get(p..p+2)?.try_into().ok()?);
    p+=2;
    let mut names=HashMap::new();
    for id in 0..count {
        let len=usize::from(*b.get(p+1)?);
        let name=b.get(p+2..p+2+len)?.strip_suffix(&[0])?;
        names.insert(std::str::from_utf8(name).ok()?,usize::from(id));
        p+=2+len;
    }
    Some(names)
}

#[derive(Default)]
struct Roles {
    message:HashSet<usize>, speaker:HashMap<usize,Option<String>>,
    options:HashSet<usize>, select:HashSet<usize>, story:HashSet<usize>,
}
fn roles(b:&[u8],code:&[Op],sys:&HashMap<&str,usize>)->Option<Roles>{
    let print=*sys.get("TextPrint")?;
    let clear=*sys.get("TextClear")?;
    let input=*sys.get("InputGetDown")?;
    let mut funcs=HashMap::new();
    let mut start=0;
    for i in 0..=code.len() {
        if i==code.len() || code[i].tag==1 {
            if i>start && code[start].tag==1 { funcs.insert(code[start].at,&code[start..i]); }
            start=i;
        }
    }
    let mut roles=Roles::default();
    let mut plates=HashSet::new();
    for (&addr,f) in &funcs {
        let argc=f[0].arg&255;
        let has=|syscall| f.iter().any(|op|op.tag==3 && op.arg==syscall);
        if argc==2 && has(clear) && f.windows(2).any(|w|w[0].tag==12&&w[0].arg==8&&w[1].tag==3&&w[1].arg==clear)
            && has(print) {plates.insert(addr);}
        if argc==3 && f.iter().filter(|op|op.tag==3 && op.arg==print).count()>=2 {roles.options.insert(addr);}
        if argc==0 && has(input) {roles.select.insert(addr);}
        // A four-argument scenario message forwards all four stack slots to the formatter.
        if argc==4 && f.len()>=7 && f[1..5].iter().enumerate().all(|(i,o)|o.tag==16 && o.arg==251+i) && f[5].tag==2 {
            if let Some(target)=funcs.get(&f[5].arg) {
                let quotes:HashSet<_>=target.iter().filter_map(|o|literal(b,o)).collect();
                if quotes.contains("「") && quotes.contains("」") {roles.message.insert(addr);}
            }
        }
    }
    for (&addr,f) in &funcs {
        if f[0].arg&255!=3 {continue;}
        let mut names=HashSet::new();
        for w in f.windows(3).filter(|w|w[2].tag==2 && plates.contains(&w[2].arg)) {
            for arg in &w[..2] {if let Some(s)=literal(b,arg){names.insert(s);}}
        }
        if !names.is_empty() {
            let one=(names.len()==1).then(||names.into_iter().next()).flatten();
            roles.speaker.insert(addr,one);
        }
    }
    // A small forwarding function may select between several display names at runtime.
    let mut forwarding:HashMap<_,Vec<_>>=HashMap::new();
    for (&addr,f) in &funcs {
        if f[0].arg&255==3 && f.len()<=9 && !roles.speaker.contains_key(&addr) {
            if let Some(call)=f.iter().find(|o|o.tag==2) {
                forwarding.entry(call.arg).or_default().push(addr);
            }
        }
    }
    let mut resolved:Vec<_>=roles.speaker.keys().copied().collect();
    while let Some(target)=resolved.pop() {
        let Some(callers)=forwarding.remove(&target) else{continue;};
        for caller in callers {
            roles.speaker.insert(caller,roles.speaker[&target].clone());
            resolved.push(caller);
        }
    }
    for (&addr,f) in &funcs {
        if f.iter().any(|o|o.tag==2 && roles.message.contains(&o.arg)){roles.story.insert(addr);}
    }
    Some(roles)
}

pub fn scene(name:&str,b:&[u8])->Option<Script>{
    let end=u32_at(b,0)?;
    b.get(..end)?;
    let sys=syscalls(b,end)?;
    let code=decode(b,end)?;
    let roles=roles(b,&code,&sys)?;
    if roles.message.is_empty(){return None;}
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut pending: Vec<(Option<usize>, ChoiceOption)> = Vec::new();
    let mut story=false;
    for (i,op) in code.iter().enumerate() {
        if op.tag==1 {story=roles.story.contains(&op.at);pending.clear();continue;}
        if op.tag!=2 {continue;}
        if roles.select.contains(&op.arg) && !pending.is_empty() {
            let mut options=std::mem::take(&mut pending);
            // Dispatcher compares each saved option slot against the selected index and jumps.
            let mut dest=HashMap::new();
            for w in code[i+1..].windows(5).take(8+options.len()*7).take_while(|w|
                w[0].tag!=1 && (w[0].tag!=2 || !(roles.options.contains(&w[0].arg) ||
                roles.select.contains(&w[0].arg) || roles.message.contains(&w[0].arg)))) {
                if w[0].tag==16 && w[1].tag==15 && w[2].tag==0x22 && w[3].tag==7 && w[4].tag==6 {
                    dest.entry(w[0].arg).or_insert(w[4].arg);
                }
            }
            let mut group=Vec::new();
            for (slot,mut option) in options.drain(..) {
                option.target=slot.and_then(|s|dest.get(&s)).map(|v|format!("{name}#{v:x}"));
                if option.target.is_some() {option.target_kind=Some("byte");}
                group.push(option);
            }
            script.choices.push(Choice{id:format!("{name}#{:x}/menu",op.at),after:script.lines.len() as i64-1,options:group,..Default::default()});
            continue;
        }
        if !roles.message.contains(&op.arg) && !roles.options.contains(&op.arg){continue;}
        let mut pos=i;
        while pos>0 && matches!(code[pos-1].tag,8..=13) {pos-=1;}
        let Some(arg)=pos.checked_sub(1) else{continue};
        let Some(raw)=literal(b,&code[arg]) else{pending.clear();continue};
        if roles.options.contains(&op.arg) {
            if !story {continue;}
            let slot=code.get(i+1..i+3).filter(|w|w[0].tag==16&&w[1].tag==22).map(|w|w[1].arg);
            pending.push((slot,ChoiceOption{text:raw,..Default::default()}));
            continue;
        }
        pending.clear();
        let Some(mut row)=display(&raw) else {continue};
        let mut speaker=None;
        let mut dialogue=false;
        if let Some(prev)=arg.checked_sub(1).filter(|j|code[*j].tag==2) {
            if let Some(known)=roles.speaker.get(&code[prev].arg) {
                dialogue=true;
                speaker=known.clone();
                if prev>=3 && code[prev-3].tag==10 && code[prev-2].tag==8 && code[prev-1].tag==8 {
                    row.voice=Some(format!("{:09}",code[prev-3].arg));
                }
            }
        }
        row.kind=Some(if dialogue{Kind::Dialogue}else{Kind::Narration});
        row.speaker=speaker;row.id=format!("{name}#{:x}",code[arg].at);
        row.index=script.lines.len() as u32;script.lines.push(row);
    }
    (!script.lines.is_empty()).then_some(script)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ordinary_brackets_remain_visible_around_ruby() {
        let row=display("[12時]から[しゅっぱつ|出発]します [予定").unwrap();
        assert_eq!(row.text,"[12時]から出発します [予定");
        assert_eq!(row.ruby,[["出発".to_owned(),"しゅっぱつ".to_owned()]]);
        assert_eq!(row.readings[0].start,7);
    }
}
