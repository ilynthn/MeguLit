// SPDX-License-Identifier: GPL-3.0-or-later
//! YSTB compiled instructions, identified by this release's YSCM command table.
use crate::model::{Choice, ChoiceOption, Kind, Line, Script};
use encoding_rs::SHIFT_JIS;
use std::borrow::Cow;
use std::io::{BufRead, Read};

struct Arg<'a> {
    id: u16,
    kind: u16,
    data: &'a [u8],
}

fn sjis(bytes: &[u8]) -> Option<Cow<'_, str>> {
    SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes)
}

impl Arg<'_> {
    fn literal(&self) -> Option<Cow<'_, str>> {
        let [b'M', lo, hi, quote @ (b'\'' | b'"'), text @ .., end] = self.data else { return None };
        if self.kind != 3 || end != quote || u16::from_le_bytes([*lo,*hi]) as usize != text.len()+2 {
            return None;
        }
        sjis(text)
    }
}

#[derive(Default)]
struct Message {
    at: Option<usize>,
    text: String,
    dynamic: bool,
    voice: Option<String>,
}

impl Message {
    fn finish(self, script: &mut Script) {
        let Some(at) = self.at else { return };
        let shown = self.text.trim();
        if self.dynamic || shown.is_empty() { return }
        // Some ERIS releases print the name and quoted body in the same message.
        let quote = shown.find('「').filter(|_| shown.ends_with('」'));
        let speaker = quote.and_then(|i| {
            let name = &shown[..i];
            (!name.is_empty() && name.chars().count() <= 12 &&
                !name.chars().any(|c| c.is_whitespace() || "、。！？「」『』…".contains(c))).then_some(name)
        });
        let dialogue = speaker.is_some() || quote == Some(0);
        script.lines.push(Line {
            id: format!("{}#{at}", script.name),
            index: script.lines.len() as u32,
            kind: Some(if dialogue { Kind::Dialogue } else { Kind::Narration }),
            text: speaker.map_or(shown, |name| &shown[name.len()..]).into(),
            aliases: speaker.map(|_| vec![shown.to_owned()]).unwrap_or_default(),
            speaker: speaker.map(str::to_owned),
            voice: self.voice,
            ..Line::default()
        });
    }
}

fn gosub(args: &[Arg<'_>], message: &mut Message, script: &mut Script, at: usize) {
    let Some(name) = args.iter().find(|a| a.id == 0).and_then(Arg::literal) else { return };
    if name.eq_ignore_ascii_case("es.SND") {
        if args.iter().any(|a| a.id == 1 && a.data == [b'B',1,0,21]) {
            message.voice = args.iter().find(|a| a.id == 22).and_then(Arg::literal).map(Cow::into_owned);
        }
    } else if name.eq_ignore_ascii_case("es.SEL.SET") {
        let mut slots: Vec<_> = args.iter().filter(|a| (21..=30).contains(&a.id)).collect();
        slots.sort_by_key(|a| a.id);
        let mut options = Vec::new();
        for slot in slots {
            let Some(label) = slot.literal() else { return };
            if !label.is_empty() {
                options.push(ChoiceOption { text: label.into_owned(), ..Default::default() });
            }
        }
        if !options.is_empty() {
            script.choices.push(Choice {
                id: format!("{}#{at}/choices", script.name),
                after: script.lines.len() as i64 - 1,
                options,
            });
        }
    }
}

fn scene(name: String, commands: &[String], code: &[u8], args: &[u8], resource: &[u8]) -> Option<Script> {
    let mut script = Script { name, active: true, ..Script::default() };
    let mut message = Message::default();
    let mut records = args.chunks_exact(12);
    let mut operands = Vec::new();
    for (at, instruction) in code.chunks_exact(4).enumerate() {
        operands.clear();
        for _ in 0..instruction[1] {
            let rec = records.next()?;
            let size = u32::from_le_bytes(rec[4..8].try_into().ok()?) as usize;
            let start = u32::from_le_bytes(rec[8..12].try_into().ok()?) as usize;
            operands.push(Arg {
                id: u16::from_le_bytes([rec[0],rec[1]]),
                kind: u16::from_le_bytes([rec[2],rec[3]]),
                data: resource.get(start..start.checked_add(size)?)?,
            });
        }
        match commands.get(instruction[0] as usize)?.as_str() {
            "WORD" => {
                message.at.get_or_insert(at);
                if let [arg] = operands.as_slice() {
                    if arg.kind == 0 {
                        if let Some(text) = sjis(arg.data) {
                            message.text.push_str(&text);
                            continue;
                        }
                    }
                }
                message.dynamic = true;
            }
            "_" => message.dynamic = true,
            "RETURNCODE" => std::mem::take(&mut message).finish(&mut script),
            "GOSUB" => gosub(&operands, &mut message, &mut script, at),
            // Never join WORD operands across an unresolved control-flow boundary.
            "IF" | "ELSE" | "ELSEIF" | "IFEND" | "GOTO" | "RETURN" => {
                if message.at.is_some() { message.dynamic = true }
                message.voice = None;
            }
            _ => {}
        }
    }
    (!script.lines.is_empty() || !script.choices.is_empty()).then_some(script)
}

// Each field is prefixed with its little-endian byte length. Only one scene's
// decoded YSTB segments are resident at a time.
fn frame(input: &mut impl Read) -> std::io::Result<Vec<u8>> {
    let mut size = [0;4];
    input.read_exact(&mut size)?;
    let mut data = vec![0;u32::from_le_bytes(size) as usize];
    input.read_exact(&mut data)?;
    Ok(data)
}

pub fn parse(mut input: impl BufRead) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    let commands: Vec<String> = serde_json::from_slice(&frame(&mut input)?)?;
    let mut scripts = Vec::new();
    while !input.fill_buf()?.is_empty() {
        let name = String::from_utf8(frame(&mut input)?)?;
        let code = frame(&mut input)?;
        let args = frame(&mut input)?;
        let resource = frame(&mut input)?;
        if let Some(parsed) = scene(name, &commands, &code, &args, &resource) {
            scripts.push(parsed);
        }
    }
    Ok(scripts)
}
