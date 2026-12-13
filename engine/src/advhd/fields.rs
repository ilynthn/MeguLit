// SPDX-License-Identifier: GPL-3.0-or-later
//! Complete WS2 images carry eight trailer bytes after END. Follow operand
//! boundaries before associating plates, playback and messages. Operand widths
//! are limited to the commands checked in the trial, plus the older revisions
//! of those commands (VNTextPatch, AdvHdDisassemblerV1/V2/V3).
use super::{decoded, string, text, Choice, ChoiceOption, Kind, Line, Script, SHIFT_JIS};
use crate::model::{VoiceChannel, VoiceTrack};
use std::collections::HashSet;

struct Cursor<'a> {
    data: &'a [u8],
    pos: usize,
}

#[cfg(test)]
mod tests {
    use super::super::scene_fields;

    fn image(ops: &[u8]) -> Vec<u8> {
        let mut out = ops.to_vec();
        out.extend([0xff, 0, 0, 0, 0, 0, 0, 0, 0]);
        out
    }

    #[test]
    fn complete_images_distinguish_the_three_operand_layouts() {
        for revision in 1..=3 {
            let mut data = b"\x1clayer\0resource\0\0\0".to_vec();
            if revision >= 2 { data.push(0x77); }
            data.extend(b"\x28charA\0a.ogg\0");
            data.extend([0; 18]);
            if revision == 3 { data.extend([0; 4]); }
            let start = data.len();
            data.extend(b"\x15%LCA\0");
            if revision == 3 { data.push(1); }
            data.extend(b"\x14\0\0\0\0char\0body%K%P\0");
            if revision == 3 { data.push(0); }
            let script = scene_fields("chapter.ws2", &image(&data)).unwrap();
            let line = &script.lines[0];
            assert_eq!(line.id, format!("chapter.ws2#{start:x}"));
            assert_eq!(line.speaker.as_deref(), Some("A"));
            assert_eq!(line.voice.as_deref(), Some("a.ogg"));
            assert_eq!(line.voice_tracks.len(), 1);
            assert_eq!(line.voice_tracks[0].channel, Some(super::VoiceChannel::Name("charA".into())));
            assert!(line.voice_tracks[0].voice_owner.is_none());
            assert_eq!(line.text, "body");
            assert_eq!(line.controls.len(), 2);
        }
    }

    #[test]
    fn fixed_operands_cannot_create_a_plate_or_borrow_a_voice() {
        let mut data = b"\x28charA\0a.ogg\0".to_vec();
        data.extend([0; 22]);
        data.push(0x67);
        let pos = data.len();
        data.extend(b"\x15A\0\0\x14\0\0\0\0char\0false\0\0");
        data.resize(pos + 25, 0);
        data.extend(b"\x15B\0\0\x14\0\0\0\0char\0real\0\0");
        let script = scene_fields("chapter.ws2", &image(&data)).unwrap();
        assert_eq!(script.lines.len(), 1);
        assert_eq!(script.lines[0].text, "real");
        assert!(script.lines[0].voice.is_none());
        assert!(scene_fields("chapter.ws2", &image(&data[..pos+22])).is_none());
        assert!(scene_fields("chapter.ws2", &image(&[&[0x77][..], &data[..]].concat())).is_none());
    }

    #[test]
    fn a_back_edge_to_the_plate_prevents_playback_from_leaking_in() {
        let mut data = b"\x28charA\0a.ogg\0".to_vec();
        data.extend([0; 22]);
        let entry = data.len() as u32;
        data.extend(b"\x15B\0\0\x14\0\0\0\0char\0real\0\0\x06");
        data.extend(entry.to_le_bytes());
        let script = scene_fields("chapter.ws2", &image(&data)).unwrap();
        assert_eq!(script.lines[0].speaker.as_deref(), Some("B"));
        assert!(script.lines[0].voice.is_none());
        data.truncate(data.len() - 4);
        data.extend((entry + 1).to_le_bytes());
        assert!(scene_fields("chapter.ws2", &image(&data)).is_none());
    }
}

impl<'a> Cursor<'a> {
    fn take(&mut self, len: usize) -> Option<&'a [u8]> {
        let end = self.pos.checked_add(len)?;
        let bytes = self.data.get(self.pos..end)?;
        self.pos = end;
        Some(bytes)
    }

    fn byte(&mut self) -> Option<u8> { Some(self.take(1)?[0]) }

    fn offset(&mut self) -> Option<usize> {
        Some(u32::from_le_bytes(self.take(4)?.try_into().ok()?) as usize)
    }

    fn z(&mut self) -> Option<&'a [u8]> {
        let (s, end) = string(self.data, self.pos)?;
        self.pos = end;
        Some(s)
    }

    fn operands(&mut self, op: u8, version: u8) -> Option<()> {
        let extra = usize::from(version == 3);
        // Skip by operand shape. No interpretation of graphical, system or
        // audio parameters is implied by the number of bytes consumed.
        let (strings, bytes) = match op {
            0 | 5 | 0x13 | 0x17 | 0x19 | 0x2e | 0x3e | 0x71 | 0xfd => (0, 0),
            8 | 0x1b | 0x64 | 0x68 | 0xfb => (0, 1),
            0x16 => (0, 1 + extra),
            0x1d | 0xfc => (0, 2),
            0x0b => (0, 3),
            0x0e => (0, 5),
            9 => (0, 7),
            0x0d => (0, 8),
            0x67 => (0, 25),
            4 | 7 | 0x1a | 0x32 | 0x37 | 0x43 | 0x5c | 0x66 | 0x6f => (1, 0),
            0x38 | 0x41 => (1, 1),
            0x3a | 0x42 | 0x57 => (1, 2),
            0x1f | 0x29 => (1, 4),
            0x11 => (1, 4 + extra),
            0x20 | 0x2a => (1, 6),
            0x45 => (1, 18),
            0x46 => (1, 19),
            0x53 | 0x6e => (2, 0),
            0x74 if version >= 2 => (2, 0),
            0x40 => (2, 1),
            0x33 | 0x34 => (2, 2),
            0x1c => (2, 2 + usize::from(version >= 2)),
            0x35 => (2, 3),
            0x51 => (2, 7),
            0x1e => (2, 13 + 4 * extra),
            0x47 => (2, 30),
            0x39 => {
                self.z()?;
                self.take(2)?;
                (0, 2 * usize::from(self.byte()?))
            }
            0x3f => (self.byte()?, 0),
            0x48 | 0x52 => {
                self.z()?;
                self.z()?;
                self.take(if op == 0x48 { 4 } else { 11 })?;
                (1, 0)
            }
            0x56 => {
                self.z()?;
                self.take(67)?;
                self.z()?;
                self.take(2)?;
                (2, 4)
            }
            0x65 => {
                self.take(12)?;
                (1, 0)
            }
            _ => return None,
        };
        for _ in 0..strings { self.z()?; }
        self.take(bytes)?;
        Some(())
    }
}

enum Command<'a> {
    Plate(&'a [u8]),
    Body(&'a [u8]),
    Audio(&'a [u8], &'a [u8]),
    Menu(Vec<ChoiceOption>),
}

fn menu(input: &mut Cursor<'_>, entries: &mut HashSet<usize>) -> Option<Vec<ChoiceOption>> {
    let mut options = Vec::new();
    for _ in 0..input.byte()? {
        input.take(2)?; // The first word is not a branch destination.
        let caption = input.z()?;
        input.take(3)?;
        let mut row = Line::default();
        let mut item = ChoiceOption {
            text: decoded(caption, Some(&mut row), true)?,
            ruby: row.ruby, readings: row.readings, controls: row.controls, ..Default::default()
        };
        match input.byte()? {
            0x02 | 0x06 => {
                let target = input.offset()?;
                entries.insert(target);
                item.target_kind = Some("byte");
                item.target = Some(target.to_string());
            }
            0x07 => {
                let name = SHIFT_JIS.decode_without_bom_handling_and_without_replacement(input.z()?)?;
                if !name.trim().is_empty() && !name.chars().any(char::is_control) {
                    item.target = Some(name.into_owned());
                    item.target_kind = Some("label");
                }
            }
            _ => return None,
        }
        options.push(item);
    }
    (!options.is_empty()).then_some(options)
}

pub(super) fn track(channel: &[u8], file: &[u8]) -> Option<VoiceTrack> {
    let key = channel.strip_prefix(b"char")?;
    if key.is_empty() || !key.iter().all(|c| c.is_ascii_alphanumeric() || *c == b'_') { return None; }
    let file = SHIFT_JIS.decode_without_bom_handling_and_without_replacement(file)?;
    if file.chars().any(char::is_control) || !file.to_ascii_lowercase().ends_with(".ogg") { return None; }
    // The channel key routes audio. It does not identify a character in
    // the script's name table, even when a file name uses the same prefix.
    let channel = VoiceChannel::Name(std::str::from_utf8(channel).ok()?.into());
    Some(VoiceTrack { voice: file.into_owned(), channel: Some(channel), voice_owner: None })
}

fn walk(name: &str, data: &[u8], version: u8) -> Option<Script> {
    let mut input = Cursor { data, pos: 0 };
    let mut commands = Vec::new();
    let mut starts = vec![false; data.len()];
    let mut entries = HashSet::new();
    let mut branches = HashSet::new();
    let extra = usize::from(version == 3);
    loop {
        let pos = input.pos;
        let op = input.byte()?;
        starts[pos] = true;
        let command = match op {
            0xff if input.pos == data.len() => break,
            0x01 => {
                input.take(7)?;
                branches.insert(input.offset()?);
                branches.insert(input.offset()?);
                continue;
            }
            0x02 | 0x06 => {
                branches.insert(input.offset()?);
                continue;
            }
            0x0f => Command::Menu(menu(&mut input, &mut entries)?),
            0x14 => {
                input.take(4)?;
                input.z()?; // message channel, not a character id
                let raw = input.z()?;
                input.take(extra)?;
                Command::Body(raw)
            }
            0x15 => {
                let plate = input.z()?;
                input.take(extra)?;
                // This form of 15 is the name operand of the immediately
                // following 14. A V3 flag byte is not a V1/V2 instruction.
                if data.get(input.pos) != Some(&0x14) { return None; }
                Command::Plate(plate)
            }
            0x28 => {
                let key = input.z()?;
                let file = input.z()?;
                input.take(18 + 4 * extra)?;
                Command::Audio(key, file)
            }
            _ => {
                input.operands(op, version)?;
                continue;
            }
        };
        commands.push((pos, input.pos, command));
    }
    // Standalone branches validate the dialect. A malformed destination
    // embedded in a menu invalidates only that option's target.
    if branches.iter().any(|&p| starts.get(p) != Some(&true)) { return None; }
    entries.extend(branches);
    let mut script = Script { name: name.into(), active: true, ..Default::default() };
    let mut plate = None;
    let mut audio = Vec::new();
    let mut next = 0;
    for (pos, end, command) in commands {
        if pos != next || entries.contains(&pos) {
            // Do not carry names or voices through another instruction or
            // across a possible branch entry, including backwards jumps.
            audio.clear();
            plate = None;
        }
        next = end;
        match command {
            Command::Menu(mut options) => {
                for item in &mut options {
                    if item.target_kind == Some("byte") {
                        let offset = item.target.as_ref()?.parse::<usize>().ok()?;
                        if starts.get(offset) != Some(&true) {
                            item.target = None;
                            item.target_kind = None;
                        }
                    }
                }
                script.choices.push(Choice {
                    id: format!("{name}#{pos:x}/menu"), after: script.lines.len() as i64 - 1,
                    options, ..Default::default()
                });
                audio.clear();
                plate = None;
            }
            Command::Audio(channel, file) => {
                if plate.take().is_some() { audio.clear(); }
                match track(channel, file) {
                    Some(voice) => audio.push(voice),
                    None => audio.clear(),
                }
            }
            Command::Plate(raw) => {
                if plate.is_some() { audio.clear(); }
                let name = [b"%LC", b"%LF", b"%LR"].iter()
                    .find_map(|prefix| raw.strip_prefix(*prefix)).unwrap_or(raw);
                plate = Some((pos, name));
            }
            Command::Body(raw) => {
                let tracks = std::mem::take(&mut audio);
                let mut row = Line::default();
                let source = match plate.take() {
                    Some((source, label)) => {
                        if label.is_empty() {
                            row.kind = Some(Kind::Narration);
                        } else {
                            row.speaker = text(label);
                            row.kind = Some(if row.speaker.is_some() { Kind::Dialogue } else { Kind::Unknown });
                            if tracks.len() == 1 { row.voice = Some(tracks[0].voice.clone()); }
                            row.voice_tracks = tracks;
                        }
                        source
                    }
                    None => { row.kind = Some(Kind::Unknown); pos }
                };
                let Some(body) = decoded(raw, Some(&mut row), true) else { continue; };
                row.text = body;
                row.id = format!("{name}#{source:x}");
                row.index = script.lines.len() as u32;
                script.lines.push(row);
            }
        }
    }
    Some(script)
}

pub(super) fn scene(name: &str, data: &[u8]) -> Option<Script> {
    let mut result: Option<Script> = None;
    for version in [3, 2, 1] {
        if let Some(script) = walk(name, data, version) {
            if let Some(prior) = &result {
                if prior.lines != script.lines || prior.choices != script.choices { return None; }
            } else {
                result = Some(script);
            }
        }
    }
    result.filter(|s| !s.lines.is_empty() || !s.choices.is_empty())
}
