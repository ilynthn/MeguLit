// SPDX-License-Identifier: GPL-3.0-or-later
//! Compiled scenario records in a ShiinaRio text archive. Literal strings also occur
//! in resource and variable commands, so only the associated command is interpreted.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;

const MESSAGE:&[u8]=b"\xcf\x03\x06\0\x12ex\0\x12type\0\x12strp\0\x12msg_no\0\x12msg_gno\0\x12DisableNo\0\xd5\x02\x10";
const SOUND:&[u8]=b"\xa6\x06\x04\0\0\0\0\x10";
const VALUE:&[u8]=b"\xd5\x02\x10";
const BRANCH:&[u8]=b"\xcf\x03\x03\0\x12strp\0\x12namep\0\x12p\0\xd5\x02\x10";

fn string(b:&[u8])->Option<(&[u8],&[u8])>{
    let end=b.iter().position(|c|*c==0)?;
    Some((&b[..end],&b[end+1..]))
}
fn number(b:&[u8])->Option<usize>{Some(u32::from_le_bytes(b.get(..4)?.try_into().ok()?) as usize)}
fn decoded(b:&[u8])->Option<String>{SHIFT_JIS.decode_without_bom_handling_and_without_replacement(b).map(|s|s.into_owned())}

fn displayed(raw:&str)->Option<Line>{
    let mut rest=raw.trim().trim_end_matches("_r").trim_end_matches("_n").trim();
    let mut row=Line{kind:Some(Kind::Narration),..Default::default()};
    if let Some((name,body))=rest.strip_prefix('【').and_then(|s|s.split_once("】_r")){
        row.speaker=Some(name.into());row.kind=Some(Kind::Dialogue);rest=body;
    }
    while !rest.is_empty(){
        if let Some(after)=rest.strip_prefix("_t!210<"){
            let (attrs,body)=after.split_once('>')?;
            let mut parts=attrs.splitn(3,',');
            let bytes=parts.next()?.parse::<usize>().ok()?;
            let reading_bytes=parts.next()?.parse::<usize>().ok()?;
            let reading=parts.next()?;
            if bytes==0 || SHIFT_JIS.encode(reading).0.len()!=reading_bytes{return None;}
            let mut cbytes=0;
            let mut stop=0;
            for c in body.chars(){
                let mut utf=[0;4];
                cbytes+=SHIFT_JIS.encode(c.encode_utf8(&mut utf)).0.len();
                stop+=c.len_utf8();
                if cbytes>=bytes{break;}
            }
            if cbytes!=bytes{return None;}
            let base=&body[..stop];
            let start=row.text.encode_utf16().count();
            row.text.push_str(base);
            row.ruby.push([base.into(),reading.into()]);
            row.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.into()});
            rest=&body[stop..];continue;
        }
        if let Some(after)=rest.strip_prefix("_n_r").or_else(||rest.strip_prefix("_r")){
            row.text.push('\n');rest=after;continue;
        }
        if rest.starts_with('_'){return None;}
        let c=rest.chars().next()?;
        row.text.push(c);rest=&rest[c.len_utf8()..];
    }
    (!row.text.is_empty()).then_some(row)
}

fn option(data:&[u8])->Option<(usize,ChoiceOption)>{
    let (caption,tail)=string(data)?;
    let slot=tail.strip_prefix(b"\x12st\0\x8e\x03\x04")?;
    let ordinal=number(slot)?;
    let ret=slot.get(4..)?.strip_prefix(b"\x92sno\0\x8e\x03\x04")?;
    let index=number(ret)?;
    if ordinal!=index+1 || !ret.get(4..)?.starts_with(b"\x92ret\0\x67\x02\x04"){return None;}
    Some((index,ChoiceOption{text:decoded(caption)?,..Default::default()}))
}
fn destinations(b:&[u8],table:&[u8],items:&mut [ChoiceOption])->Option<()> {
    for (index,o) in items.iter_mut().enumerate(){
        let offset=number(table.get(index*5..)?.strip_prefix(&[0x84])?)?;
        let raw=string(b.get(offset..)?.strip_prefix(BRANCH)?)?.0;
        o.target=Some(decoded(raw)?.replace('\\',"/"));
    }
    Some(())
}

pub fn scene(name:&str,b:&[u8])->Option<Script>{
    if !name.to_ascii_lowercase().ends_with(".scn"){return None;}
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut pending=Vec::new();
    let mut voice=None;
    let mut pos=0;
    while pos<b.len(){
        let rest=&b[pos..];
        if let Some(data)=rest.strip_prefix(MESSAGE){
            let Some((raw,_))=string(data) else{break};
            let audio=voice.take();pending.clear();
            if let Some(mut row)=decoded(raw).and_then(|s|displayed(&s)){
                row.voice=audio;row.index=script.lines.len() as u32;
                row.id=format!("{name}#{:x}",pos+MESSAGE.len());
                script.lines.push(row);
            }
            pos+=MESSAGE.len()+raw.len()+1;continue;
        }
        if let Some(data)=rest.strip_prefix(SOUND){
            if let Some((file,_))=string(data){
                voice=decoded(file).filter(|s|s.starts_with("v\\") && s.to_ascii_lowercase().ends_with(".ogv")).map(|s|s.replace('\\',"/"));
                pos+=SOUND.len()+file.len()+1;continue;
            }
        }
        if let Some((index,item))=rest.strip_prefix(VALUE).and_then(option){
            if index==0 {pending.clear();}
            if index==pending.len() {pending.push(item);} else {pending.clear();}
        }
        if rest.starts_with(&[0x59,2]) && rest.get(6..9)==Some(&[0x0a,0xde,3]) && !pending.is_empty(){
            let mut options=std::mem::take(&mut pending);
            if destinations(b,&rest[9..],&mut options).is_some(){
                options.retain(|option|!option.text.trim().is_empty());
                if !options.is_empty(){
                    script.choices.push(Choice{id:format!("{name}#{pos:x}/menu"),after:script.lines.len() as i64-1,options,..Default::default()});
                }
            }
        }
        pos+=1;
    }
    (!script.lines.is_empty() || !script.choices.is_empty()).then_some(script)
}
