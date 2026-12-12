// SPDX-License-Identifier: GPL-3.0-or-later
//! ERIS helpers are scripts. Learn their operands from the active YSLB entry
//! and YSTB body; identifiers are local to the release.
use super::{Arg,Command};
use serde::Deserialize;
use std::collections::{HashMap,HashSet};

#[derive(Deserialize)]
pub(super) struct Label {
    pub label:String,
    pub index:usize,
    pub script:u16,
}

#[derive(Deserialize)]
#[serde(untagged)]
pub(super) enum Header {
    Legacy(Vec<String>),
    Indexed { commands:Vec<String>, labels:Vec<Label> },
}

#[derive(PartialEq,Clone,Copy)]
pub(super) enum Token<'a> {
    Integer(u16), Int(u16), Str(u16), Array(u8,u16), Literal(&'a [u8]), Op(u8),
}

// Postfix expressions have a tag, a u16 payload length and the payload.
pub(super) fn tokens(mut bytes:&[u8])->Option<Vec<Token<'_>>> {
    use Token::*;
    let mut result=Vec::new();
    while !bytes.is_empty() {
        if result.len()==16 {return None;}
        let [tag,lo,hi,rest @ ..]=bytes else {return None};
        let (value,tail)=rest.split_at_checked(u16::from_le_bytes([*lo,*hi]) as usize)?;
        result.push(match (*tag,value) {
            (b'B',[v])=>Integer(*v as u16),
            (b'W',[a,b])=>Integer(u16::from_le_bytes([*a,*b])),
            (b'H',[b'@',a,b])=>Int(u16::from_le_bytes([*a,*b])),
            (b'H',[b'$',a,b])=>Str(u16::from_le_bytes([*a,*b])),
            (b'V',[kind,a,b])=>Array(*kind,u16::from_le_bytes([*a,*b])),
            (b'M',[quote @ (b'\''|b'"'),s @ ..,end]) if quote==end=>Literal(s),
            (b')',[0])=>Op(b')'),
            (tag,[])=>Op(tag),
            _=>return None,
        });
        bytes=tail;
    }
    Some(result)
}

impl Arg<'_> {
    pub(super) fn int(&self)->Option<u16> {
        // INT declarations may carry a string-typed destination even when
        // the referenced symbol itself is an H@ integer.
        if !matches!(self.kind,1|3) {return None;}
        if let [Token::Int(id)]=tokens(self.data)?.as_slice() {Some(*id)} else {None}
    }
    pub(super) fn string_ref(&self)->Option<u16> {
        if self.kind!=3 {return None;}
        if let [Token::Str(id)]=tokens(self.data)?.as_slice() {Some(*id)} else {None}
    }
    pub(super) fn number(&self)->Option<u16> {
        if self.kind!=1 {return None;}
        if let [Token::Integer(n)]=tokens(self.data)?.as_slice() {Some(*n)} else {None}
    }
}

impl<'a> Command<'a> {
    pub(super) fn arg(&self,id:u16)->Option<&Arg<'a>> {
        let mut args=self.args.iter().filter(|a|a.id==id);
        let a=args.next()?;
        args.next().is_none().then_some(a)
    }
    pub(super) fn calls(&self,name:&str)->bool {
        self.name=="GOSUB" && self.arg(0).and_then(Arg::literal).is_some_and(|s|s.eq_ignore_ascii_case(name))
    }
    pub(super) fn assignment(&self,op:&str)->Option<(&Arg<'a>,&Arg<'a>)> {
        let [dest,source]=self.args.as_slice() else {return None};
        (self.name==op && dest.id==0 && source.id==0).then_some((dest,source))
    }
}

#[derive(Default)]
pub(super) struct Eris {
    pub live:bool,
    pub fields:bool,
    pub names:HashMap<String,Option<String>>,
    pub slots:super::names::NameSlots,
    pub marks:HashSet<char>,
    pub inline:HashMap<Vec<u8>,char>,
    pub labels:HashSet<String>,
    pub outputs:HashSet<u16>,
    pub routes:HashSet<u16>,
    pub channels:bool,
}

impl Eris {
    pub(super) fn names(&mut self, program:&[Command]) {
        // A definition block contains literal calls prior to its first branch.
        for cmd in program {
            if matches!(cmd.name,"IF"|"GO"|"RETURN"|"END"|"LOOP") {break;}
            if cmd.calls("es.CHAR.NAME.MARK.SET") {
                if let Some(mark)=cmd.arg(21).and_then(Arg::literal) {
                    if mark.chars().count()==1 {self.marks.extend(mark.chars());}
                }
            } else if cmd.calls("es.CHAR.NAME") {
                let Some(key)=cmd.arg(21).and_then(Arg::literal).filter(|k|!k.is_empty()) else {continue};
                let shown=cmd.arg(22).and_then(Arg::literal).filter(|s|!s.is_empty()).map(|s|s.into_owned());
                self.slots.declare(&key,cmd);
                self.names.entry(key.into_owned())
                    .and_modify(|old|if *old!=shown {*old=None;}).or_insert(shown);
            }
        }
    }

    pub(super) fn routine(&mut self,name:&str,start:usize,program:&[Command]) {
        let Some(code)=program.get(start..) else {return};
        let Some(end)=code.iter().position(|c|c.name=="RETURN") else {return};
        let body=&code[..end];
        match name {
            "ES.CHAR.NAME"=>self.slots.register(body),
            "ES.CHAR.NAME.SEARCH"=>self.slots.search(start,&code[..=end]),
            "ES.TX.CRPREPLACE"=>self.replacements(body),
            "ES.SEL.BTN.SEL.ON"=>self.button(body),
            "ES.SND"=>self.channels=channel_map(body,start).is_some(),
            _=>{}
        }
    }

    fn replacements(&mut self,body:&[Command]) {
        use Token::*;
        // The test uses H$ == V$[i] + V$[j]. Its true branch replaces a
        // character in the size stream and removes that code from the body.
        let mut found=HashMap::new();
        for window in body.windows(5) {
            let [test,replace,store,remove,save]=window else {continue};
            if test.name!="IF" || !replace.calls("es._strreplace") || !remove.calls("es._strdel")
                || store.name!="LET" {continue;}
            let Some(test)=test.args.first() else {continue};
            let Some(t)=tokens(test.data) else {continue;};
            let [Str(_),Array(b'$',a),Integer(_),Op(b')'),Array(b'$',b),Integer(_),Op(b')'),Op(b'+'),Op(b'=')]=t.as_slice() else {continue};
            let Some((dest,result))=store.assignment("LET") else {continue};
            let Some((text,cleared))=save.assignment("LET") else {continue};
            let Some(style_id)=dest.string_ref() else {continue};
            let Some(text_id)=text.string_ref() else {continue};
            if a!=b || style_id==text_id || result.data!=cleared.data
                || !matches!(tokens(result.data).as_deref(),Some([Array(b'$',_),Integer(1),Op(b')')]))
                || replace.arg(21).and_then(Arg::string_ref)!=Some(style_id)
                || remove.arg(21).and_then(Arg::string_ref)!=Some(text_id) {continue;}
            let Some(kind)=replace.arg(22).and_then(Arg::literal) else {continue};
            let Some(ch)=kind.chars().next().filter(|v|matches!(v,'R'|'C'|'P') && kind.len()==1) else {continue};
            // The same typed expression is embedded unchanged in the _ instruction.
            let expression=&test.data[6..test.data.len()-3];
            if found.insert(expression.to_vec(),ch).is_some() {return;}
        }
        self.inline=found;
    }

    fn button(&mut self,body:&[Command]) {
        use Token::*;
        let Some((dest,source))=body.first().and_then(|c|c.assignment("INT")) else {return};
        let Some(local)=dest.int() else {return};
        if !matches!(tokens(source.data).as_deref(),Some([Array(b'@',_),Integer(1),Op(b')')])) {return;}
        // SEL.ON copies PINT1 to integer result slots and chooses a possible
        // script override by that same index. Both are checked in the caller.
        let first=body.iter().rposition(|c|matches!(c.name,
            "IF"|"ELSE"|"ELSEIF"|"IFEND"|"LOOP"|"LOOPEND"|"GO"|"GOTO")).map_or(0,|i|i+1);
        for c in &body[first..] {
            let Some((left,right))=c.assignment("LET") else {continue};
            if let Some(id)=left.int() {
                if right.int()==Some(local) {self.outputs.insert(id);} else {self.outputs.remove(&id);}
            }
            if let Some(id)=left.string_ref() {
                if matches!(tokens(right.data).as_deref(),Some([Array(b'$',_),Int(i),Op(b')')]) if *i==local) {
                    self.routes.insert(id);
                } else {self.routes.remove(&id);}
            }
        }
    }
}

// Only the playback bank forwarded to VoiceFileCheck proves per-channel voice
// ids. Other banks (BGM, effects, stop/fade commands) do not start a voice.
fn channel_map(body:&[Command],start:usize)->Option<()> {
    use Token::*;
    for w in body.windows(3) {
        let Some((mode,pint))=w[0].assignment("INT") else {continue};
        let Some((channel,math))=w[1].assignment("INT") else {continue};
        let Some((file,pstr))=w[2].assignment("STR") else {continue};
        if !matches!(tokens(pint.data).as_deref(),Some([Array(b'@',_),Integer(1),Op(b')')]))
            || !matches!(tokens(pstr.data).as_deref(),Some([Array(b'$',_),Integer(2),Op(b')')])) {continue;}
        let mode=mode.int()?;
        if !matches!(tokens(math.data).as_deref(),
            Some([Int(n),Integer(1),Op(b'-'),Integer(10),Op(b'%'),Integer(1),Op(b'+')]) if *n==mode) {continue;}
        let file=file.string_ref()?;
        let channel=channel.int()?;
        let mut banks=HashSet::new();
        for (pc,cmd) in body.iter().enumerate() {
            if let Some((dst,expr))=cmd.assignment("INT") {
                if matches!(tokens(expr.data).as_deref(),
                    Some([Int(a),Integer(20),Op(b'>'),Int(b),Integer(30),Op(b'S'),Op(b'&')])
                    if *a==mode && *b==mode) {banks.insert(dst.int()?);}
            }
            if cmd.name!="IF" || banks.is_empty() {continue;}
            let Some([test,alt,finish])=cmd.args.get(..) else {continue};
            let Some(t)=tokens(test.data) else {continue};
            let [Int(bank),more @ ..]=t.as_slice() else {continue};
            // The helper tests either this bank alone or a disjunction of
            // voice banks. Require the call to be inside that true arm.
            if !banks.contains(bank) || !more.chunks(2).all(|v|matches!(v,[Int(_),Op(b'|')])) {continue;}
            let Some(end)=alt.jump.or(finish.jump) else {continue};
            let Some(yes)=body.get(pc+1..end.checked_sub(start)?) else {continue};
            if yes.iter().any(|call|call.calls("es.VoiceFileCheck")
                && call.arg(1).and_then(Arg::int)==Some(channel)
                && call.arg(22).and_then(Arg::string_ref)==Some(file)) {return Some(());}
        }
    }
    None
}
