// SPDX-License-Identifier: GPL-3.0-or-later
//! Classify stack operands by the code that consumes them (RRFZ, #1394).
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
#[path = "fields.rs"]
mod fields;

pub(super) fn word(b: &[u8], i: usize) -> Option<u16> {
    Some(u16::from_le_bytes(b.get(i..i+2)?.try_into().ok()?))
}
pub(super) fn dword(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(i..i+4)?.try_into().ok()?))
}

fn resource(op: u16, cvns: bool) -> usize {
    if cvns {
        return match op {
            0x2010 | 0x20c0 | 0x21d4 => 1, 0x2020..=0x2026 => 2,
            0x20a0 => 3, 0x20b0 => 5, _ => 0,
        };
    }
    match op {
        0x2015 | 0x2016 | 0x2080 | 0x2098 | 0x20c0 => 1,
        0x2010..=0x2014 | 0x2019 | 0x201a | 0x2081 => 2,
        0x2038 | 0x20a0 => 3,
        0x2035 | 0x20a4 | 0x211e | 0x23b8 => 4,
        0x20b0 | 0x2308 => 5, 0x20ba | 0x2268..=0x226e => 6, _ => 0,
    }
}

fn expr(code: &[u8], start: usize, depth: usize, strings: &mut Vec<u32>) -> Option<usize> {
    if depth >= 64 { return None; }
    let k = word(code,start)?;
    if !(0x200..=0x202).contains(&k) { return None; }
    let mut p=start+2;
    for _ in 0..=128 {
        let t=word(code,p)?;
        p+=2;
        match (k,t) {
            (_,0x20f) => return Some(p),
            (_,0x160..=0x172) => {}
            (0x200|0x202,0x173..=0x17e) => {}
            (0x201,0x122) => { strings.push(dword(code,p)?); p+=4; }
            (0x201,0x120|0x125|0x127) |
            (0x200|0x202,0x100|0x103|0x104|0x106|0x108|0x10a|0x10e|0x10f|0x129|0x12a|0x12c|0x12e) => p+=4,
            (0x200|0x202,0x200) => p=expr(code,p-2,depth+1,strings)?,
            (0x201,0x121) | (0x200|0x202,0x101|0x102|0x12b) => p=expr(code,p,depth+1,strings)?,
            (0x200|0x202,0x105|0x109|0x110|0x112|0x12d|0x12f) => p=expr(code,p+4,depth+1,strings)?,
            (0x200|0x202,0x107|0x10b|0x111|0x113) => {
                p=expr(code,p+6,depth+1,strings)?;
                if matches!(t,0x111|0x113) {p=expr(code,p,depth+1,strings)?;}
            }
            _ => return None,
        }
    }
    None
}

#[derive(Clone, Copy)]
struct Arg { at:usize, push:usize, kind:u16, value:Option<u32> }
struct Call { at:usize, args:Vec<Arg>, target:Option<usize> }
#[derive(Clone,Copy)]
struct Stop { op:u16, end:usize, dest:usize }
#[derive(Default)]
struct Flow {
    targets:HashSet<usize>, calls:Vec<Call>, stops:BTreeMap<usize,Stop>,
    effects:BTreeMap<usize,u8>, frames:HashMap<usize,u32>, text_labels:BTreeMap<usize,(u32,u32)>,
    fields:bool, inputs:HashMap<usize,Vec<Arg>>, case_vars:HashMap<usize,u32>,
    writes:BTreeSet<usize>,
}

const DRAW:u8=1;
const LOG:u8=2;
const WAIT:u8=4;
const BUTTON:u8=8;
const SELECT:u8=16;
const TEXT_OPTION:u8=32;

fn walk(code:&[u8], labels:&[usize], entry:usize, cvns:bool, semantic:bool) -> Option<Flow> {
    let mut flow=Flow{fields:semantic && !cvns,..Default::default()};
    flow.targets.extend(labels);
    flow.targets.insert(entry);
    let mut starts=vec![false;code.len()];
    let mut args=Vec::new();
    let mut p=0;
    while p<code.len() {
        let at=p;
        starts[p]=true;
        let op=word(code,p)?;
        p+=2;
        if (0x200..=0x202).contains(&op) {
            let mut frames=Vec::new();
            p=expr(code,at,0,&mut frames)?;
            if let [slot]=frames.as_slice() { flow.frames.insert(at,*slot); }
            if flow.fields && op==0x200 && word(code,at+2)==Some(0x101)
                && matches!(word(code,p-4),Some(0x170|0x173..=0x17e)) {
                flow.writes.insert(at);
            }
            if flow.fields && op==0x200 && p==at+10 && word(code,at+2)==Some(0x108) && word(code,p)==Some(0x403) {
                flow.case_vars.insert(p,dword(code,at+4)?);
            }
            if word(code,p)==Some(0x430) {
                starts[p]=true;
                let tag=word(code,at+2)?;
                let literal=p==at+10 && matches!((op,tag),(0x200,0x100)|(0x201,0x120));
                args.push(Arg{at,push:p,kind:op,value:if literal {Some(dword(code,at+4)?)} else {None}});
                p+=2;
                continue;
            }
        } else if (0x2000..=0x27ff).contains(&op) {
            let effect=match (cvns,op) {
                (true,0x2112|0x2117)|(false,0x2152)=>DRAW,
                (true,0x212c)|(false,0x2136)=>LOG,
                (_,0x2153|0x2158)=>WAIT,
                // Message helpers can also send scratch strings to 0x2154. A legacy
                // option forwards the caller's frame string and its button index.
                (false,0x2154) if matches!(args.as_slice(), [label,index] if
                    label.kind==0x201 && flow.frames.contains_key(&label.at) && index.kind==0x200)=>TEXT_OPTION,
                (false,0x2212)=>BUTTON, (false,0x2217)=>SELECT, _=>0,
            };
            if effect==TEXT_OPTION {
                if let Some(index)=args[1].value {flow.text_labels.insert(at,(index,flow.frames[&args[0].at]));}
            } else if effect!=0 {flow.effects.insert(at,effect);}
            if flow.fields && args.len()<=10 && (matches!(effect,DRAW|LOG|WAIT|BUTTON|SELECT)
                || matches!(op,0x2140|0x2143..=0x2149|0x214f|0x2155|0x215d)) {
                flow.inputs.insert(at,args.clone());
            }
            let n=resource(op,cvns);
            if n!=0 && args.len()>=n {
                flow.calls.push(Call{at,args:args[args.len()-n..].to_vec(),target:None});
            }
        } else {
            let size=match op {
                0x400..=0x402=>4, 0x403|0x407=>8, 0x405|0x410..=0x414=>2,
                0x416|0x430=>0, 0x440|0x442=>6, _=>return None,
            };
            code.get(p..p+size)?;
            p+=size;
            if matches!(op,0x400..=0x403|0x405|0x407) {
                let dest=if op==0x405 {*labels.get(word(code,at+2)? as usize)?} else {dword(code,p-4)? as usize};
                flow.targets.insert(dest);
                flow.stops.insert(at,Stop{op,end:p,dest});
            } else if matches!(op,0x411|0x413|0x414) {
                flow.stops.insert(at,Stop{op,end:p,dest:0});
            } else if op==0x410 {
                if flow.fields {flow.writes.insert(at);}
                let target=*labels.get(word(code,at+2)? as usize)?;
                if (3..=7).contains(&args.len()) {
                    flow.calls.push(Call{at,args:std::mem::take(&mut args),target:Some(target)});
                }
            }
        }
        args.clear();
    }
    flow.targets.iter().all(|&t| starts.get(t)==Some(&true)).then_some(flow)
}

#[derive(Default,Clone)]
struct Routine {
    argc:usize, message:bool, buttons:bool, text_options:BTreeMap<u32,Option<u32>>, cases:BTreeMap<u32,usize>,
    sites:BTreeSet<usize>, menu_cases:BTreeSet<usize>, all_log:bool, draws_wait:bool,
    fields:fields::Presentation,
}

impl Flow {
    fn routine(&self, code:&[u8], entry:usize, cvns:bool, fuel:&mut usize) -> Option<Routine> {
        let mut result=Routine::default();
        let mut stack=vec![(entry,0_u8)];
        let mut visited=HashSet::new();
        while let Some((pc,mut flags))=stack.pop() {
            if !visited.insert((pc,flags)) {continue;}
            *fuel=fuel.checked_sub(1)?;
            let Some((&at,stop))=self.stops.range(pc..).next() else {return Some(Routine::default());};
            for (&site,e) in self.effects.range(pc..at) {
                flags|=e;
                if self.fields {result.sites.insert(site);}
            }
            for (_, &(index,slot)) in self.text_labels.range(pc..at) {
                result.text_options.entry(index).and_modify(|known|{if *known!=Some(slot){*known=None;}}).or_insert(Some(slot));
            }
            match stop.op {
                0x411=>{
                    let bytes=word(code,at+2)? as usize;
                    if bytes==0 || bytes%4!=0 || (result.argc!=0 && result.argc!=bytes/4) {return Some(Routine::default());}
                    result.all_log=(result.argc==0 || result.all_log) && flags&LOG!=0;
                    result.draws_wait=(result.argc==0 || result.draws_wait) && (flags&DRAW==0 || flags&WAIT!=0);
                    result.argc=bytes/4;
                    result.message |= if cvns {flags&(DRAW|LOG)!=0} else {
                        (result.argc==5 && flags&LOG!=0) || (flags&DRAW!=0 && flags&(LOG|WAIT)!=0)
                    };
                    result.buttons |= flags&(BUTTON|SELECT)==BUTTON|SELECT;
                }
                0x413|0x414=>return Some(Routine::default()),
                op=>{
                    stack.push((stop.dest,flags));
                    if (0x401..=0x403).contains(&op) {stack.push((stop.end,flags));}
                    if op==0x403 {
                        if let Some(&slot)=self.frames.get(&stop.dest) {
                            if self.fields {result.menu_cases.insert(at);}
                            result.cases.insert(dword(code,at+2)?,slot as usize);
                        }
                    }
                }
            }
        }
        if self.fields && result.message {result.fields=self.presentation(code,entry,&result);}
        Some(result)
    }
}

#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub(super) struct Message {
    pub voice:usize,pub speaker:usize,pub line_id:Option<u32>,
    #[serde(skip)] pub fields:fields::Presentation,
}
#[derive(Default,Serialize)]
pub struct Analysis {
    pub(super) messages:BTreeMap<usize,Message>, anchors:Vec<usize>,
    pub(super) choices:BTreeMap<usize,Vec<usize>>, pub(super) incomplete:bool,
    #[serde(skip)] pub(super) targets:BTreeMap<usize,Vec<usize>>,
}

// Keep the physical index independent of optional scene metadata.
pub fn classify(script:&[u8]) -> Option<Analysis> {analyze(script,false)}

pub(super) fn analyze(script:&[u8], semantic:bool) -> Option<Analysis> {
    let cvns=script.starts_with(b"PSS0");
    let count=dword(script,16)? as usize;
    let size=dword(script,20)? as usize;
    if count>65536 || size==0 || size>4*1024*1024 {return None;}
    let base=48+4*count;
    let labels:Vec<_>=script.get(48..base)?.chunks_exact(4)
        .map(|b|u32::from_le_bytes(b.try_into().unwrap()) as usize).collect();
    let code=script.get(base..base+size)?;
    let flow=walk(code,&labels,dword(script,32)? as usize,cvns,semantic)?;
    let mut result=Analysis::default();
    let mut routines=HashMap::new();
    let mut fuel=100000;
    for call in &flow.calls {
        let a=&call.args;
        if flow.targets.contains(&call.at) || a.iter().enumerate().any(|(i,v)|
            flow.targets.contains(&v.push) || (i>0 && flow.targets.contains(&v.at))) {continue;}
        let Some(target)=call.target else {
            result.anchors.extend(a.iter().filter(|v|v.kind==0x201 && v.value.is_some()).map(|v|base+v.at));
            continue;
        };
        let strings_first=a.len()>=if cvns {4} else {5} && (!cvns || a.len()<=5)
            && a[..3].iter().all(|v|v.kind==0x201) && a[3..].iter().all(|v|v.kind==0x200);
        let choice=!cvns && a[0].kind==0x200 && a[1..].iter().all(|v|v.kind==0x201);
        if !strings_first && !choice {continue;}
        if let std::collections::hash_map::Entry::Vacant(e)=routines.entry(target) {
            e.insert(flow.routine(code,target,cvns,&mut fuel)?);
        }
        let info=&routines[&target];
        if info.argc!=a.len() {continue;}
        let label_at=|slot:usize| {
            if slot<8 || slot%4!=0 {return None;}
            let arg=a.get((a.len()+1).checked_sub(slot/4)?)?;
            (arg.kind==0x201 && arg.value.is_some()).then_some(base+arg.at)
        };
        if strings_first && info.message {
            if a[..3].iter().any(|v|v.value.is_none()) {result.incomplete=true;continue;}
            result.messages.insert(base+a[0].at,Message{fields:info.fields,voice:base+a[1].at,speaker:base+a[2].at,
                line_id:a.get(if a.len()==7 {6} else {4}).and_then(|v|v.value)});
        } else if choice && info.buttons {
            // The menu compares each zero-based button id and assigns its label
            // from a frame-relative string. The return address occupies the last word.
            let order:Option<Vec<_>>=(0..a.len()-1).map(|i|label_at(*info.cases.get(&(i as u32))?)).collect();
            if let Some(labels)=order {
                if flow.fields {
                    if let Some(dest)=flow.choice_targets(code,info,call.at+4,labels.len()) {
                        result.targets.insert(base+call.at,dest);
                    }
                }
                result.choices.insert(base+call.at,labels);
            }
            else {result.incomplete=true;}
        } else if strings_first && info.text_options.len()>=2 {
            let labels:Option<Vec<_>>=info.text_options.values().map(|slot|label_at((*slot)? as usize)).collect();
            if let Some(labels)=labels {result.choices.insert(base+call.at,labels);}
        }
    }
    Some(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cmvs_text_option_evidence_belongs_to_the_called_helper() {
        // Entry 0 jumps past the text-option routine at 6 to the dialogue at 36.
        let words: [u16; 22] = [0x400, 36, 0, 0x201, 0x122, 32, 0, 0x20f, 0x430,
            0x200, 0x100, 0, 0, 0x20f, 0x430, 0x2154, 0x411, 28, 0x2152, 0x2153, 0x411, 28];
        let code: Vec<u8> = words.iter().flat_map(|word| word.to_le_bytes()).collect();
        let flow = walk(&code, &[0, 6], 0, false, true).unwrap();
        let mut fuel = 100;
        let dialogue = flow.routine(&code, 0, false, &mut fuel).unwrap();
        assert!(dialogue.message && dialogue.text_options.is_empty());
        let menu = flow.routine(&code, 6, false, &mut fuel).unwrap();
        assert_eq!(menu.text_options.get(&0),Some(&Some(32)));
        assert!(!menu.message);
    }
}
