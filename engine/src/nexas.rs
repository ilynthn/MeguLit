// SPDX-License-Identifier: GPL-3.0-or-later
//! NeXAS calls carry their argument count in the high word and their service ID in the low word.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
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
        let (0, index) = self.op(at)? else { return None };
        if self.op(at + 1)? != (5, 1) { return None; }
        let raw = self.strings.get(index)?;
        if self.utf8 { Some(std::str::from_utf8(raw).ok()?.into()) }
        else { SHIFT_JIS.decode_without_bom_handling_and_without_replacement(raw).map(|s| s.into_owned()) }
    }
}

fn displayed(mut rest: &str) -> Option<Line> {
    let mut line = Line::default();
    while let Some((prefix, tag)) = rest.split_once('@') {
        line.text.push_str(prefix);
        let c = tag.chars().next()?;
        rest = &tag[c.len_utf8()..];
        match c {
            'r' | 'R' => {
                let (base, tail) = rest.split_once('@')?;
                let (reading, after) = tail.split_once('@')?;
                let start = line.text.encode_utf16().count();
                line.text.push_str(base);
                line.ruby.push([base.into(), reading.into()]);
                line.readings.push(RubySpan { start, end: start + base.encode_utf16().count(), reading: reading.into() });
                rest = after;
            }
            'v' | 'h' => {
                let end = rest.find(|c: char| !(c.is_ascii_alphanumeric() || c=='_' || c=='-')).unwrap_or(rest.len());
                if c=='v' && end>0 { line.voice=Some(rest[..end].into()); }
                rest=&rest[end..];
            }
            't' => rest = rest.trim_start_matches(|c: char| c.is_ascii_digit()),
            '・' => rest = rest.strip_prefix('@')?,
            'n' => line.text.push('\n'),
            'k' | 'd' | 'g' | 'b' => {}
            _ => return None,
        }
    }
    line.text.push_str(rest);
    (!line.text.trim().is_empty()).then_some(line)
}

pub fn scene(name: &str, bytes: &[u8]) -> Option<Script> {
    let p = Program::open(bytes)?;
    let mut script = Script { name: name.into(), active: true, ..Default::default() };
    let mut choices = Some(Vec::<ChoiceOption>::new());
    let mut prior = None::<(Kind, Option<String>)>;
    for i in 0..p.code.len()/8 {
        let (7, call) = p.op(i)? else { continue };
        match call {

            0x30066 => {
                if let Some(group) = &mut choices {
                    let label = i.checked_sub(4).and_then(|at| p.string_arg(at)).and_then(|s| displayed(&s));
                    if let Some(label) = label { group.push(ChoiceOption { text: label.text, ..Default::default() }); }
                    else { choices = None; }
                }
            }
            0x40067 => {
                if let Some(options) = choices.take().filter(|g| !g.is_empty()) {
                    script.choices.push(Choice { id:format!("{name}#{i}/menu"), after:script.lines.len() as i64-1, options,..Default::default() });
                }
                choices = Some(Vec::new());
            }
            0x4006f | 0x10071 => {
                let role = if call == 0x4006f {
                    choices = Some(Vec::new());
                    prior = i.checked_sub(4).and_then(|at| p.string_arg(at)).map(|raw| {
                        let name=displayed(&raw).map(|line|line.text).unwrap_or(raw);
                        let shown=name.trim();
                        if shown.is_empty() { (Kind::Narration,None) } else { (Kind::Dialogue,Some(shown.into())) }
                    });
                    prior.clone()
                } else { prior.clone() };
                let Some((kind,speaker)) = role else { continue };
                let Some(mut row) = i.checked_sub(2).and_then(|at| p.string_arg(at)).and_then(|s| displayed(&s)) else { continue };
                row.kind=Some(kind);
                row.speaker=speaker;
                row.id=format!("{name}#{i}");
                row.index=script.lines.len() as u32;
                script.lines.push(row);
            }
            _ => choices = Some(Vec::new()),
        }
    }
    (!script.lines.is_empty()).then_some(script)
}

#[cfg(test)]
mod tests {
    #[test]
    fn ruby_is_positioned_in_displayed_text() {
        let line = super::displayed("🌙@r月@つき@@n空").unwrap();
        assert_eq!(line.text,"🌙月\n空");
        assert_eq!((line.readings[0].start,line.readings[0].end),(2,3));
    }
}
