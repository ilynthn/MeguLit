// SPDX-License-Identifier: GPL-3.0-or-later
//! Classic NScripter text-mode instructions. A click or page break completes a
//! displayed part; a trailing slash continues the same part on the next line.
use crate::model::{Choice, ChoiceOption, ColorSpan, Kind, Line, LineLayout, RubySpan, Script};
use serde::Deserialize;
use std::io::Read;

#[derive(Deserialize)]
struct File { name: String, source: String }
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Program { files: Vec<File>, speaker_note: String }

#[derive(Default)]
struct State {
    window: Option<LineLayout>,
    script: Script,
    row: Line,
    offset: usize,
    color: Option<String>,
    ruby: bool,
    quoted: usize,
    turn_start: Option<usize>,
    voice: Option<String>,
}

impl State {
    fn append(&mut self, s: &str) {
        let start = self.offset;
        self.offset += s.encode_utf16().count();
        self.row.text.push_str(s);
        if let Some(ink) = &self.color {
            if let Some(span) = self.row.colors.last_mut().filter(|r| r.end == start && &r.color == ink) {
                span.end = self.offset;
            } else {
                self.row.colors.push(ColorSpan {start,end:self.offset,color:ink.clone()});
            }
        }
    }

    fn finish(&mut self) {
        let mut row = std::mem::take(&mut self.row);
        self.offset = 0;
        if row.text.trim().is_empty() { return }
        row.voice = self.voice.take();
        row.index = self.script.lines.len() as u32;
        self.script.lines.push(row);
    }

    fn text(&mut self, raw: &str, pos: &str) -> bool {
        let mut s = raw;
        let mut part = 0;
        let mut backtick_text = false;
        while !s.is_empty() {
            let ch = s.chars().next().unwrap();
            let rest = &s[ch.len_utf8()..];
            if matches!(ch,'@'|'\\') {
                self.finish();
                part += 1;
                backtick_text = false;
            } else if ch == '/' && rest.is_empty() {
                return true;
            } else if let Some(end) = control(s) {
                s = &s[end..];
                continue;
            } else if ch == '#' && rest.as_bytes().get(..6).is_some_and(|b| b.iter().all(u8::is_ascii_hexdigit)) {
                self.color = Some(s[..7].to_ascii_lowercase());
                s = &s[7..];
                continue;
            } else if ch == '\x60' && (self.row.text.is_empty() || backtick_text) {
                backtick_text = true;
            } else {
                if self.row.id.is_empty() {
                    self.row.layout = self.window.clone();
                    self.row.id = format!("{pos}/{part}");
                    let dialogue = self.quoted > 0 || matches!(ch,'「'|'『');
                    self.row.kind = Some(if dialogue { Kind::Dialogue } else { Kind::Narration });
                    if !dialogue { self.turn_start = None; }
                    if self.quoted == 0 && dialogue { self.turn_start = Some(self.script.lines.len()); }
                }
                if ch == '(' && self.ruby {
                    if let Some((pair, tail)) = rest.split_once(')') {
                        if let Some((base, reading)) = pair.split_once('/') {
                            if !base.is_empty() && !reading.is_empty() && !pair.contains('(') {
                                let start = self.offset;
                                self.append(base);
                                self.row.readings.push(RubySpan {start,end:self.offset,reading:reading.into()});
                                self.row.ruby.push([base.into(),reading.into()]);
                                s = tail;
                                continue;
                            }
                        }
                    }
                }
                if matches!(ch,'$'|'%') && rest.starts_with(|c:char| c.is_ascii_alphanumeric() || c=='_') {
                    return false;
                }
                if matches!(ch,'「'|'『') { self.quoted += 1 }
                if matches!(ch,'」'|'』') { self.quoted = self.quoted.saturating_sub(1) }
                self.append(&s[..ch.len_utf8()]);
            }
            s = rest;
        }
        self.finish();
        true
    }
}

fn control(s: &str) -> Option<usize> {
    if s.starts_with("!sd") { return Some(3) }
    if !(s.starts_with("!w") || s.starts_with("!d") || s.starts_with("!s")) { return None }
    let digits = s.as_bytes()[2..].iter().take_while(|b| b.is_ascii_digit()).count();
    (digits > 0).then_some(2+digits)
}

// Only substitute an immediately preceding, unconditional literal assignment.
// An intervening instruction may change either the value or the execution path.
fn string_literal(args: &str) -> Option<(&str, &str)> {
    let (name, value) = args.split_once(',')?;
    let name = name.trim().strip_prefix('$')?;
    let value = value.trim().strip_prefix('"')?.strip_suffix('"')?;
    if name.is_empty() || !name.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
        || value.contains(['"', '$', '%', '@', '\\', '/', '#', '!', '(', '`']) { return None }
    Some((name, value))
}

fn menu<'a>(mut s: &'a str, mut next_line: impl FnMut() -> Option<&'a str>) -> Option<Vec<ChoiceOption>> {
    let mut options = Vec::new();
    loop {
        let (label, rest) = s.trim_start().strip_prefix('"')?.split_once('"')?;
        let target = rest.trim_start().strip_prefix(',')?.trim_start();
        let end = target.find([',',';',' ','\t']).unwrap_or(target.len());
        let name = &target[..end];
        if !name.starts_with('*') { return None }
        options.push(ChoiceOption {text:label.into(),target:Some(name.into()),..Default::default()});
        let rest = target[end..].trim_start();
        if rest.is_empty() || rest.starts_with(';') { return Some(options) }
        s = rest.strip_prefix(',')?.trim_start();
        // Only a comma after a complete label/target pair can continue the
        // command. Keep the physical line numbers for the next text event.
        if s.is_empty() { s = next_line()?; }
    }
}

fn has_pretext_callback(line: &str) -> bool {
    if !line.as_bytes().first().is_some_and(|c| c.is_ascii_alphabetic() || matches!(c, b'*' | b':')) {
        return false;
    }
    let is_callback = |command: &str| command.split_ascii_whitespace().next()
        .is_some_and(|name| name.eq_ignore_ascii_case("pretextgosub"));
    let mut start = 0;
    let mut quoted = false;
    for (offset, ch) in line.char_indices() {
        match ch {
            '"' => quoted = !quoted,
            ':' | ';' if !quoted => {
                if is_callback(&line[start..offset]) { return true; }
                if ch == ';' { return false; }
                start = offset + 1;
            }
            _ => {}
        }
    }
    is_callback(&line[start..])
}

// Classic horizontal NScripter grids count full-width characters. UTF files can
// select pixel-width modes, and vertical mode changes the axes.
fn canvas(files: &[File]) -> Option<[u32; 2]> {
    let first = files.first()?;
    if files.iter().any(|f| f.name.to_ascii_lowercase().ends_with(".utf") ||
        f.source.lines().any(|line| line.to_ascii_lowercase().contains("tateyoko"))) { return None }
    let header = first.source.lines().next()?.trim().to_ascii_lowercase();
    let mode = header.strip_prefix(';').unwrap_or("").split(',').map(str::trim).find(|v| v.starts_with("mode"));
    match mode {
        None | Some("mode640") => Some([640,480]),
        Some("mode800") => Some([800,600]),
        Some("mode400") => Some([400,300]),
        Some("mode320") => Some([320,240]),
        _ => None,
    }
}

fn window(args: &str, canvas: [u32;2]) -> Option<LineLayout> {
    let mut values = args.split(',').map(|v| v.trim().parse::<i32>().ok());
    let [x,y,cols,rows,fw,fh,gap,leading] = std::array::from_fn(|_| values.next().flatten());
    let (x,y,cols,rows,fw,fh) = (x?,y?,cols?,rows?,fw?,fh?);
    let (pitch,step) = (fw.checked_add(gap?)?,fh.checked_add(leading?)?);
    if x<0 || y<0 || cols<1 || rows<1 || fw<1 || fh<1 || pitch<1 || step<1 { return None }
    let w = fw.checked_add((cols-1).checked_mul(pitch)?)?.min(canvas[0] as i32-x);
    let h = fh.checked_add((rows-1).checked_mul(step)?)?.min(canvas[1] as i32-y);
    (w>0 && h>0).then(|| LineLayout {client:canvas,x,y,w:w as u32,h:h as u32,
        size:Some(fh as u32),step:Some(step as u32),align:Some("left".into())})
}

pub fn parse(input: impl Read) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    let program: Program = serde_json::from_reader(input)?;
    let mut scripts = Vec::new();
    let mut st = State::default();
    let mut has_define = false;
    let mut has_start = false;
    let canvas = canvas(&program.files);
    for file in program.files {
        let mut assigned = None;
        let mut lines = file.source.lines().enumerate();
        while let Some((n,raw)) = lines.next() {
            let s = raw.trim();
            if s.is_empty() { continue }
            if s.starts_with(';') {
                if !program.speaker_note.is_empty() {
                    if let Some(name) = s.strip_prefix(&program.speaker_note).map(str::trim).filter(|n| !n.is_empty() && !n.contains(char::is_whitespace)) {
                        if let Some(start) = st.turn_start.take() {
                            for row in &mut st.script.lines[start..] { row.speaker = Some(name.into()); }
                        }
                    }
                }
                continue;
            }
            // A callback can rewrite text and tags, even when defined after another command.
            let previous = assigned.take();
            if has_pretext_callback(s) { return Ok(Vec::new()); }
            if s.starts_with('*') {
                st.finish();
                st.window = None;
                if !st.script.lines.is_empty() || !st.script.choices.is_empty() { scripts.push(std::mem::take(&mut st.script)); }
                let label = s.split([';',' ','\t',':']).next().unwrap();
                has_define |= label.eq_ignore_ascii_case("*define");
                has_start |= label.eq_ignore_ascii_case("*start");
                st.script = Script {name:format!("{}#{label}",file.name),active:true,..Default::default()};
                st.turn_start = None;
                st.quoted = 0;
                st.voice = None;
                st.color = None;
                continue;
            }
            let pos = format!("{}:{}",st.script.name,n+1);
            let (op,args) = s.split_once(char::is_whitespace).unwrap_or((s,""));
            if s.as_bytes()[0].is_ascii_alphabetic() || s.starts_with(['~',':']) {
                // Never infer an outgoing window from a subroutine or conditional
                // whose body might reconfigure it. A later literal setter re-establishes it.
                let mut quoted = false;
                let code = s.split(|c| {
                    if c == '"' { quoted = !quoted; }
                    !quoted && c == ';'
                }).next().unwrap_or("");
                quoted = false;
                for command in code.split(|c| {
                    if c == '"' { quoted = !quoted; }
                    !quoted && c == ':'
                }) {
                    let (name,args) = command.trim().split_once(char::is_whitespace).unwrap_or((command.trim(),""));
                    match name.to_ascii_lowercase().as_str() {
                        "setwindow" | "setwindow3" => st.window = canvas.and_then(|c| window(args,c)),
                        "br" | "texton" | "textoff" | "textclear" | "setwindow2" | "wait" | "delay" |
                        "dwave" | "bg" | "print" | "rubyoff" | "rubyon" | "rubyon2" => {}
                        _ => { st.window = None; break; }
                    }
                }
            }
            match op.to_ascii_lowercase().as_str() {
                "mov" => assigned = string_literal(args),
                "rubyon" | "rubyon2" => st.ruby = true,
                "rubyoff" => st.ruby = false,
                "select" | "selgosub" => {
                    let Some(options) = menu(args, || lines.next().map(|(_, line)| line)) else { return Ok(Vec::new()) };
                    st.script.choices.push(Choice {id:pos,after:st.script.lines.len() as i64-1,options,..Default::default()});
                }
                "dwave" => {
                    if let Some((channel, value)) = args.split_once(',') {
                        if channel.trim()=="0" {
                            st.voice = value.trim().strip_prefix('"').and_then(|p| p.split_once('"'))
                                .map(|(p,_)|p).filter(|p| p.to_ascii_lowercase().replace('\\',"/").starts_with("voice/"))
                                .map(str::to_owned);
                        }
                    }
                }
                _ => {
                    if let Some(variable) = s.strip_prefix('$') {
                        let end = variable.find(|c: char| !c.is_ascii_alphanumeric() && c != '_').unwrap_or(variable.len());
                        let (name, rest) = variable.split_at(end);
                        if !name.is_empty() && (rest.is_empty() || rest.starts_with(['@', '\\'])) {
                            if let Some((_, value)) = previous.filter(|(key, _)| name.eq_ignore_ascii_case(key)) {
                                if !st.text(&format!("{value}{rest}"), &pos) { return Ok(Vec::new()) }
                                continue;
                            }
                            if rest.is_empty() && st.row.text.is_empty() {
                                st.voice = None;
                                st.turn_start = None;
                                st.quoted = 0;
                                continue;
                            }
                        }
                    }
                    let first = s.chars().next().unwrap();
                    if !first.is_ascii() || matches!(first,'\x60'|'#') || control(s).is_some() ||
                        matches!(first,'$'|'%') || (first=='(' && st.ruby && s.contains('/')) {
                        if !st.text(s,&pos) { return Ok(Vec::new()); }
                    }
                }
            }
        }
    }
    st.finish();
    if !st.script.lines.is_empty() || !st.script.choices.is_empty() { scripts.push(st.script); }
    Ok(if has_define && has_start { scripts } else { Vec::new() })
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn pretext_callback_disables_semantics_anywhere_in_a_command_list() {
        for (line, empty) in [
            ("pretextgosub *callback", true),
            ("globalon:pretextgosub *callback", true),
            ("*callback:pretextgosub *other", true),
            ("caption \"menu:pretextgosub *callback\"", false),
            ("globalon ; note:pretextgosub *callback", false),
        ] {
            let input = serde_json::json!({
                "files": [{"name": "0.txt", "source": format!("*define\n{line}\n*start\n日本語の文章です。@\n")}],
                "speakerNote": ""
            });
            assert_eq!(parse(input.to_string().as_bytes()).unwrap().is_empty(), empty, "{line}");
        }
    }
}
