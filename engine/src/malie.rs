// SPDX-License-Identifier: GPL-3.0-or-later
//! Malie EXEC scenario calls and UTF-16 message controls.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use std::collections::HashMap;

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

fn click(raw: &str) -> Option<Line> {
    let mut line = Line::default();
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

pub fn scene(name: &str, bytes: &[u8]) -> Option<Script> {
    let exec = Exec::read(bytes)?;
    let mut code = Reader(exec.code.get(exec.start..exec.end)?);
    let mut script = Script { name:name.into(),active:true,..Default::default() };
    let mut args = Vec::new();
    let mut speaker = None;
    let mut menu = None;
    while !code.0.is_empty() {
        let pc = exec.end - code.0.len();
        let op = *code.take(1)?.first()?;
        let arg = match op {
            0..=3 | 8 | 12 | 13 | 45 | 49 => code.word()?,
            4 | 9 | 17 | 51 => code.take(1)?[0] as usize,
            10 => u16::from_le_bytes(code.take(2)?.try_into().ok()?) as usize,
            5..=7 | 11 | 14..=16 | 18..=44 | 46..=48 | 50 => 0,
            _ => return None,
        };
        match op {
            3 | 4 | 45 => {
                if op != 45 { code.take(1)?; } // Encoded call arity.
                let last = args.last().copied().unwrap_or(Value::Unknown);
                match exec.functions.get(&arg).map(String::as_str) {
                    Some("MALIE_NAME") => speaker = last.string(&exec).filter(|n| !n.is_empty()),
                    Some("_ms_message") => {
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
                                        line.controls.push(crate::model::Control{at:line.text.encode_utf16().count(),kind:"wait".into()});
                                    }
                                    script.lines.push(line);
                                }
                            }
                        }
                    }
                    Some("out_debug") => {
                        if let Some(text) = last.string(&exec) {
                            script.lines.push(Line {id:format!("{name}#{pc:x}"),index:script.lines.len() as u32,
                                kind:Some(Kind::Comment),text:text.trim_end().into(),..Default::default()});
                        }
                    }
                    Some("FrameLayer_SendMessage") => menu_call(&args,&exec,&mut menu),
                    Some("System_GetResult") => {
                        if let Some(group) = menu.take().filter(|g| g.ready && !g.options.is_empty()) {
                            script.choices.push(Choice {id:format!("{name}#{pc:x}"),after:script.lines.len() as i64-1,
                                options:group.options,partial:group.partial});
                        }
                    }
                    Some("_ms_clear" | "MALIE_LABLE" | "MALIE_NAME_NUM") => speaker = None,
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
            0..=2 | 51 => { speaker = None; menu = None; args.clear(); }
            _ => args.clear(),
        }
    }
    script.lines.iter().any(|l| matches!(l.kind, Some(Kind::Dialogue | Kind::Narration))).then_some(script)
}
