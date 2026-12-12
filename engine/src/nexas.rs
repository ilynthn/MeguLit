// SPDX-License-Identifier: GPL-3.0-or-later
//! NeXAS calls carry their argument count in the high word and their service ID in the low word.
mod named;
mod typed_calls;
use typed_calls::Dialect;
use crate::model::{Choice, ChoiceOption, Control, Kind, Line, RubySpan, Script, VoiceTrack};
use encoding_rs::SHIFT_JIS;

fn word(bytes: &[u8], at: usize) -> Option<usize> {
    Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize)
}

struct Program<'a> {
    code: &'a [u8],
    strings: Vec<&'a [u8]>,
    utf8: bool,
}

impl<'a> Program<'a> {
    fn read(bytes: &'a [u8], at: usize, utf8: bool) -> Option<Self> {
        let count = word(bytes, at)?;
        let end = at + 4 + count * 8;
        let code = bytes.get(at + 4..end)?;
        let count = word(bytes, end)?;
        let mut rest = bytes.get(end + 4..)?;
        if count > rest.len() { return None; }
        let mut strings = Vec::new();
        for _ in 0..count {
            if utf8 {
                let size = word(rest, 0)?;
                strings.push(rest.get(4..4 + size)?.strip_suffix(&[0])?);
                rest = &rest[4 + size..];
            } else {
                let end = rest.iter().position(|b| *b == 0)?;
                strings.push(&rest[..end]);
                rest = &rest[end + 1..];
            }
        }
        Some(Self { code, strings, utf8 })
    }
    // An initialization table and an EXTRA table have this same outer
    // layout. Check the call signatures before accepting either one,
    // since a small count could also be an ordinary version field.
    fn split_table(bytes: &'a [u8]) -> Option<Self> {
        if bytes.starts_with(b"VER") || bytes.get(4..7)==Some(b"VER") {return None;}
        let head=word(bytes,0)?.checked_mul(8)?.checked_add(4)?;
        Self::read(bytes,head,false)
    }
    fn open(bytes: &'a [u8]) -> Option<Self> {
        let version = if bytes.starts_with(b"VER") { Some(9) }
            else if bytes.get(4..7) == Some(b"VER") { Some(13) } else { None };
        if let Some(at) = version {
            let first = at + 4 + word(bytes, at)? * 4;
            return Self::read(bytes, first + 4 + word(bytes, first)? * 8, true);
        }
        if word(bytes, 0)? < 0x100 && word(bytes, 4)? > 2 {
            if let Some(p) = Self::read(bytes, 4, false).filter(|p| p.strings.iter().any(|s| !s.is_ascii())) { return Some(p); }
        }
        Self::read(bytes, 0, false)
    }
    fn op(&self, at: usize) -> Option<(usize, usize)> {
        Some((word(self.code, at * 8)?, word(self.code, at * 8 + 4)?))
    }
    // A string literal is PUSH(index) followed by the string-typed argument instruction.
    fn string_arg(&self, at: usize) -> Option<String> {
        if self.op(at + 1)? != (5, 1) { return None; }
        self.literal(at)
    }

    fn literal(&self,at:usize) -> Option<String> {
        let (0,index)=self.op(at)? else {return None};
        let raw = self.strings.get(index)?;
        if self.utf8 { Some(std::str::from_utf8(raw).ok()?.into()) }
        else { SHIFT_JIS.decode_without_bom_handling_and_without_replacement(raw).map(|s| s.into_owned()) }
    }
}

fn displayed(raw: &str, fields: bool) -> Option<Line> {
    compose(&[raw], fields, None)
}

fn compose(parts:&[&str], fields:bool, table:Option<Dialect>) -> Option<Line> {
    let mut line = Line::default();
    let mut voices = Vec::new();
    let mut pos = 0;
    for (part,mut rest) in parts.iter().copied().enumerate() {
        let start=pos;
        while let Some((prefix, tag)) = rest.split_once('@') {
            line.text.push_str(prefix);
            pos += prefix.encode_utf16().count();
            let c = tag.chars().next()?;
            rest = &tag[c.len_utf8()..];
            match c {
                'r' | 'R' => {
                    let (base, tail) = rest.split_once('@')?;
                    let (reading, after) = tail.split_once('@')?;
                    if table.is_some() && (base.is_empty() || reading.is_empty()) {return None;}
                    // A closing @ cannot also open a control code.
                    if table==Some(Dialect::Func69) && after.starts_with(['n','k','d','h']) {return None;}
                    let start = pos;
                    line.text.push_str(base);
                    pos += base.encode_utf16().count();
                    line.ruby.push([base.into(), reading.into()]);
                    line.readings.push(RubySpan { start, end:pos, reading:reading.into() });
                    rest = after;
                }
                'v' | 'h' => {
                    let end = rest.find(|c: char| !(c.is_ascii_alphanumeric() || c=='_' || (table.is_none() && c=='-'))).unwrap_or(rest.len());
                    if c=='v' && table.is_some_and(|d|!d.voice(&rest[..end])) {return None;}
                    if c=='v' && end>0 {
                        let voice=&rest[..end];
                        if fields {voices.push(voice);}
                        line.voice=Some(voice.into());
                    } else if fields && c=='h' && end>0 {
                        line.controls.push(Control {value:Some(rest[..end].into()),..Control::new(pos,"face")});
                    }
                    rest=&rest[end..];
                }
                't' => {
                    let next = rest.trim_start_matches(|c: char| c.is_ascii_digit());
                    if table.is_some() && rest.len()-next.len()!=4 {return None;}
                    if fields && next.len()!=rest.len() {
                        // The script does not state a unit. Preserve the operand
                        // without interpreting the raw ticks as milliseconds.
                        let value=Some(rest[..rest.len()-next.len()].into());
                        line.controls.push(Control {value,..Control::new(pos,"pause")});
                    }
                    rest=next;
                }
                'm' | 's' | 'i' => {
                    let n=table?.width(c)?;
                    let digits=rest.get(..n)?;
                    if !digits.bytes().all(|b|b.is_ascii_digit()) ||
                        rest.as_bytes().get(n).is_some_and(u8::is_ascii_digit) {return None;}
                    // The operand boundary is known, the visual effect is not.
                    let value=Some(format!("@{c}{digits}"));
                    line.controls.push(Control {value,..Control::new(pos,"unknown")});
                    rest=&rest[n..];
                }
                'd' if table.is_some() => {
                    line.controls.push(Control {value:Some("@d".into()),..Control::new(pos,"unknown")});
                }
                '・' => rest = rest.strip_prefix('@')?,
                'n' => {line.text.push('\n');pos+=1;}
                'k' if fields => line.controls.push(Control::new(pos,"wait")),
                'k' | 'd' | 'g' | 'b' => {}
                _ => return None,
            }
        }
        line.text.push_str(rest);
        pos+=rest.encode_utf16().count();
        if parts.len()==3 && part!=1 && start!=pos { return None; }
    }
    if voices.len()>1 {
        line.voice=None;
        line.voice_tracks=voices.into_iter().map(|voice|VoiceTrack {
            voice:voice.into(),channel:None,voice_owner:None,
        }).collect();
    }
    (!line.text.trim().is_empty()).then_some(line)
}

#[derive(Clone)]
struct Actor {
    kind: Kind,
    label: Option<String>,
    id: Option<String>,
}

impl Actor {
    fn new(raw:&str,fields:bool) -> Self {
        let label=match displayed(raw,fields) {
            Some(line)=>line.text,
            None if fields && !raw.trim().is_empty() =>
                return Self {kind:Kind::Unknown,label:None,id:None},
            None=>raw.into(),
        };
        let shown=label.trim();
        let label=(!shown.is_empty()).then(||shown.to_owned());
        let kind=if label.is_some() {Kind::Dialogue} else {Kind::Narration};
        Self {kind,label,id:None}
    }
    fn apply(&self,line:&mut Line,fields:bool) {
        line.kind=Some(self.kind);
        line.speaker=self.label.clone();
        line.speaker_id=self.id.clone();
        if fields && line.voice.is_some() {
            // The voice and speaker belong to this same typed message.
            // A name key is preferable to a masked name-plate string.
            let owner=self.id.as_ref().or(self.label.as_ref()).filter(|s|
                s.chars().any(|c|!matches!(c,'?'|'？') && !c.is_whitespace()));
            line.voice_owner=owner.cloned();
        }
    }
}

pub fn scene(name: &str, bytes: &[u8]) -> Option<Script> {
    parse(name, bytes, false)
}

pub fn scene_fields(name: &str, bytes: &[u8]) -> Option<Script> {
    parse(name, bytes, true)
}

fn parse(name: &str, bytes: &[u8], fields: bool) -> Option<Script> {
    let candidate = fields.then(||Program::split_table(bytes)).flatten();
    if let Some(program)=&candidate {
        if let Some(script)=named::scene(name,program) {return Some(script);}
    }
    let (p,table) = match candidate.and_then(|p|typed_calls::detect(&p).map(|d|(p,d))) {
        Some((program,d)) => (program,Some(d)),
        None => (Program::open(bytes)?,None),
    };
    let service=table.unwrap_or(Dialect::Func6f);
    let earlier=table==Some(Dialect::Func69);
    let mut script = Script { name: name.into(), active: true, ..Default::default() };
    let mut choices = Vec::<ChoiceOption>::new();
    let mut partial = false;
    let mut pending = None;
    let mut prior = None::<Actor>;
    for i in 0..p.code.len()/8 {
        let (op,call) = p.op(i)?;
        if op!=7 {
            // Retain a packet only over literal argument setup and source
            // positions. Never carry its actor over a branch or assignment.
            if table.is_some() && !matches!(op,0|5|0x1d|0x2c) {
                prior=None;
                if earlier {finish_candidates(&mut script,&mut choices,pending.take());}
                else {choices.clear();partial=false;}
            }
            continue;
        }
        if fields && call!=service.continuation() {prior=None;}
        if call==service.selection() {
            let label = match table {
                Some(d) => d.option(&p,i),
                None => i.checked_sub(4).and_then(|at|p.string_arg(at)).and_then(|s|displayed(&s,fields)),
            };
            if let Some(label) = label {
                if earlier {pending.get_or_insert(i);}
                let mut item=ChoiceOption {text:label.text,conditional:earlier,..Default::default()};
                if fields {
                    item.readings=label.readings;
                    item.ruby=label.ruby;
                    item.controls=label.controls;
                }
                choices.push(item);
            } else {partial=true;}
            continue;
        }
        if earlier {finish_candidates(&mut script,&mut choices,pending.take());}
        if !earlier && call==0x40067 &&
            (table.is_none() || i>=8 && (0..4).all(|n|p.pushed(i-8+2*n,0))) {
            // Integer slots select buttons. They are not jump addresses.
            if !choices.is_empty() && (fields || !partial) {
                script.choices.push(Choice {
                    id:format!("{name}#{i}/menu"),after:script.lines.len() as i64-1,
                    options:std::mem::take(&mut choices),partial,..Default::default()
                });
            }
        }
        if fields || call!=service.continuation() {
            choices.clear();
            partial=false;
        }
        let mut row = if call==service.message() || call==service.continuation() {
            let compound = if call==service.message() {
                prior=i.checked_sub(4).filter(|&at|table.is_none() || p.pushed(at,1))
                    .and_then(|at|p.string_arg(at)).map(|s|Actor::new(&s,fields));
                table.and_then(|d|d.composite(&p,i))
            } else {None};
            let mut row = if let Some((actor,line))=compound {
                prior=Some(actor);
                line
            } else {
                let line = i.checked_sub(2).filter(|&at|table.is_none() || p.pushed(at,1))
                    .and_then(|at|p.string_arg(at)).and_then(|text|compose(&[&text],fields,table));
                let Some(line)=line else {
                    if table.is_some() {prior=None;}
                    continue;
                };
                line
            };
            if earlier && call==service.continuation() {
                // The continuation carries no actor in this service table.
                row.kind=Some(Kind::Unknown);
                row.role=Some("body".into());
            } else {
                let Some(actor)=&prior else {continue};
                actor.apply(&mut row,fields);
            }
            row
        } else if let Some(d)=table.filter(|d|d.notification(call)) {
            let Some(line)=d.notice(&p,i,call) else {continue};
            line
        } else {continue};
        row.id=format!("{name}#{i}");
        row.index=script.lines.len() as u32;
        script.lines.push(row);
    }
    if earlier {finish_candidates(&mut script,&mut choices,pending);}
    (!script.lines.is_empty() || fields && !script.choices.is_empty()).then_some(script)
}

// 0x30062 registers captions. Its display call is not established, so
// these rows need to be observed, even in a fully literal instruction run.
fn finish_candidates(script:&mut Script, choices:&mut Vec<ChoiceOption>, start:Option<usize>) {
    if let Some(i)=start {
        script.choices.push(Choice {
            id:format!("{}#{i}/menu",script.name), after:script.lines.len() as i64-1,
            options:std::mem::take(choices), partial:true,..Default::default()
        });
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn unknown_speaker_codes_are_not_names() {
        let who=super::Actor::new("@unknown",true);
        assert_eq!(who.kind,super::Kind::Unknown);
        assert!(who.label.is_none());
        let old=super::Actor::new("@unknown",false);
        assert_eq!(old.label.as_deref(),Some("@unknown"));
    }

    #[test]
    fn ruby_is_positioned_in_displayed_text() {
        let line = super::displayed("🌙@r月@つき@@n空",true).unwrap();
        assert_eq!(line.text,"🌙月\n空");
        assert_eq!((line.readings[0].start,line.readings[0].end),(2,3));
    }
}
