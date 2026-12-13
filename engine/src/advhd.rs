// SPDX-License-Identifier: GPL-3.0-or-later
//! WillV2 WS2 name/message records, character-channel playback, and menu records.
use crate::model::{Choice, ChoiceOption, Kind, Line, Script};
use encoding_rs::SHIFT_JIS;

fn string(data: &[u8], start: usize) -> Option<(&[u8], usize)> {
    let rest = data.get(start..)?;
    let len = rest.iter().position(|b| *b == 0)?;
    Some((&rest[..len], start + len + 1))
}

fn text(bytes: &[u8]) -> Option<String> { decoded(bytes, None, false) }

// The WillPlus 1.6 / 1.9 wide-text filters retain the first field of
// {base:reading}, matching Rio's ruby convention. Do not infer the meaning
// of other separators or consume broken or nested markup.
fn annotation(source: &str) -> Option<(&str, &str, &str)> {
    let end = source.find(['{', '}'])?;
    let tail = source[end..].strip_prefix('}')?;
    let (base, reading) = source[..end].split_once(':')?;
    if base.is_empty() || reading.is_empty() || source[..end].contains(['%', '\n']) || reading.contains(':') {
        return None;
    }
    Some((base, reading, tail))
}

fn decoded(bytes: &[u8], mut line: Option<&mut Line>, ruby: bool) -> Option<String> {
    let raw = SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes)?;
    if raw.chars().any(char::is_control) { return None; }
    let body = raw.replace("\\n", "\n").replace("\\N", "\n").replace("%N", "\n").replace("%n", "\n");
    let mut rest = body.as_str();
    let mut text = String::with_capacity(body.len());
    let mut units = 0;
    let mut braces = 0usize;
    while let Some(c) = rest.chars().next() {
        rest = &rest[c.len_utf8()..];
        if c == '%' {
            let kind = match rest.as_bytes().first()? {
                b'K' | b'k' => "wait",
                b'P' | b'p' => "page",
                _ => return None,
            };
            if let Some(row) = line.as_deref_mut() {
                row.controls.push(crate::model::Control::new(units, kind));
            }
            rest = &rest[1..];
            continue;
        }
        if ruby && c == '{' && braces == 0 {
            if let (Some(row), Some((base, reading, tail))) = (line.as_deref_mut(), annotation(rest)) {
                let start = units;
                text.push_str(base);
                units += base.encode_utf16().count();
                row.ruby.push([base.into(), reading.into()]);
                row.readings.push(crate::model::RubySpan { start, end: units, reading: reading.into() });
                rest = tail;
                continue;
            }
        }
        if c == '{' { braces += 1; }
        if c == '}' { braces = braces.saturating_sub(1); }
        text.push(c);
        units += c.len_utf16();
    }
    (!text.trim().is_empty()).then_some(text)
}

fn message(data: &[u8], pos: usize, fields: bool) -> Option<(Line, usize)> {
    let (plate, end) = string(data, pos + 1)?;
    let opcode = match data.get(end..)? {
        [0x14, ..] => end,
        [0, 0x14, ..] => end+1,
        _ => return None,
    };
    let plate = [b"%LC",b"%LF",b"%LR"].iter().find_map(|p| plate.strip_prefix(*p)).unwrap_or(plate);
    let speaker = if plate.is_empty() { None } else { Some(text(plate)?) };
    let (channel, body) = string(data, opcode + 5)?;
    if channel.len()>64 || !channel.is_ascii() { return None; }
    let (raw, next) = string(data, body)?;
    let mut line = Line {
        kind: Some(if speaker.is_some() { Kind::Dialogue } else { Kind::Narration }),
        speaker, ..Default::default()
    };
    line.text = decoded(raw, Some(&mut line), fields)?;
    Some((line, next))
}

fn menu(data: &[u8], pos: usize) -> Option<(Vec<ChoiceOption>,usize)> {
    let count = usize::from(*data.get(pos + 1)?);
    let mut at = pos + 2;
    let mut options = Vec::new();
    for _ in 0..count {
        let (caption, end) = string(data, at + 2)?;
        if *data.get(end)? != 0 || *data.get(end + 3)? != 7 { return None; }
        let (destination, next) = string(data, end + 4)?;
        if destination.is_empty() || !destination.iter().all(|b| b.is_ascii_alphanumeric() || *b==b'_') { return None; }
        options.push(ChoiceOption { text:text(caption)?,target:Some(std::str::from_utf8(destination).ok()?.into()),..Default::default() });
        at = next;
    }
    (!options.is_empty()).then_some((options,at))
}

pub fn scene(name: &str, data: &[u8]) -> Option<Script> {
    scan(name, data, false)
}

fn scan(name: &str, data: &[u8], fields: bool) -> Option<Script> {
    if !name.to_ascii_lowercase().ends_with(".ws2") { return None; }
    let mut script = Script { name:name.into(),active:true,..Default::default() };
    let mut voice = None;
    // Preserve the last clip for live reading. The saved-line index also
    // needs proof of a single valid track, which older readers lack.
    let mut tracks = Some(Vec::new());
    let mut pos = 0;
    while pos < data.len() {
        match data[pos] {
            0x28 if data[pos+1..].starts_with(b"char") => {
                if let Some((channel, end)) = string(data,pos+1) {
                    if let Some((file,next)) = string(data,end) {
                        if !fields {
                            tracks = tracks.and_then(|mut pending| {
                                pending.push(fields::track(channel, file)?);
                                Some(pending)
                            });
                        }
                        if let Ok(s) = std::str::from_utf8(file) {
                            if s.to_ascii_lowercase().ends_with(".ogg") {
                                voice = Some(s.to_owned()); pos=next; continue;
                            }
                        }
                    }
                }
            }
            0x15 => {
                if let Some((mut line,next)) = message(data,pos,fields) {
                    line.id=format!("{name}#{pos:x}");
                    line.index=script.lines.len() as u32;
                    if line.speaker.is_some() { line.voice=voice.take(); }
                    line.voice_tracks = tracks.replace(Vec::new()).unwrap_or_default();
                    voice=None;
                    script.lines.push(line); pos=next; continue;
                }
            }
            0x14 => {
                if data.get(pos+5..pos+10)==Some(b"char\0") { voice=None; tracks=Some(Vec::new()); }
            }
            0x0f => {
                if let Some((options,next))=menu(data,pos) {
                    script.choices.push(Choice { id:format!("{name}#{pos:x}/menu"),after:script.lines.len() as i64-1,options,..Default::default() });
                    voice=None; tracks=Some(Vec::new()); pos=next; continue;
                }
            }
            _=>{}
        }
        pos+=1;
    }
    (!script.lines.is_empty() || !script.choices.is_empty()).then_some(script)
}

mod fields;

// Retain the original reader for partial script captures. In complete images
// the eight-byte trailer is data, even when it looks like an instruction.
pub fn scene_fields(name: &str, data: &[u8]) -> Option<Script> {
    if !name.to_ascii_lowercase().ends_with(".ws2") { return None; }
    if data.len() >= 9 && data[data.len() - 9] == 0xff {
        fields::scene(name, &data[..data.len() - 8])
    } else {
        scan(name, data, true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regular_scan_keeps_playback_tracks_between_messages_only() {
        let body = b"\x15%LFY\0\x14\0\0\0\0char\0body\0";
        let mut data = b"\x28charX\0x.ogg\0\x28charY\0y.OGG\0".to_vec();
        data.extend(body);
        data.extend(b"\x28charZ\0z.ogg\0");
        data.extend(body);
        data.extend(body);
        let script = scene("tracks.ws2", &data).unwrap();
        let lines = script.lines;
        assert_eq!(lines[0].voice.as_deref(), Some("y.OGG"));
        assert_eq!(lines[0].voice_tracks.iter().map(|t| t.voice.as_str()).collect::<Vec<_>>(), ["x.ogg", "y.OGG"]);
        assert_eq!(lines[1].voice_tracks.len(), 1);
        assert_eq!(lines[1].voice_tracks[0].voice, "z.ogg");
        assert!(lines[2].voice_tracks.is_empty());
        assert!(lines[2].voice.is_none());
    }

    #[test]
    fn message_ruby_uses_visible_offsets_and_preserves_unconfirmed_forms() {
        let mut data = b"\x15\0\x14\0\0\0\0char\0".to_vec();
        let body = "朝{東京:とうきょう}%K%N{空:そら}%p{保留;文字}{空:}{{別:べつ}}";
        data.extend(SHIFT_JIS.encode(body).0.as_ref());
        data.push(0);
        let live = scene("ruby.ws2", &data).unwrap();
        assert_eq!(live.lines[0].text, "朝{東京:とうきょう}\n{空:そら}{保留;文字}{空:}{{別:べつ}}");
        assert!(live.lines[0].readings.is_empty());
        assert_eq!(live.lines[0].controls[0].at, "朝{東京:とうきょう}".encode_utf16().count());
        let script = scene_fields("ruby.ws2", &data).unwrap();
        let line = &script.lines[0];
        assert_eq!(line.text, "朝東京\n空{保留;文字}{空:}{{別:べつ}}");
        assert_eq!(line.ruby, [["東京", "とうきょう"], ["空", "そら"]]);
        assert_eq!(line.readings[0], crate::model::RubySpan { start: 1, end: 3, reading: "とうきょう".into() });
        assert_eq!(line.readings[1], crate::model::RubySpan { start: 4, end: 5, reading: "そら".into() });
        assert_eq!(line.controls[0].at, 3);
        assert_eq!(line.controls[1].at, 5);
    }

    #[test]
    fn unpadded_voice_channel_accepts_lowercase_line_breaks() {
        let mut data = vec![0x15];
        data.extend(SHIFT_JIS.encode("春菜").0.as_ref());
        data.extend(b"\0\x14\0\0\0\0v_lil0001\0");
        data.extend(SHIFT_JIS.encode("前%k%n後%P").0.as_ref());
        data.push(0);
        let script = scene("fixture.ws2",&data).unwrap();
        assert_eq!(script.lines[0].speaker.as_deref(),Some("春菜"));
        assert_eq!(script.lines[0].text,"前\n後");
        assert_eq!(script.lines[0].controls[0],crate::model::Control::new(1, "wait"));
        assert_eq!(script.lines[0].controls[1],crate::model::Control::new(3, "page"));
    }
}
