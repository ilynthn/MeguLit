// SPDX-License-Identifier: GPL-3.0-or-later
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;
use std::collections::HashMap;
use std::sync::OnceLock;

fn formats() -> &'static HashMap<u16, String> {
    static TABLE: OnceLock<HashMap<u16,String>>=OnceLock::new();
    TABLE.get_or_init(||{
        let spec: HashMap<String,Vec<String>>=serde_json::from_str(include_str!("../../services/original-engines/majiro-operands.json")).unwrap();
        let mut table=HashMap::new();
        for (format,ranges) in spec {for range in ranges {
            let (from,to)=range.split_once('-').unwrap_or((&range,&range));
            let hex=|s|u16::from_str_radix(s,16).unwrap();
            for op in hex(from)..=hex(to) {table.insert(op,format.clone());}
        }}
        table
    })
}

struct Instruction { offset:usize, op:u16, args:Vec<u32>, text:String }

fn instruction(code:&mut &[u8],offset:usize)->Option<Instruction> {
    fn take<'a>(data:&mut &'a [u8],size:usize)->Option<&'a [u8]>{
        let bytes=data.get(..size)?;*data=&data[size..];Some(bytes)
    }
    fn short(data:&mut &[u8])->Option<u16>{Some(u16::from_le_bytes(take(data,2)?.try_into().ok()?))}
    let op=short(code)?;
    let mut inst=Instruction{offset,op,args:Vec::new(),text:String::new()};
    for arg in formats().get(&op)?.bytes(){match arg{
        b's'=>{let n=short(code)? as usize;let bytes=take(code,n)?.strip_suffix(&[0])?;
            inst.text=SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes)?.into_owned();}
        b't'|b'c'=>{let n=short(code)? as usize;take(code,n*if arg==b'c'{4}else{1})?;}
        b'f'|b'o'|b'a'|b'l'=>inst.args.push(short(code)? as u32),
        _=>inst.args.push(u32::from_le_bytes(take(code,4)?.try_into().ok()?)),
    }}
    Some(inst)
}

// Function hashes come from the trial's menu.mjo and yazlib.mjo exports.
// Arguments are pushed right-to-left. A case goes to the scenario named by syscall 0x718ef651.
fn menu(ops:&[Instruction],at:usize,name:&str,after:i64)->Option<Choice>{
    let call=&ops[at];let count=*call.args.get(2)? as usize;
    if count==0{return None;}
    let literals=ops.get(at.checked_sub(count)?..at)?;
    if !literals.iter().all(|op|op.op==0x801){return None;}
    let mut options:Vec<_>=literals.iter().rev().map(|i|ChoiceOption{text:i.text.clone(),..Default::default()}).collect();
    let mut pos=at+1;
    if ops.get(pos)?.op==0x830 {pos+=1;
        for option in 0..count {
            while ops.get(pos).map(|i|i.op)==Some(0x83a){pos+=1;}
            let Some(case)=ops.get(pos..pos+5) else{break};
            if case[0].op!=0x800||case[0].args[0] as usize!=option+1||case[1].op!=0x831||case[2].op!=0x83a
                ||case[3].op!=0x801||case[4].op!=0x835||case[4].args!=[0x718ef651,1]{break;}
            options[option].target=Some(case[3].text.clone());
            let skip=case[2].offset.checked_add(case[1].args[0] as usize)?;
            let Ok(next)=ops.binary_search_by_key(&skip,|i|i.offset) else{break};
            pos=next;
        }
    }
    Some(Choice{id:format!("{name}@{:x}/choices",call.offset),after,options,..Default::default()})
}

fn finish(script:&mut Script,line:&mut Line,first:&mut Option<usize>){
    let Some(offset)=first.take() else{return;};
    if line.text.trim().is_empty(){*line=Line::default();return;}
    line.kind=Some(if line.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
    line.index=script.lines.len() as u32;line.id=format!("{}@{offset:x}",script.name);
    script.lines.push(std::mem::take(line));
}

pub fn scene(name:&str,code:&[u8])->Option<Script>{
    let mut remaining=code;
    let mut ops=Vec::new();
    let mut complete=true;
    while !remaining.is_empty(){
        let offset=code.len()-remaining.len();
        let Some(op)=instruction(&mut remaining,offset) else{complete=false;break;};
        ops.push(op);
    }
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut line=Line::default();let mut first=None;
    for (n,op) in ops.iter().enumerate(){
        match op.op{
            0x840=>{
                first.get_or_insert(op.offset);
                if line.text.is_empty(){
                    if let Some((speaker,rest))=op.text.strip_prefix('【').and_then(|s|s.split_once('】')){
                        line.speaker=Some(speaker.into());line.text.push_str(rest);continue;
                    }
                }
                line.text.push_str(&op.text);
            }
            // The page renderer can emit another TEXT after PROC or use CTRL to
            // continue the same line. A decoded PROC also closes a known prefix.
            0x841 if ops.get(n+1).is_none_or(|next|matches!(next.op,0x840|0x82b))=>{
                finish(&mut script,&mut line,&mut first);
            }
            0x842=>match op.text.as_str(){
                "p"|"w"|"r"=>{
                    if first.is_some() && op.text!="r" {
                        let kind=if op.text=="p" {"page"} else {"wait"};
                        line.controls.push(crate::model::Control{at:line.text.encode_utf16().count(),kind:kind.into()});
                    }
                    finish(&mut script,&mut line,&mut first);
                }
                "n" if first.is_some()=>line.text.push('\n'),
                "d" if n>0 && ops[n-1].op==0x801=>{first.get_or_insert(op.offset);line.text.push_str(&ops[n-1].text);}
                _=>{}
            }
            0x810 if op.args==[0x812afdf0,0,1] && n>0 && ops[n-1].op==0x801=>{
                finish(&mut script,&mut line,&mut first);line.voice=Some(ops[n-1].text.clone());
            }
            0x810 if op.args==[0x3198fd01,0,2] && n>=2 && ops[n-2].op==0x801 && ops[n-1].op==0x801=>{
                first.get_or_insert(op.offset);
                let base=&ops[n-1].text;let reading=&ops[n-2].text;
                let start=line.text.encode_utf16().count();line.text.push_str(base);
                line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.clone()});
                line.ruby.push([base.clone(),reading.clone()]);
            }
            0x80f if op.args[0]==0x0a7a489c=>{
                finish(&mut script,&mut line,&mut first);
                if let Some(group)=menu(&ops,n,name,script.lines.len() as i64-1){script.choices.push(group);}
            }
            0x82b=>finish(&mut script,&mut line,&mut first),
            _=>{}
        }
    }
    if complete {finish(&mut script,&mut line,&mut first);}
    (!script.lines.is_empty()||!script.choices.is_empty()).then_some(script)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(code:&mut Vec<u8>,op:u16,value:&str){
        let (value,_,failed)=SHIFT_JIS.encode(value);
        assert!(!failed);
        code.extend(op.to_le_bytes());
        code.extend(((value.len()+1) as u16).to_le_bytes());
        code.extend(value.as_ref());
        code.push(0);
    }

    #[test]
    fn completed_rows_survive_proc_and_an_unknown_tail(){
        let mut code=Vec::new();
        text(&mut code,0x840,"最初の台詞");
        code.extend(0x841u16.to_le_bytes());
        text(&mut code,0x840,"次の台詞");
        code.extend(0x841u16.to_le_bytes());
        let lines=|code:&[u8]|scene("sample",code).unwrap().lines.into_iter()
            .map(|row|row.text).collect::<Vec<_>>();
        assert_eq!(lines(&code),["最初の台詞","次の台詞"]);
        code.extend(0xffffu16.to_le_bytes());
        assert_eq!(lines(&code),["最初の台詞","次の台詞"]);
    }

    #[test]
    fn proc_then_newline_continues_the_same_row(){
        let mut code=Vec::new();
        text(&mut code,0x840,"最初の台詞");
        code.extend(0x841u16.to_le_bytes());
        text(&mut code,0x842,"n");
        text(&mut code,0x840,"続き");
        code.extend(0x841u16.to_le_bytes());
        text(&mut code,0x842,"p");
        let script=scene("sample",&code).unwrap();
        assert_eq!(script.lines.len(),1);
        assert_eq!(script.lines[0].text,"最初の台詞\n続き");
        assert_eq!(script.lines[0].controls[0],crate::model::Control{at:8,kind:"page".into()});
    }
}
