// SPDX-License-Identifier: GPL-3.0-or-later
use crate::model::{Choice, ChoiceOption, ColorSpan, Control, Effect, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;
mod choices;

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
        b't'=>{let n=short(code)? as usize;take(code,n)?;}
        b'c'=>{
            let count=short(code)?;
            for _ in 0..count {inst.args.push(u32::from_le_bytes(take(code,4)?.try_into().ok()?));}
        }
        b'f'|b'o'|b'a'|b'l'=>inst.args.push(short(code)? as u32),
        _=>inst.args.push(u32::from_le_bytes(take(code,4)?.try_into().ok()?)),
    }}
    Some(inst)
}

// Branch deltas in MJO are signed offsets from the end of the branch.
// A destination in the middle of an operand cannot be interpreted as code.
fn jump(ops:&[Instruction],at:usize)->Option<usize>{
    let branch=ops.get(at)?;
    let delta=*branch.args.first()? as i32;
    let offset=branch.offset.checked_add(6)?.checked_add_signed(delta as isize)?;
    ops.binary_search_by_key(&offset,|i|i.offset).ok()
}

fn transfers(op:u16)->bool{
    matches!(op,0x82b..=0x82e|0x830..=0x833|0x838|0x839|0x83b..=0x83d|0x843|0x845..=0x847|0x850)
}

fn branch_destinations(ops:&[Instruction])->HashSet<usize>{
    let mut result=HashSet::new();
    for op in ops.iter().filter(|op|transfers(op.op)) {
        for (i,&delta) in op.args.iter().enumerate(){
            // Each SWITCH delta is relative to the end of its own table entry.
            let after=op.offset+if op.op==0x850 {8+4*i} else {6};
            if let Some(offset)=after.checked_add_signed(delta as i32 as isize){result.insert(offset);}
        }
    }
    result
}

fn skip_lines(ops:&[Instruction],mut at:usize)->usize{
    while ops.get(at).is_some_and(|i|i.op==0x83a) {at+=1;}
    at
}

// The menu helper used in the trial takes its labels in reverse push order.
// Follow br.case to the first comparison, then the non-matching bne.case edges.
// The case's literal number identifies the button even with reordered arms.
fn menu(ops:&[Instruction],at:usize,name:&str,after:i64,fields:Option<&HashSet<usize>>)->Option<Choice>{
    let call=&ops[at];let count=*call.args.get(2)? as usize;
    if count==0{return None;}
    let literals=ops.get(at.checked_sub(count)?..at)?;
    if !literals.iter().all(|op|op.op==0x801){return None;}
    let mut options:Vec<_>=literals.iter().rev().map(|i|ChoiceOption{text:i.text.clone(),..Default::default()}).collect();
    if let Some(entries)=fields {
        return choices::detailed(ops,at,entries,Choice{
            id:format!("{name}@{:x}/choices",call.offset),after,options,..Default::default()
        });
    }
    let branch=skip_lines(ops,at+1);
    if ops.get(branch).is_some_and(|i|i.op==0x830) {
        let mut edge=branch;
        let mut visited=HashSet::new();
        while let Some(destination)=jump(ops,edge) {
            let pos=skip_lines(ops,destination);
            let Some(case)=ops.get(pos).filter(|i|i.op==0x800) else {break;};
            if !visited.insert(pos){break;}
            edge=skip_lines(ops,pos+1);
            if !ops.get(edge).is_some_and(|i|i.op==0x831){break;}
            let Some(next)=jump(ops,edge) else {break;};
            let Some(index)=(case.args[0] as usize).checked_sub(1) else {continue;};
            let Some(option)=options.get_mut(index) else {continue;};
            if option.target.is_some(){continue;}
            let body=skip_lines(ops,edge+1);
            if next>=edge && next<=body {break;}
            let Some(first)=ops.get(body) else {break;};
            let execute=skip_lines(ops,body+1);
            if first.op==0x801 && !first.text.is_empty() && (next<body||next>execute) &&
                ops.get(execute).is_some_and(|i|i.op==0x835 && i.args==[0x718ef651,1]) {
                option.target=Some(first.text.clone());
                option.target_kind=Some("label");
            } else if first.op==0x82c {
                if let Some(dest)=jump(ops,body).filter(|&d|d!=next && d!=body) {
                    option.target=Some(ops[dest].offset.to_string());
                    option.target_kind=Some("byte");
                }
            }
        }
    }
    Some(Choice{id:format!("{name}@{:x}/choices",call.offset),after,options,..Default::default()})
}

#[derive(Clone,Default)]
struct Style { color:Option<String>, size:Option<u32> }

fn integer(op:&Instruction)->Option<i32>{
    (op.op==0x800).then(||op.args[0] as i32)
}

fn literal_pair(prefix:&[Instruction])->Option<(i32,i32)>{
    let [..,x,y]=prefix else {return None;};
    Some((integer(x)?,integer(y)?))
}

// CTRL c takes (color, flags). $rgb makes the channel order explicit. For
// packed values we only accept grayscale, which is identical in RGB and BGR.
fn text_color(prefix:&[Instruction])->Option<String>{
    let (flags,rest)=prefix.split_last()?;
    integer(flags)?;
    if let [..,r,g,b,call]=rest {
        if call.op==0x834 && call.args==[0x924ee3eb,3] {
            let channel=|i|u8::try_from(integer(i)?).ok();
            return Some(format!("#{:02x}{:02x}{:02x}",channel(r)?,channel(g)?,channel(b)?));
        }
    }
    let value=u32::try_from(integer(rest.last()?)?).ok()?;
    (value==(value&255)*0x010101).then(||format!("#{value:06x}"))
}

// Only the font height is the line size. A -1 operand keeps the previous
// value; width and line spacing are not the geometry of a message window.
fn font_size(prefix:&[Instruction],current:Option<u32>)->Option<u32>{
    let [..,width,height,skip,proportional,font]=prefix else {return None;};
    if font.op!=0x801 {return None;}
    integer(width)?;integer(skip)?;integer(proportional)?;
    match integer(height)? {
        -1=>current,
        n if n>0=>Some(n as u32),
        _=>None,
    }
}

#[derive(Default)]
struct Message {
    line:Line, first:Option<usize>, len:usize, legacy_name:bool, processed:bool,
}
impl Message {
    fn append(&mut self,text:&str,offset:usize,style:&Style) {
        self.first.get_or_insert(offset);
        if text.is_empty(){return;}
        let end=self.len+text.encode_utf16().count();
        if let Some(color)=&style.color {
            match self.line.colors.last_mut(){
                Some(span) if span.end==self.len && span.color==*color=>span.end=end,
                _=>self.line.colors.push(ColorSpan{start:self.len,end,color:color.clone()}),
            }
        }
        if let Some(size)=style.size {
            let value=size.to_string();
            match self.line.effects.last_mut() {
                Some(span) if span.end==self.len && span.value==value=>span.end=end,
                _=>self.line.effects.push(Effect{start:self.len,end,kind:"size".into(),value}),
            }
        }
        self.line.text.push_str(text);self.len=end;
    }
    fn text(&mut self,op:&Instruction,style:&Style){
        let mut text=op.text.as_str();
        if self.len==0 && self.line.speaker.is_none() {
            if let Some((speaker,rest))=text.strip_prefix('【').and_then(|s|s.split_once('】')){
                self.line.speaker=Some(speaker.into());text=rest;
            } else if let Some((speaker,_))=text.split_once("　「") {
                // The old PROC separates 「 with a full-width space after the name.
                if !speaker.is_empty() && !speaker.contains(['　','\n','「','」','。','、']) {
                    self.line.speaker=Some(speaker.into());self.legacy_name=true;
                    text=&text[speaker.len()+'　'.len_utf8()..];
                }
            }
        }
        self.append(text,op.offset,style);
    }
    fn processed(&mut self,history:Option<bool>) {
        if !self.processed {self.line.backlog=history;}
        else if self.line.backlog!=history {self.line.backlog=None;}
        self.processed=true;
    }
    fn mark(&mut self,kind:&str) {
        self.line.controls.push(Control::new(self.len,kind));
    }
    fn finish(&mut self,script:&mut Script){
        let Message{mut line,first,len,legacy_name,..}=std::mem::take(self);
        let Some(offset)=first else {return;};
        if line.text.trim().is_empty(){return;}
        if let [span]=line.effects.as_slice(){
            if span.start==0 && span.end==len {line.size=span.value.parse().ok();line.effects.clear();}
        }
        if legacy_name {
            if let Some(name)=&line.speaker {line.aliases.push(format!("{name}　{}",line.text));}
        }
        line.kind=Some(if line.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
        line.index=script.lines.len() as u32;line.id=format!("{}@{offset:x}",script.name);
        script.lines.push(line);
    }
}

pub fn scene(name:&str,code:&[u8])->Option<Script>{
    read_scene(name,code,false)
}

pub fn scene_fields(name:&str,code:&[u8])->Option<Script>{
    read_scene(name,code,true)
}

fn read_scene(name:&str,code:&[u8],fields:bool)->Option<Script>{
    let mut remaining=code;
    let mut ops=Vec::new();
    let mut complete=true;
    while !remaining.is_empty(){
        let offset=code.len()-remaining.len();
        let Some(op)=instruction(&mut remaining,offset) else{complete=false;break;};
        ops.push(op);
    }
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut msg=Message::default();
    let mut style=Style::default();
    let mut saved:Option<Style>=None;
    let mut history=None;
    let destinations=branch_destinations(&ops);
    let mut block=0;
    for (n,op) in ops.iter().enumerate(){
        // The path reaching this offset may have skipped the preceding controls.
        if destinations.contains(&op.offset) || n>0 && transfers(ops[n-1].op) {
            history=None;style=Style::default();saved=None;block=n;
            if msg.len==0 {msg=Message::default();}
        }
        let prefix=&ops[block..n];
        match op.op{
            0x840=>msg.text(op,&style),
            0x841=>{
                // A PROC commits the current buffer to history, but a following
                // newline or ruby helper can continue the same displayed row.
                msg.processed(history);
                if ops.get(n+1).is_none_or(|next|matches!(next.op,0x840|0x82b)) {
                    msg.finish(&mut script);
                }
            }
            0x842=>match op.text.as_bytes().first().copied(){
                Some(b'p'|b'w')=>{
                    // PAUSE and CONSOLE_CLS are separate instructions. A source
                    // line marker in between does not separate the two actions.
                    let wait=op.text.starts_with('p');
                    msg.mark(if wait {"wait"} else {"clear"});
                    let next=skip_lines(&ops,n+1);
                    if !ops.get(next).is_some_and(|i|i.op==0x842 && i.text.starts_with(['p','w'])) {
                        msg.finish(&mut script);
                    }
                    if !wait {saved=None;style=Style::default();}
                }
                Some(b'n'|b'N') if msg.first.is_some()=>{
                    msg.append("\n",op.offset,&style);
                    if op.text.starts_with('N'){msg.mark("indent");}
                }
                Some(b'd') if !prefix.is_empty()=>{
                    let operand=&ops[n-1];
                    if operand.op==0x801 {msg.append(&operand.text,op.offset,&style);}
                    else if let Some(value)=integer(operand){msg.append(&value.to_string(),op.offset,&style);}
                }
                Some(b'l'|b'o')=>{
                    let offset=op.text.starts_with('o');
                    if offset {saved=Some(style.clone());}
                    let mut control=Control::new(msg.len,if offset {"offset"} else {"cursor"});
                    if let Some((x,y))=literal_pair(prefix) {control.x=Some(x);control.y=Some(y);}
                    msg.line.controls.push(control);
                }
                Some(b'r')=>{
                    style=saved.take().unwrap_or_default();
                    msg.mark("offset-reset");
                }
                Some(b't')=>{
                    if let Some(ms)=prefix.last().and_then(integer).filter(|v|*v>=0) {
                        let mut control=Control::new(msg.len,"pause");
                        control.value=Some(format!("{ms}ms"));
                        msg.line.controls.push(control);
                    }
                }
                Some(b'f')=>style.size=font_size(prefix,style.size),
                Some(b'c')=>style.color=text_color(prefix),
                Some(b'v') if op.text.as_bytes().get(1).is_some_and(u8::is_ascii_digit)=>{
                    // The digit is a flag, not a channel or character number.
                    msg.line.voice=op.text.get(2..).filter(|s|!s.is_empty()).map(str::to_owned);
                }
                _=>{}
            }
            0x835 if op.args==[0xd4066e31,0]=>history=Some(false), // histbuff_disable
            0x835 if op.args==[0x4133d7a9,0]=>history=Some(true),  // histbuff_enable
            0x810 if op.args==[0x812afdf0,0,1] && !prefix.is_empty() && ops[n-1].op==0x801=>{
                if msg.len>0 {msg.finish(&mut script);}
                msg.line.voice=Some(ops[n-1].text.clone());
            }
            0x810 if op.args==[0x3198fd01,0,2] && prefix.len()>=2 && ops[n-2].op==0x801 && ops[n-1].op==0x801=>{
                let base=&ops[n-1].text;let reading=&ops[n-2].text;
                let start=msg.len;msg.append(base,op.offset,&style);
                msg.line.readings.push(RubySpan{start,end:msg.len,reading:reading.clone()});
                msg.line.ruby.push([base.clone(),reading.clone()]);
            }
            0x80f|0x810 if op.args[0]==0x0a7a489c && (fields || op.op==0x80f)=>{
                msg.finish(&mut script);
                if let Some(group)=menu(&ops,n,name,script.lines.len() as i64-1,fields.then_some(&destinations)){
                    script.choices.push(group);
                }
            }
            0x82b=>msg.finish(&mut script),
            _=>{}
        }
    }
    if complete {msg.finish(&mut script);}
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
        assert_eq!(script.lines[0].controls[0],Control::new(8,"wait"));
    }
}
