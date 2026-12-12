// SPDX-License-Identifier: GPL-3.0-or-later
//! NeXAS variant with separate initialization and scenario instruction tables
//! and distinct name/message services. Service numbers are version-specific.
use super::{displayed, Actor, Program};
use crate::model::{Choice, ChoiceOption, Kind, Script};

impl Program<'_> {
    // Walk back through exactly the arguments above a literal. The argument
    // position comes from CALL, not from the string's table index.
    fn argument(&self, call_at: usize, slot: usize) -> Option<String> {
        let (7, call) = self.op(call_at)? else {return None};
        let argc = call >> 16;
        if slot >= argc {return None;}
        let mut cursor = call_at;
        for _ in slot+1..argc {
            cursor = cursor.checked_sub(2)?;
            if self.op(cursor)?.0 != 0 || self.op(cursor+1)?.0 != 5 {return None;}
        }
        self.string_arg(cursor.checked_sub(2)?)
    }

    fn has_name_service(&self) -> bool {
        let mut saw_name = false;
        for i in 0..self.code.len()/8 {
            let Some((7,call)) = self.op(i) else {continue};
            match call & 0xffff {
                0x1a9 => saw_name = self.argument(i,0).is_some(),
                0x1aa if saw_name && self.argument(i,0).is_some() => return true,
                _ => saw_name = false,
            }
        }
        false
    }
}

fn actor(raw: &str) -> Actor {
    // Only this variant declares key@display. A leading @r is an annotation,
    // not an empty key followed by a display name.
    if let Some((key,shown)) = raw.split_once('@').filter(|(s,_)|!s.trim().is_empty()) {
        let mut actor = Actor::new(shown, true);
        actor.id = Some(key.trim().into());
        actor.kind = Kind::Dialogue;
        actor
    } else {Actor::new(raw, true)}
}

#[derive(Default)]
struct Options {
    start: Option<usize>,
    labels: Vec<ChoiceOption>,
    dynamic: bool,
}

impl Options {
    fn finish(self, script: &mut Script) {
        if let Some(start) = self.start.filter(|_|!self.labels.is_empty()) {
            script.choices.push(Choice {
                id: format!("{}#{start}/menu",script.name),
                after: script.lines.len() as i64 - 1,
                options: self.labels, partial: self.dynamic,
            });
        }
    }
}

pub(super) fn scene(name:&str, data:&[u8]) -> Option<Script> {
    if data.starts_with(b"VER") || data.get(4..7) == Some(b"VER") {return None;}
    let head = super::word(data,0)?.checked_mul(8)?.checked_add(4)?;
    // A small count can also be a version field. Verify both service
    // signatures before changing the interpretation of any existing script.
    let p = Program::read(data,head,false)?;
    if !p.has_name_service() {return None;}
    let mut script = Script {name:name.into(),active:true,..Default::default()};
    let mut menu = Options::default();
    let mut pending = None;
    let mut continuation = None;
    let mut spoken: Option<usize> = None;
    for i in 0..p.code.len()/8 {
        let (op,call) = p.op(i)?;
        let branch = matches!(op,63..=65);
        if !branch && op!=7 {continue;}
        let service = call & 0xffff;
        if branch || service!=0x56 {std::mem::take(&mut menu).finish(&mut script);}
        let name_arg = pending.take();
        let prior = continuation.take();
        let last = spoken.take();
        if branch {continue;}
        match service {
            0x1a9 => pending = p.argument(i,0).as_deref().map(actor),
            0x56 => {
                menu.start.get_or_insert(i);
                if let Some(line) = p.argument(i,1).and_then(|s|displayed(&s,true)) {
                    menu.labels.push(ChoiceOption {text:line.text,..Default::default()});
                } else {menu.dynamic = true;}
            }
            0x1ab => {
                // A history entry is not a second spoken message. Bind only
                // when the preceding output and log refer to the same text.
                if let (Some(index),Some(log)) = (last,p.argument(i,0).and_then(|s|displayed(&s,true))) {
                    if let Some(row) = script.lines.get_mut(index).filter(|r|r.text==log.text) {
                        row.backlog = Some(true);
                        continuation = prior;
                    }
                }
            }
            0x1aa | 0x5d | 0x5e | 0x6a | 0x1d | 0x62 | 0x0f | 0x11 => {
                let slot = match service {0x5d=>3, 0x1d=>1, _=>0};
                let Some(mut row) = p.argument(i,slot).and_then(|s|displayed(&s,true)) else {continue};
                if matches!(service,0x1aa|0x5d|0x5e) {
                    let who = if service==0x5e {prior} else {name_arg};
                    if let Some(actor) = who {
                        actor.apply(&mut row,true);
                        continuation = Some(actor);
                    } else {row.kind = Some(Kind::Unknown);}
                    spoken = Some(script.lines.len());
                } else {row.kind = Some(Kind::System);}
                row.id = format!("{name}#{i}");
                row.index = script.lines.len() as u32;
                script.lines.push(row);
            }
            _ => {}
        }
    }
    menu.finish(&mut script);
    Some(script)
}
