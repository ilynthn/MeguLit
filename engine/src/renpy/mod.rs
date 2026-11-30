// SPDX-License-Identifier: GPL-3.0-or-later
//! Source statements and compiled AST nodes feed the same track and display model.
mod compiled;
mod source;

use crate::model::{Choice, ChoiceOption, ColorSpan, Kind, Line, RubySpan, Script};
use std::collections::{BTreeMap, HashMap};
use std::io::BufRead;

#[derive(Default, Clone)]
struct Say {
    at: usize,
    who: String,
    text: String,
    id: String,
    original: String,
}

enum Event {
    Say(Say),
    Menu(usize, Vec<(String, Option<String>)>),
    Comment(usize, String),
    Voice(String),
    Boundary,
}

#[derive(Default)]
struct Document {
    events: Vec<Event>,
    cast: HashMap<String, Option<String>>,
    translations: Vec<(String, Say)>,
    strings: Vec<(String, String, String)>,
}

fn locale(name: &str) -> Option<&'static str> {
    match name.to_ascii_lowercase().as_str() {
        "ja" | "jp" | "japanese" | "日本語" => Some("ja"),
        "en" | "english" => Some("en"),
        "ko" | "korean" => Some("ko"),
        "zh_cn" | "zh-hans" | "schinese" | "simplified_chinese" | "chinese" | "chinesesimple" => Some("zh-Hans"),
        "zh_tw" | "zh-hant" | "tchinese" | "traditional_chinese" => Some("zh-Hant"),
        _ => None,
    }
}

fn color(value: &str) -> Option<String> {
    let hex = value.trim_start_matches('#');
    if !hex.bytes().all(|c| c.is_ascii_hexdigit()) { return None; }
    let expanded: String = match hex.len() {
        3 => hex.chars().flat_map(|c| [c, c]).collect(),
        6 => hex.into(),
        _ => return None,
    };
    Some(format!("#{}", expanded.to_ascii_lowercase()))
}

fn txt(mut rest: &str) -> Option<Line> {
    let mut line = Line::default();
    let mut colors = Vec::new();
    let mut color_start = 0;
    let mut ruby = None;
    let mut units = 0;
    'display: while !rest.is_empty() {
        for (escaped, literal) in [("[[", '['), ("{{", '{')] {
            if let Some(after) = rest.strip_prefix(escaped) {
                line.text.push(literal);
                units += 1;
                rest = after;
                continue 'display;
            }
        }
        if rest.starts_with('[') { return None; } // Runtime interpolation.
        if let Some((tag, after)) = rest.strip_prefix('{').and_then(|s| s.split_once('}')) {
            rest = after;
            match tag {
                "rb" => ruby = Some((line.text.len(), units)),
                "rt" | "art" => {
                    let close = if tag == "rt" { "{/rt}" } else { "{/art}" };
                    let (reading, tail) = rest.split_once(close)?;
                    if let Some((byte, start)) = ruby.take() {
                        line.ruby.push([line.text[byte..].into(), reading.into()]);
                        line.readings.push(RubySpan { start, end: units, reading: reading.into() });
                    }
                    rest = tail;
                }
                _ if tag == "/color" || tag.starts_with("color=") => {
                    if let Some(Some(value)) = colors.last() {
                        if units > color_start {
                            line.colors.push(ColorSpan { start: color_start, end: units, color: String::clone(value) });
                        }
                    }
                    if let Some(v) = tag.strip_prefix("color=") { colors.push(color(v)); }
                    else { colors.pop(); }
                    color_start = units;
                }
                _ => {}
            }
        } else {
            let c = rest.chars().next()?;
            line.text.push(c);
            rest = &rest[c.len_utf8()..];
            units += c.len_utf16();
        }
    }
    if let Some(Some(value)) = colors.pop() {
        if units > color_start {
            line.colors.push(ColorSpan { start: color_start, end: units, color: value });
        }
    }
    (!line.text.trim().is_empty()).then_some(line)
}

#[derive(Default)]
struct Track {
    ids: HashMap<String, Option<String>>,
    pairs: HashMap<(String, String), Option<String>>,
}

fn remember<K: std::hash::Hash + Eq>(map: &mut HashMap<K, Option<String>>, key: K, text: &str) {
    let value = map.entry(key).or_insert_with(|| Some(text.into()));
    if value.as_deref() != Some(text) { *value = None; }
}

impl Track {
    fn put(&mut self, s: Say) {
        if !s.id.is_empty() { remember(&mut self.ids, s.id, &s.text); }
        if !s.original.is_empty() { remember(&mut self.pairs, (s.who, s.original), &s.text); }
    }
    fn get(&self, s: &Say) -> Option<&str> {
        self.ids.get(&s.id).and_then(Option::as_deref).or_else(|| {
            self.pairs.get(&(s.who.clone(), s.text.clone())).and_then(Option::as_deref)
        })
    }
}

type Strings = BTreeMap<String, HashMap<String, String>>;
type Tracks = BTreeMap<String, Track>;

fn scene(name: String, events: Vec<Event>, tracks: &Tracks, strings: &Strings,
         cast: &HashMap<String, Option<String>>) -> Option<Script> {
    let ja = tracks.get("ja");
    let mut total = 0;
    let mut kana = 0;
    for event in &events {
        if let Event::Say(s) = event {
            total += 1;
            if s.text.chars().any(|c| ('ぁ'..='ヿ').contains(&c)) { kana += 1; }
        }
    }
    let base_jp = kana > 0 && kana * 2 >= total;
    if !base_jp && ja.is_none() { return None; }
    let japanese = |raw: &str| strings.get("ja").and_then(|m| m.get(raw)).map(String::as_str);
    let mut script = Script { name: name.clone(), active: true, ..Default::default() };
    let mut voice = None;
    let mut after = -1;
    for event in events {
        match event {
            Event::Voice(s) => voice = Some(s),
            Event::Boundary => voice = None,
            Event::Comment(at, text) => {
                script.lines.push(Line {
                    id: format!("{name}#{at}:comment"), index: script.lines.len() as u32,
                    kind: Some(Kind::Comment), text, ..Default::default()
                });
            }
            Event::Say(s) => {
                let audio = voice.take();
                let jp = ja.and_then(|t| t.get(&s)).or_else(|| base_jp.then_some(s.text.as_str()));
                let Some(mut line) = jp.and_then(txt) else { continue; };
                if jp != Some(&s.text) {
                    if let Some(raw) = txt(&s.text) { line.aliases.push(raw.text); }
                }
                for (tag, track) in tracks {
                    if tag == "ja" { continue; }
                    if let Some(alt) = track.get(&s).and_then(txt) { line.langs.insert(tag.clone(), alt.text); }
                }
                let speaker = cast.get(&s.who);
                let narration = s.who.is_empty() || speaker == Some(&None);
                let raw_name = speaker.and_then(|v| v.as_deref()).or_else(|| s.who.strip_prefix('='));
                line.speaker = raw_name.and_then(txt).map(|r| japanese(&r.text).unwrap_or(&r.text).to_owned());
                line.kind = Some(if narration { Kind::Narration } else { Kind::Dialogue });
                line.index = script.lines.len() as u32;
                line.voice = audio;
                line.id = format!("{name}#{}:{}", s.at, line.index);
                after = line.index as i64;
                script.lines.push(line);
            }
            Event::Menu(at, items) => {
                voice = None;
                let options: Option<Vec<_>> = items.into_iter().map(|(raw, target)| {
                    let primary = japanese(&raw).or_else(|| base_jp.then_some(raw.as_str()))?;
                    let mut option = ChoiceOption { text: txt(primary)?.text, target, ..Default::default() };
                    for (tag, map) in strings {
                        if tag == "ja" { continue; }
                        if let Some(s) = map.get(&raw).and_then(|v| txt(v)) { option.langs.insert(tag.clone(), s.text); }
                    }
                    Some(option)
                }).collect();
                if let Some(options) = options.filter(|o| !o.is_empty()) {
                    script.choices.push(Choice { id: format!("{name}#{at}/menu"), after, options });
                }
            }
        }
    }
    script.lines.iter().any(|r| matches!(r.kind, Some(Kind::Dialogue | Kind::Narration))).then_some(script)
}

pub fn parse(mut input: impl BufRead) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    let mut files = BTreeMap::new();
    let mut cast = HashMap::new();
    let mut tracks: HashMap<String, Tracks> = HashMap::new();
    let mut strings = Strings::new();
    while !input.fill_buf()?.is_empty() {
        let path = String::from_utf8(crate::frame::read(&mut input)?)?;
        let data = crate::frame::read(&mut input)?;
        let (name, doc) = if path.ends_with(".rpyc") {
            let Ok(doc) = compiled::document(&data) else { continue };
            (path.trim_end_matches('c'), doc)
        } else { (path.as_str(), source::document(&crate::text::decode(&data))) };
        let mirror = name.strip_prefix("tl/").and_then(|p| p.split_once('/'));
        let base = mirror.map(|(_, p)| p).unwrap_or(name);
        for (lang, say) in doc.translations {
            if let Some(tag) = locale(&lang) {
                tracks.entry(base.into()).or_default().entry(tag.into()).or_default().put(say);
            }
        }
        for (lang, old, new) in doc.strings {
            if let Some(tag) = locale(&lang) {
                if !new.is_empty() { strings.entry(tag.into()).or_default().insert(old, new); }
            }
        }
        if mirror.is_none() { cast.extend(doc.cast); files.insert(name.to_owned(), doc.events); }
    }
    let empty = Tracks::new();
    Ok(files.into_iter().filter_map(|(name, events)| {
        let local = tracks.get(&name).unwrap_or(&empty);
        scene(name, events, local, &strings, &cast)
    }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inline_markup_counts_displayed_utf16_units() {
        let line = txt("🌙{color=#f0a}{rb}月{/rb}{rt}つき{/rt}{/color}です").unwrap();
        assert_eq!(line.text, "🌙月です");
        assert_eq!(line.colors[0], ColorSpan { start: 2, end: 3, color: "#ff00aa".into() });
        assert_eq!(line.readings[0], RubySpan { start: 2, end: 3, reading: "つき".into() });
        assert!(txt("こんにちは、[name]さん").is_none());
    }
}
