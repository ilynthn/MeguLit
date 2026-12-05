// SPDX-License-Identifier: GPL-3.0-or-later
use super::{menu_visibility, Document, Event, Say};

fn quoted(s: &str) -> Option<(String, &str)> {
    let mut chars = s.trim_start().chars();
    let quote = chars.next()?;
    if !matches!(quote, '\'' | '"') { return None; }
    let mut value = String::new();
    while let Some(c) = chars.next() {
        if c == quote { return Some((value, chars.as_str().trim_start())); }
        if c == '\\' {
            value.push(match chars.next()? { 'n' => '\n', 't' => '\t', c => c });
        } else { value.push(c); }
    }
    None
}

pub(super) fn character(expr: &str) -> Option<Option<String>> {
    let (ty, args) = expr.trim().split_once('(')?;
    if !matches!(ty.trim(), "Character" | "ADVCharacter" | "DynamicCharacter") { return None; }
    let args = args.trim_start();
    if args.split([',', ')']).next()?.trim() == "None" { return Some(None); }
    if ty == "DynamicCharacter" { return None; }
    quoted(args.strip_prefix("_(").unwrap_or(args)).map(|(name, _)| Some(name))
}

pub(super) fn voice(s: &str) -> Option<String> {
    let tail = s.strip_prefix("voice ").or_else(|| s.strip_prefix("play voice "))?;
    quoted(tail).map(|(name, _)| name)
}

fn ident(s: &str) -> bool {
    s.chars().next().is_some_and(|c| c == '_' || c.is_alphabetic()) &&
        s.chars().all(|c| c == '_' || c.is_alphanumeric())
}

fn say(s: &str, at: usize) -> Option<Say> {
    let i = s.find(['"', '\''])?;
    let prefix = s[..i].trim();
    let mut words = prefix.split_whitespace();
    let mut who = words.next().unwrap_or("").to_owned();
    if !who.is_empty() && (!ident(&who) || matches!(who.as_str(),
        "voice"|"play"|"queue"|"stop"|"show"|"hide"|"scene"|"call"|"jump"|"pause"|
        "image"|"define"|"default"|"return"|"with"|"old"|"new"|"centered"|
        "extend"|"text"|"nvl"|"window"|"if"|"elif"|"renpy")) { return None; }
    if !words.all(|word| word == "@" || ident(word.trim_start_matches('-'))) { return None; }
    let (mut text, mut rest) = quoted(&s[i..])?;
    if prefix.is_empty() {
        if let Some((body, tail)) = quoted(rest) { who = format!("={text}"); text = body; rest = tail; }
    }
    if !(rest.is_empty() || rest.starts_with('#') || rest.starts_with("id ") || rest.starts_with("with ")) { return None; }
    let id = rest.strip_prefix("id ").and_then(|v| v.split_whitespace().next()).unwrap_or("").into();
    Some(Say { at, who, text, id, ..Default::default() })
}

struct Row<'a> { at: usize, indent: usize, s: &'a str }
fn jump(s: &str) -> Option<String> {
    let target = s.strip_prefix("jump ")?.split('#').next()?.trim();
    ident(target).then(|| target.into())
}

fn walk(rows: &[Row], doc: &mut Document, inside: bool) {
    let mut i = 0;
    while i < rows.len() {
        let row = &rows[i];
        let s = row.s;
        i += 1;
        let mut end = i;
        while end < rows.len() && rows[end].indent > row.indent { end += 1; }
        let children = &rows[i..end];
        i = end;
        if let Some(tail) = s.strip_prefix("define ") {
            if let Some((key, expr)) = tail.split_once('=') {
                doc.character(key.trim(),expr);
            }
        } else if let Some(tail) = s.strip_prefix("translate ") {
            if let Some((lang, id)) = tail.trim_end_matches(':').split_once(' ') {
                let mut old = None;
                let mut original = None;
                for r in children {
                    if id == "strings" {
                        if let Some((v, _)) = r.s.strip_prefix("old ").and_then(quoted) { old = Some(v); }
                        if let Some((new, _)) = r.s.strip_prefix("new ").and_then(quoted) {
                            if let Some(v) = old.take() { doc.strings.push((lang.into(), v, new)); }
                        }
                    } else if let Some(comment) = r.s.strip_prefix('#') {
                        original = say(comment.trim(), r.at);
                    } else if let Some(mut line) = say(r.s, r.at) {
                        if let Some(src) = original.take().filter(|src| src.who == line.who) { line.original = src.text; }
                        line.id = id.into();
                        doc.translations.push((lang.into(), line));
                    }
                }
            }
        } else if s.starts_with("label ") || s == "init:" || s.starts_with("init ") && !s.contains("python") {
            doc.events.push(Event::Boundary);
            walk(children, doc, s.starts_with("label "));
        } else if inside {
            if let Some(comment) = s.strip_prefix('#') {
                let comment = comment.trim();
                let text = say(comment, row.at).map(|s| s.text).unwrap_or_else(|| comment.into());
                doc.events.push(Event::Comment(row.at, text));
            } else if s == "menu:" || s.starts_with("menu ") && s.ends_with(':') {
                let mut options = Vec::new();
                let mut bodies = Vec::new();
                let mut partial = false;
                let mut j = 0;
                while j < children.len() {
                    let caption = &children[j];
                    j += 1;
                    let start = j;
                    while j < children.len() && children[j].indent > caption.indent { j += 1; }
                    let body = &children[start..j];
                    if let Some((label, rest)) = quoted(caption.s) {
                        let condition = rest.starts_with(':').then_some("").or_else(||
                            rest.strip_prefix("if ").and_then(|s| s.strip_suffix(':')));
                        if let Some(condition) = condition {
                            let visible = menu_visibility(condition);
                            if visible == Some(false) { continue; }
                            partial |= visible.is_none();
                            options.push((label, body.iter().find(|r| !r.s.starts_with('#')).and_then(|r| jump(r.s))));
                            bodies.push(body);
                            continue;
                        }
                    }
                    if let Some(line) = say(caption.s, caption.at) { doc.events.push(Event::Say(line)); }
                }
                doc.events.push(Event::Menu(row.at, options, partial));
                for body in bodies { doc.events.push(Event::Boundary); walk(body, doc, true); }
                doc.events.push(Event::Boundary);
            } else if s.starts_with("if ") || s.starts_with("elif ") || s=="else:" || s.starts_with("while ") {
                doc.events.push(Event::Boundary);
                walk(children, doc, true);
                doc.events.push(Event::Boundary);
            } else if s=="nvl clear" {doc.events.push(Event::NvlClear);}
            else if let Some(v) = voice(s) { doc.events.push(Event::Voice(v)); }
            else if let Some(line) = say(s, row.at) { doc.events.push(Event::Say(line)); }
            else if s.starts_with("jump ") || s.starts_with("call ") || s=="return" || s.starts_with("voice ") {
                doc.events.push(Event::Boundary);
            }
        }
    }
}

pub(super) fn document(text: &str) -> Document {
    let rows: Vec<_> = text.trim_start_matches('\u{feff}').lines().enumerate().filter_map(|(i, line)| {
        let s = line.trim();
        (!s.is_empty()).then(|| Row { at: i+1, indent: line.len()-line.trim_start().len(), s })
    }).collect();
    let mut doc = Document::default();
    walk(&rows, &mut doc, true);
    doc
}
