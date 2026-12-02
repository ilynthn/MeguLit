// SPDX-License-Identifier: GPL-3.0-or-later
//! BurikoCompiledScriptVer1.00. Offsets are relative to the end of the symbol header.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;

fn word(code: &[u8], at: usize) -> Option<usize> {
    Some(u32::from_le_bytes(code.get(at..at + 4)?.try_into().ok()?) as usize)
}

fn literal(code: &[u8], address: usize) -> Option<String> {
    let bytes = code.get(address..)?;
    let end = bytes.iter().position(|&b| b == 0)?;
    SHIFT_JIS.decode_without_bom_handling_and_without_replacement(&bytes[..end]).map(|s| s.into_owned())
}

fn displayed(raw: &str) -> Line {
    let mut line = Line::default();
    let mut rest = raw.trim();
    while let Some((before, tag)) = rest.split_once("<R ") {
        let Some((reading, tail)) = tag.split_once('>') else { break };
        let Some((base, after)) = tail.split_once("</R>") else { break };
        line.text.push_str(before);
        let start = line.text.encode_utf16().count();
        line.text.push_str(base);
        line.ruby.push([base.into(), reading.trim().into()]);
        line.readings.push(RubySpan { start, end: start + base.encode_utf16().count(), reading: reading.trim().into() });
        rest = after;
    }
    line.text.push_str(rest);
    line
}

// The release's local voice routine forwards its string to service 0x1a8.
// A neighboring string passed to a different subroutine is an unrelated asset.
fn voice_wrapper(code: &[u8], target: usize) -> bool {
    (0..24).any(|i| word(code,target+i*4)==Some(0x1a8)
        && i>=6 && word(code,target+(i-6)*4)==Some(2)
        && word(code,target+(i-5)*4)==Some(4) && word(code,target+(i-4)*4)==Some(8)
        && word(code,target+(i-3)*4)==Some(2) && word(code,target+(i-2)*4)==Some(0) && word(code,target+(i-1)*4)==Some(0))
}

pub fn scene(name: &str, data: &[u8]) -> Option<Script> {
    if !data.starts_with(b"BurikoCompiledScriptVer1.00") {return None;}
    let code = data.get(28+word(data,28)?..)?;
    let mut script = Script { name:name.into(), active:true, ..Default::default() };
    let mut at = 0;
    let mut pool = code.len();
    let mut options = Vec::new();
    let mut menu_base = None;
    let mut voice = None;
    let mut japanese = false;
    while at+4 <= pool {
        let op = word(code,at)?;
        let next = |n:usize| word(code,at+n*4);
        match op {
            0 | 1 | 2 | 8 | 9 | 10 => {at+=8;continue;}
            0x7f => { // Source filename and source line, never drawn.
                if let Some(addr) = next(1).filter(|&v| v>at) {pool=pool.min(addr);}
                at+=12; continue;
            }
            3 => {
                let address = next(1)?;
                if address>at {pool=pool.min(address);}
                if next(2)==Some(1) && next(4)==Some(0x1a) && voice_wrapper(code,next(3)?) {
                    voice=literal(code,address);
                }
                if next(2)==Some(0x140) {
                    let raw=literal(code,address)?;
                    let mut line=displayed(&raw);
                    let slot=at.checked_sub(8)?;
                    line.speaker=match word(code,slot)? {
                        3 => literal(code,word(code,slot+4)?).filter(|s| !s.is_empty()),
                        0 if word(code,slot+4)==Some(0) => None,
                        _ => return None,
                    };
                    if !line.text.is_empty() {
                        japanese |= line.text.chars().any(|c| ('ぁ'..='ゖ').contains(&c));
                        line.index=script.lines.len() as u32;
                        line.id=format!("{name}@{:x}",at+8);
                        line.kind=Some(if line.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
                        line.voice=voice.take();
                        script.lines.push(line);
                    }
                }
                // Store a caption in local array[ordinal] before select(base,count).
                if at>=32 && word(code,at-32)==Some(2) && word(code,at-24)==Some(0)
                    && word(code,at-16)==Some(0) && word(code,at-12)==Some(4)
                    && word(code,at-8)==Some(0x22) && word(code,at-4)==Some(0x20)
                    && next(2)==Some(9) && next(3)==Some(2) {
                    let ordinal=word(code,at-20)?;
                    let base=word(code,at-28)?;
                    if ordinal==0 {options.clear();menu_base=Some(base);}
                    if menu_base==Some(base) && ordinal==options.len() {
                        options.push(ChoiceOption{text:literal(code,address)?,..Default::default()});
                    } else {options.clear();menu_base=None;}
                }
                at+=8;continue;
            }
            0x160 => {
                if at>=16 && word(code,at-16)==Some(2) && word(code,at-12)==menu_base
                    && word(code,at-8)==Some(0) && word(code,at-4)==Some(options.len()) && !options.is_empty() {
                    script.choices.push(Choice{id:format!("{name}@{at:x}/choices"),after:script.lines.len() as i64-1,
                        options:std::mem::take(&mut options),..Default::default()});
                }
                options.clear();menu_base=None;
            }
            _ => {}
        }
        // Only string references and documented consumers above carry semantic meaning.
        at+=4;
    }
    japanese.then_some(script)
}
