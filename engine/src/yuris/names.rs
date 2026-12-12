// SPDX-License-Identifier: GPL-3.0-or-later
//! Recover a display-name slot only if the registration routine, lookup
//! routine and literal registration agree. No array address or initial value
//! is portable across games.
use super::{Arg, Command};
use super::eris::{tokens, Token::*};
use std::collections::HashMap;

#[derive(Default)]
pub(super) struct NameSlots {
    // CHAR.NAME stores PSTR2 and PINT5 in parallel tables.
    registered: Option<(u16,u16)>,
    // CHAR.NAME.SEARCH reads the static display name, then optionally a
    // global string indexed through that parallel PINT5 table.
    lookup: Option<(u16,u16,u16)>,
    slots: HashMap<String,Option<u16>>,
}

impl NameSlots {
    pub(super) fn declare(&mut self,key:&str,cmd:&Command) {
        // A literal display (including ？？？) must remain visible. Only a
        // known empty display and a constant slot establish this binding.
        let slot=cmd.arg(22).and_then(Arg::literal).filter(|s|s.is_empty())
            .and_then(|_|cmd.arg(5).and_then(Arg::number));
        self.slots.entry(key.to_owned()).and_modify(|old| {
            if *old!=slot {*old=None;}
        }).or_insert(slot);
    }

    pub(super) fn register(&mut self,body:&[Command]) {
        let mut display=None;
        let mut index=None;
        for c in body {
            let Some((dest,source))=c.assignment("LET") else {continue};
            let (Some(dst),Some(src))=(tokens(dest.data),tokens(source.data)) else {continue};
            let [Array(dtype,table),Array(b'@',counter),Integer(0),Op(b')'),Integer(1),Op(b'-'),Op(b')')]
                =dst.as_slice() else {continue};
            let [Array(stype,_),Integer(param),Op(b')')]=src.as_slice() else {continue};
            let target=match (*dtype,*stype,*param,dest.kind,source.kind) {
                (b'$',b'$',2,3,3)=>&mut display,
                (b'@',b'@',5,1,1)=>&mut index,
                _=>continue,
            };
            if target.replace((*table,*counter)).is_some() {return;}
        }
        if let (Some((names,a)),Some((indices,b)))=(display,index) {
            if a==b {self.registered=Some((names,indices));}
        }
    }

    pub(super) fn search(&mut self,start:usize,routine:&[Command]) {
        let [prefix @ ..,test,assign,close,ret]=routine else {return};
        if test.name!="IF" || close.name!="IFEND" || ret.name!="RETURN" {return;}
        let [test_expr,otherwise,finish]=test.args.as_slice() else {return};
        if test_expr.kind!=1 || otherwise.kind!=0 || otherwise.jump.is_some() || !otherwise.data.is_empty()
            || finish.jump!=Some(start+routine.len()-2) {return;}
        let Some((dest,source))=assign.assignment("LET") else {return};
        let Some(label)=dest.string_ref() else {return};
        if ret.args.get(2).and_then(Arg::string_ref)!=Some(label) {return;}
        let Some(selected)=ret.args.first().and_then(Arg::int) else {return};
        let Some(t)=tokens(test_expr.data) else {return};
        let [Array(b'@',indices),Int(i),Op(b')'),Integer(0),Op(b'Z')]=t.as_slice() else {return};
        let Some(s)=tokens(source.data) else {return};
        let [Array(b'$',bank),Array(b'@',table),Int(j),Op(b')'),Op(b')')]=s.as_slice() else {return};
        if i!=j || indices!=table || *i!=selected {return;}
        let mut lookup=None;
        for c in prefix {
            let Some((dst,initial))=c.assignment("STR") else {continue};
            if !matches!(tokens(dst.data).as_deref(),Some([Str(k)]) if *k==label) {continue;}
            let Some(t)=tokens(initial.data) else {return};
            let [Array(b'$',names),Int(k),Op(b')')]=t.as_slice() else {return};
            if *k!=selected || lookup.is_some() {return;}
            lookup=Some((*names,*indices,*bank));
        }
        self.lookup=lookup;
    }

    fn bank(&self)->Option<u16> {
        let (names,indices,bank)=self.lookup?;
        (self.registered?==(names,indices)).then_some(bank)
    }

    pub(super) fn speaker(&self,key:&str)->Option<String> {
        let slot=self.slots.get(key).copied().flatten()?;
        Some(reference(self.bank()?,slot))
    }

    pub(super) fn body(&self,arg:&Arg)->Option<String> {
        let t=tokens(arg.data)?;
        let [Array(b'$',bank),Integer(slot),Op(b')')]=t.as_slice() else {return None};
        if self.bank()?!=*bank || !self.slots.values().any(|v|*v==Some(*slot)) {return None;}
        Some(reference(*bank,*slot))
    }
}

fn reference(bank:u16, slot:u16)->String {
    format!("V${bank}[{slot}]")
}
