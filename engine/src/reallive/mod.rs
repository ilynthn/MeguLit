// SPDX-License-Identifier: GPL-3.0-or-later
//! RealLive scenario instructions. The archive provider supplies uncompressed SEEN bytecode.
use crate::frame::read;
use crate::model::{Choice, ChoiceOption, ColorSpan, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;
use std::collections::{BTreeSet, HashMap};
use std::io::BufRead;

struct Cursor<'a> {
    bytes: &'a [u8],
    at: usize,
}

fn lead(b: u8) -> bool {
    matches!(b, 0x81..=0x9f | 0xe0..=0xfc)
}

impl<'a> Cursor<'a> {
    fn peek(&self) -> Option<u8> { self.bytes.get(self.at).copied() }

    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let bytes = self.bytes.get(self.at..self.at + len)?;
        self.at += len;
        Some(bytes)
    }

    fn consume(&mut self, byte: u8) -> Option<()> {
        (self.take(1)? == [byte]).then_some(())
    }

    fn variable(&mut self) -> Option<()> {
        self.consume(b'$')?;
        match self.take(1)?[0] {
            0xff => { self.take(4)?; }
            0xc8 => {}
            _ => self.group(b'[', b']')?,
        }
        Some(())
    }

    fn expression(&mut self) -> Option<()> {
        loop {
            while self.peek() == Some(b'\\') { self.take(2)?; }
            match self.peek()? {
                b'$' => self.variable()?,
                b'(' => self.group(b'(', b')')?,
                _ => return None,
            }
            if self.peek() != Some(b'\\') { return Some(()); }
        }
    }

    // A delimiter inside a quoted operand, an integer, or a multibyte character is data.
    fn group(&mut self, open: u8, close: u8) -> Option<()> {
        self.consume(open)?;
        while self.peek()? != close {
            match self.peek()? {
                b'$' => self.variable()?,
                b'(' => self.group(b'(', b')')?,
                b'"' => { self.quoted(&mut Vec::new())?; }
                b'\n' => { self.take(3)?; }
                b'\\' => { self.take(2)?; }
                b'a' if self.bytes.get(self.at + 1).is_some_and(|&tag| tag < 32) => { self.take(2)?; }
                b if lead(b) => { self.take(2)?; }
                _ => { self.take(1)?; }
            }
        }
        self.consume(close)
    }

    fn quoted(&mut self, out: &mut Vec<u8>) -> Option<()> {
        self.consume(b'"')?;
        while self.peek()? != b'"' {
            if self.bytes[self.at..].starts_with(b"\\\"") {
                self.take(2)?;
                out.push(b'"');
            } else {
                let n = if lead(self.peek()?) { 2 } else { 1 };
                out.extend_from_slice(self.take(n)?);
            }
        }
        self.consume(b'"')
    }

    fn text(&mut self) -> Option<String> {
        let mut raw = Vec::new();
        while let Some(b) = self.peek() {
            match b {
                0 | b'#' | b'$' | b'\n' | b'@' | b'!' => break,
                b'"' => self.quoted(&mut raw)?,
                1..=31 => return None,
                _ => raw.extend_from_slice(self.take(if lead(b) { 2 } else { 1 })?),
            }
        }
        SHIFT_JIS.decode_without_bom_handling_and_without_replacement(&raw).map(|v| v.into_owned())
    }

    fn args(&mut self) -> Option<&'a [u8]> {
        if self.peek() != Some(b'(') { return Some(&[]); }
        let start = self.at + 1;
        self.group(b'(', b')')?;
        Some(&self.bytes[start..self.at - 1])
    }

    fn select(&mut self, count: u16) -> Option<Vec<ChoiceOption>> {
        self.args()?;
        self.consume(b'{')?;
        if self.peek() == Some(b'\n') { self.take(3)?; }
        let mut options = Vec::new();
        for _ in 0..count {
            while self.peek() == Some(b',') { self.take(1)?; }
            let conditional = self.peek() == Some(b'(');
            if conditional { self.group(b'(', b')')?; }
            let text = self.text()?;
            self.consume(b'\n')?;
            self.take(2)?;
            options.push(ChoiceOption { text, conditional, ..Default::default() });
        }
        while self.peek() == Some(b'\n') { self.take(3)?; }
        self.consume(b'}')?;
        Some(options)
    }

    fn target(&mut self, targets: &mut BTreeSet<usize>) -> Option<()> {
        targets.insert(u32::from_le_bytes(self.take(4)?.try_into().ok()?) as usize);
        Some(())
    }

    fn jump(&mut self, module: u8, op: u16, count: u16, targets: &mut BTreeSet<usize>) -> Option<()> {
        match (module, op) {
            (1, 0 | 5) | (5 | 6, 1 | 5) => { self.target(targets)?; }
            (1, 1 | 2 | 6 | 7 | 16) | (5, 2 | 6 | 7) | (6, 0 | 2 | 6 | 7 | 16) => {
                self.args()?;
                self.target(targets)?;
            }
            (_, 3 | 4 | 8 | 9) => {
                self.expression()?;
                self.consume(b'{')?;
                for _ in 0..count {
                    if matches!(op, 4 | 9) { self.group(b'(', b')')?; }
                    self.target(targets)?;
                }
                self.consume(b'}')?;
            }
            _ => { self.args()?; }
        }
        Some(())
    }
}

#[derive(Default)]
struct Message {
    offset: Option<usize>,
    line: Line,
    ruby: Option<usize>,
    length: usize,
}

impl Message {
    fn append(&mut self, at: usize, text: &str, color: Option<&String>) {
        self.offset.get_or_insert(at);
        let start = self.length;
        self.line.text.push_str(text);
        self.length += text.encode_utf16().count();
        if let Some(color) = color {
            self.line.colors.push(ColorSpan { start, end: self.length, color: color.clone() });
        }
    }

    fn finish(&mut self, script: &mut Script) {
        let state = std::mem::take(self);
        let Some(offset) = state.offset else { return };
        let mut line = state.line;
        if line.text.trim().is_empty() { return; }
        if let Some((name, body)) = line.text.strip_prefix('【').and_then(|s| s.split_once('】')) {
            if !name.is_empty() && !body.is_empty() {
                let prefix = name.encode_utf16().count() + 2;
                line.speaker = Some(name.to_owned());
                line.aliases.push(line.text.clone());
                line.text = body.to_owned();
                line.colors.retain_mut(|s| shift(&mut s.start, &mut s.end, prefix));
                line.readings.retain_mut(|s| shift(&mut s.start, &mut s.end, prefix));
            }
        }
        if !line.readings.is_empty() {
            let units: Vec<_> = line.text.encode_utf16().collect();
            for span in &line.readings {
                let base = String::from_utf16_lossy(&units[span.start..span.end]);
                line.ruby.push([base, span.reading.clone()]);
            }
        }
        let dialogue = line.speaker.is_some() || line.text.starts_with(['「', '『']);
        line.kind = Some(if dialogue { Kind::Dialogue } else { Kind::Narration });
        line.id = format!("{}#{offset}", script.name);
        line.index = script.lines.len() as u32;
        script.lines.push(line);
    }
}

fn shift(start: &mut usize, end: &mut usize, prefix: usize) -> bool {
    *start = start.saturating_sub(prefix);
    *end = end.saturating_sub(prefix);
    *start < *end
}

fn number(args: &[u8]) -> Option<i32> {
    let data = args.strip_prefix(&[b'$', 0xff])?;
    // A following operator makes this a computed value.
    if data.get(4) == Some(&b'\\') { return None; }
    Some(i32::from_le_bytes(data.get(..4)?.try_into().ok()?))
}

fn palette(ini: &[u8]) -> HashMap<i32, String> {
    ini.split(|&b| b == b'\n').filter_map(|line| {
        let line = std::str::from_utf8(line).ok()?.trim().strip_prefix("#COLOR_TABLE.")?;
        let (index, value) = line.split_once('=')?;
        let mut rgb = value.trim().split(',').map(|v| v.trim().parse::<u8>().ok());
        Some((index.trim().parse().ok()?, format!("#{:02x}{:02x}{:02x}", rgb.next()??, rgb.next()??, rgb.next()??)))
    }).collect()
}

fn scene(name: String, bytes: &[u8], colors: &HashMap<i32, String>) -> Option<Script> {
    // The Japanese compiler appends full-width "ＳｅｅｎＥｎｄ", 32 FF bytes and NUL.
    let bytes = bytes.strip_suffix(&[0][..])
        .and_then(|b| b.strip_suffix(&[0xff; 32][..]))
        .and_then(|b| b.strip_suffix(&[0x82,0x72,0x82,0x85,0x82,0x85,0x82,0x8e,0x82,0x64,0x82,0x8e,0x82,0x84][..]))
        .unwrap_or(bytes);
    let mut cursor = Cursor { bytes, at: 0 };
    let mut script = Script { name, active: true, archive: "Seen.txt".into(), ..Default::default() };
    let mut message = Message::default();
    let mut page_color = None;
    let mut targets = BTreeSet::new();
    let mut voice_at = 0;
    let mut spoken = Vec::new();
    while let Some(byte) = cursor.peek() {
        let at = cursor.at;
        match byte {
            0 | b',' => { cursor.take(1)?; }
            b'\n' => { message.finish(&mut script); cursor.take(3)?; }
            b'@' | b'!' => { cursor.take(3)?; }
            b'$' => { message.finish(&mut script); cursor.expression()?; }
            b'#' => {
                let header = cursor.take(8)?;
                let (kind, module) = (header[1], header[2]);
                let op = u16::from_le_bytes([header[3], header[4]]);
                let count = u16::from_le_bytes([header[5], header[6]]);
                match (kind, module, op) {
                    (0, 1 | 5 | 6, _) => {
                        message.finish(&mut script);
                        cursor.jump(module, op, count, &mut targets)?;
                    }
                    (0, 2, 0..=3 | 16) => {
                        message.finish(&mut script);
                        let options = cursor.select(count)?;
                        script.choices.push(Choice { id: format!("{}#{at}", script.name), after: script.lines.len() as i64 - 1, options, ..Default::default() });
                    }
                    (1, 23, 0 | 1 | 7..=10) => {
                        message.finish(&mut script);
                        let args = cursor.args()?;
                        // Only literal operands establish a clip. A computed
                        // ID may also start with a literal integer.
                        if args.len() == usize::from(count) * 6 && args.chunks_exact(6).all(|a| a.starts_with(b"$\xff")) {
                            voice_at = at;
                            message.line.voice = number(args).filter(|&n| n >= 0).map(|n| n.to_string());
                        }
                    }
                    (0, 3, 105) => {
                        let args = cursor.args()?;
                        let index = if args.is_empty() { Some(0) } else { number(args) };
                        page_color = index.and_then(|n| colors.get(&n));
                    }
                    (0, 3, 17 | 102 | 152 | 162 | 210) => {
                        message.finish(&mut script);
                        cursor.args()?;
                        page_color = None;
                    }
                    (0, 3, 120) if header[7] == 1 => { message.ruby = Some(message.length); }
                    (0, 3, 120) => {
                        let args = cursor.args()?;
                        let mut literal = Cursor { bytes: args, at: 0 };
                        let reading = literal.text()?;
                        if literal.at != args.len() { return None; }
                        if let Some(start) = message.ruby.take() {
                            if start < message.length && !reading.is_empty() {
                                message.line.readings.push(RubySpan { start, end: message.length, reading });
                            }
                        }
                    }
                    _ => { message.finish(&mut script); cursor.args()?; }
                }
            }
            _ => {
                let text = cursor.text()?;
                if message.line.voice.is_some() && !text.trim().is_empty() {
                    spoken.push((script.lines.len(), voice_at + 1..cursor.at));
                }
                message.append(at, &text, page_color);
            }
        }
    }
    message.finish(&mut script);
    // A target between the koe instruction and any part of the line can
    // bypass that instruction. Check after decoding so backward jumps and
    // all arms of jump tables count too. Entering koe itself is safe.
    for (index, span) in spoken {
        if targets.range(span).next().is_some() { script.lines[index].voice = None; }
    }
    Some(script)
}

pub fn parse(mut input: impl BufRead) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    let colors = palette(&read(&mut input)?);
    let mut scripts = Vec::new();
    while !input.fill_buf()?.is_empty() {
        let name = String::from_utf8(read(&mut input)?)?;
        let bytes = read(&mut input)?;
        // Strict filtering applies to the entire game. One unreadable scenario needs the existing path.
        if bytes.is_empty() { return Ok(Vec::new()); }
        let Some(script) = scene(name, &bytes, &colors) else { return Ok(Vec::new()); };
        if !script.lines.is_empty() || !script.choices.is_empty() { scripts.push(script); }
    }
    Ok(scripts)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn koe(id: i32) -> Vec<u8> {
        [b"#\x01\x17\x00\x00\x01\x00\x00($\xff".as_slice(), &id.to_le_bytes(), b")"].concat()
    }

    fn take(code: &[u8]) -> Option<String> {
        let mut script = scene("SEEN".into(), code, &HashMap::new()).unwrap();
        assert_eq!(script.lines.len(), 1);
        script.lines.pop().unwrap().voice
    }

    #[test]
    fn a_join_does_not_pick_the_lexically_last_voice() {
        // if (...) { koe(11); goto body; } else { koe(12); } body:
        let mut code = b"#\0\x01\x01\0\x01\0\0($\xc8)".to_vec();
        let other = (code.len() + 4 + koe(11).len() + 12) as u32;
        let body = other + koe(12).len() as u32;
        code.extend(other.to_le_bytes());
        code.extend(koe(11));
        code.extend(b"#\0\x01\0\0\0\0\0");
        code.extend(body.to_le_bytes());
        code.extend(koe(12));
        code.extend(b"@\x01\0Hello");
        assert_eq!(take(&code), None);
        // A target at the voice instruction itself still executes it.
        code[other as usize - 4..other as usize].copy_from_slice(&other.to_le_bytes());
        assert_eq!(take(&code).as_deref(), Some("12"));
    }

    #[test]
    fn later_jump_tables_can_enter_a_spoken_line_after_its_voice() {
        for module in [1, 5, 6] {
            for op in [3, 4, 8, 9] {
                let mut code = koe(12);
                let body = code.len() as u32;
                code.extend(b"Hello");
                code.extend([b'#', 0, module, op, 0, 2, 0, 0, b'$', 0xc8, b'{']);
                for target in [0, body] {
                    if matches!(op, 4 | 9) { code.extend(b"()"); }
                    code.extend(target.to_le_bytes());
                }
                code.push(b'}');
                assert_eq!(take(&code), None, "module {module}, opcode {op}");
            }
        }
    }

    #[test]
    fn conditional_flow_or_an_unproven_koe_operand_leaves_no_reference() {
        for command in [
            b"#\0\x01\x02\0\x01\0\0($\xc8)\0\0\0\0".as_slice(),
            b"#\x01\x17\x00\x00\x01\0\0($\xff\x0c\0\0\0\\\0$\xff\x01\0\0\0)",
            b"#\x01\x17\x00\x00\x01\0\0($\xc8)",
            b"#\x01\x17\x00\x00\x01\0\0($\0[$\xff\x0c\0\0\0])",
            b"#\x01\x17\xff\x00\x01\0\0($\xff\x0c\0\0\0)",
        ] {
            let code = [koe(11).as_slice(), command, b"Hello"].concat();
            assert_eq!(take(&code), None);
        }
    }

    #[test]
    fn color_survives_source_locations_and_voice() {
        let sample = include_bytes!("../../tests/reallive-ruby.bin");
        let set_color = [b'#',0,3,105,0,1,0,0,b'(',b'$',0xff,1,0,0,0,b')'];
        let code = [set_color.as_slice(), sample].concat();
        let script = scene("SEEN0101".into(), &code, &palette(b"#COLOR_TABLE.001=255,100,100")).unwrap();
        let line = &script.lines[0];
        assert_eq!(line.colors.first().map(|c|(&*c.color,c.start)),Some(("#ff6464",0)));
        assert_eq!(line.colors.last().unwrap().end,line.text.encode_utf16().count());
    }
    #[test]
    fn ruby_crosses_kidoku_markers_and_excludes_the_nameplate() {
        // 鬼畜眼鏡（鬼畜眼镜）, SEEN0101 [402,544), uncompressed scene SHA-256
        // 3a99f6d812f4319a9cf709a73551d48206b014ba95c64603f13f8cc022e305a3
        let script = scene("SEEN0101".into(), include_bytes!("../../tests/reallive-ruby.bin"), &HashMap::new()).unwrap();
        let line = &script.lines[0];
        assert_eq!(line.speaker.as_deref(), Some("本多／？？"));
        assert_eq!(line.text, "「ほら。いつまでも落ち込んでないで、元気出せって。な？　克哉」");
        let span = &line.readings[0];
        assert_eq!(&line.text.chars().skip(span.start).take(span.end - span.start).collect::<String>(), "克哉");
        assert_eq!(span.reading, "かつや");
    }

    #[test]
    fn font_color_instruction_uses_utf16_body_offsets() {
        // Format-level example: insert FontColor before and after the genuine ruby base.
        // The two Japanese archives have ruby but no inline FontColor instruction.
        let sample = include_bytes!("../../tests/reallive-ruby.bin");
        let set_color = [b'#',0,3,105,0,1,0,0,b'(',b'$',0xff,1,0,0,0,b')'];
        let dynamic_color = [b'#',0,3,105,0,1,0,0,b'(',b'$',0xc8,b')'];
        let code = [&sample[..98], &set_color, &sample[98..129], &dynamic_color, &sample[129..]].concat();
        let script = scene("SEEN0101".into(), &code, &palette(b"#COLOR_TABLE.001=255,100,100")).unwrap();
        let line = &script.lines[0];
        assert_eq!(line.colors.len(), 1);
        let color = &line.colors[0];
        assert_eq!(&line.text.chars().skip(color.start).take(color.end - color.start).collect::<String>(), "克哉");
        assert_eq!(color.color, "#ff6464");
    }
}
