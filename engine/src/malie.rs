// SPDX-License-Identifier: GPL-3.0-or-later
//! Malie EXEC scenario calls and UTF-16 message controls.
use crate::model::{Choice, ChoiceOption, Control, Kind, Line, MessageWindow, RubySpan, Script, VoiceTrack};
use std::collections::{HashMap, HashSet, VecDeque};

struct Reader<'a>(&'a [u8]);
impl<'a> Reader<'a> {
    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let (field, rest) = self.0.split_at_checked(len)?;
        self.0 = rest;
        Some(field)
    }
    fn word(&mut self) -> Option<usize> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?) as usize)
    }
    fn block(&mut self) -> Option<&'a [u8]> {
        let size = self.word()?;
        self.take(size)
    }
    fn name(&mut self) -> Option<String> {
        let size = self.word()?;
        if size >> 24 != 0x80 { return None; }
        Some(utf16(self.take(size & 0xffffff)?)?.trim_end_matches('\0').into())
    }
}

fn utf16(bytes: &[u8]) -> Option<String> {
    let pairs = bytes.chunks_exact(2);
    if !pairs.remainder().is_empty() { return None; }
    let units: Vec<_> = pairs.map(|p| u16::from_le_bytes([p[0],p[1]])).collect();
    String::from_utf16(&units).ok()
}

struct Exec<'a> {
    functions: HashMap<usize, String>,
    start: usize,
    end: usize,
    data: &'a [u8],
    code: &'a [u8],
    table: &'a [u8],
    pool: &'a [u8],
}
impl<'a> Exec<'a> {
    fn read(bytes: &'a [u8]) -> Option<Self> {
        let mut r = Reader(bytes);
        for _ in 0..r.word()? {
            r.name()?;
            while r.word()? != 0 { r.word()?; }
            r.take(16)?;
        }
        r.word()?;
        let mut functions = HashMap::new();
        let mut entries = Vec::new();
        let mut start = None;
        for _ in 0..r.word()? {
            let name = r.name()?;
            let id = r.word()?;
            r.word()?;
            let pc = r.word()?;
            if name == "maliescenario" { start = Some(pc); }
            entries.push(pc);
            functions.insert(id, name);
        }
        for _ in 0..r.word()? { r.name()?; r.word()?; }
        let data = r.block()?;
        let code = r.block()?;
        let count = r.word()?;
        let table = r.take(count.checked_mul(8)?)?;
        let pool = r.block()?;
        let start = start?;
        let end = entries.into_iter().filter(|&p| p > start).min().unwrap_or(code.len());
        Some(Self { functions,start,end,data,code,table,pool })
    }
    fn message(&self, id: usize) -> Option<String> {
        let mut entry = Reader(self.table.get(id.checked_mul(8)?..)?);
        let start = entry.word()?;
        let len = entry.word()?;
        utf16(self.pool.get(start..start.checked_add(len)?)?)
    }
    fn string(&self, pos: usize) -> Option<String> {
        let bytes = self.data.get(pos..)?;
        let len = bytes.chunks_exact(2).position(|p| p == [0,0])? * 2;
        utf16(&bytes[..len])
    }
}

#[derive(Clone, Copy)]
struct Instruction { pc:u32, arg:u32, op:u8, arity:Option<u8> }

fn instructions(exec:&Exec)->Option<Vec<Instruction>> {
    let mut code=Reader(exec.code.get(exec.start..exec.end)?);
    let mut program=Vec::new();
    while !code.0.is_empty() {
        let pc=exec.end-code.0.len();
        let op=code.take(1)?[0];
        let arg=match op {
            0..=3 | 8 | 12 | 13 | 45 | 49=>code.word()? as u32,
            4 | 9 | 17 | 51=>code.take(1)?[0] as u32,
            10=>u16::from_le_bytes(code.take(2)?.try_into().ok()?) as u32,
            5..=7 | 11 | 14..=16 | 18..=44 | 46..=48 | 50=>0,
            _=>return None,
        };
        let arity=if matches!(op,3|4) {Some(code.take(1)?[0])} else {None};
        program.push(Instruction{pc:pc as u32,arg,op,arity});
    }
    Some(program)
}

// System_GetResult -> register. Each arm compares the same register to an
// option index, skips the arm on JZ, then jumps via a one-instruction stub.
// Unresolved entries never change the label order or the menu's partial flag.
fn dispatch(program:&[Instruction], start:usize, count:usize)->Option<Vec<u32>> {
    let [reg,save,pop,tail @ ..]=program.get(start..)? else {return None};
    if (reg.op,save.op,pop.op)!=(13,7,14) {return None;}
    let arms=tail.get(..count.checked_mul(7)?)?;
    let end=tail.get(arms.len())?.pc;
    let mut destinations=vec![None;count];
    for (i,arm) in arms.chunks_exact(7).enumerate() {
        let [slot,load,index,eq,skip,enter,jump]=arm else {return None};
        if slot.op!=13 || slot.arg!=reg.arg || load.op!=6 || !matches!(index.op,8|13|15|17)
            || eq.op!=37 || skip.op!=2 || skip.arg!=tail.get((i+1)*7)?.pc
            || enter.op!=0 || enter.arg!=jump.pc || jump.op!=0
            || (reg.pc..end).contains(&jump.arg)
            || program.binary_search_by_key(&jump.arg,|ins|ins.pc).is_err() {return None;}
        let target=destinations.get_mut(index.arg as usize)?;
        if target.replace(jump.arg).is_some() {return None;}
    }
    destinations.into_iter().collect()
}

fn click(raw: &str) -> Option<Line> {
    let mut line = Line::default();
    let mut voices=HashSet::new();
    let mut units = 0;
    let normalized;
    let raw = if raw.contains("\r\n") {
        normalized = raw.replace("\r\n", "\n");
        normalized.as_str()
    } else { raw };
    let mut chars = raw.trim_matches(['\n','\r']).chars();
    while let Some(c) = chars.next() {
        if c == '\x07' {
            match chars.next()? {
                '\x01' => {
                    let (base, tail) = chars.as_str().split_once('\n')?;
                    let (reading, rest) = tail.split_once('\0')?;
                    let end = units + base.encode_utf16().count();
                    line.readings.push(RubySpan {start:units,end,reading:reading.into()});
                    line.ruby.push([base.into(),reading.into()]);
                    line.text.push_str(base);
                    units = end;
                    chars = rest.chars();
                }
                '\x08' => {
                    let (voice, rest) = chars.as_str().split_once('\0')?;
                    // The live reader used the last voice. Keep that projection;
                    // retain distinct tracks in the same click for offline reads.
                    if !voice.is_empty() && voices.insert(voice) {
                        line.voice_tracks.push(VoiceTrack{voice:voice.into(),channel:None,voice_owner:None});
                    }
                    line.voice = Some(voice.into());
                    chars = rest.chars();
                }
                '\x04' | '\t' => {}
                _ => return None, // Includes the runtime player-name substitution.
            }
        } else if c == '\n' || !c.is_control() {
            line.text.push(c);
            units += c.len_utf16();
        } else { return None; }
    }
    if line.voice_tracks.len()<2 {line.voice_tracks.clear();}
    (!line.text.trim().is_empty()).then_some(line)
}

#[derive(Clone, Copy)]
enum Value { Number(usize), String(usize), Unknown }
impl Value {
    fn number(self) -> Option<usize> {
        if let Self::Number(n) = self { Some(n) } else { None }
    }
    fn string(self, exec: &Exec) -> Option<String> {
        if let Self::String(pos) = self { exec.string(pos) } else { None }
    }
}

#[derive(Default)]
struct Menu { options: Vec<ChoiceOption>, placed: usize, partial: bool, ready: bool }

// Frame messages 100+15/16/17 open the menu, register indexed options, and show it.
fn menu_call(args: &[Value], exec: &Exec, menu: &mut Option<Menu>) {
    let [caption, flags, message, _frame] = args else { return };
    match message.number() {
        Some(115) => *menu = Some(Menu::default()),
        Some(116) => {
            let Some(group) = menu.as_mut() else { return };
            let index=group.placed;
            group.placed+=1;
            if flags.number().map(|v| v & 0xffff) == Some(index) {
                if let Some(text) = caption.string(exec).filter(|s| !s.trim().is_empty()) {
                    group.options.push(ChoiceOption { text, ..Default::default() });
                    return;
                }
            }
            group.partial = true;
        }
        Some(117) => { if let Some(group) = menu { group.ready = true; } }
        _ => {}
    }
}

// The tag() call receives a single literal tag. Do not treat this grammar as
// message markup, or leak user-dependent settings into a later frame.
fn attributes(mut text:&str)->Option<HashMap<&str,&str>> {
    let mut fields=HashMap::new();
    while !text.trim().is_empty() {
        let (key,value)=text.trim_start().split_once('=')?;
        let value=value.trim_start();
        let quote=value.chars().next()?;
        if !matches!(quote,'\''|'"') {return None;}
        let (value,tail)=value[1..].split_once(quote)?;
        if fields.insert(key.trim_end(),value).is_some() {return None;}
        text=tail;
    }
    Some(fields)
}

#[derive(Default)]
struct Presentation {
    window:MessageWindow, size:Option<u32>, color:Option<String>,
    novel_tag:bool, enable:Option<bool>, pending:VecDeque<Option<usize>>, active:Option<usize>,
}

impl Presentation {
    fn tag(&mut self, tag:&str) {
        let Some(body)=tag.trim().strip_prefix('<').and_then(|s|s.strip_suffix('>')) else {return;};
        let Some((name,text))=body.trim_end_matches('/').split_once(char::is_whitespace) else {return;};
        if !matches!(name,"message"|"msgframe") {return;}
        let Some(attrs)=attributes(text) else {
            if name=="message" {self.color=None;} else {self.window=MessageWindow::default();self.size=None;}
            return;
        };
        if name=="message" {
            if let Some(&value)=attrs.get("color") {
                self.color=match value {
                    "red"=>Some("#ff0000".into()),"white"=>Some("#ffffff".into()),_=>None,
                };
            }
            return;
        }
        if attrs.contains_key("src") || attrs.contains_key("type") {
            self.window=MessageWindow::default();
            self.window.id=attrs.get("src").filter(|v|!v.is_empty()).map(|v|(*v).into());
            self.window.kind=match attrs.get("type").copied() {
                Some("novel")=>Some("nvl".into()),Some("normal")=>Some("adv".into()),_=>None,
            };
            self.size=None;
        }
        if let Some(&dir)=attrs.get("dir") {
            self.window.vertical=match dir {"horizontal"=>Some(false),"vertical"=>Some(true),_=>None};
        }
        if let Some(n)=attrs.get("fontsize") {self.size=n.parse().ok().filter(|&v|v>0);}
    }

    fn output(&mut self,script:&mut Script) {
        self.active=self.pending.pop_front().flatten();
        let Some(i)=self.active else {return;};
        let row=&mut script.lines[i];
        if self.window!=MessageWindow::default() {row.window=Some(self.window.clone());}
        row.size=self.size;
        row.color=self.color.clone();
    }

    fn control(&mut self,script:&mut Script,kind:&str) {
        let Some(i)=self.active else {return;};
        let row=&mut script.lines[i];
        let end=row.text.encode_utf16().count();
        // A click separator in the message pool and _ms_pause can denote the same wait.
        if !row.controls.iter().any(|c|c.at==end && c.kind==kind) {
            row.controls.push(Control::new(end,kind));
        }
    }

    fn reset_message(&mut self) {
        self.pending.clear();
        self.active=None;
    }
}

pub fn scene(name: &str, bytes: &[u8]) -> Option<Script> {
    let exec = Exec::read(bytes)?;
    let program=instructions(&exec)?;
    let joins:HashSet<_>=program.iter().filter(|ins|ins.op<=2).map(|ins|ins.arg).collect();
    let mut view=Presentation::default();
    let mut script = Script { name:name.into(),active:true,..Default::default() };
    let mut args = Vec::new();
    let mut speaker = None;
    let mut menu = None;
    for (i,ins) in program.iter().enumerate() {
        let (op,pc,arg)=(ins.op,ins.pc,ins.arg as usize);
        if joins.contains(&pc) {view=Presentation::default();}
        match op {
            3 | 4 | 45 => {
                let last = args.last().copied().unwrap_or(Value::Unknown);
                let arity=|n|ins.arity.is_none_or(|count|count==n);
                match exec.functions.get(&arg).map(String::as_str) {
                    Some("MALIE_NAME") => speaker = last.string(&exec).filter(|n| !n.is_empty()),
                    Some("tag") => {
                        if let Some(tag)=last.string(&exec).filter(|_|arity(1)) {view.tag(&tag);}
                        else {view=Presentation::default();}
                    }
                    Some("MALIE_TAG_BEGIN") => {
                        view.novel_tag=arity(1) && last.string(&exec).as_deref()==Some("novel");
                        view.enable=None;
                    }
                    Some("MALIE_TAG_PARAM") if view.novel_tag && arity(2) => {
                        if let [value,key]=args.as_slice() {
                            if key.string(&exec).as_deref()==Some("enable") {
                                view.enable=value.string(&exec).and_then(|s|s.parse().ok());
                            }
                        }
                    }
                    Some("MALIE_TAG_END") if view.novel_tag => {
                        view.window.kind=(view.enable==Some(true)).then(||"nvl".into());
                        view.novel_tag=false;
                    }
                    Some("MALIE_FONTSIZE")=>view.size=None,
                    Some("MALIE_FONTCOLOR")=>view.color=None,
                    Some("_ms_message") => {
                        view.reset_message();
                        let who = speaker.take();
                        if let Some(raw) = last.number().and_then(|i| exec.message(i)) {
                            let mut parts=raw.split("\x07\x06").enumerate().peekable();
                            while let Some((part,raw))=parts.next() {
                                if let Some(mut line) = click(raw) {
                                    line.id = format!("{name}#{pc:x}/{part}");
                                    line.index = script.lines.len() as u32;
                                    line.kind = Some(if who.is_some() { Kind::Dialogue } else { Kind::Narration });
                                    line.speaker = who.clone();
                                    if parts.peek().is_some() {
                                        line.controls.push(crate::model::Control::new(line.text.encode_utf16().count(), "wait"));
                                    }
                                    view.pending.push_back(Some(script.lines.len()));
                                    script.lines.push(line);
                                } else {view.pending.push_back(None);}
                            }
                        }
                    }
                    Some("_ms_out") if arity(0)=>view.output(&mut script),
                    Some("_ms_pause") if arity(0)=>{view.control(&mut script,"wait");view.active=None;}
                    Some("_ms_page") if arity(0)=>view.control(&mut script,"page"),
                    Some("_ms_clear")=>{
                        if arity(0) {view.control(&mut script,"clear");}
                        view.reset_message();
                        speaker=None;
                    }
                    Some("out_debug") => {
                        if let Some(text) = last.string(&exec) {
                            script.lines.push(Line {id:format!("{name}#{pc:x}"),index:script.lines.len() as u32,
                                kind:Some(Kind::Comment),text:text.trim_end().into(),..Default::default()});
                        }
                    }
                    Some("FrameLayer_SendMessage") => menu_call(&args,&exec,&mut menu),
                    Some("System_GetResult") => {
                        if let Some(mut group) = menu.take().filter(|g| g.ready && !g.options.is_empty()) {
                            if !group.partial && arity(0) {
                                if let Some(targets)=dispatch(&program,i+1,group.options.len()) {
                                    for (option,dest) in group.options.iter_mut().zip(targets) {
                                        option.target=Some(format!("{name}#{dest:x}"));
                                        option.target_kind=Some("byte");
                                    }
                                }
                            }
                            script.choices.push(Choice {id:format!("{name}#{pc:x}"),after:script.lines.len() as i64-1,
                                options:group.options,partial:group.partial,..Default::default()});
                        }
                    }
                    Some("MALIE_LABLE")=>{view=Presentation::default();speaker=None;}
                    Some("MALIE_NAME_NUM")=>speaker=None,
                    _ => {}
                }
                args.clear();
            }
            8 | 13 | 15 | 17 => args.push(Value::Number(arg)),
            9 | 10 | 12 => args.push(Value::String(arg)),
            6 => { args.pop(); args.push(Value::Unknown); } // Read a runtime register.
            20 | 26 | 39 => {
                let rhs = args.pop().and_then(Value::number);
                let lhs = args.pop().and_then(Value::number);
                let value = lhs.zip(rhs).map(|(l,r)| match op {
                    20 => l.wrapping_add(r), 26 => l | r, _ => l.wrapping_shl(r as u32)
                });
                args.push(value.map(Value::Number).unwrap_or(Value::Unknown));
            }
            0..=2 | 51 => { view=Presentation::default(); speaker = None; menu = None; args.clear(); }
            _ => args.clear(),
        }
    }
    script.lines.iter().any(|l| matches!(l.kind, Some(Kind::Dialogue | Kind::Narration))).then_some(script)
}
