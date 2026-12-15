// SPDX-License-Identifier: GPL-3.0-or-later
//! BurikoCompiledScriptVer1.00. Offsets are relative to the end of the symbol header.
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};
use encoding_rs::SHIFT_JIS;

mod markup;
mod services;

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
    while let Some((at,_)) = rest.match_indices("<R").find(|(at,_)| rest[at+2..].starts_with(char::is_whitespace)) {
        let (before,tag) = rest.split_at(at);
        let tag = tag[2..].trim_start();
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
// The routine loads its string parameter and plays it: `2 <offset> 8 2 0 0 0x1a8`. The trial of 穢翼のユースティア takes
// one parameter (frame 8, the string at 4); the retail release's routine opens with `0x10 0 <frame> 0x20 0x11`, checks the
// voice switches first and loads its last parameter (frame 0x20, the string at 0x1c) some sixty words in.
fn voice_wrapper(code: &[u8], target: usize) -> bool {
    let at = |i: usize| word(code,target+i*4);
    let frame = (at(0)==Some(0x10) && at(1)==Some(0) && at(3)==Some(0x20) && at(4)==Some(0x11)).then(|| at(2)).flatten();
    for i in 6..96 {
        match at(i) {
            None => return false,
            // the routine's return: nothing of it lies beyond
            Some(0x1b) if at(i-1)==Some(0x11) => return false,
            Some(0x1a8) => {
                let string = at(i-5);
                let own = string==Some(4) || frame.is_some_and(|f| f>=8 && string==Some(f-4));
                if own && at(i-6)==Some(2) && at(i-4)==Some(8) && at(i-3)==Some(2) && at(i-2)==Some(0) && at(i-1)==Some(0) {
                    return true;
                }
            }
            _ => {}
        }
    }
    false
}

// Buriko stores select's return value in a local, sometimes via a work
// variable. The retail scripts then compare that same local with each
// zero-based ordinal. jcc 0 goes to the *next comparison* on a mismatch.
// The matching branch falls through immediately after the jcc operand.
fn menu_targets(code: &[u8], start: usize, count: usize) -> Option<Vec<usize>> {
    let has = |pc, words: &[usize]| words.iter().enumerate()
        .all(|(i, &v)| word(code, pc + 4*i) == Some(v));
    let skip_debug = |mut pc| {
        while word(code, pc) == Some(0x7f) { pc += 12; }
        pc
    };
    let mut pc = skip_debug(start);
    if word(code, pc) == Some(0) {
        let work = word(code, pc + 4)?;
        if word(code, pc + 8) != Some(0xe0) { return None; }
        pc = skip_debug(pc + 12);
        // The only proven detour is a jump to the next statement.
        if !has(pc, &[1, pc + 12, 0x18]) { return None; }
        pc = skip_debug(pc + 12);
        if !has(pc, &[0, work, 0xe1]) { return None; }
        pc = skip_debug(pc + 12);
    }
    let slot = word(code, pc + 4)?;
    if !has(pc, &[2, slot, 0x0a, 2]) { return None; }
    pc = skip_debug(pc + 16);
    let mut targets = vec![0; count];
    for _ in 0..count {
        let ordinal = word(code, pc + 4)?;
        if ordinal >= count || targets[ordinal] != 0
            || !has(pc, &[0, ordinal, 2, slot, 8, 2, 0x30, 1])
            || !has(pc + 36, &[0x19, 0]) { return None; }
        let miss = word(code, pc + 32)?;
        let dest = pc + 44;
        if miss <= dest || miss % 4 != 0 || word(code, miss).is_none() { return None; }
        // A byte-aligned word can still be a line number or an operand.
        // Reject incomplete instructions and unknown token widths.
        let mut at = dest;
        while at < miss {
            at += match word(code, at)? {
                0..=3 | 8..=10 | 0x19 | 0x3f => 8,
                0x7f => 12,
                0x10 | 0x11 | 0x18 | 0x1a..=0x2b | 0x30..=0x35 | 0x38..=0x3a
                | 0xe0..=0xea | 0xf0..=0xfd | 0x100..=0xfff => 4,
                _ => return None,
            };
        }
        if at != miss { return None; }
        targets[ordinal] = dest;
        pc = skip_debug(miss);
    }
    Some(targets)
}

// Select 0x168 takes an array of {button ID, x, y, caption}, not the
// flat string array of 0x160. Work backwards from the consumer: no previous
// menu or store across a branch may complete a partially populated table.
fn record_options(code: &[u8], pool: usize, at: usize, body_end: Option<usize>) -> Option<Vec<ChoiceOption>> {
    let ops = code.get(..pool)?;
    let has = |pc, words: &[usize]| words.iter().enumerate()
        .all(|(i, &v)| word(ops, pc + 4*i) == Some(v));
    let statement = |pc: usize| {
        pc.checked_sub(12).filter(|&p| word(ops, p) == Some(0x7f)
            && word(ops, p+4).is_some_and(|s| s >= pool)).unwrap_or(pc)
    };
    let preceding = |pc: usize, words: &[usize]| {
        pc.checked_sub(4 * words.len()).filter(|&p| has(p, words)).map(statement)
    };
    let mut pc = at.checked_sub(16)?;
    let base = word(ops, pc+4)?;
    let count = word(ops, pc+12)?;
    if !has(pc, &[2, base, 0, count]) || count < 2 || count > pc / (4 * 60) { return None; }
    // Store the result in a local, assign it to a previously pushed
    // destination, or compare it with zero and branch immediately.
    match word(ops, at+4)? {
        2 if has(at+12, &[10,2]) => {}
        9 if word(ops, at+8) == Some(2) => {
            pc = pc.checked_sub(8)?;
            if word(ops, pc) != Some(2) { return None; }
        }
        0 if has(at+4, &[0,0,0x30,1]) && has(at+24, &[0x19,0]) => {
            let miss = word(ops, at+20)?;
            if miss <= at+32 || miss % 4 != 0 || word(ops, miss).is_none() { return None; }
        }
        _ => return None,
    }
    // The menu setup (0x164) can be on either side of the table.
    // No unrelated calls or jumps may intervene before the select.
    pc = statement(pc);
    let mut setup_before = false;
    if let Some(start) = preceding(pc, &[0x164]) {
        pc = preceding(start, &[0,1,0x16c]).unwrap_or(start);
    } else {
        pc = preceding(pc, &[0,1,0x16c]).or_else(|| preceding(pc, &[0x151]))?;
        if let Some(start) = preceding(pc, &[0x164]) { pc = start; }
        else { setup_before = true; }
    }
    let mut ids = std::collections::HashSet::new();
    let mut options = Vec::new();
    for ordinal in (0..count).rev() {
        for (offset, op) in [(12,3), (8,0), (4,0), (0,3)] {
            let store = pc.checked_sub(60)?;
            if !has(store, &[2,base,0,ordinal,0,16,0x22,0x20,0,offset,0x20,op])
                || !has(store+52, &[9,2]) { return None; }
            if op == 3 {
                let address = word(ops, store+48)?;
                if address < pool { return None; }
                let text = literal(code, address).filter(|s| !s.trim().is_empty())?;
                if offset == 12 {
                    options.push(ChoiceOption { text, ..Default::default() });
                } else if !ids.insert(text) { return None; }
            }
            pc = statement(store);
        }
    }
    if setup_before { pc = preceding(pc, &[0x164])?; }
    // Without an uninterrupted path from the message, offer only the
    // options actually seen by the reader.
    if body_end != Some(pc) {
        for option in &mut options { option.conditional = true; }
    }
    options.reverse();
    Some(options)
}

pub fn scene(name: &str, data: &[u8]) -> Option<Script> {
    read(name, data, None)
}

/// Offline frames add a BGIF header with bits verified once against sysprg.arc.
/// Bare scenario frames still expose inline markup, without service assumptions.
pub fn scene_fields(name: &str, data: &[u8]) -> Option<Script> {
    let (flags, bytes) = match data.strip_prefix(b"BGIF") {
        Some(bytes) => {
            let (&flags, bytes) = bytes.split_first()?;
            if flags & !31 != 0 { return None; }
            (flags, bytes)
        }
        None => (0, data),
    };
    read(name, bytes, Some(flags))
}

fn read(name: &str, data: &[u8], flags: Option<u8>) -> Option<Script> {
    if !data.starts_with(b"BurikoCompiledScriptVer1.00") {return None;}
    let code = data.get(28+word(data,28)?..)?;
    let mut script = Script { name:name.into(), active:true, ..Default::default() };
    let mut at = 0;
    let mut pool = code.len();
    let mut options = Vec::new();
    let mut menu_base = None;
    let mut dispatches = Vec::new();
    let mut body_end = None;
    let mut voice = None;
    let mut japanese = false;
    let mut sites = Vec::new();
    while at+4 <= pool {
        let op = word(code,at)?;
        let next = |n:usize| word(code,at+n*4);
        match op {
            // jcc carries its own condition word. Treating 0 as the next
            // push would swallow the first instruction of a menu branch.
            0 | 1 | 2 | 8 | 9 | 10 | 0x19 => {at+=8;continue;}
            0x7f => { // Source filename and source line, never drawn.
                if let Some(addr) = next(1).filter(|&v| v>at) {pool=pool.min(addr);}
                at+=12; continue;
            }
            3 => {
                let address = next(1)?;
                if address>at {pool=pool.min(address);}
                if flags.unwrap_or(0) & services::SOUND == 0 && next(2)==Some(1)
                    && next(4)==Some(0x1a) && voice_wrapper(code,next(3)?) {
                    voice=literal(code,address);
                }
                if next(2)==Some(0x140) {
                    let raw=literal(code,address)?;
                    let mut line=if flags.is_some() {markup::displayed(&raw)} else {displayed(&raw)};
                    let slot=at.checked_sub(8)?;
                    line.speaker=match word(code,slot)? {
                        3 => literal(code,word(code,slot+4)?).filter(|s| !s.is_empty()),
                        0 if word(code,slot+4)==Some(0) => None,
                        _ => return None,
                    };
                    if !line.text.is_empty() {
                        japanese |= line.text.chars().any(|c| matches!(c,'ぁ'..='ヿ'|'一'..='鿿'|'㐀'..='䶿'));
                        line.index=script.lines.len() as u32;
                        line.id=format!("{name}@{:x}",at+8);
                        line.kind=Some(if line.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
                        line.voice=voice.take();
                        if flags.unwrap_or(0) != 0 { sites.push(at + 8); }
                        body_end = Some(at + 12);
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
            0x143 if flags.is_some() => voice = None,
            0x160 | 0x168 => {
                let menu = if op == 0x168 {
                    record_options(code, pool, at, body_end)
                } else if at>=16 && word(code,at-16)==Some(2) && word(code,at-12)==menu_base
                    && word(code,at-8)==Some(0) && word(code,at-4)==Some(options.len()) && !options.is_empty() {
                    Some(std::mem::take(&mut options))
                } else { None };
                if let Some(items) = menu {
                    dispatches.push(at + 4);
                    script.choices.push(Choice{id:format!("{name}@{at:x}/choices"),after:script.lines.len() as i64-1,
                        options:items,..Default::default()});
                }
                options.clear();menu_base=None;
            }
            _ => {}
        }
        // Only string references and documented consumers above carry semantic meaning.
        at+=4;
    }
    // At this point the earliest string operand bounds the whole code area.
    if let Some(flags @ 1..) = flags {
        services::annotate(code, pool, flags, &sites, &dispatches, &mut script);
    }
    for (menu, start) in script.choices.iter_mut().zip(dispatches) {
        if let Some(destinations) = menu_targets(&code[..pool], start, menu.options.len()) {
            for (item, offset) in menu.options.iter_mut().zip(destinations) {
                item.target = Some(format!("{name}@{offset:x}"));
                item.target_kind = Some("byte");
            }
        }
    }
    japanese.then_some(script)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kanji_dialogue_and_tab_ruby_remain_readable() {
        let magic=b"BurikoCompiledScriptVer1.00";
        let mut input=vec![0;32];
        input[..magic.len()].copy_from_slice(magic);
        input[28..32].copy_from_slice(&4u32.to_le_bytes());
        for word in [0u32,0,3,20,0x140] {input.extend(word.to_le_bytes());}
        input.extend(SHIFT_JIS.encode("東京駅").0.as_ref());
        input.push(0);
        assert_eq!(scene("fixture",&input).unwrap().lines[0].text,"東京駅");
        let line=displayed("<R\tとうきょう>東京</R>駅");
        assert_eq!(line.text,"東京駅");
        assert_eq!(line.ruby,[["東京","とうきょう"]]);
    }

    fn words(list: &[u32]) -> Vec<u8> { list.iter().flat_map(|w| w.to_le_bytes()).collect() }

    // The voice routine of the retail 穢翼のユースティア (word for word, its debug-line markers left out): the voice
    // switches are checked before the last parameter (frame 0x20, the string at 0x1c) goes to service 0x1a8.
    const RETAIL_VOICE: [u32; 47] = [0x10,0,0x20,0x20,0x11, 2,0x1c,0xa,2,1,0xfff0,0x1e, 2,8,2,0x18,9,2, 0,2,0,3,2,0x1c,8,2,2,8,8,2,0x99,
        2,4,2,8,8,2,0xa8,9,2, 0,0x80,2,0x1c,8,2,0];
    // The same call in the trial: one parameter (frame 8, the string at 4).
    const TRIAL_VOICE: [u32; 20] = [0x10,0,8,0x20,0x11, 2,4,0xa,2,1,0xfff0,0x1e, 0,0x80,2,4,8,2,0,0];

    #[test]
    fn the_voice_routine_is_known_in_the_trial_and_in_the_retail_release() {
        let tail=[0u32,0x1a8, 1,0xfff0,0x18, 0x1f,0x10,0,0x20,0x21,0x11,0x1b];
        let retail=words(&[&RETAIL_VOICE[..],&tail[..]].concat());
        assert!(voice_wrapper(&retail,0),"retail: the last parameter of a 0x20 frame");
        let trial=words(&[&TRIAL_VOICE[..],&[0x1a8,0x1f,0x1f][..]].concat());
        assert!(voice_wrapper(&trial,0),"trial: the only parameter");
        // another routine: it plays a string that is not its own parameter (0x14 of a 0x20 frame)
        let mut other=RETAIL_VOICE.to_vec(); other[43]=0x14;
        assert!(!voice_wrapper(&words(&[&other[..],&tail[..]].concat()),0));
        // the service call lies beyond this routine's return: it belongs to the next one
        let returned=words(&[&[0x10,0,0x20,0x20,0x11,0x1f,0x10,0,0x20,0x21,0x11,0x1b][..],&RETAIL_VOICE[..],&tail[..]].concat());
        assert!(!voice_wrapper(&returned,0));
    }

    #[test]
    fn a_retail_line_keeps_the_voice_played_before_it() {
        // code: [voice routine] then: push voice name, call the routine, push speaker, push text, service 0x140
        let magic=b"BurikoCompiledScriptVer1.00";
        let mut input=vec![0;32];
        input[..magic.len()].copy_from_slice(magic);
        input[28..32].copy_from_slice(&4u32.to_le_bytes());
        let routine=[&RETAIL_VOICE[..],&[0u32,0x1a8, 0x1f,0x10,0,0x20,0x21,0x11,0x1b][..]].concat();
        let site=routine.len()*4;
        let pool=site+11*4;
        let voice=b"aiy010000710\0"; let name=SHIFT_JIS.encode("少女").0.into_owned(); let text=SHIFT_JIS.encode("「んん～、よく寝ました」").0.into_owned();
        let (v,n,t)=(pool,pool+voice.len(),pool+voice.len()+name.len()+1);
        let mut code=words(&routine);
        code.extend(words(&[3,v as u32,1,0,0x1a, 3,n as u32,3,t as u32,0x140, 0x1f]));
        code.extend(voice); code.extend(&name); code.push(0); code.extend(&text); code.push(0);
        input.extend(code);
        let script=scene("aiy00060",&input).unwrap();
        assert_eq!(script.lines.len(),1);
        assert_eq!(script.lines[0].speaker.as_deref(),Some("少女"));
        assert_eq!(script.lines[0].voice.as_deref(),Some("aiy010000710"));
    }
}
