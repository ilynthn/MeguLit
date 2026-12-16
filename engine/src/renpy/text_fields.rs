// SPDX-License-Identifier: GPL-3.0-or-later
//! Additional dialogue syntax for the offline reader. Positions are in
//! displayed UTF-16 units, not source characters or bytes.
use crate::model::{Control, Line, RubySpan, TextRef};
use super::source;

fn duration(value:&str) -> Option<String> {
    let (whole,fraction) = value.split_once('.').unwrap_or((value,""));
    if value.is_empty() || value=="." ||
        !whole.bytes().chain(fraction.bytes()).all(|b|b.is_ascii_digit()) {return None;}
    // Avoid rounding fractional seconds (including sub-millisecond values).
    let fraction = fraction.trim_end_matches('0');
    if fraction.len()>3 {return Some(format!("{value}s"));}
    let secs = if whole.is_empty() {0} else {whole.parse::<u64>().ok()?};
    let extra = format!("{fraction:0<3}").parse::<u64>().ok()?;
    Some(format!("{}ms",secs.checked_mul(1000)?.checked_add(extra)?))
}

pub(super) fn control(row:&mut Line, at:&mut usize, tag:&str, fields:bool) -> bool {
    if tag=="fast" {
        // Fast-forward through all previous pause and no-wait tags.
        row.controls.retain(|c|!matches!(c.kind.as_str(),"wait"|"noWait"));
        row.controls.push(Control::new(*at,"fast"));
        return true;
    }
    let (command,timeout)=match tag.split_once('=') {
        Some((key,value)) => (key,Some(value)),
        None => (tag,None),
    };
    if !matches!(command,"w"|"p"|"nw") {return false;}
    // The live model exposes a page control, the detailed model a timed
    // pause. In both projections the next paragraph starts on a new line.
    let kind=match command {"nw"=>"noWait", "p" if !fields=>"page", _=>"wait"};
    let mut event=Control::new(*at,kind);
    if let Some(value)=timeout {
        let Some(time)=duration(value) else {return false};
        event.value=Some(time);
    }
    row.controls.push(event);
    if command=="p" {
        // DialogueTextTags waits here. The layout then starts a paragraph.
        row.text.push('\n');
        *at+=1;
    }
    true
}

pub(super) fn reference<'a>(row:&mut Line, at:usize, raw:&'a str) -> Option<&'a str> {
    let (key,after)=raw.strip_prefix('[')?.split_once(']')?;
    // No filters, format specifiers, item lookups or Python expressions.
    if !source::ident(key) {return None;}
    row.refs.push(TextRef {start:at,end:at,reference:key.into()});
    Some(after)
}

// Styling inside an rt or art tag affects the small text only. Do not
// apply it to the body, or mistake an inline expression for a reading.
fn reading_text(mut raw:&str)->Option<String> {
    let mut text=String::new();
    let mut stack=Vec::new();
    while let Some(i)=raw.find('{') {
        text.push_str(&raw[..i]);
        let (tag,tail)=raw[i+1..].split_once('}')?;
        if let Some(close)=tag.strip_prefix('/') {
            if stack.pop()!=Some(close) {return None;}
        } else {
            let key=tag.split_once('=').map_or(tag,|(k,_)|k);
            if !matches!(key,"color"|"i"|"b"|"u"|"s"|"size"|"font") {return None;}
            stack.push(key);
        }
        raw=tail;
    }
    text.push_str(raw);
    (stack.is_empty() && !text.contains(['[','\n'])).then_some(text)
}

pub(super) fn ruby(row:&mut Line, start:usize, base:&str, reading:&str) {
    let Some(reading)=reading_text(reading) else {return;};
    if base.is_empty() || reading.is_empty() {return;}
    row.ruby.push([base.into(),reading.clone()]);
    row.readings.push(RubySpan {start,end:start+base.encode_utf16().count(),reading});
}

pub(super) fn brackets<'a>(row:&mut Line, at:&mut usize, raw:&'a str) -> Option<&'a str> {
    let body=raw.strip_prefix('【')?;
    if let Some(tail)=body.strip_prefix('【') {
        row.text.push('【');
        *at+=1;
        return Some(tail);
    }
    let end=body.find(['】','【','{','[','\n'])?;
    let (inside,tail)=body.split_at(end);
    let tail=tail.strip_prefix('】')?;
    let (base,reading)=inside.split_once(['｜','|'])?;
    if base.is_empty() || reading.is_empty() || reading.contains(['｜','|']) {return None;}
    ruby(row,*at,base,reading);
    row.text.push_str(base);
    *at+=base.encode_utf16().count();
    Some(tail)
}
