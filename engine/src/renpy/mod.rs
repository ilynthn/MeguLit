// SPDX-License-Identifier: GPL-3.0-or-later
//! Source statements and compiled AST nodes feed the same track and display model.
mod compiled;
mod source;
mod window;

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
    Menu(usize, Vec<(String, Option<String>)>, bool),
    Comment(usize, String),
    Voice(String),
    Boundary,
    NvlClear,
}

fn menu_visibility(condition: &str) -> Option<bool> {
    match condition.trim() {
        "" | "True" | "1" => Some(true),
        "False" | "0" => Some(false),
        _ => None,
    }
}

#[derive(Default)]
struct Document {
    windows: HashMap<String, Option<bool>>,
    events: Vec<Event>,
    cast: HashMap<String, Option<String>>,
    translations: Vec<(String, Say)>,
    strings: Vec<(String, String, String)>,
}

impl Document {
    fn character(&mut self,key:&str,expr:&str) {
        if let Some(name)=source::character(expr) {
            self.cast.insert(key.into(),name);
            let mut mode=Some(false);
            for field in expr.split(',').skip(1) {
                if let Some((k,v))=field.trim().split_once('=') {
                    let key=k.trim();
                    if key=="kind" {
                        mode=match v.trim().trim_end_matches(')') {"nvl"=>Some(true),"adv"=>Some(false),_=>None};
                        if mode.is_none(){break}
                    } else if key=="screen" || key.starts_with("window_") || key.starts_with("what_") || key.starts_with("show_") {
                        mode=None;break;
                    }
                }
            }
            self.windows.insert(key.into(),mode);
        } else if key=="narrator" || self.windows.contains_key(key) {
            self.windows.insert(key.into(),None);
            self.cast.remove(key);
        }
    }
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

fn add_style(line:&mut Line, key:&str, start:usize, end:usize, value:&str) {
    if end <= start { return; }
    let kind = match key { "i"=>"italic","b"=>"bold","s"=>"strike","u"=>"underline",_=>key };
    line.effects.push(crate::model::Effect {start,end,kind:kind.into(),value:value.into()});
}

fn txt(mut rest: &str) -> Option<Line> {
    let mut line = Line::default();
    let mut colors = Vec::new();
    let mut color_start = 0;
    let mut styles: Vec<(&str,usize,&str)> = Vec::new();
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
                "w" | "p" | "nw" | "fast" | "clear" => {
                    let kind = match tag { "w" => "wait", "p" => "page", "nw" => "noWait", _ => tag };
                    line.controls.push(crate::model::Control { at:units, kind:kind.into() });
                }
                "b" | "i" | "u" | "s" => styles.push((tag,units,"true")),
                _ if tag.starts_with("size=") => styles.push(("size",units,&tag[5..])),
                "/b" | "/i" | "/u" | "/s" | "/size" => {
                    if let Some(i) = styles.iter().rposition(|s| s.0 == &tag[1..]) {
                        let (key,start,value) = styles.remove(i);
                        add_style(&mut line, key, start, units, value);
                    }
                }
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
    for (key,start,value) in styles { add_style(&mut line,key,start,units,value); }
    (!line.text.trim().is_empty()).then_some(line)
}

#[derive(Default)]
struct Track {
    ids: HashMap<String, Option<String>>,
    pairs: HashMap<(String, String), Option<String>>,
    sources: HashMap<(String, String), Option<String>>,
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
    fn put_renamed(&mut self, s: &Say) {
        if !s.original.is_empty() {
            remember(&mut self.sources, (s.who.clone(), s.original.clone()), &s.id);
        }
        self.put(s.clone());
    }
    fn renamed(&self, s: &Say) -> Option<&str> {
        let key = (s.who.clone(), s.text.clone());
        let id = self.sources.get(&key)?.as_deref()?;
        if id.is_empty() || (!s.id.is_empty() && s.id != id) { return None; }
        let text = self.pairs.get(&key)?.as_deref()?;
        (self.ids.get(id)?.as_deref()? == text).then_some(text)
    }
    fn get(&self, s: &Say) -> Option<&str> {
        self.ids.get(&s.id).and_then(Option::as_deref).or_else(|| {
            self.pairs.get(&(s.who.clone(), s.text.clone())).and_then(Option::as_deref)
        })
    }
}

type Strings = BTreeMap<String, HashMap<String, String>>;
type Tracks = BTreeMap<String, Track>;

fn scene(name: String, events: Vec<Event>, tracks: &Tracks, renamed_ja: &Track, strings: &Strings,
         cast: &HashMap<String, Option<String>>,gui:&window::Gui,windows:&HashMap<String,Option<bool>>) -> Option<Script> {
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
    let japanese = |raw: &str| strings.get("ja").and_then(|m| m.get(raw)).map(String::as_str);
    let mut script = Script { name: name.clone(), active: true, ..Default::default() };
    let mut voice = None;
    let mut after = -1;
    let mut nvl_empty=false;
    for event in events {
        match event {
            Event::Voice(s) => voice = Some(s),
            Event::Boundary => {voice = None;nvl_empty=false;}
            Event::NvlClear => nvl_empty=true,
            Event::Comment(at, text) => {
                script.lines.push(Line {
                    id: format!("{name}#{at}:comment"), index: script.lines.len() as u32,
                    kind: Some(Kind::Comment), text, ..Default::default()
                });
            }
            Event::Say(s) => {
                let key=if s.who.is_empty() {"narrator"} else {&s.who};
                let mode=windows.get(key).copied().unwrap_or_else(|| (key=="narrator" || key.starts_with('=')).then_some(false));
                let layout=mode.filter(|&nvl| !nvl || nvl_empty)
                    .and_then(|nvl|gui.layout(nvl,cast.get(key)==Some(&None)));
                if mode!=Some(false) {nvl_empty=false;}
                let audio = voice.take();
                let jp = if base_jp { Some(s.text.as_str()) } else {
                    ja.and_then(|t| t.get(&s)).or_else(|| renamed_ja.renamed(&s))
                };
                let Some(mut line) = jp.and_then(txt) else { continue; };
                line.layout=layout;
                line.window=mode.map(|nvl| crate::model::MessageWindow {
                    kind:Some(if nvl {"nvl"} else {"adv"}.into()), ..Default::default()
                });
                if !s.who.is_empty() && !s.who.starts_with('=') { line.speaker_id=Some(s.who.clone()); }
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
                line.speaker = raw_name.and_then(txt).map(|r| if base_jp { r.text } else {
                    japanese(&r.text).unwrap_or(&r.text).to_owned()
                });
                line.kind = Some(if narration { Kind::Narration } else { Kind::Dialogue });
                line.index = script.lines.len() as u32;
                line.voice = audio;
                line.id = format!("{name}#{}:{}", s.at, line.index);
                after = line.index as i64;
                script.lines.push(line);
            }
            Event::Menu(at, items, mut partial) => {
                voice = None;
                let options: Vec<_> = items.into_iter().filter_map(|(raw, target)| {
                    let primary = if base_jp { Some(raw.as_str()) } else { japanese(&raw) };
                    let Some(label) = primary.and_then(txt) else { partial = true; return None; };
                    let mut option = ChoiceOption { text: label.text, target, ..Default::default() };
                    for (tag, map) in strings {
                        if tag == "ja" { continue; }
                        if let Some(s) = map.get(&raw).and_then(|v| txt(v)) { option.langs.insert(tag.clone(), s.text); }
                    }
                    Some(option)
                }).collect();
                if !options.is_empty() {
                    script.choices.push(Choice { id: format!("{name}#{at}/menu"), after, options, partial });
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
    let mut renamed_ja = Track::default();
    let mut strings = Strings::new();
    let mut gui=window::Gui::default();
    let mut windows=HashMap::new();
    while !input.fill_buf()?.is_empty() {
        let path = String::from_utf8(crate::frame::read(&mut input)?)?;
        let data = crate::frame::read(&mut input)?;
        let (name, doc) = if path.ends_with(".rpyc") {
            let Ok(doc) = compiled::document(&data) else { continue };
            (path.trim_end_matches('c'), doc)
        } else {
            let text=crate::text::decode(&data);
            if !path.starts_with("tl/") {gui.read(&text);}
            (path.as_str(), source::document(&text))
        };
        let mirror = name.strip_prefix("tl/").and_then(|p| p.split_once('/'));
        let base = mirror.map(|(_, p)| p).unwrap_or(name);
        for (lang, say) in doc.translations {
            if let Some(tag) = locale(&lang) {
                if tag == "ja" { renamed_ja.put_renamed(&say); }
                tracks.entry(base.into()).or_default().entry(tag.into()).or_default().put(say);
            }
        }
        for (lang, old, new) in doc.strings {
            if let Some(tag) = locale(&lang) {
                if !new.is_empty() { strings.entry(tag.into()).or_default().insert(old, new); }
            }
        }
        if mirror.is_none() { cast.extend(doc.cast);windows.extend(doc.windows); files.insert(name.to_owned(), doc.events); }
    }
    let empty = Tracks::new();
    Ok(files.into_iter().filter_map(|(name, events)| {
        let local = tracks.get(&name).unwrap_or(&empty);
        scene(name, events, local, &renamed_ja, &strings, &cast,&gui,&windows)
    }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tutorial_layout(screens: impl FnOnce(String)->String, story: &str) -> Option<LineLayout> {
        let mut files: BTreeMap<String,String> = serde_json::from_str(include_str!("../../tests/renpy-window-excerpt.json")).unwrap();
        let original = files.remove("screens.rpy").unwrap();
        files.insert("screens.rpy".into(),screens(original));
        files.insert("story.rpy".into(),story.into());
        let mut frames=Vec::new();
        for (name,body) in files {for s in [name,body] {
            frames.extend_from_slice(&(s.len() as u32).to_le_bytes());
            frames.extend_from_slice(s.as_bytes());
        }}
        let records=parse(std::io::Cursor::new(frames)).unwrap();
        records.iter().flat_map(|s|&s.lines).find(|l|l.text=="次の台詞").unwrap().layout.clone()
    }
    use crate::model::LineLayout;

    #[test]
    fn nvl_container_overrides_require_measured_placement() {
        let story="define n = Character('N', kind=nvl)\nlabel start:\n    nvl clear\n    n \"次の台詞\"";
        for (from,to) in [("style nvl_window:", "style nvl_window:\n    xoffset 200"),
            ("        style \"nvl_window\"", "        style \"nvl_window\"\n        at slide"),
            ("        style \"nvl_window\"", "        style \"nvl_window\"\n        xoffset 200")] {
            assert!(tutorial_layout(|s|s.replace(from,to),story).is_none(),"{to}");
        }
    }

    #[test]
    fn explicit_dynamic_narrator_uses_no_default_adv_window() {
        for definition in ["Character(narrator_name, kind=nvl)", "Character(name=narrator_name)"] {
            let story=format!("define narrator = {definition}\nlabel start:\n    \"次の台詞\"");
            assert!(tutorial_layout(|s|s,&story).is_none(),"{definition}");
        }
        assert_eq!(tutorial_layout(|s|s,"label start:\n    \"次の台詞\"").unwrap().y,585);
    }
    #[test]
    fn emphasis_and_pause_share_ruby_offsets() {
        let line=txt("🌙{b}星{size=+4}空{/size}{/b}{w}です{p}").unwrap();
        let row=serde_json::to_value(line).unwrap();
        assert_eq!(row["effects"],serde_json::json!([
            {"type":"size","start":3,"end":4,"value":"+4"},
            {"type":"bold","start":2,"end":4,"value":"true"}]));
        assert_eq!(row["controls"],serde_json::json!([{"type":"wait","at":4},{"type":"page","at":6}]));
    }

    #[test]
    fn inline_markup_counts_displayed_utf16_units() {
        let line = txt("🌙{color=#f0a}{rb}月{/rb}{rt}つき{/rt}{/color}です").unwrap();
        assert_eq!(line.text, "🌙月です");
        assert_eq!(line.colors[0], ColorSpan { start: 2, end: 3, color: "#ff00aa".into() });
        assert_eq!(line.readings[0], RubySpan { start: 2, end: 3, reading: "つき".into() });
        assert!(txt("こんにちは、[name]さん").is_none());
    }
}
