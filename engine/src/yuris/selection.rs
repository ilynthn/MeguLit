// SPDX-License-Identifier: GPL-3.0-or-later
//! ERIS choice dispatch after ES.SEL.SET. A label is only a target when the
//! displayed slot, the selector written by the button routine, both mode arms
//! and a real YSLB entry agree.
use super::Command;
use super::eris::{tokens,Eris,Token::*};
use std::ops::Range;

struct Conditional<'a> { test:&'a [u8], yes:Range<usize>, otherwise:Option<usize>, end:usize }
fn branch<'a>(code:&[Command<'a>], at:usize)->Option<Conditional<'a>> {
    let c=code.get(at)?;
    let [test,alternate,finish]=c.args.as_slice() else {return None};
    if c.name!="IF" || test.kind!=1 || alternate.kind!=0 || finish.kind!=0 || c.args.iter().any(|a|a.id!=0) {return None;}
    let end=finish.jump?;
    let otherwise=alternate.jump;
    if otherwise.is_none() && !alternate.data.is_empty() {return None;}
    let last=if let Some(i)=otherwise {
        if i<=at+1 || i>=end || code.get(i-1)?.name!="IFBLEND" {return None;}
        i-1
    } else {end};
    (at<last).then_some(Conditional{test:test.data,yes:at+1..last,otherwise,end})
}

fn nonempty(data:&[u8])->Option<u16> {
    if let [Str(id),Literal(b""),Op(b'!')]=tokens(data)?.as_slice() {Some(*id)} else {None}
}

fn go(code:&[Command], variable:u16)->Option<()> {
    let one=match code {
        [go]=>go,
        [save,go] if save.calls("es.POSDATA.SET")=>go,
        _=>return None,
    };
    (one.name=="GO" && one.args.len()==1 && one.arg(0)?.string_ref()==Some(variable)).then_some(())
}

fn arm(code:&[Command], range:Range<usize>)->Option<(u16,u16,String)> {
    let (label,value)=code.get(range.start)?.assignment("LET")?;
    let (fallback,empty)=code.get(range.start+1)?.assignment("LET")?;
    let key=label.string_ref()?;
    let other=fallback.string_ref()?;
    if key==other || !empty.literal()?.is_empty() {return None;}
    let cond=branch(code,range.start+2)?;
    if cond.end+1!=range.end {return None;}
    let t=tokens(cond.test)?;
    let [Int(result),Integer(id),Op(b'=')]=t.as_slice() else {return None};
    let primary=branch(code,cond.yes.start)?;
    if primary.otherwise.is_some() || primary.end+1!=cond.yes.end || nonempty(primary.test)?!=key {return None;}
    go(code.get(primary.yes)?,key)?;
    let otherwise=cond.otherwise?;
    let cmd=code.get(otherwise)?;
    let [alt,jump,end]=cmd.args.as_slice() else {return None};
    if alt.kind!=1 || nonempty(alt.data)?!=other || [jump,end].iter().any(|x|
        x.kind!=0 || x.jump.is_some() || !x.data.is_empty()) {return None;}
    go(code.get(otherwise+1..cond.end)?,other)?;
    Some((*result,*id,value.literal()?.into_owned()))
}

pub(super) fn targets(code:&[Command], at:usize, slots:&[u16], eris:&Eris)->Option<Vec<String>> {
    let menu=code.get(at)?;
    if menu.args.iter().any(|arg|arg.id!=0 &&
        (!(21..=30).contains(&arg.id) || menu.arg(arg.id).is_none())) {return None;}
    let wait=code.get(at+1)?;
    if wait.name!="WAIT" || wait.args.len()!=1 || wait.arg(0)?.number()!=Some(1) {return None;}
    let redirect=branch(code,at+2)?;
    let route=nonempty(redirect.test)?;
    if !eris.routes.contains(&route) || redirect.otherwise.is_some() {return None;}
    let [flag,override_go]=code.get(redirect.yes)? else {return None};
    let (var,set)=flag.assignment("LET")?;
    if var.int().is_none() || set.number()!=Some(1) {return None;}
    go(std::slice::from_ref(override_go),route)?;
    let mut pc=redirect.end+1;
    // The checks can be compiled in reverse order. Dispatch uses the button
    // number, independent of the order of the IF instructions.
    let mut out=vec![None;slots.len()];
    let mut selector=None;
    for _ in slots {
        let mode=branch(code,pc)?;
        let [Int(_)]=tokens(mode.test)?[..] else {return None};
        let split=mode.otherwise?;
        if !code.get(split)?.args.is_empty() {return None;}
        let left=arm(code,mode.yes)?;
        let right=arm(code,split+1..mode.end)?;
        let (reg,id,label)=left;
        if reg!=right.0 || id!=right.1 || label!=right.2
            || !eris.outputs.contains(&reg) || !eris.labels.contains(&label)
            || selector.is_some_and(|previous|reg!=previous) {return None;}
        selector=Some(reg);
        let slot=slots.iter().position(|&n|n==id)?;
        if out[slot].replace(label).is_some() {return None;}
        pc=mode.end+1;
    }
    out.into_iter().collect()
}
