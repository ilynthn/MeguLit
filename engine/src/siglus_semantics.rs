// SPDX-License-Identifier: GPL-3.0-or-later
//! Extra offline interpretation of the same typed SS commands used by the live reader.
use super::{call,layout_if_target,natural,skip,targets,word,Call,ChoiceOption,Control,HashMap,Kind,Line,Page,Scene,Script,INT,STR};

// The first integer after the MSGBK element is a member, not a function
// argument. Reject lookalikes with an unrelated return type or overload.
pub(super) fn valid_call(id:i32,member:Option<i32>,variant:usize,args:&[(i32,i32)],result:i32)->bool {
    match id {
        0|74=>result==0 && variant==0 && matches!(args,[(STR,_)]),
        1|85|99=>result==if id==99 {INT} else {0} && variant==0 && args.is_empty(),
        54|55=>result==if id==55 {INT} else {0} && variant==0 && matches!(args,[(INT,_)]),
        76|77=>result==INT && matches!((variant,args),(0,[(STR,_),..])|(1,[(INT,_),(STR,_),..])),
        145=>result==0 && matches!((member,variant,args),
            (Some(1|3|5),0,[(STR,_)])|(Some(2),0,[])|
            (Some(4),0,[(INT,_)])|(Some(4),1,[(INT,_),(INT,_)])),
        _=>true,
    }
}

#[derive(Default)]
pub(super) struct History {
    open:bool,
    name:Option<String>,
    voice:Option<(i32,Option<i32>)>,
}
impl History {
    pub(super) fn command(&mut self,page:&mut Page,script:&mut Script,scene:&Scene,cmd:&Call,at:usize) {
        if cmd.id!=145 {*self=Self::default();}
        let value=||cmd.args[0].1;
        let literal=||scene.strings.get(value() as usize).filter(|s|!s.is_empty());
        let mut line=Line::default();
        match cmd.id {
            54|55|85|99=>{
                // Wait commands outside a pending message can time an animation
                // or a menu. They do not create a new line or a voice association.
                if page.timed && page.len>0 {
                    if matches!(cmd.id,85|99) {page.control("waitVoice");}
                    else if value()>0 {
                        page.line.controls.push(Control{value:Some(format!("{}ms",value())),
                            ..Control::new(page.len,"pause")});
                    }
                }
                return;
            }
            0|74=>line.kind=Some(if cmd.id==74 {Kind::Title} else {Kind::System}),
            145=>{
                // A history entry has its own name and clip. Never lend these
                // to the following CD_TEXT or manufacture a live nameplate.
                match cmd.member {
                    Some(2)=>{*self=Self{open:true,..Default::default()};return;}
                    Some(4)=>{
                        if self.open && self.voice.is_none() && value()>=0 {
                            self.voice=Some((value(),cmd.args.get(1).map(|a|a.1).filter(|n|*n>=0)));
                        } else {*self=Self::default();}
                        return;
                    }
                    Some(5)=>{
                        if self.open && self.name.is_none() {self.name=literal().cloned();}
                        else {*self=Self::default();}
                        return;
                    }
                    Some(1|3)=>{
                        let previous=std::mem::take(self);
                        if cmd.member==Some(3) && previous.open {
                            line.speaker=previous.name;
                            if let Some((id,owner))=previous.voice {
                                line.voice=Some(id.to_string());
                                line.voice_owner=owner.map(|n|n.to_string());
                            }
                        }
                        line.kind=Some(Kind::Recollection);
                        line.role=Some("history".into());
                        line.backlog=Some(true);
                    }
                    _=>return,
                }
            }
            18|68|90|91=>{page.timed=false;return;}
            _=>return,
        }
        page.timed=false;
        let Some(text)=literal() else {return;};
        line.text=text.clone();
        line.id=format!("{}@{at}",script.name);
        if page.len>0 {
            page.after.push(line);
        } else {
            line.index=script.lines.len() as u32;
            script.lines.push(line);
        }
    }
}

// L[n] and the A..G, Z and X integer arrays compile to a literal element
// path ending in the array marker (-1) and a subscript. An expression or
// a different register cannot establish that this switch tests SELBTN.
fn integer_slot(bytes:&[u8])->bool {
    if bytes.first()!=Some(&8)||!matches!(bytes.len(),28|37) {return false;}
    let mut path=[0;4];
    for (index,b) in bytes[1..].chunks_exact(9).enumerate() {
        if b[0]!=2||word(b,1)!=Some(INT) {return false;}
        path[index]=word(b,5).unwrap();
    }
    matches!(&path[..(bytes.len()-1)/9], [25..=32|137,-1,n]|[83,0,-1,n] if *n>=0)
}

enum Dispatch {
    Switch { cases:HashMap<usize,usize>, fallback:usize },
    If { index:usize, yes:usize, no:usize },
}

fn boundary(code:&[u8],mut p:usize,target:usize)->bool {
    if target<p || target>=code.len() {return false;}
    let mut elements=Vec::new();
    while p<target {
        let Some((next,_))=skip(code,p,&mut elements) else {return false;};
        p=next;
    }
    p==target
}

fn dispatch(scene:&Scene,start:usize,at:usize,mut p:usize)->Option<Dispatch> {
    let code=scene.code;
    let slot=code.get(start..at)?;
    if !integer_slot(slot)||*code.get(p)?!=32||word(code,p+1)?!=13||
        word(code,p+5)?!=INT||word(code,p+9)?!=1 {return None;}
    p+=13;
    loop {
        while code.get(p)==Some(&1) {p+=5;} // CD_NL
        if code.get(p..)?.starts_with(slot) {break;}
        // An intervening assignment, macro, far call or branch may replace
        // the saved result. Only SELPOINT and CLEAR leave it intact here.
        let guard=call(code,p,true)?;
        if !matches!(guard.id,1|11)||code.get(guard.end)!=Some(&3)||word(code,guard.end+1)?!=0 {return None;}
        p=guard.end+5;
    }
    p+=slot.len();
    if *code.get(p)?!=5 {return None;} // CD_PROPERTY
    p+=1;
    let joins=|end|scene.labels.chunks_exact(4).any(|b|natural(b,0).is_some_and(|q|start<q&&q<end));
    // IF(slot == i) compiles to a conditional jump over the body. The
    // compiler appends a GOTO to the common end just before the false arm.
    if code.get(p)==Some(&2) {
        if word(code,p+1)?!=INT||code.get(p+9)!=Some(&34)||word(code,p+10)?!=INT||
            word(code,p+14)?!=INT||code.get(p+18..p+20)?!=[16,18] {return None;}
        let index=natural(code,p+5)?;
        let yes=p+24;
        let no=natural(scene.labels,natural(code,p+20)?.checked_mul(4)?)?;
        if joins(yes)||no<=yes+5||no>=code.len()||code[no-5]!=16||!boundary(code,yes,no-5) {return None;}
        let end=natural(scene.labels,natural(code,no-4)?.checked_mul(4)?)?;
        if !boundary(code,no,end) {return None;}
        return Some(Dispatch::If{index,yes,no});
    }
    let mut cases=Vec::new();
    // CD_COPY, constant comparison, CD_GOTO_TRUE. The operand is an
    // index into the DAT label directory, not an offset or a button ID.
    while code.get(p)==Some(&4) {
        if word(code,p+1)?!=INT||code.get(p+5)!=Some(&2)||word(code,p+6)?!=INT||
            code.get(p+14)!=Some(&34)||word(code,p+15)?!=INT||word(code,p+19)?!=INT||
            code.get(p+23..p+25)?!=[16,17] {return None;}
        let index=word(code,p+10)?;
        let label=natural(code,p+25)?.checked_mul(4)?;
        cases.push((index,natural(scene.labels,label)?));
        p+=29;
    }
    if cases.is_empty()||code.get(p)!=Some(&3)||word(code,p+1)?!=INT||code.get(p+5)!=Some(&16){return None;}
    // A value missing from all comparisons follows the unconditional
    // jump to DEFAULT, or to the instruction after the switch.
    let goto=|at:usize|->Option<usize>{
        if code.get(at)!=Some(&16){return None;}
        natural(scene.labels,natural(code,at+1)?.checked_mul(4)?)
    };
    let fallback=goto(p+5)?;
    p+=10;
    if cases[0].1!=p || joins(p) {return None;}
    let mut result=HashMap::new();
    let mut end=None;
    for (i,&(index,target)) in cases.iter().enumerate() {
        // The POP at entry precedes any side effects. Every case ends on its
        // own GOTO to the common exit, never in the middle of an operand.
        if code.get(target)!=Some(&3)||word(code,target+1)?!=INT{return None;}
        let exit=cases.get(i+1).map_or(fallback,|x|x.1).checked_sub(5)?;
        if !boundary(code,target+5,exit) {return None;}
        let out=goto(exit)?;
        if end.replace(out).is_some_and(|prev|prev!=out){return None;}
        if index>=0 && result.insert(index as usize,target).is_some(){return None;}
    }
    let end=end?;
    if end>=code.len() || (fallback!=end && (!boundary(code,fallback,end.checked_sub(5)?)||goto(end-5)?!=end)) {
        return None;
    }
    Some(Dispatch::Switch{cases:result,fallback})
}

pub(super) fn buttons(cmd:&Call,scene:&Scene,n:usize,start:usize,at:usize,name:&str)->Option<Vec<ChoiceOption>> {
    let mut args=cmd.args.as_slice();
    if matches!(args.first(),Some((INT,_))) {args=&args[1..];} // button template
    let mut visible=Vec::new();
    let mut index=0;
    while let [(STR,id),rest @ ..]=args {
        let text=scene.strings.get(*id as usize)?;
        args=rest;
        let mut kind=1;
        if let [(INT,t),tail @ ..]=args {
            kind=*t;
            args=tail;
            if matches!(args.first(),Some((INT,_))) {args=&args[1..];} // colour index
        }
        // OFF and layout-only buttons occupy indices but are not drawn.
        if matches!(kind,1|2) {visible.push((index,text));}
        index+=1;
    }
    if !args.is_empty()||visible.is_empty(){return None;}
    let jumps=dispatch(scene,start,at,cmd.end+4);
    let labels=match &jumps {
        Some(Dispatch::Switch{cases,..})=>targets(&scene.source,n)
            .filter(|rows|rows.len()==cases.len()&&rows.iter().all(|(index,_)|cases.contains_key(index))),
        Some(Dispatch::If{index:tested,..})=>layout_if_target(&scene.source,n,index)
            .filter(|(i,_)|i==tested).map(|target|vec![target]),
        None=>None,
    };
    let mut options=Vec::new();
    for (i,text) in visible {
        let mut option=ChoiceOption{text:text.clone(),..Default::default()};
        let destination=match &jumps {
            Some(Dispatch::Switch{cases,fallback})=>Some(*cases.get(&i).unwrap_or(fallback)),
            Some(Dispatch::If{index,yes,no})=>Some(if i==*index {*yes} else {*no}),
            None=>None,
        };
        if let Some(dest)=destination {
            let label=labels.as_ref().and_then(|list|list.iter().find(|(k,_)|*k==i));
            if let Some((_,target))=label.filter(|(_,s)|s.starts_with('#')&&s.len()>1&&!s.contains(char::is_whitespace)) {
                option.target=Some(target.clone());
                option.target_kind=Some("label");
            } else {
                option.target=Some(format!("{name}@{dest}"));
                option.target_kind=Some("byte");
            }
        }
        options.push(option);
    }
    Some(options)
}
