// SPDX-License-Identifier: GPL-3.0-or-later
//! Sv20 push-immediate / service calls and their companion text and resource tables.
use crate::model::{Choice, ChoiceOption, ColorSpan, Kind, Line, RubySpan, Script};
use encoding_rs::{Encoding,GBK,SHIFT_JIS};
use std::collections::HashMap;

fn word(bytes:&[u8],at:usize)->Option<usize>{
    Some(u32::from_le_bytes(bytes.get(at..at+4)?.try_into().ok()?) as usize)
}

fn ruby(line:&mut Line,base:&str,reading:&str){
    let start=line.text.encode_utf16().count();
    line.text.push_str(base);
    line.ruby.push([base.into(),reading.into()]);
    line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.into()});
}

fn close_color(line:&mut Line,open:&mut Option<(usize,String)>){
    if let Some((start,color))=open.take(){
        let end=line.text.encode_utf16().count();
        if start<end {line.colors.push(ColorSpan{start,end,color});}
    }
}

fn displayed(raw:&str)->Line{
    let mut line=Line::default();
    let mut rest=raw.trim();
    let mut color=None;
    while !rest.is_empty(){
        if let Some((tag,tail))=rest.strip_prefix('<').and_then(|s|s.split_once('>')){
            if let Some(reading)=tag.strip_prefix('r'){
                if let Some((base,after))=tail.split_once("</r>"){ruby(&mut line,base,reading);rest=after;continue;}
            }
            if let Some((base,reading))=tag.strip_prefix('R').and_then(|s|s.split_once('|')){ruby(&mut line,base,reading);}
            if tag.starts_with('c')||tag=="/c"{
                close_color(&mut line,&mut color);
                if let Some(value)=tag.strip_prefix('c').and_then(|s|s.strip_prefix('#')){
                    if value.len()==6&&value.bytes().all(|b|b.is_ascii_hexdigit()){
                        color=Some((line.text.encode_utf16().count(),format!("#{}",value.to_ascii_lowercase())));
                    }
                }
            }
            rest=tail;
        }else if let Some(tail)=rest.strip_prefix("%N").or_else(||rest.strip_prefix("\\n")){
            line.text.push('\n');rest=tail;
        }else if rest.starts_with('%') && rest.as_bytes().get(1).is_some_and(|b|b.is_ascii_alphanumeric()){
            rest=rest[1..].trim_start_matches(|c:char|c.is_ascii_alphanumeric());
        }else{
            let c=rest.chars().next().unwrap();line.text.push(c);rest=&rest[c.len_utf8()..];
        }
    }
    close_color(&mut line,&mut color);line
}

fn strings(table:&[u8])->Option<HashMap<usize,&[u8]>>{
    if table.get(1..12)?!=b"TEXT_LIST__"{return None;}
    let mut offsets=HashMap::new();let mut at=16;
    while at+4<=table.len(){
        let tail=&table[at+4..];let end=tail.iter().position(|&b|b==0).unwrap_or(tail.len());
        offsets.insert(at,&tail[..end]);at+=5+end;
    }
    Some(offsets)
}

fn decode(bytes:&[u8],codec:&'static Encoding)->Option<String>{
    codec.decode_without_bom_handling_and_without_replacement(bytes).map(|s|s.into_owned())
}

fn voice(files:&[u8],slot:usize)->Option<String>{
    if files.get(1..12)?!=b"FILE_LIST__" || slot>=word(files,12)? {return None;}
    let at=16+slot*32;
    let field=files.get(at..at+32)?;
    let name=decode(field.split(|&b|b==0).next()?,SHIFT_JIS)?;
    (!name.is_empty()).then_some(name)
}

pub fn scene(name:&str,packet:&[u8])->Option<Script>{
    let codec=match packet.get(8)? {0=>SHIFT_JIS,1=>GBK,_=>return None};
    let code_end=9+word(packet,0)?;
    let text_end=code_end+word(packet,4)?;
    let code=packet.get(9..code_end)?;
    if !code.starts_with(b"Sv20"){return None;}
    let table=strings(packet.get(code_end..text_end)?)?;
    let files=packet.get(text_end..)?;
    let literal=|offset:usize| decode(table.get(&offset)?,codec);
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut group=None;
    for at in (0..code.len().saturating_sub(7)).step_by(4){
        if word(code,at)!=Some(0x10017){continue;}
        let service=word(code,at+4)?;
        match service{
            0x60001=>group=Some(Choice{id:format!("{name}@{at:x}/choices"),after:script.lines.len() as i64-1,options:Vec::new(),..Default::default()}),
            0x60002 if at>=8 && word(code,at-8)==Some(0x1001f)=>{
                if let Some(menu)=&mut group{
                    if let Some(raw)=literal(word(code,at-4)?){
                        let text=displayed(&raw).text;
                        if !text.trim().is_empty(){menu.options.push(ChoiceOption{text,..Default::default()});}
                    } else {group=None;}
                }
            }
            0x60003=>{if let Some(menu)=group.take().filter(|g|!g.options.is_empty()){script.choices.push(menu);}}
            0x20002 | 0x2000f..=0x20014 if at>=24 && [8,16,24].iter().all(|d|word(code,at-d)==Some(0x1001f))=>{
                let Some(raw)=literal(word(code,at-20)?) else{continue;};
                let mut line=displayed(&raw);
                if line.text.is_empty(){continue;}
                line.speaker=literal(word(code,at-12)?).map(|s|displayed(&s).text).filter(|s|!s.is_empty());
                line.kind=Some(if line.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
                line.voice=voice(files,word(code,at-4)?);
                line.index=script.lines.len() as u32;line.id=format!("{name}@{at:x}");script.lines.push(line);
            }
            _=>{}
        }
    }
    (!script.lines.is_empty()||!script.choices.is_empty()).then_some(script)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn softpal_single_color_stops_at_dynamic_color(){
        let row=displayed("🌙<c#ff0000><rよる>夜</r><c変数>空</c>");
        assert_eq!(row.text,"🌙夜空");
        assert_eq!(row.colors,vec![ColorSpan{start:2,end:3,color:"#ff0000".into()}]);
        assert_eq!(row.readings[0].start,2);
    }
}
