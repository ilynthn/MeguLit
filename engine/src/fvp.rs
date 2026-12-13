// SPDX-License-Identifier: GPL-3.0-or-later
//! Resolve HCB calls through each program's function and named syscall tables.
use crate::model::{Choice, ChoiceOption, Control, Kind, Line, MessageWindow, RubySpan, Script};
use encoding_rs::SHIFT_JIS;
use std::collections::{HashMap, HashSet};

mod geometry;
pub use geometry::classify;

#[derive(Clone, Copy)]
struct Op { at:usize, tag:u8, arg:usize, end:usize }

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
        if tag!=0 {out.push(Op{at,tag,arg,end:at+1+size});}
        at+=1+size;
    }
    (at==end).then_some(out)
}
fn literal(b:&[u8],op:&Op)->Option<String> {
    if op.tag!=14{return None;}
    let raw=b.get(op.at+2..op.at+2+op.arg)?.strip_suffix(&[0])?;
    SHIFT_JIS.decode_without_bom_handling_and_without_replacement(raw).map(|t|t.trim().into())
}
impl Op {
    fn integer(self)->Option<i32> {
        match self.tag {
            10=>Some(self.arg as i32),
            11=>Some(self.arg as i16 as i32),
            12=>Some(self.arg as i8 as i32),
            _=>None,
        }
    }
    fn is_message(self)->bool {self.tag==16 && self.arg as i8 == -5}
}

#[derive(Clone,Default)]
struct TextBuffer {
    width:Option<u32>, height:Option<u32>, size:Option<u32>, color:Option<String>,
    ruby:Option<i32>, waits:Option<i32>, controls:Vec<Control>,
}
#[derive(Default)]
struct Presentation {
    buffer:TextBuffer, id:i32, clear_after:bool, backlog:bool, voice:Option<String>,
}

fn voice_id(number:i32)->Option<String>{
    (1..1_000_000_000).contains(&number).then(||format!("{number:09}"))
}

// The four argument formatter receives the message in local -5. Only bind
// attributes to a direct TextPrint of that exact argument. The same helper
// may print quotes, the name plate or other UI into unrelated buffers.
fn presentation(f:&[Op],sys:&[(&str,u8)])->Option<Presentation>{
    if f.first()?.arg&255!=4 {return None;}
    let mut buffers=HashMap::<i32,TextBuffer>::new();
    let mut palette=HashMap::<i32,String>::new();
    let mut printed:Option<Presentation>=None;
    let (mut content,mut voice,mut entry)=(false,None,None);
    let mut p=1;
    loop {
        let start=p;
        while f.get(p).is_some_and(|o|matches!(o.tag,8..=16)){p+=1;}
        let op=*f.get(p)?;
        if matches!(op.tag,4|5){break;} // A truncated helper has no proven final state.
        // Stack expressions and branching formatters cannot prove one print site.
        if op.tag!=3 {return None;}
        let (name,argc)=*sys.get(op.arg)?;
        let args=&f[start..p];
        p+=1;
        if args.len()!=usize::from(argc){return None;}
        match (name,args) {
            ("ColorSet",[slot,r,g,b,_])=>{
                let id=slot.integer()?;
                if !(0..=255).contains(&id){continue;}
                palette.remove(&id);
                let channel=|op:Op|u8::try_from(op.integer()?).ok();
                if let (Some(r),Some(g),Some(b))=(channel(*r),channel(*g),channel(*b)){
                    palette.insert(id,format!("#{r:02x}{g:02x}{b:02x}"));
                }
            }
            ("HistorySet",[field,value])=>{
                // Setting history fields alone does not append a log entry.
                if field.tag==8 {
                    if content {
                        if entry.is_some(){return None;}
                        entry=Some(voice.take());
                    }
                    voice=None;content=false;
                } else {
                    match field.integer()? {
                        1=>content=value.is_message(),
                        2=>voice=value.integer().and_then(voice_id),
                        _=>{}
                    }
                }
            }
            (_, [id,params @ ..]) if name.starts_with("Text")=>{
                let id=id.integer()?;
                if !(0..32).contains(&id){continue;}
                let buffer=buffers.entry(id).or_default();
                match (name,params) {
                    ("TextBuff",[w,h])=>{
                        let dim=|v:Op|u16::try_from(v.integer()?).ok().map(u32::from);
                        *buffer=TextBuffer{width:dim(*w),height:dim(*h),color:buffer.color.take(),
                            ruby:Some(0),waits:Some(0),..Default::default()};
                    }
                    ("TextSize",[size,_]) if size.tag!=8=>{
                        buffer.size=size.integer().filter(|n|(12..=64).contains(n)).map(|v|v as u32);
                    }
                    ("TextColor",[color,_,_]) if color.tag!=8=>{
                        buffer.color=color.integer().and_then(|k|palette.get(&k).cloned());
                    }
                    ("TextFunction",[_,ruby,wait])=>{
                        let mode=|v:Op|v.integer().filter(|n|(0..=2).contains(n));
                        if ruby.tag!=8 {buffer.ruby=mode(*ruby);}
                        if wait.tag!=8 {buffer.waits=mode(*wait);}
                    }
                    ("TextPos",[x,y])=>{
                        let mut cursor=Control::new(0,"cursor");
                        let coord=|v:Op|v.integer().filter(|n|(0..=65535).contains(n));
                        cursor.x=coord(*x);cursor.y=coord(*y);
                        if cursor.x.is_some()||cursor.y.is_some() {buffer.controls.push(cursor);}
                    }
                    ("TextClear",[])=>{
                        if let Some(row)=printed.as_mut().filter(|r|r.id==id) {row.clear_after=true;}
                        buffer.controls.push(Control::new(0,"clear"));
                    }
                    ("TextPrint",[value]) if value.is_message()=>{
                        if printed.is_some(){return None;}
                        printed=Some(Presentation{buffer:buffer.clone(),id,..Default::default()});
                    }
                    ("TextPrint",[_])=>buffer.controls.clear(),
                    _=>{}
                }
            }
            _=>{}
        }
    }
    let mut result=printed?;
    if let Some(recording)=entry {result.backlog=true;result.voice=recording;}
    Some(result)
}

fn display(raw:&str,format:Option<&Presentation>)->Option<Line> {
    let mut line=Line::default();
    let mut rest=raw;
    if let Some(site)=format {
        let buffer=&site.buffer;
        line.window=Some(MessageWindow{id:Some(site.id.to_string()),w:buffer.width,h:buffer.height,..Default::default()});
        line.controls=buffer.controls.clone();
        line.size=buffer.size;line.color=buffer.color.clone();
        line.voice=site.voice.clone();
        line.backlog=site.backlog.then_some(true);
    }
    // The known trial's authored [reading|base] convention is the fallback.
    // TextFunction can explicitly preserve, strip or render those annotations.
    let ruby=format.and_then(|f|f.buffer.ruby).unwrap_or(2);
    let waits=format.and_then(|f|f.buffer.waits).unwrap_or(0);
    while let Some(next)=rest.find(['[','{']) {
        line.text.push_str(&rest[..next]);
        let marker=rest.as_bytes()[next];
        rest=&rest[next+1..];
        if marker==b'[' && ruby!=0 {
            if let Some((pair,tail))=rest.split_once(']') {
                if let Some((reading,base))=pair.split_once('|').filter(|(a,b)|!a.is_empty()&&!b.is_empty()&&!a.contains('[')) {
                    let start=line.text.encode_utf16().count();
                    line.text.push_str(base);
                    if ruby==2 {
                        line.ruby.push([base.into(),reading.into()]);
                        line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.into()});
                    }
                    rest=tail;continue;
                }
            }
        }
        if marker==b'{' && waits!=0 {
            if let Some((digits,tail))=rest.split_once('}').filter(|(s,_)|s.bytes().all(|b|b.is_ascii_digit())) {
                let ticks=if digits.is_empty(){Some(0)}else{digits.parse::<u32>().ok()};
                if let Some(ms)=ticks.and_then(|n|n.checked_mul(100)) {
                    if waits==2 {
                        let mut control=Control::new(line.text.encode_utf16().count(),if ms==0 {"wait"}else{"pause"});
                        if ms>0 {control.value=Some(format!("{ms}ms"));}
                        line.controls.push(control);
                    }
                    rest=tail;continue;
                }
            }
        }
        line.text.push(marker as char);
    }
    line.text.push_str(rest);
    if format.is_some_and(|f|f.clear_after) {
        line.controls.push(Control::new(line.text.encode_utf16().count(),"clear"));
    }
    (!line.text.is_empty()).then_some(line)
}
fn syscalls(b:&[u8],end:usize)->Option<Vec<(&str,u8)>> {
    let mut p=end+11+usize::from(*b.get(end+10)?);
    let count=u16::from_le_bytes(b.get(p..p+2)?.try_into().ok()?);
    p+=2;
    let mut names=Vec::new();
    for _ in 0..count {
        let len=usize::from(*b.get(p+1)?);
        let name=b.get(p+2..p+2+len)?.strip_suffix(&[0])?;
        names.push((std::str::from_utf8(name).ok()?,b[p]));
        p+=2+len;
    }
    Some(names)
}

#[derive(Clone,Copy,Default)]
enum Value {
    Nil, Int(i32), Parameter(usize), #[default] Unknown,
}
impl Value {
    fn substitute(self,arguments:&[Self])->Self {
        match self {Self::Parameter(i)=>arguments.get(i).copied().unwrap_or_default(),v=>v}
    }
}

fn parameter(op:Op,argc:usize)->Option<usize>{
    if op.tag!=16 {return None;}
    let n=(op.arg as i8 as i32)+argc as i32+1;
    (n>=0 && n<argc as i32).then_some(n as usize)
}

// Read only the scalar argument forms used by the speaker helpers. A missing
// parameter (NIL) differs from a value whose expression we cannot evaluate.
fn operands(prefix:&[Op],count:usize,caller:usize)->Vec<Value>{
    let mut params=vec![Value::Unknown;count];
    let mut iter=prefix.iter().rev();
    for value in params.iter_mut().rev(){
        let Some(op)=iter.next() else {break;};
        *value=match op.tag {
            8=>Value::Nil,
            10..=12=>op.integer().map(Value::Int).unwrap_or_default(),
            16=>parameter(*op,caller).map(Value::Parameter).unwrap_or_default(),
            9|13..=15=>Value::Unknown,
            25=>iter.next().and_then(|v|v.integer()?.checked_neg()).map(Value::Int).unwrap_or_default(),
            _=>break,
        };
    }
    params
}

#[derive(Default,Clone)]
struct Speaker {
    argc:usize, default_name:Option<String>, selector:Value, names:HashMap<i32,String>,
    voice:Value,
}
impl Speaker {
    fn label(&self,args:&[Value])->Option<String>{
        if self.names.is_empty(){return self.default_name.clone();}
        match self.selector.substitute(args) {
            Value::Int(i)=>self.names.get(&i).cloned().or_else(||self.default_name.clone()),
            Value::Nil=>self.default_name.clone(),
            _=>None,
        }
    }
}

// The plate's first string is displayed, while its optional second string can
// be a different history name. Resolve a chain of tests only when each JZ
// lands on the next test and all successful arms jump past the default name.
fn variants(b:&[u8],f:&[Op],calls:&[usize],actor:&mut Speaker)->Option<()> {
    let (&last,tests)=calls.split_last()?;
    let mut next=last.checked_sub(2)?;
    let fallback=literal(b,&f[next])?;
    let mut names=HashMap::new();
    let mut slot=None;
    let mut exit=None;
    for &call in tests.iter().rev(){
        let branch=call.checked_sub(3)?;
        let jump=f.get(next.checked_sub(1)?)?;
        if f[branch].tag!=7 || f[branch].arg!=f[next].at || jump.tag!=6 || jump.arg<=f[last].at {return None;}
        if exit.is_some_and(|end|end!=jump.arg) || f.binary_search_by_key(&jump.arg,|o|o.at).is_err(){return None;}
        exit=Some(jump.arg);
        if f.get(branch.checked_sub(1)?)?.tag!=0x22 {return None;}
        let mut arg=branch.checked_sub(2)?;
        let number=if f[arg].tag==25 {
            arg=arg.checked_sub(1)?;f[arg].integer()?.checked_neg()?
        } else {f[arg].integer()?};
        next=arg.checked_sub(1)?;
        let i=parameter(f[next],actor.argc)?;
        if slot.is_some_and(|v|i!=v){return None;}
        slot=Some(i);
        if names.insert(number,literal(b,&f[call-2])?).is_some(){return None;}
    }
    actor.default_name=Some(fallback);
    actor.selector=slot.map(Value::Parameter).unwrap_or_default();
    actor.names=names;
    Some(())
}

// Some formatters compose the body in a global string and a later message
// procedure prints that same global. Reject ambiguous buffer assignments.
fn shared_buffer(f:&[Op],prints:&HashMap<usize,HashSet<i32>>)->Option<Presentation>{
    let mut ids=HashSet::new();
    for w in f.windows(4) {
        if w[0].tag==15 && w[1].is_message() && w[2].tag==26 && w[3].tag==21 && w[0].arg==w[3].arg {
            if let Some(buffers)=prints.get(&w[0].arg){ids.extend(buffers.iter().copied());}
        }
    }
    if ids.len()!=1 {return None;}
    Some(Presentation{id:ids.into_iter().next()?,..Default::default()})
}

#[derive(Default)]
struct Roles {
    displayed_plates: HashSet<usize>,
    message:HashSet<usize>, speaker:HashMap<usize,Speaker>,
    presentation:HashMap<usize,Presentation>,
    options:HashSet<usize>, select:HashSet<usize>, story:HashSet<usize>,
}
fn roles(b:&[u8],code:&[Op],sys:&[(&str,u8)],extended:bool)->Option<Roles>{
    let lookup=|name:&str,argc:u8|sys.iter().rposition(|v|v.0==name && (!extended||v.1==argc));
    let print=lookup("TextPrint",2)?;
    let clear=lookup("TextClear",1)?;
    let input=lookup("InputGetDown",0)?;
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
    let mut displayed=HashSet::new();
    let mut voice_slots=HashSet::new();
    let mut prints=HashMap::<usize,HashSet<i32>>::new();
    let history=sys.iter().position(|v|*v==("HistorySet",2));
    for f in funcs.values().filter(|_|extended){
        for w in f.windows(3) {
            if w[1].tag!=15 || w[2].tag!=3 {continue;}
            if w[0].integer()==Some(2) && Some(w[2].arg)==history {
                voice_slots.insert(w[1].arg);
            }
            if w[2].arg==print {
                if let Some(id)=w[0].integer().filter(|n|(0..32).contains(n)){
                    prints.entry(w[1].arg).or_default().insert(id);
                }
            }
        }
    }
    for (&addr,f) in &funcs {
        let argc=f[0].arg&255;
        let has=|syscall| f.iter().any(|op|op.tag==3 && op.arg==syscall);
        if argc==2 && has(clear) && f.windows(2).any(|w|w[0].tag==12&&w[0].arg==8&&w[1].tag==3&&w[1].arg==clear)
            && has(print) {
            plates.insert(addr);
            if f.windows(2).any(|w|parameter(w[0],2)==Some(0) && w[1].tag==21
                && prints.get(&w[1].arg).is_some_and(|s|s.len()==1 && s.contains(&8))) {
                displayed.insert(addr);
            }
        }
        if argc==3 && f.iter().filter(|op|op.tag==3 && op.arg==print).count()>=2 {roles.options.insert(addr);}
        if argc==0 && has(input) {roles.select.insert(addr);}
        // A four-argument scenario message forwards all four stack slots to the formatter.
        if argc==4 && f.len()>=7 && f[1..5].iter().enumerate().all(|(i,o)|o.tag==16 && o.arg==251+i) && f[5].tag==2 {
            if let Some(target)=funcs.get(&f[5].arg) {
                let quotes:HashSet<_>=target.iter().filter_map(|o|literal(b,o)).collect();
                if quotes.contains("「") && quotes.contains("」") {
                    roles.message.insert(addr);
                    if extended {
                        if let Some(site)=presentation(target,sys).or_else(||shared_buffer(target,&prints)) {
                            roles.presentation.insert(addr,site);
                        }
                    }
                }
            }
        }
    }
    for (&addr,f) in &funcs {
        let argc=f[0].arg&255;
        if argc!=3 && !(extended && argc==5){continue;}
        let calls:Vec<_>=f.iter().enumerate().filter(|(_,op)|op.tag==2 && plates.contains(&op.arg))
            .map(|(i,_)|i).collect();
        if calls.is_empty(){continue;}
        let mut actor=Speaker{argc,..Default::default()};
        let verified=calls.iter().all(|&at|displayed.contains(&f[at].arg));
        if !extended || !verified || variants(b,f,&calls,&mut actor).is_none() {
            // Older excerpts may omit the plate's implementation. Preserve the
            // original single unambiguous label, never pick among alternatives.
            if argc!=3 {continue;}
            let names:HashSet<_>=calls.iter().filter(|&&at|at>=2)
                .flat_map(|&at|&f[at-2..if extended {at-1}else{at}])
                .filter_map(|o|literal(b,o)).collect();
            if names.is_empty(){continue;}
            if names.len()==1 {actor.default_name=names.into_iter().next();}
        }
        let mut writes=f.windows(2).filter(|w|w[1].tag==21 && voice_slots.contains(&w[1].arg));
        if writes.next().is_some_and(|w|parameter(w[0],argc)==Some(0)) && writes.next().is_none(){
            actor.voice=Value::Parameter(0);
        }
        roles.speaker.insert(addr,actor);
    }
    // Follow a literal-preserving forwarding wrapper, including one that fixes
    // the selector while passing the voice through from its caller.
    let mut forwarding:HashMap<_,Vec<_>>=HashMap::new();
    for (&addr,f) in &funcs {
        if f[0].arg&255==3 && f.len()<=9 && !roles.speaker.contains_key(&addr) {
            if let Some((at,call))=f.iter().enumerate().find(|(_,o)|o.tag==2) {
                if extended && (!f[1..at].iter().all(|o|matches!(o.tag,8..=16|25)) || !f[at+1..].iter().all(|o|matches!(o.tag,4|5))){continue;}
                forwarding.entry(call.arg).or_default().push((addr,at));
            }
        }
    }
    let mut resolved:Vec<_>=roles.speaker.keys().copied().collect();
    while let Some(target)=resolved.pop() {
        let Some(callers)=forwarding.remove(&target) else{continue;};
        for (caller,at) in callers {
            let mut actor=roles.speaker[&target].clone();
            let args=operands(&funcs[&caller][1..at],actor.argc,3);
            actor.selector=actor.selector.substitute(&args);
            actor.voice=actor.voice.substitute(&args);
            actor.argc=3;
            roles.speaker.insert(caller,actor);
            resolved.push(caller);
        }
    }
    for (&addr,f) in &funcs {
        if f.iter().any(|o|o.tag==2 && roles.message.contains(&o.arg)){roles.story.insert(addr);}
    }
    roles.displayed_plates=displayed;
    Some(roles)
}

// Absolute destinations can be NOP-padded in a partial script. They still
// must be in the code segment and must never land in an operand.
fn boundary(code:&[Op],end:usize,addr:usize)->bool{
    if !(4..end).contains(&addr){return false;}
    let n=code.partition_point(|op|op.at<addr);
    n==0 || code[n-1].end<=addr
}

// FVP has automatic live binding in existing profiles. Keep nameplate roles,
// row anchors and audio exactly as before there. Explicit script reads can
// resolve the additional call arguments without changing the live reader.
pub fn scene_live(name:&str,b:&[u8])->Option<Script>{parse_scene(name,b,false)}
pub fn scene(name:&str,b:&[u8])->Option<Script>{parse_scene(name,b,true)}

fn parse_scene(name:&str,b:&[u8],extended:bool)->Option<Script>{
    let end=u32_at(b,0)?;
    b.get(..end)?;
    let sys=syscalls(b,end)?;
    let code=decode(b,end)?;
    let roles=roles(b,&code,&sys,extended)?;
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
            let mut selected=None;
            for w in code[i+1..].windows(5).take(8+options.len()*7).take_while(|w|
                w[0].tag!=1 && (w[0].tag!=2 || !(roles.options.contains(&w[0].arg) ||
                roles.select.contains(&w[0].arg) || roles.message.contains(&w[0].arg)))) {
                if w[0].tag==16 && w[1].tag==15 && w[2].tag==0x22 && w[3].tag==7 && w[4].tag==6
                    && (!extended || (w[3].arg>=w[4].end && boundary(&code,end,w[3].arg) && boundary(&code,end,w[4].arg))) {
                    if extended && selected.is_some_and(|s|s!=w[1].arg){dest.clear();break;}
                    selected=Some(w[1].arg);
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
        let arg=if extended {
            let count=if roles.options.contains(&op.arg){3}else{4};
            let Some(arg)=i.checked_sub(count) else{continue;};
            if !code[arg+1..i].iter().all(|o|matches!(o.tag,8..=16)){pending.clear();continue;}
            arg
        } else {
            let mut pos=i;
            while pos>0 && matches!(code[pos-1].tag,8..=13) {pos-=1;}
            let Some(arg)=pos.checked_sub(1) else{continue;};
            arg
        };
        let Some(raw)=literal(b,&code[arg]) else{pending.clear();continue};
        if roles.options.contains(&op.arg) {
            if !story {continue;}
            let slot=code.get(i+1..i+3).filter(|w|w[0].tag==16&&w[1].tag==22).map(|w|w[1].arg);
            pending.push((slot,ChoiceOption{text:raw,..Default::default()}));
            continue;
        }
        pending.clear();
        let Some(mut row)=display(&raw,roles.presentation.get(&op.arg)) else {continue};
        let mut speaker=None;
        let mut dialogue=false;
        if let Some(prev)=arg.checked_sub(1).filter(|j|code[*j].tag==2) {
            if let Some(known)=roles.speaker.get(&code[prev].arg) {
                dialogue=true;
                let args=operands(&code[..prev],known.argc,0);
                speaker=known.label(&args);
                if let Value::Int(number)=known.voice.substitute(&args) {
                    if let Some(voice)=voice_id(number) {row.voice=Some(voice);}
                } else if known.argc==3 && prev>=3 && code[prev-3].tag==10 && code[prev-2].tag==8 && code[prev-1].tag==8 {
                    // Sparse excerpts can retain the old argument shape but omit the history writer.
                    row.voice=if extended {code[prev-3].integer().and_then(voice_id)} else {Some(format!("{:09}",code[prev-3].arg))};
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
        let row=display("[12時]から[しゅっぱつ|出発]します [予定",None).unwrap();
        assert_eq!(row.text,"[12時]から出発します [予定");
        assert_eq!(row.ruby,[["出発".to_owned(),"しゅっぱつ".to_owned()]]);
        assert_eq!(row.readings[0].start,7);
    }
}
