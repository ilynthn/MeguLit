// SPDX-License-Identifier: GPL-3.0-or-later
//! The AVG script library differentiates actor keys, screen names, and
//! selection labels. Ordinary QLIE scripts need not use this dialect.
use crate::model::{Control, Line, TextRef};
use std::collections::HashMap;

fn include(raw: &str) -> Option<String> {
    let path = raw.strip_prefix("@@@")?;
    Some(path.strip_prefix('!').unwrap_or(path).replace('\\', "/").to_ascii_lowercase())
}

pub(super) fn session(raw: &str) -> Option<bool> {
    match include(raw)?.as_str() {
        "avg/header.s" | "avg/header_replay.s" | "avg2/header.s" | "library/avg/header.s" => Some(true),
        "avg/footer.s" | "avg2/footer.s" | "library/avg/footer.s" => Some(false),
        _ => None,
    }
}

pub(super) fn clip(raw: &str) -> Option<String> {
    let id = raw.strip_prefix('％')?.trim_end_matches('％').trim();
    if id.is_empty() || id.eq_ignore_ascii_case("none") ||
        !id.chars().all(|c| c.is_alphanumeric() || matches!(c, '_' | '-' | '.' | '/' | '\\')) {
        return None;
    }
    Some(id.into())
}

const USER: &str = "＄ユーザー＄";
const SLOT: &str = "_avg_username";

pub(super) fn name_entry(raw: &str) -> bool {
    let mut args = raw.split(',').map(str::trim);
    args.next().is_some_and(|op| op.eq_ignore_ascii_case("\\sub")) &&
        args.next().is_some_and(|target| target.eq_ignore_ascii_case("@@top")) &&
        args.next().is_some_and(|file| unquote(file).replace('\\', "/").eq_ignore_ascii_case("scenario/name/name.s")) &&
        args.next().is_none()
}

// Only plain text runs participate. Substituting the whole source before
// decoding tags would move the boundaries of ruby, size and colour spans.
pub(super) fn literal(line: &mut Line, pos: &mut usize, mut text: &str, player: bool) {
    if player {
        while let Some((before, after)) = text.split_once(USER) {
            line.text.push_str(before);
            *pos += before.encode_utf16().count();
            line.refs.push(TextRef {start: *pos, end: *pos, reference: SLOT.into()});
            text = after;
        }
    }
    line.text.push_str(text);
    *pos += text.encode_utf16().count();
}

pub(super) fn wait(raw: &str, row: &mut Line) {
    let Some((op, value)) = raw.split_once(',') else { return };
    let kind = if op.eq_ignore_ascii_case("\\clk") { "wait" }
        else if op.eq_ignore_ascii_case("\\wait") { "pause" } else { return };
    let Ok(ms) = value.trim().parse::<u32>() else { return };
    let mut event = Control::new(row.text.encode_utf16().count(), kind);
    event.value = Some(format!("{ms}ms"));
    row.controls.push(event);
}

pub(super) fn actor(line: &mut Line, player: bool) {
    let Some(raw) = line.speaker.as_deref() else { return };
    // The full-width separator is significant. The internal key is still
    // present when the screen shows only question marks.
    if let Some((key, shown)) = raw.split_once('＠') {
        if key.trim().is_empty() || shown.trim().is_empty() || shown.contains('＠') { return; }
        line.speaker_id = Some(key.into());
        line.speaker = Some(shown.into());
    }
    if player && line.speaker.as_deref() == Some(USER) {
        line.speaker = None;
        line.speaker_ref = Some(SLOT.into());
    }
    if player && line.speaker_id.as_deref() == Some(USER) {
        line.speaker_id = None;
        return;
    }
    if line.voice.is_some() {
        line.voice_owner = line.speaker_id.as_ref().or(line.speaker.as_ref())
            .filter(|s| !s.contains(['#', '[', ']', '$', '＄', '%', '％'])
                && s.chars().any(|c| !c.is_whitespace() && !matches!(c, '?' | '？')))
            .cloned();
    }
}

fn command<'a>(raw: &'a str, prefix: &str) -> Option<&'a str> {
    raw.get(..prefix.len())?.eq_ignore_ascii_case(prefix).then(|| &raw[prefix.len()..])
}

pub(super) fn select(raw: &str) -> Option<&str> { command(raw, "^select,") }

// A direct selection may put ^selectlabel on the very same line. It is
// another command, not the end of the last caption.
pub(super) fn separate(raw: &str) -> (&str, Option<&str>) {
    let mut quoted = false;
    let mut markup = false;
    for (at, ch) in raw.char_indices() {
        match ch {
            '"' => quoted = !quoted,
            '[' if !quoted => markup = true,
            ']' if !quoted => markup = false,
            '^' if !quoted && !markup => {
                if let Some(labels) = command(&raw[at..], "^selectlabel,") {
                    return (&raw[..at], Some(labels));
                }
            }
            _ => {}
        }
    }
    (raw, None)
}

fn unquote(arg: &str) -> &str {
    let arg = arg.trim();
    arg.strip_prefix('"').and_then(|s| s.strip_suffix('"')).unwrap_or(arg)
}

fn local_jump(raw: &str) -> Option<&str> {
    let mut args = raw.split(',').map(str::trim);
    let op = args.next()?;
    if !op.eq_ignore_ascii_case("\\jmp") && !op.eq_ignore_ascii_case("\\go") { return None; }
    let target = args.next()?;
    let file = unquote(args.next().unwrap_or(""));
    ((file.is_empty() || file.eq_ignore_ascii_case("self")) && args.next().is_none()).then_some(target)
}

type Labels<'a> = HashMap<String, Option<&'a str>>;
pub(super) type Targets<'a> = HashMap<usize, Vec<Option<&'a str>>>;

fn resolve<'a>(labels: &Labels<'a>, arg: &str) -> Option<&'a str> {
    let key = unquote(arg).to_ascii_lowercase();
    if !key.starts_with("@@") || key.len() <= 2 || key.starts_with("@@@") ||
        key.contains(['"', '[', ']', '#', '$', '＄', '\\']) || key == "@@replayreturn" {
        return None;
    }
    labels.get(&key).copied().flatten()
}

// The legacy AVG library puts a zero-based index in ResultBtnInt[0].
// Only a closed table of constant cases with an unconditional local jump
// in each arm identifies destinations. Never size a vector from an index.
fn legacy_cases<'a>(labels: &Labels<'a>, following: &[(usize, &str)]) -> Option<Vec<Option<&'a str>>> {
    let mut rest = following.iter();
    let slot = rest.next()?.1.strip_prefix("\\case,")?;
    if !slot.trim().eq_ignore_ascii_case("ResultBtnInt[0]") { return None; }
    let mut arms = Vec::new();
    loop {
        let raw = rest.next()?.1;
        if raw == "\\end" { break; }
        let value = raw.strip_prefix("\\ans,")?.trim();
        let index = value.parse::<usize>().ok()?;
        if value != index.to_string() { return None; }
        let dest = resolve(labels, local_jump(rest.next()?.1)?)?;
        arms.push((index, dest));
    }
    let mut result = vec![None; arms.len()];
    for (i, dest) in arms {
        if result.get_mut(i)?.replace(dest).is_some() { return None; }
    }
    Some(result)
}

pub(super) fn routes(source: &str) -> Targets<'_> {
    let mut targets = HashMap::new();
    if !source.lines().any(|s|select(s.trim_start()).is_some()) { return targets; }
    let ops: Vec<_> = source.lines().enumerate().map(|(n,s)|(n,s.trim()))
        .filter(|(_,s)|!s.is_empty() && !s.starts_with("//")).collect();
    let mut labels = Labels::new();
    let mut has_instruction = false;
    for &(_,raw) in ops.iter().rev() {
        if raw.starts_with("@@@") { continue; }
        if raw.starts_with("@@") {
            // Resolve against a unique local declaration with code after it.
            labels.entry(raw.to_ascii_lowercase()).and_modify(|x| *x = None)
                .or_insert(has_instruction.then_some(raw));
        } else if !raw.starts_with(';') { has_instruction = true; }
    }
    // The loader can replace these two entries with the start of the file.
    if labels.contains_key("@@main") {
        labels.remove("@@top");
        labels.remove("@@!top");
    }
    let (mut direct, mut legacy) = (false, false);
    for (i,&(line,raw)) in ops.iter().enumerate() {
        if let Some(path) = include(raw) {
            if path.ends_with("/header.s") || path.ends_with("/footer.s") || path.ends_with("/header_replay.s") {
                legacy = path == "library/avg/header.s";
                direct = false;
            } else if path == "avg/preselect.s" && !legacy {
                direct = true;
            }
            continue;
        }
        let Some(args) = select(raw) else {continue};
        let following = &ops[i+1..];
        let inline = separate(args).1;
        if legacy && inline.is_none() {
            if let Some(table) = legacy_cases(&labels, following) {targets.insert(line, table);}
            continue;
        }
        if !direct {continue;}
        let mut rest = following.iter();
        let Some(values) = inline.or_else(||command(rest.next()?.1, "^selectlabel,")) else {continue};
        // ^selectlabel assigns a variable. Require immediate consumption
        // and do not assume another file's labels.
        if !rest.next().and_then(|(_,s)|local_jump(s))
            .is_some_and(|name|name.eq_ignore_ascii_case("AVG_SelectCurLabel")) {continue;}
        targets.insert(line, values.split(',').map(|s|resolve(&labels,s)).collect());
    }
    targets
}
