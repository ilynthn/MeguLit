// SPDX-License-Identifier: GPL-3.0-or-later
//! KAG scenario scripts (.ks): text between tags, with speakers, colours, ruby and choices.
//! Follows services/original-engines/scenes.cjs (parseKs) and krkr-lang.cjs (blocks / parseRow).
//!
//! - A physical line is a row; `[l]` inside it splits sentences, each one a line here. `[cm]` / `[er]` / `[ct]` /
//!   `@cm` clear the window: the next line starts a page.
//! - Speakers: a `【name】` line, `[nm t=…]` / `@nm`, `[ns]name[nse]`, or a macro whose body names one
//!   (`[hisout txt="- name -"]`, `[name text=…]`): macros are read from every script of the game first.
//! - Colour: `[font color=0xRRGGBB]` until `[resetfont]` or the next page, also from macros.
//! - Ruby: `[ruby text="よみ"]漢`, and `[漢字'よみ]` macros; a tag named in Japanese prints its name.
//! - Choices: `[link …]text[endlink]`, `[seladd text=…]` and a macro of the game called with the words and the label
//!   they jump to (`[select_button text=… target=*…]`), grouped until `[s]` or a macro that stops there.
//! - TJS between `[iscript]` and `[endscript]`, macro bodies and comments are not text.

use crate::model::{Choice, ChoiceOption, Line, Script};
use crate::text::decode;
use crate::{Result, ScriptParser};
use std::collections::HashMap;

#[derive(Debug, Clone, Default)]
pub struct MacroInfo {
    pub speaker: Option<String>,
    pub speaker_id: Option<String>,
    pub color: Option<String>,
    pub sets_color: bool,
    /// The macro only marks narration (sets a speaker slot but shows no name).
    pub narration: bool,
    /// The macro stops the script (`[s]`): it ends a menu.
    pub stops: bool,
}

/// One tag: name and attributes (values unquoted).
#[derive(Debug, Clone, Default)]
pub struct Tag {
    pub name: String,
    pub attrs: HashMap<String, String>,
}

pub fn parse_tag(body: &str) -> Tag {
    let mut it = body.trim().char_indices().peekable();
    let s = body.trim();
    let mut name = String::new();
    while let Some(&(_, c)) = it.peek() {
        if c.is_whitespace() {
            break;
        }
        name.push(c);
        it.next();
    }
    let mut attrs = HashMap::new();
    let rest: Vec<char> = s[name.len()..].chars().collect();
    let mut i = 0;
    while i < rest.len() {
        while i < rest.len() && rest[i].is_whitespace() {
            i += 1;
        }
        let mut key = String::new();
        while i < rest.len() && !rest[i].is_whitespace() && rest[i] != '=' {
            key.push(rest[i]);
            i += 1;
        }
        while i < rest.len() && rest[i].is_whitespace() {
            i += 1;
        }
        let mut value = String::new();
        if i < rest.len() && rest[i] == '=' {
            i += 1;
            while i < rest.len() && rest[i].is_whitespace() {
                i += 1;
            }
            if i < rest.len() && (rest[i] == '"' || rest[i] == '\'') {
                let q = rest[i];
                i += 1;
                while i < rest.len() && rest[i] != q {
                    value.push(rest[i]);
                    i += 1;
                }
                i += 1;
            } else {
                while i < rest.len() && !rest[i].is_whitespace() {
                    value.push(rest[i]);
                    i += 1;
                }
            }
        }
        if !key.is_empty() {
            attrs.insert(key.to_ascii_lowercase(), value);
        }
    }
    Tag { name, attrs }
}

/// "0x9D9D9D", "#9d9d9d", "9D9D9D" -> "#9d9d9d".
pub fn color_of(v: &str) -> Option<String> {
    let h = v.trim().trim_start_matches("0x").trim_start_matches("0X").trim_start_matches('#');
    let h = if h.len() == 8 { h.get(2..)? } else { h };
    (h.len() == 6 && h.chars().all(|c| c.is_ascii_hexdigit())).then(|| format!("#{}", h.to_ascii_lowercase()))
}

fn is_japanese(c: char) -> bool {
    ('\u{3040}'..='\u{30ff}').contains(&c) || ('\u{4e00}'..='\u{9fff}').contains(&c) || c == '々' || c == 'ー'
}

/// Tags of a script text in order: (byte start, byte end, body). `[[` is a literal bracket, not a tag.
fn tags_in(s: &str) -> Vec<(usize, usize, &str)> {
    let b = s.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'[' {
            if i + 1 < b.len() && b[i + 1] == b'[' {
                i += 2;
                continue;
            }
            let mut j = i + 1;
            let mut q = 0u8;
            while j < b.len() {
                if q != 0 {
                    if b[j] == q {
                        q = 0;
                    }
                } else if b[j] == b'"' || b[j] == b'\'' && j > i + 1 && b[j - 1] == b'=' {
                    q = b[j];
                } else if b[j] == b']' {
                    break;
                }
                j += 1;
            }
            if j >= b.len() {
                break;
            }
            out.push((i, j + 1, &s[i + 1..j]));
            i = j + 1;
        } else {
            i += 1;
        }
    }
    out
}

/// Macro definitions of a script: `[macro name=x] … [endmacro]`, possibly over several lines.
pub fn collect_macros(text: &str, into: &mut HashMap<String, MacroInfo>) {
    let mut cur: Option<(String, MacroInfo)> = None;
    // Command-line and bracket tags are equivalent inside definitions.
    // Ignore commented-out definitions and embedded TJS.
    let mut script = false;
    let mut source = String::with_capacity(text.len());
    for raw in text.lines() {
        let line = raw.trim_start();
        if line.starts_with(';') { continue; }
        if let Some(command) = line.strip_prefix('@') {
            source.push('[');
            source.push_str(command);
            source.push(']');
        } else { source.push_str(line); }
        source.push('\n');
    }
    for (_, _, body) in tags_in(&source) {
        let t = parse_tag(body);
        let n = t.name.to_ascii_lowercase();
        if n == "iscript" { script = true; }
        if n == "endscript" { script = false; continue; }
        if script { continue; }
        if n == "macro" {
            if let Some(name) = t.attrs.get("name") {
                cur = Some((name.to_ascii_lowercase(), MacroInfo::default()));
            }
            continue;
        }
        if n == "endmacro" {
            if let Some((name, info)) = cur.take() {
                into.insert(name, info);
            }
            continue;
        }
        let Some((_, info)) = cur.as_mut() else { continue };
        match n.as_str() {
            "hisout" => {
                if let Some(txt) = t.attrs.get("txt").or_else(|| t.attrs.get("text")) {
                    let name = txt.trim().trim_matches(|c: char| c == '-' || c == '－' || c.is_whitespace() || c == '\u{3000}');
                    if !name.is_empty() {
                        info.speaker = Some(name.to_string());
                    }
                }
            }
            "name" | "nm" | "chara_ptext" => {
                if let Some(v) = t.attrs.get("text").or_else(|| t.attrs.get("t")).or_else(|| t.attrs.get("name")) {
                    if !v.is_empty() && !v.starts_with('%') && !v.starts_with('&') {
                        info.speaker = Some(v.clone());
                    }
                }
            }
            "font" => {
                if let Some(value) = t.attrs.get("color") {
                    info.sets_color = true;
                    info.color = color_of(value);
                }
            }
            "ctrlspeakingperson" => {
                // This slot can also identify a narration style. Expose a
                // character ID only when the macro supplies a displayed name.
                info.speaker_id = t.attrs.get("speaker").filter(|v|
                    !info.narration && !t.attrs.contains_key("cond") &&
                    !v.is_empty() && !v.starts_with(['&','%'])).cloned();
                info.narration = true;
            }
            "s" => info.stops = true,
            _ => {}
        }
    }
}

/// Text alternatives in one physical row, without evaluating game expressions.
fn branch(tags: &[(usize, usize, &str)], line: &str, at: usize) -> Option<(usize, Vec<String>)> {
    let tag = |i: usize| tags.get(i).map(|t| t.2.split_ascii_whitespace().next().unwrap_or("").to_ascii_lowercase());
    if tag(at).as_deref() != Some("if") { return None }
    let mut options = Vec::new();
    let mut k = at;
    loop {
        let mut has_else = false;
        loop {
            let next = tag(k+1)?;
            if !matches!(next.as_str(), "else" | "elsif" | "endif") { return None }
            options.push(line[tags[k].1..tags[k+1].0].replace("[[", "["));
            k += 1;
            if next == "endif" { break }
            has_else |= next == "else";
        }
        if tag(k+1).as_deref() == Some("if") && tags[k].1 == tags[k+1].0 {
            k += 1;
        } else {
            if options.len() == 1 && !has_else { options.push(String::new()); }
            return Some((k,options));
        }
    }
}

pub struct KsParser<'a> {
    pub macros: &'a HashMap<String, MacroInfo>,
}

/// A parsed block (text between two window clears) for pairing translations by label.
#[derive(Debug, Default)]
pub struct Block {
    pub key: Option<String>,
    pub lines: Vec<usize>,
}

#[derive(Clone, Default)]
pub(crate) struct Font {
    pub size: Option<u32>,
    pub bold: Option<bool>,
    pub italic: Option<bool>,
    shadow: Option<bool>,
    outline: Option<bool>,
}
impl Font {
    pub fn span(&self, start:usize, end:usize, out:&mut Vec<crate::model::Effect>) {
        if start==end { return; }
        let mut add = |kind:&str,value:String| out.push(crate::model::Effect {start,end,kind:kind.into(),value});
        if let Some(size)=self.size {add("size",size.to_string());}
        if let Some(b)=self.bold {add("bold",b.to_string());}
        if let Some(b)=self.italic {add("italic",b.to_string());}
        if let Some(b)=self.shadow {add("shadow",b.to_string());}
        if let Some(b)=self.outline {add("outline",b.to_string());}
    }
}

// A KAG position tag patches a layer. An omitted dimension and an
// expression for that dimension have different meanings.
fn attribute<T: std::str::FromStr>(tag: &Tag, name: &str, field: &mut Option<T>) {
    if let Some(value) = tag.attrs.get(name) {
        *field = if tag.attrs.contains_key("cond") { None } else { value.parse().ok() };
    }
}

#[derive(Default)]
struct Layer {
    window: crate::model::MessageWindow,
    font: Font,
    default_font: Font,
    align: Option<String>,
}

impl Layer {
    fn reset(&mut self) {
        self.font = self.default_font.clone();
        self.align = None;
    }

    fn set_font(&mut self, tag: &Tag, defaults: bool) {
        let font = if defaults { &mut self.default_font } else { &mut self.font };
        attribute(tag, "size", &mut font.size);
        attribute(tag, "bold", &mut font.bold);
        attribute(tag, "italic", &mut font.italic);
        attribute(tag, "shadow", &mut font.shadow);
        attribute(tag, "edge", &mut font.outline);
        if !defaults && !tag.attrs.contains_key("cond") {
            if tag.attrs.get("size").is_some_and(|v| v == "default") {
                self.font.size = self.default_font.size;
            }
        }
    }

    fn span(&self, start: usize, end: usize, effects: &mut Vec<crate::model::Effect>) {
        self.font.span(start, end, effects);
        if let Some(value) = &self.align {
            effects.push(crate::model::Effect {start, end, kind:"align".into(), value:value.clone()});
        }
    }
}

// A fore and a back buffer with the same name have independent positions
// and text attributes. None is the implicit (unidentified) current layer.
type LayerKey = (Option<String>, bool);
#[derive(Default)]
struct Layers {
    current: LayerKey,
    entries: HashMap<LayerKey, Layer>,
}

impl Layers {
    fn current_mut(&mut self) -> &mut Layer {
        if !self.entries.contains_key(&self.current) {
            let (id, back) = &self.current;
            let window = crate::model::MessageWindow {
                id:id.clone(), page:back.then(|| "back".to_owned()), ..Default::default()
            };
            self.entries.insert(self.current.clone(), Layer {window, ..Default::default()});
        }
        self.entries.get_mut(&self.current).unwrap()
    }

    fn position(&mut self, tag: &Tag) {
        let mut key = self.current.clone();
        if let Some(id) = tag.attrs.get("layer").filter(|id| *id != "message") {
            if id.is_empty() || id.starts_with(['&','%']) {
                self.entries.clear();
                return;
            }
            key.0 = Some(id.clone());
        }
        if let Some(page) = tag.attrs.get("page") {
            match page.as_str() {
                "fore" => key.1 = false,
                "back" => key.1 = true,
                _ => { self.entries.clear(); return; }
            }
        }
        let window = &mut self.entries.entry(key.clone()).or_default().window;
        window.id = key.0;
        window.page = key.1.then(|| "back".to_owned());
        attribute(tag, "left", &mut window.x);
        attribute(tag, "top", &mut window.y);
        attribute(tag, "width", &mut window.w);
        attribute(tag, "height", &mut window.h);
        attribute(tag, "vertical", &mut window.vertical);
    }

    fn clear(&mut self, op: &str) {
        if op == "er" {
            self.current_mut().reset();
        } else {
            for layer in self.entries.values_mut() { layer.reset(); }
            if op == "ct" { self.current = (Some("message0".into()), false); }
        }
    }
}

// Inline size/align changes stay on their own ranges. Only a property
// covering *all* UTF-16 units may also describe the complete row.
fn full_value(effects: &[crate::model::Effect], kind: &str, len: usize) -> Option<String> {
    let mut at = 0;
    let mut value = None;
    for e in effects.iter().filter(|e| e.kind == kind) {
        if e.start != at || value.is_some_and(|v| v != &e.value) { return None; }
        value = Some(&e.value);
        at = e.end;
    }
    if at == len { value.cloned() } else { None }
}

struct State<'m> {
    effects: Vec<crate::model::Effect>,
    controls: Vec<crate::model::Control>,
    layers: Layers,
    speaker_id: Option<String>,
    backlog: Option<bool>,
    voice: Option<String>,
    branches: Vec<crate::model::Branch>,
    colors: Vec<crate::model::ColorSpan>,
    readings: Vec<crate::model::RubySpan>,
    macros: &'m HashMap<String, MacroInfo>,
    name: String,
    lines: Vec<Line>,
    choices: Vec<Choice>,
    blocks: Vec<Block>,
    cur_block: Vec<usize>,
    speaker: Option<String>,
    color: Option<String>,
    page: bool,
    pending_options: Vec<ChoiceOption>,
    link: Option<(String, Option<String>)>,
    ns: Option<String>,
}

impl<'m> State<'m> {
    fn push_line(&mut self, text: &str, mut ruby: Vec<[String; 2]>, color: Option<String>) {
        let mut effects = std::mem::take(&mut self.effects);
        let mut controls = std::mem::take(&mut self.controls);
        let mut branches = std::mem::take(&mut self.branches);
        let mut colors = std::mem::take(&mut self.colors);
        let mut readings = std::mem::take(&mut self.readings);
        let mut t = text.trim();
        if t.is_empty() {
            return;
        }
        // A KAG label can introduce quoted speech on the same line. Slice
        // before projecting the UTF-16 spans so only the body is clickable.
        if let Some((name, rest)) = t.strip_prefix('【').and_then(|s| s.split_once('】')) {
            let body = rest.trim_start();
            if !name.contains('【') && (body.is_empty() || body.starts_with(['「', '『', '（', '('])) {
                self.speaker_id = None;
                self.speaker = (!name.trim().is_empty()).then(|| name.trim().to_string());
                if body.is_empty() { return; }
                t = body;
            }
        }
        let index = self.lines.len() as u32;
        let left = text[..text.trim_end().len()-t.len()].encode_utf16().count();
        let label_readings = readings.iter().take_while(|r| r.end <= left).count();
        ruby.drain(..label_readings.min(ruby.len()));
        let length = t.encode_utf16().count();
        for span in &mut effects {
            span.start=span.start.saturating_sub(left).min(length);
            span.end=span.end.saturating_sub(left).min(length);
        }
        effects.retain(|s| s.start<s.end);
        for c in &mut controls { c.at=c.at.saturating_sub(left).min(length); }
        for b in &mut branches {
            b.start = b.start.saturating_sub(left).min(length);
            b.end = b.end.saturating_sub(left).min(length);
        }
        for span in &mut colors {
            span.start = span.start.saturating_sub(left).min(length);
            span.end = span.end.saturating_sub(left).min(length);
        }
        colors.retain(|s| s.start < s.end);
        for r in &mut readings {
            r.start = r.start.saturating_sub(left).min(length);
            r.end = r.end.saturating_sub(left).min(length);
        }
        readings.retain(|s| s.start < s.end);
        let color = color.filter(|_| colors.len() == 1 && colors[0].start == 0 && colors[0].end == length);
        let align = full_value(&effects, "align", length);
        if align.is_some() { effects.retain(|e| e.kind != "align"); }
        let size = full_value(&effects, "size", length).and_then(|v|v.parse().ok());
        let window = &self.layers.current_mut().window;
        let window = (window != &Default::default()).then(||window.clone());
        let line = Line {
            align, size, window, speaker_id:self.speaker_id.clone(),
            kind: Some(if self.speaker.is_some() { crate::model::Kind::Dialogue } else { crate::model::Kind::Narration }),
            effects, controls, backlog:self.backlog,
            voice:self.voice.take(),
            branches,
            colors,
            readings,
            id: format!("{}#{}", self.name, index),
            index,
            speaker: self.speaker.clone(),
            text: t.to_string(),
            ruby,
            color,
            page: std::mem::replace(&mut self.page, false),
            ..Default::default()
        };
        self.cur_block.push(self.lines.len());
        self.lines.push(line);
    }

    // A standalone @l, @p or @cm belongs at the end of the current
    // message. Do not attach controls across labels, menus or layer changes.
    fn control(&mut self, kind: &str, text: &str) {
        if self.link.is_some() || self.ns.is_some() { return; }
        let mut event = crate::model::Control::new(text.encode_utf16().count(), kind);
        if !text.is_empty() { self.controls.push(event); return; }
        if self.cur_block.is_empty() || !self.pending_options.is_empty() { return; }
        let Some(last) = self.lines.last_mut() else { return; };
        if self.choices.last().is_some_and(|c| c.after == last.index as i64)
            || last.speaker != self.speaker || last.speaker_id != self.speaker_id
            || last.window.as_ref().and_then(|w| w.id.as_deref()) != self.layers.current.0.as_deref()
            || last.window.as_ref().is_some_and(|w| w.page.as_deref() == Some("back")) != self.layers.current.1 {
            return;
        }
        event.at = last.text.encode_utf16().count();
        last.controls.push(event);
    }

    fn clear(&mut self, key: Option<String>) {
        self.flush_choice();
        if !self.cur_block.is_empty() {
            self.blocks.push(Block { key, lines: std::mem::take(&mut self.cur_block) });
        }
        self.page = true;
        self.speaker = None;
        self.color = None;
        self.speaker_id = None;
        self.voice = None;
    }

    fn flush_choice(&mut self) {
        if !self.pending_options.is_empty() {
            let id = format!("{}@{}", self.name, self.choices.len());
            self.choices.push(Choice { id, after: self.lines.len() as i64 - 1, options: std::mem::take(&mut self.pending_options), ..Default::default() });
        }
    }

    /// One physical line of text with inline tags.
    fn row(&mut self, raw: &str) {
        let line = raw;
        let mut text = String::new();
        let mut ruby: Vec<[String; 2]> = Vec::new();
        let mut pending_reading: Option<String> = None;
        let mut color_at_start: Option<Option<String>> = None;
        let mut at = 0;
        let tags = tags_in(&line);
        let emit_text = |s: &str, st: &mut State, text: &mut String, ruby: &mut Vec<[String; 2]>, pending: &mut Option<String>, cstart: &mut Option<Option<String>>| {
            let s = s.replace("[[", "[");
            if s.trim().is_empty() && text.is_empty() {
                return;
            }
            if let Some((ref mut t, _)) = st.link {
                t.push_str(&s);
                return;
            }
            if let Some(ref mut n) = st.ns {
                n.push_str(&s);
                return;
            }
            if cstart.is_none() {
                *cstart = Some(st.color.clone());
            }
            let start = text.encode_utf16().count();
            let end = start + s.encode_utf16().count();
            st.layers.current_mut().span(start,end,&mut st.effects);
            if let Some(color) = &st.color {
                if let Some(last) = st.colors.last_mut().filter(|c| c.end == start && &c.color == color) {
                    last.end = end;
                } else if start != end {
                    st.colors.push(crate::model::ColorSpan {start, end, color:color.clone()});
                }
            }
            let mut chars = s.chars();
            if let Some(r) = pending.take() {
                if let Some(c) = chars.next() {
                    st.readings.push(crate::model::RubySpan {start, end:start+c.len_utf16(), reading:r.clone()});
                    ruby.push([c.to_string(), r]);
                    text.push(c);
                }
            }
            text.extend(chars);
        };
        let mut skip = 0;
        for (i, &(s, e, body)) in tags.iter().enumerate() {
            if i < skip { continue }
            emit_text(&line[at..s], self, &mut text, &mut ruby, &mut pending_reading, &mut color_at_start);
            if let Some((last, options)) = branch(&tags, line, i) {
                let start = text.encode_utf16().count();
                emit_text(&options[0], self, &mut text, &mut ruby, &mut pending_reading, &mut color_at_start);
                if self.link.is_none() && self.ns.is_none() {
                    self.branches.push(crate::model::Branch {start, end:text.encode_utf16().count(), options});
                }
                at = tags[last].1;
                skip = last + 1;
                continue;
            }
            at = e;
            let tag = parse_tag(body);
            let n = tag.name.to_ascii_lowercase();
            let literal = |key:&str| tag.attrs.get(key)
                .filter(|s| !s.is_empty() && !s.starts_with(['&','%']) && !tag.attrs.contains_key("cond"));
            let control = match n.as_str() {
                "r" => Some("break"), "l" => Some("wait"), "p" => Some("page"),
                "cm"|"ct"|"er" => Some("clear"), _ => None,
            };
            if let Some(kind) = control { self.control(kind, &text); }
            // These optional tags can be game-defined macros. In that case let
            // the macro arm below handle the speaker/colour, even for empty bodies.
            let builtin = || !self.macros.contains_key(&n);
            match n.as_str() {
                "current" if builtin() => {
                    let page = tag.attrs.get("page").map(String::as_str).unwrap_or("fore");
                    let id = literal("layer").filter(|_|matches!(page,"fore"|"back")).cloned();
                    self.layers.current = (id, page == "back");
                    if self.layers.current.0.is_none() {
                        self.layers.entries.remove(&self.layers.current);
                    }
                }
                "position" if builtin() => self.layers.position(&tag),
                "style" if builtin() => if tag.attrs.contains_key("align") {
                    let layer = self.layers.current_mut();
                    layer.align = match literal("align").map(String::as_str) {
                        Some(v @ ("left" | "right" | "top" | "bottom" | "center")) => Some(v.into()),
                        Some("default") => layer.window.vertical.map(|v| if v { "top" } else { "left" }.into()),
                        _ => None,
                    };
                }
                "resetstyle" if builtin() => self.layers.current_mut().align = None,
                "deffont" if builtin() => self.layers.current_mut().set_font(&tag, true),
                "voice" | "vo" | "playvoice" if builtin() => {
                    self.voice=literal("storage").or_else(||literal("file")).or_else(||literal("s")).cloned();
                }
                "history" if builtin() => if let Some(v)=tag.attrs.get("output") {self.backlog=v.parse().ok();},
                "l" => {
                    let c = color_at_start.take().flatten();
                    self.push_line(&std::mem::take(&mut text), std::mem::take(&mut ruby), c);
                }
                "cm" | "er" | "ct" => {
                    let c = color_at_start.take().flatten();
                    self.push_line(&std::mem::take(&mut text), std::mem::take(&mut ruby), c);
                    self.clear(None);
                    self.layers.clear(&n);
                }
                "c" => {
                    if let Some(t) = tag.attrs.get("text") {
                        emit_text(t, self, &mut text, &mut ruby, &mut pending_reading, &mut color_at_start);
                    }
                }
                "ruby" => pending_reading = tag.attrs.get("text").cloned(),
                "font" => {
                    self.layers.current_mut().set_font(&tag, false);
                    if let Some(value) = tag.attrs.get("color") {
                        self.color = color_of(value);
                    }
                }
                "resetfont" => {
                    self.color = None;
                    let layer = self.layers.current_mut();
                    layer.font = layer.default_font.clone();
                }
                "nm" | "name" => {
                    if tag.attrs.contains_key("s") {self.voice=literal("s").cloned();}
                    if let Some(v) = tag.attrs.get("t").or_else(|| tag.attrs.get("text")).or_else(|| tag.attrs.get("name")) {
                        self.speaker_id = None;
                        self.speaker = (!v.is_empty()).then(|| v.clone());
                    }
                }
                "ns" => self.ns = Some(String::new()),
                "nse" => {
                    if let Some(n) = self.ns.take() {
                        let n = n.trim().to_string();
                        if !n.is_empty() {
                            self.speaker_id = None;
                            self.speaker = Some(n);
                        }
                    }
                }
                "link" => {
                    let target = [tag.attrs.get("storage"), tag.attrs.get("target")].iter().flatten().map(|s| s.as_str()).collect::<Vec<_>>().join("");
                    self.link = Some((String::new(), (!target.is_empty()).then_some(target)));
                }
                "endlink" => {
                    if let Some((t, target)) = self.link.take() {
                        let t = t.trim().to_string();
                        if !t.is_empty() {
                            self.pending_options.push(ChoiceOption { text: t, target, ..Default::default() });
                        }
                    }
                }
                "seladd" | "selbutton" | "choice" | "button" | "glink" => {
                    let target = [tag.attrs.get("storage"), tag.attrs.get("target")].iter().flatten().map(|s| s.as_str()).collect::<Vec<_>>().join("");
                    // a graphic button names its option only through the label it jumps to (*手を伸ばした)
                    let label = tag.attrs.get("target").map(|t| t.trim_start_matches('*')).filter(|t| t.chars().any(is_japanese));
                    if let Some(t) = tag.attrs.get("text").map(String::as_str).or(label) {
                        self.pending_options.push(ChoiceOption { text: t.to_string(), target: (!target.is_empty()).then_some(target), ..Default::default() });
                    }
                }
                "s" => self.flush_choice(),
                _ => {
                    if let Some(info) = self.macros.get(&n) {
                        if info.speaker.is_some() || info.narration {
                            self.speaker_id = info.speaker.as_ref().and(info.speaker_id.clone());
                            self.speaker = info.speaker.clone();
                        }
                        if info.sets_color {
                            self.color = info.color.clone();
                        }
                        // SelectPlugin, ButtonLinkPlugin and the like draw the option on a layer of their own; every one of their
                        // macros is called with the words and a label of this script
                        let given = |key: &str| tag.attrs.get(key).map(|v| v.trim()).filter(|v| !v.is_empty() && !v.starts_with(['&', '%']));
                        if let (Some(t), Some(label)) = (given("text"), given("target").filter(|v| v.starts_with('*'))) {
                            let target = format!("{}{}", given("storage").unwrap_or(""), label);
                            self.pending_options.push(ChoiceOption { text: t.to_string(), target: Some(target), conditional: tag.attrs.contains_key("cond"), ..Default::default() });
                        }
                        if info.stops {
                            self.flush_choice();
                        }
                    } else if tag.attrs.is_empty() && tag.name.chars().next().map_or(false, is_japanese) {
                        // only a bare Japanese tag prints (a sprite command such as [女中 storage=…] does not)
                        // [輝夜] prints the word; [漢字'よみ] prints 漢字 with its reading
                        let (word, reading) = match tag.name.split_once('\'') {
                            Some((w, r)) => (w.to_string(), Some(r.to_string())),
                            None => (tag.name.trim_end_matches("ruby").to_string(), None),
                        };
                        if tag.name.chars().all(|c| is_japanese(c) || c == '\'' || c.is_ascii_alphabetic()) {
                            if let Some(r) = reading {
                                if self.ns.is_none() && self.link.is_none() {
                                    let start = text.encode_utf16().count();
                                    self.readings.push(crate::model::RubySpan {start, end:start+word.encode_utf16().count(), reading:r.clone()});
                                }
                                ruby.push([word.clone(), r]);
                            }
                            emit_text(&word, self, &mut text, &mut ruby, &mut pending_reading, &mut color_at_start);
                        }
                    }
                }
            }
        }
        emit_text(&line[at..], self, &mut text, &mut ruby, &mut pending_reading, &mut color_at_start);
        let c = color_at_start.take().flatten();
        self.push_line(&text, ruby, c);
    }
}

impl<'a> KsParser<'a> {
    /// Lines, choices and blocks (for pairing a translation of the same script).
    pub fn parse_text(&self, name: &str, text: &str) -> (Script, Vec<Block>) {
        let mut st = State {
            branches: Vec::new(), colors: Vec::new(), readings: Vec::new(),
            effects:Vec::new(), controls:Vec::new(), layers:Layers::default(), backlog:None,
            voice:None, speaker_id:None,
            macros: self.macros,
            name: name.to_string(),
            lines: Vec::new(),
            choices: Vec::new(),
            blocks: Vec::new(),
            cur_block: Vec::new(),
            speaker: None,
            color: None,
            page: true,
            pending_options: Vec::new(),
            link: None,
            ns: None,
        };
        let (mut script, mut in_macro, mut cont) = (false, false, false);
        for raw in text.split('\n') {
            let t = raw.trim_matches(|c: char| c == '\r' || c == ' ' || c == '\t');
            if t.is_empty() || t.starts_with(';') {
                continue;
            }
            let lower = t.to_ascii_lowercase();
            if lower.starts_with("@iscript") || lower.starts_with("[iscript") {
                script = true;
                continue;
            }
            if script {
                if lower.starts_with("@endscript") || lower.starts_with("[endscript") {
                    script = false;
                }
                continue;
            }
            if cont {
                cont = t.ends_with('\\');
                continue;
            }
            if (t.starts_with('@') || t.starts_with('[')) && t.ends_with('\\') {
                cont = true;
                continue;
            }
            // macro bodies are read by collect_macros, not shown
            if lower.starts_with("[macro") || lower.starts_with("@macro") {
                in_macro = !(lower.contains("[endmacro]") || lower.contains("@endmacro"));
                continue;
            }
            if in_macro {
                if lower.contains("endmacro") {
                    in_macro = false;
                }
                continue;
            }
            if let Some(label) = t.strip_prefix('*') {
                let key = label.contains('|').then(|| t.to_string());
                if !st.cur_block.is_empty() {
                    st.clear(key);
                    // Label pairing is not a command to switch the game layer.
                    st.layers.current_mut().reset();
                }
                continue;
            }
            if let Some(cmd) = t.strip_prefix('@') {
                let tag = parse_tag(cmd);
                match tag.name.to_ascii_lowercase().as_str() {
                    op @ ("cm" | "er" | "ct") => {
                        st.control("clear", "");
                        st.clear(None);
                        st.layers.clear(op);
                    }
                    "s" => st.flush_choice(),
                    _ => {
                        // a command line behaves like the same tag inline
                        st.row(&format!("[{}]", cmd));
                    }
                }
                continue;
            }
            st.row(t);
        }
        st.clear(None);
        let lines = st.lines;
        let choices = st.choices;
        (Script { name: name.to_string(), archive: String::new(), active: true, lines, choices }, st.blocks)
    }
}

impl<'a> ScriptParser for KsParser<'a> {
    fn parse(&self, name: &str, data: &[u8]) -> Result<Option<Script>> {
        let (s, _) = self.parse_text(name, &decode(data));
        Ok((!s.lines.is_empty() || !s.choices.is_empty()).then_some(s))
    }
}

/// Puts a translation of the same script on each line: blocks pair by label, else in order between shared labels;
/// a block with as many lines gets them one by one, else the first line gets the whole translated block.
pub fn pair(primary: &mut Script, blocks: &[Block], other: &Script, other_blocks: &[Block], tag: &str) {
    let by_key: HashMap<&str, &Block> = other_blocks.iter().filter_map(|b| b.key.as_deref().map(|k| (k, b))).collect();
    let mut next_unkeyed = other_blocks.iter().filter(|b| b.key.is_none() || !blocks.iter().any(|x| x.key == b.key)).peekable();
    for b in blocks {
        let z = match b.key.as_deref().and_then(|k| by_key.get(k)) {
            Some(z) => Some(*z),
            None => next_unkeyed.next(),
        };
        let Some(z) = z else { continue };
        if z.lines.len() == b.lines.len() {
            for (&i, &j) in b.lines.iter().zip(&z.lines) {
                primary.lines[i].langs.insert(tag.to_string(), other.lines[j].text.clone());
            }
        } else if let Some(&first) = b.lines.first() {
            let joined: Vec<&str> = z.lines.iter().map(|&j| other.lines[j].text.as_str()).collect();
            primary.lines[first].langs.insert(tag.to_string(), joined.join("\n"));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(text: &str, macros: &HashMap<String, MacroInfo>) -> Script {
        KsParser { macros }.parse_text("t.ks", text).0
    }

    #[test]
    fn game_macros_override_optional_voice_window_and_history_tags() {
        let mut macros = HashMap::new();
        collect_macros(
            "[macro name=voice][hisout txt=\"- 男の声 -\"][endmacro]\n\
             [macro name=vo][name text=女の声][endmacro]\n\
             [macro name=playvoice][name text=少年][endmacro]\n\
             [macro name=current][name text=春][endmacro]\n\
             [macro name=position][name text=夏][endmacro]\n\
             [macro name=history][name text=秋][endmacro]",
            &mut macros,
        );
        let script = parse(
            "[Voice storage=other]「誰だ？」[p][cm]\n[vo]「私」[p][cm]\n\
             [playvoice]「僕も」[p][cm]\n[current layer=message0]「一」[p][cm]\n\
             [position left=5]「二」[p][cm]\n[history output=false]「三」[p][cm]",
            &macros,
        );
        let speakers: Vec<_> = script.lines.iter().map(|l| l.speaker.as_deref()).collect();
        assert_eq!(speakers, ["男の声", "女の声", "少年", "春", "夏", "秋"].map(Some));
        assert!(script.lines.iter().all(|l| l.voice.is_none() && l.window.is_none() && l.backlog.is_none()));
        let plain = parse("[voice storage=clip]「誰だ？」[p]", &HashMap::new());
        assert_eq!(plain.lines[0].voice.as_deref(), Some("clip"));
    }

    #[test]
    fn command_macro_names_and_literal_ids_do_not_escape_their_speaker() {
        let mut macros = HashMap::new();
        collect_macros(
            "@macro name=voice\n@ctrlSpeakingPerson speaker=s1\n@hisout txt=\"- ？？？ -\"\n@endmacro\n\
             ;[macro name=voice][hisout txt=間違い][endmacro]\n\
             @iscript\nx='[macro name=voice][name t=違う][endmacro]'\n@endscript\n\
             [macro name=style][name t=主人公][endmacro]\n\
             [macro name=nameless][ctrlSpeakingPerson speaker=narrator][endmacro]",
            &mut macros);
        let m = parse("[voice storage=no]声。表。[l]\n[style align=right]次。[l]\n[nameless]朝だ。", &macros);
        let rows = &m.lines;
        assert_eq!((rows[0].speaker.as_deref(), rows[0].speaker_id.as_deref()), (Some("？？？"),Some("s1")));
        assert!(rows[0].voice.is_none());
        assert_eq!(rows[1].speaker.as_deref(), Some("主人公"));
        assert!(rows[1].speaker_id.is_none() && rows[1].align.is_none());
        assert!(rows[2].speaker_id.is_none() && rows[2].speaker.is_none());
    }

    #[test]
    fn layout_is_patched_per_layer_and_unknown_operands_remain_unknown() {
        let m = parse(
            "[current layer=message1][position left=12 top=23 width=100 height=80]\n\
             [position left=&x][font size=22][style align=center]🌱春[style align=left]夏\n\
             @l\n@p\n@er\n[style align=&x]晴れ[cm]\n\
             [current layer=message1 page=&p]不確定\n\
             [current layer=message1][position top=33 cond=&x]明日", &HashMap::new());
        let [a,b,c,d] = &m.lines[..] else {panic!()};
        let w = a.window.as_ref().unwrap();
        assert_eq!((w.x,w.y,w.w,w.h), (None,Some(23),Some(100),Some(80)));
        assert_eq!(a.size, Some(22));
        assert_eq!(a.align, None);
        let spans: Vec<_> = a.effects.iter().filter(|e| e.kind=="align")
            .map(|e| (e.start,e.end,e.value.as_str())).collect();
        assert_eq!(spans, [(0,3,"center"),(3,4,"left")]);
        assert_eq!(a.controls.iter().map(|v|(v.at,v.kind.as_str())).collect::<Vec<_>>(),
            [(4,"wait"),(4,"page"),(4,"clear")]);
        assert!(b.align.is_none() && b.size.is_none());
        assert!(c.window.is_none());
        assert_eq!(d.window.as_ref().unwrap().y, None);
        assert_eq!(d.window.as_ref().unwrap().w, Some(100));
        assert_eq!(color_of("赤12345"), None);
    }

    #[test]
    fn inline_speaker_keeps_body_offsets() {
        let s = parse("【葵】　「[明日'あした]ね」[p][cm]\n【注意】雨天中止。[p]\n", &HashMap::new());
        assert_eq!(s.lines[0].speaker.as_deref(), Some("葵"));
        assert_eq!(s.lines[0].text, "「明日ね」");
        let reading = &s.lines[0].readings[0];
        assert_eq!((reading.start, reading.end, reading.reading.as_str()), (1, 3, "あした"));
        assert_eq!(s.lines[1].text, "【注意】雨天中止。");
        assert_eq!(s.lines[1].speaker, None);
    }

    #[test]
    fn speakers_colours_ruby_and_pages() {
        let mut m = HashMap::new();
        collect_macros(
            "[macro name=michel][ctrlSpeakingPerson speaker=\"michel\"][hisout txt=\"- ミシェル -\"][r][endmacro]\n\
             [macro name=jinobun][ctrlSpeakingPerson speaker=\"jinobun\"][font color=\"0x9D9D9D\"][endmacro]",
            &mut m,
        );
        let s = parse(
            "*start\n[michel]「おはよう」[l]「元気？」[p]\n*scenario_1|\n[cm]\n[jinobun]朝の[ruby text=\"ひかり\"]光が差す。[p][cm]\n【薫】\n「[漢字'かんじ]だ」[p][cm]\n",
            &m,
        );
        let t: Vec<&str> = s.lines.iter().map(|l| l.text.as_str()).collect();
        assert_eq!(t, vec!["「おはよう」", "「元気？」", "朝の光が差す。", "「漢字だ」"]);
        assert_eq!(s.lines[0].speaker.as_deref(), Some("ミシェル"));
        assert_eq!(s.lines[1].speaker.as_deref(), Some("ミシェル"));
        assert!(s.lines[0].page && !s.lines[1].page && s.lines[2].page);
        assert_eq!(s.lines[2].speaker, None);
        assert_eq!(s.lines[2].color.as_deref(), Some("#9d9d9d"));
        assert_eq!(s.lines[2].ruby, vec![["光".to_string(), "ひかり".to_string()]]);
        assert_eq!(s.lines[3].speaker.as_deref(), Some("薫"));
        assert_eq!(s.lines[3].ruby, vec![["漢字".to_string(), "かんじ".to_string()]]);
    }

    #[test]
    fn choices_code_and_inline_branches() {
        let m = HashMap::new();
        let s = parse(
            "[iscript]\nvar a = \"文字\";\n[endscript]\n[if exp=\"f.a\"]アリス[endif][if exp=\"!f.a\"]ボブ[endif]は来た。[p][cm]\n\
             [link target=*a]右へ行く[endlink][r]\n[link storage=\"b.ks\"]左へ行く[endlink][s]\n\
             [女中 storage=\"体\" posx=\"right\"]\n[button graphic=\"line\" target=*手を伸ばした][button graphic=\"x\" target=*back][s]\n",
            &m,
        );
        assert_eq!(s.choices[1].options.len(), 1);
        assert_eq!(s.choices[1].options[0].text, "手を伸ばした");
        assert_eq!(s.lines.len(), 1);
        assert_eq!(s.lines[0].text, "アリスは来た。");
        assert_eq!(s.choices.len(), 2);
        assert_eq!(s.choices[0].after, 0);
        let o: Vec<(&str, Option<&str>)> = s.choices[0].options.iter().map(|o| (o.text.as_str(), o.target.as_deref())).collect();
        assert_eq!(o, vec![("右へ行く", Some("*a")), ("左へ行く", Some("b.ks"))]);
    }

    #[test]
    fn options_given_to_a_macro_of_the_game() {
        let mut m = HashMap::new();
        collect_macros(
            "@macro name=select_start\n@eval exp=\"open(mp)\"\n@endmacro\n\
             @macro name=select_button\n@eval exp=\"button(mp)\"\n@endmacro\n\
             @macro name=select_end\n@eval exp=\"show()\"\n@s cond=\"mp.stop === void || mp.stop\"\n@endmacro\n\
             [macro name=blink][eval exp=\"links.addLink(mp)\"][endmacro]\n\
             [macro name=say][voice storage=%storage][endmacro]\n",
            &mut m,
        );
        let s = parse(
            "どちらへ行こうか。[p][cm]\n\
             [select_start]\n\t[select_button text=海へ行く！ target=*sea top=100 graphic=\"枠\"]\n\
             \t[select_button text=\"山へ行く\" storage=b.ks target=*hill cond=\"f.a\"]\n[select_end]\n\
             *sea\n[say text=\"波の音\" storage=\"v01\"]海だ。[p][cm]\n\
             [blink text=\"泳ぐ\" target=\"*swim\"][blink text=\"帰る\" target=\"*home\"]\n[s]\n",
            &m,
        );
        assert_eq!(s.lines.iter().map(|l| l.text.as_str()).collect::<Vec<_>>(), vec!["どちらへ行こうか。", "海だ。"]);
        let got: Vec<_> = s.choices.iter().map(|c| (c.after, c.options.iter().map(|o| (o.text.as_str(), o.target.as_deref().unwrap(), o.conditional)).collect::<Vec<_>>())).collect();
        assert_eq!(got, vec![
            (0, vec![("海へ行く！", "*sea", false), ("山へ行く", "b.ks*hill", true)]),
            (1, vec![("泳ぐ", "*swim", false), ("帰る", "*home", false)]),
        ]);
    }

    #[test]
    fn translation_pairs_by_label() {
        let m = HashMap::new();
        let p = KsParser { macros: &m };
        let (mut ja, jb) = p.parse_text("a.ks", "一つ目。[l]二つ目。[p]\n*s_1|\n[cm]\n三つ目。[p]\n*s_2|\n[cm]\n");
        let (zh, zb) = p.parse_text("a.ks", "第三句。[p]\n*s_2|\n[cm]\n第一句。[l]第二句。[p]\n*s_1|\n[cm]\n");
        pair(&mut ja, &jb, &zh, &zb, "zh-Hans");
        let z: Vec<&str> = ja.lines.iter().map(|l| l.langs["zh-Hans"].as_str()).collect();
        assert_eq!(z, vec!["第一句。", "第二句。", "第三句。"]);
    }
}
