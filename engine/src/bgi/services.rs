// SPDX-License-Identifier: GPL-3.0-or-later
//! Enrich offline 0x140 sites only for signatures proven in the installation's
//! service registry. Keep values local to a straight-line sequence of calls.
use super::{literal, markup, word};
use crate::model::{Kind, Line, Script, VoiceChannel, VoiceTrack};
use std::collections::{HashMap, HashSet};

pub(super) const SOUND: u8 = 1;
const FONT: u8 = 2;
const INK: u8 = 4;
const HISTORY: u8 = 8;
const DIRECT_VOICE: u8 = 16;

struct Routine<'a> {
    code: &'a [u8],
    at: usize,
    frame: usize,
    exit: usize,
}

impl<'a> Routine<'a> {
    fn read(&mut self) -> Option<usize> {
        let value = word(self.code, self.at)?;
        self.at += 4;
        Some(value)
    }

    fn expect(&mut self, words: &[usize]) -> Option<()> {
        for &n in words {
            if self.read()? != n { return None; }
        }
        Some(())
    }

    fn source(&mut self) {
        if word(self.code, self.at) == Some(0x7f) { self.at += 12; }
    }

    // One argument in the last four bytes of this routine's own frame.
    fn enter(code: &'a [u8], target: usize) -> Option<Self> {
        let mut r = Self { code, at: target, frame: 0, exit: 0 };
        r.expect(&[0x10, 0])?;
        r.frame = r.read()?;
        r.expect(&[0x20, 0x11, 2, r.frame.checked_sub(4)?, 10, 2, 1])?;
        r.exit = r.read()?;
        r.expect(&[0x1e])?;
        r.source();
        Some(r)
    }

    fn finish(&mut self) -> Option<()> {
        self.expect(&[1, self.exit, 0x18])?;
        self.source();
        if self.at != self.exit { return None; }
        self.expect(&[0x1f, 0x10, 0, self.frame, 0x21, 0x11, 0x1b])
    }

    fn channel(mut self) -> Option<u32> {
        match self.frame {
            8 => {}
            32 => {
                // The longer wrapper copies a prefix of the name into a
                // separate local; the play call still loads the original.
                self.expect(&[2, 8, 2, 24, 9, 2])?;
                self.source();
                self.expect(&[0, 2, 0, 3, 2, 28, 8, 2, 2, 8, 8, 2, 0x99])?;
                self.source();
                self.expect(&[2, 4, 2, 8, 8, 2, 0xa8, 9, 2])?;
                self.source();
            }
            _ => return None,
        }
        self.expect(&[0])?;
        let volume = self.read()?;
        self.expect(&[2, self.frame - 4, 8, 2, 0])?;
        let channel = self.read()?;
        self.expect(&[0x1a8])?;
        self.source();
        self.finish()?;
        (volume <= 128 && channel < 8).then_some(channel as u32)
    }

    // Match a chain of independent "if local == literal" blocks. Both
    // paths of each test must rejoin at the next test or the epilogue.
    fn font(mut self, selector: usize) -> Option<(u32, bool)> {
        if self.frame != 8 { return None; }
        let mut result = None;
        for _ in 0..64 {
            if word(self.code, self.at)? == 1 {
                self.finish()?;
                return result;
            }
            self.expect(&[2, 4, 8, 2, 0])?;
            let key = self.read()?;
            self.expect(&[0x30, 1])?;
            let miss = self.read()?;
            self.expect(&[0x19, 0])?;
            self.source();
            self.expect(&[0])?;
            let weight = self.read()?;
            self.expect(&[0])?;
            let size = self.read()?;
            self.expect(&[0])?;
            let index = self.read()?;
            self.expect(&[0x14c])?;
            self.source();
            self.expect(&[1, miss, 0x18])?;
            if self.at != miss || !valid_font(index, size, weight) { return None; }
            if selector == key && result.replace((size as u32, weight != 0)).is_some() { return None; }
            self.source();
        }
        None
    }
}

fn valid_font(index: usize, size: usize, weight: usize) -> bool {
    index < 2 && (8..=200).contains(&size) && weight < 2
}

#[derive(Default)]
struct Context {
    ink: Option<String>,
    font: Option<(u32, bool)>,
    tracks: Vec<VoiceTrack>,
}

impl Context {
    fn play(&mut self, code: &[u8], file: usize, channel: u32) {
        let Some(voice) = literal(code, file).filter(|v| !v.is_empty()) else {
            self.tracks.clear();
            return;
        };
        let channel = Some(VoiceChannel::Number(channel));
        self.tracks.retain(|track| track.channel != channel);
        self.tracks.push(VoiceTrack { voice, channel, voice_owner: None });
    }

    fn sound(&mut self, line: &mut Line, flags: u8) {
        if flags & SOUND != 0 || !self.tracks.is_empty() {
            line.voice = match self.tracks.as_slice() {
                [only] => Some(only.voice.clone()),
                _ => None,
            };
            line.voice_tracks = std::mem::take(&mut self.tracks);
        }
    }
}

fn history_line(code: &[u8], pool: usize, address: usize, speaker: (usize, usize)) -> Option<Line> {
    if address < pool { return None; }
    let text = literal(code, address)?;
    if text.is_empty() { return None; }
    let speaker = match speaker {
        (0, 0) => None,
        (3, name) if name >= pool => Some(literal(code, name)?).filter(|s| !s.is_empty()),
        _ => return None,
    };
    // This is a log request. Runtime state (including service 0x144) may
    // suppress the write, so do not assert an observed backlog value.
    Some(Line { text, speaker, role: Some("history".into()), kind: Some(Kind::System), ..Default::default() })
}

// Only the fixed-width scenario instruction family is handled here. Never
// treat operands (especially line numbers and jump conditions) as calls.
fn instructions(code: &[u8]) -> impl Iterator<Item = (usize, usize, usize)> + '_ {
    let mut pc = 0;
    std::iter::from_fn(move || {
        let at = pc;
        let op = word(code, at)?;
        pc += match op {
            0..=3 | 8..=10 | 0x19 | 0x3f => 8,
            0x7f => 12,
            0x7b | 0xfe => return None, // different source-position encoding
            _ => 4,
        };
        if pc > code.len() { return None; }
        Some((at, op, if pc - at > 4 { word(code, at + 4)? } else { 0 }))
    })
}

pub(super) fn annotate(code: &[u8], pool: usize, flags: u8, sites: &[usize], dispatches: &[usize], script: &mut Script) {
    let mut history = Vec::new();
    let mut targets = HashSet::new();
    let mut entries = HashSet::new();
    for (at, op, arg) in instructions(&code[..pool]) {
        if op == 1 { targets.insert(arg); }
        if op == 0x10 { entries.insert(at); }
    }
    let mut channels = HashMap::new();
    let mut pushes = Vec::new();
    let mut pending = Context::default();
    let mut next = 0;
    for (at, op, arg) in instructions(&code[..pool]) {
        while sites.get(next).is_some_and(|&site| site < at) { next += 1; }
        if targets.contains(&at) {
            pending = Context::default();
            pushes.clear();
        }
        match op {
            0x7f => continue,
            0 | 1 | 3 if pushes.len() < 5 => {
                pushes.push((op, arg));
                continue;
            }
            0x3f if arg <= pushes.len() => {
                let start = pushes.len() - arg;
                pushes[start..].reverse();
                continue;
            }
            _ => {}
        }
        match (op, pushes.as_slice()) {
            (0x14e, &[(0, b), (0, g), (0, r)]) if flags & INK != 0 && r.max(g).max(b) < 256 =>
                pending.ink = Some(format!("#{r:02x}{g:02x}{b:02x}")),
            (0x14c, &[(0, weight), (0, size), (0, font)]) if flags & FONT != 0 && valid_font(font, size, weight) =>
                pending.font = Some((size as u32, weight != 0)),
            (0x1a, &[(0, selector), (1, addr)]) if flags & FONT != 0 && entries.contains(&addr) => {
                match Routine::enter(&code[..pool], addr).and_then(|r| r.font(selector)) {
                    Some(font) => pending.font = Some(font),
                    None => pending = Context::default(),
                }
            }
            (0x1a5, &[(3, file)]) if flags & DIRECT_VOICE != 0 && file >= pool =>
                pending.play(code, file, 0),
            (0x1a8, &[(0, volume), (3, file), (0, channel)]) if flags & SOUND != 0 && file >= pool && volume <= 128 && channel < 8 =>
                pending.play(code, file, channel as u32),
            (0x1a, &[(3, file), (1, addr)]) if flags & SOUND != 0 && file >= pool && entries.contains(&addr) => {
                let channel = channels.entry(addr)
                    .or_insert_with(|| Routine::enter(&code[..pool], addr).and_then(Routine::channel));
                match *channel {
                    Some(n) => pending.play(code, file, n),
                    None => pending = Context::default(),
                }
            }
            (0x140, &[(0, _), (0, _), (0, _), speaker, (3, address)]) if sites.get(next) == Some(&at) => {
                let line = &mut script.lines[next];
                if speaker == (0, 0) { line.color = pending.ink.take(); }
                if let Some((size, bold)) = pending.font {
                    line.size = Some(size);
                    if let Some(raw) = literal(code, address) { markup::apply_bold(line, &raw, bold); }
                }
                pending.sound(line, flags);
                pending = Context::default();
            }
            (0x143, &[(3, text), speaker]) if flags & HISTORY != 0 => {
                if let Some(mut row) = history_line(code, pool, text, speaker) {
                    row.id = format!("{}@{at:x}", script.name);
                    pending.sound(&mut row, flags);
                    history.push((at, row));
                }
                pending = Context::default();
            }
            _ => pending = Context::default(),
        }
        if sites.get(next) == Some(&at) { next += 1; }
        pushes.clear();
    }
    if history.is_empty() { return; }
    // Keep byte-address identities. Only preceding log events shift the
    // line ordinal associated with a choice.
    for (menu, &end) in script.choices.iter_mut().zip(dispatches) {
        menu.after += history.partition_point(|(pc, _)| *pc < end) as i64;
    }
    let mut logs = history.into_iter().peekable();
    let body = std::mem::take(&mut script.lines);
    script.lines.reserve(body.len() + logs.len());
    for (&pc, line) in sites.iter().zip(body) {
        while let Some((_, log)) = logs.next_if(|(at, _)| *at < pc) { script.lines.push(log); }
        script.lines.push(line);
    }
    script.lines.extend(logs.map(|(_, row)| row));
    for (index, line) in script.lines.iter_mut().enumerate() { line.index = index as u32; }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_line(mut words: Vec<u32>, join: bool) -> Line {
        let start = words.len()*4;
        words.extend([0,1,0,1,0,0,0,0,3,0,0x140]);
        let site = words.len()*4 - 4;
        if join { words.extend([1,start as u32,0x18]); }
        let pool = words.len()*4;
        let mut code: Vec<_> = words.into_iter().flat_map(|n| {
            (if n == u32::MAX {pool as u32} else {n}).to_le_bytes()
        }).collect();
        code.extend(b"v01\0");
        let mut script = Script { lines: vec![Line::default()], ..Default::default() };
        annotate(&code, pool, SOUND|FONT|INK, &[site], &[], &mut script);
        script.lines.pop().unwrap()
    }

    #[test]
    fn font_choice_requires_verified_test_rejoin_and_matching_argument() {
        let mut body=vec![0x10,0,8,0x20,0x11,2,4,10,2,1,0,0x1e];
        for (id,size) in [(4,33),(9,51)] {
            let first = body.len();
            body.extend([2,4,8,2,0,id,0x30,1,0,0x19,0,0,1,0,size,0,1,0x14c,1,0,0x18]);
            let next = body.len() as u32*4;
            body[first+8]=next;
            body[first+19]=next;
        }
        let exit=body.len() as u32*4+12;
        body[10]=exit;
        body.extend([1,exit,0x18,0x1f,0x10,0,8,0x21,0x11,0x1b]);
        let test=|body:&[u32],id|test_line([body,&[0,id,1,0,0x1a,0x7f,0,77]].concat(),false).size;
        assert_eq!(test(&body,4),Some(33));
        assert_eq!(test(&body,9),Some(51));
        assert_eq!(test(&body,6),None);
        for (at,value) in [(13,8),(20,0),(22,1),(26,201),(31,0)] {
            let mut malformed=body.clone();
            malformed[at]=value;
            assert_eq!(test(&malformed,4),None);
        }
    }

    #[test]
    fn only_own_file_slot_and_proven_single_entry_supply_a_voice_channel() {
        for frame in [8,32] {
            let slot=frame-4;
            let mut routine=vec![0x10,0,frame,0x20,0x11,2,slot,10,2,1,0,0x1e];
            if frame==32 {
                routine.extend([2,8,2,24,9,2,0,2,0,3,2,28,8,2,2,8,8,2,0x99,2,4,2,8,8,2,0xa8,9,2]);
            }
            let load=routine.len()+3;
            routine.extend([0,128,2,slot,8,2,0,5,0x1a8]);
            let exit=routine.len() as u32*4+12;
            routine[10]=exit;
            routine.extend([1,exit,0x18,0x1f,0x10,0,frame,0x21,0x11,0x1b,3,u32::MAX,1,0,0x1a]);
            let line=test_line(routine.clone(),false);
            assert_eq!(line.voice.as_deref(),Some("v01"));
            assert_eq!(line.voice_tracks[0].channel,Some(VoiceChannel::Number(5)));
            assert!(test_line(routine.clone(),true).voice_tracks.is_empty());
            routine[load]=slot+4;
            assert!(test_line(routine,false).voice_tracks.is_empty());
        }
        let mut stop=vec![0,8,0,15,0,255,0x14e];
        assert_eq!(test_line(stop.clone(),false).color.as_deref(),Some("#ff0f08"));
        assert!(test_line(stop.clone(),true).color.is_none());
        stop.push(0x143);
        assert!(test_line(stop,false).color.is_none());
    }
}
