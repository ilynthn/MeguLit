// SPDX-License-Identifier: GPL-3.0-or-later
//! BGI message tags. All offsets refer to UTF-16 in the displayed string.
//! A ruby definition is visible from this point to the end of this layout.
use crate::model::{ColorSpan, Control, Effect, Line, RubySpan};
use std::collections::HashMap;

#[derive(Default)]
struct Layout<'a> {
    line: Line,
    at: usize,
    colors: Vec<Option<String>>,
    effects: [Option<usize>; 3],
    words: HashMap<&'a str, &'a str>,
    lengths: Vec<usize>,
    literal: bool,
}

/// WindowSetFont is the initial style. Explicit <b> and </b> take effect
/// at their own positions. Emit disjoint runs, including confirmed off runs.
pub(super) fn apply_bold(line: &mut Line, raw: &str, enabled: bool) {
    if enabled { line.effects = layout(raw, true).effects; }
    let mut start = 0;
    let mut gaps = Vec::new();
    let length = line.text.encode_utf16().count();
    for (next, end) in line.effects.iter().filter(|e| e.kind == "bold")
        .map(|e| (e.start, e.end)).chain([(length, length)]) {
        if start < next {
            gaps.push(Effect { start, end: next, kind: "bold".into(), value: "false".into() });
        }
        start = end;
    }
    line.effects.extend(gaps);
    line.effects.sort_by_key(|s| s.start);
}

const STYLES: [&str; 3] = ["bold", "italic", "link"];

impl<'a> Layout<'a> {
    fn define(&mut self, word: &'a str, reading: &'a str) {
        if !word.is_empty() && !reading.is_empty() && word.len() <= 256 {
            if let Err(i) = self.lengths.binary_search(&word.len()) {
                self.lengths.insert(i, word.len());
            }
            self.words.insert(word, reading);
        }
    }

    fn style(&mut self, index: usize, enable: bool) {
        let slot = &mut self.effects[index];
        if enable {
            slot.get_or_insert(self.at);
        } else if let Some(start) = slot.take().filter(|&s| s < self.at) {
            self.line.effects.push(Effect {
                kind: STYLES[index].into(), start, end: self.at, value: "true".into(),
            });
        }
    }

    fn control(&mut self, kind: &str, value: &str) {
        let mut control = Control::new(self.at, kind);
        control.value = Some(value.into());
        self.line.controls.push(control);
    }

    fn tag(&mut self, tag: &'a str, after: &'a str) -> bool {
        let tag = tag.trim_end();
        let (key, arg) = if tag.get(..4).is_some_and(|s| s.eq_ignore_ascii_case("ruby")) && tag.contains(',') {
            tag.split_at(4)
        } else if tag.get(..1).is_some_and(|s|
            s.eq_ignore_ascii_case("c") && tag.len() == 7 ||
            s.eq_ignore_ascii_case("t") && tag.as_bytes().get(1).is_some_and(u8::is_ascii_digit)) {
            tag.split_at(1)
        } else {
            tag.split_once([' ', '\t']).unwrap_or((tag, ""))
        };
        let arg = arg.trim_start();
        match key.to_ascii_lowercase().as_str() {
            "/" => self.literal = true,
            "b" | "/b" => self.style(0, !key.starts_with('/')),
            "i" | "/i" => self.style(1, !key.starts_with('/')),
            "l" if self.effects[2].is_some() => {}
            "l" => {
                // Link ink is a runtime option. Do not apply the outer colour to it.
                self.style(2, true);
                self.colors.push(None);
            }
            "/l" if self.effects[2].is_none() => {}
            "/l" => {
                self.style(2, false);
                self.colors.pop();
            }
            "c" if arg.len() == 6 && arg.bytes().all(|b| b.is_ascii_hexdigit()) => {
                self.colors.push(Some(format!("#{}", arg.to_ascii_lowercase())));
            }
            "/c" => { self.colors.pop(); }
            "cr" => self.control("cursor", "left"),
            // Reveal delay in character intervals, not milliseconds.
            "t" if arg.parse::<u32>().is_ok() => self.control("delay", arg),
            "ruby" => {
                if let Some((word, reading)) = arg.split_once(',') {
                    self.define(word, reading);
                }
            }
            "/r" => {}
            "r" => self.inline(after, arg),
            _ if key.get(..1).is_some_and(|k| k.eq_ignore_ascii_case("r"))
                && !key[1..].is_ascii() && arg.is_empty() => self.inline(after, &key[1..]),
            _ => return false,
        }
        true
    }

    fn inline(&mut self, after: &'a str, reading: &'a str) {
        if let Some((word, close)) = after.split_once('<') {
            if close.get(..3).is_some_and(|s| s.eq_ignore_ascii_case("/r>")) {
                self.define(word, reading);
            }
        }
    }

    fn append(&mut self, mut s: &str) {
        let start = self.at;
        self.line.text.push_str(s);
        while !s.is_empty() {
            let found = self.lengths.iter().rev().find_map(|&len| {
                let word = s.get(..len)?;
                self.words.get(word).map(|r| (word, *r))
            });
            if let Some((word, reading)) = found {
                let end = self.at + word.encode_utf16().count();
                self.line.readings.push(RubySpan { start: self.at, end, reading: reading.into() });
                self.line.ruby.push([word.into(), reading.into()]);
                s = &s[word.len()..];
                self.at = end;
            } else {
                let c = s.chars().next().unwrap();
                self.at += c.len_utf16();
                s = &s[c.len_utf8()..];
            }
        }
        if let Some(Some(color)) = self.colors.last().filter(|_| self.at > start) {
            match self.line.colors.last_mut() {
                Some(last) if last.end == start && &last.color == color => last.end = self.at,
                _ => self.line.colors.push(ColorSpan { start, end: self.at, color: color.clone() }),
            }
        }
    }
}

pub(super) fn displayed(raw: &str) -> Line {
    layout(raw, false)
}

fn layout(raw: &str, bold: bool) -> Line {
    let mut rest = raw.trim();
    if !bold && !rest.contains('<') {
        return Line { text: rest.into(), ..Default::default() };
    }
    let mut layout = Layout::default();
    if bold { layout.style(0, true); }
    while let Some((before, body)) = rest.split_once('<') {
        layout.append(before);
        rest = body;
        if let Some(end) = body.find(['<', '>']) {
            if body.as_bytes()[end] == b'>' {
                rest = &body[end + 1..];
                if std::mem::take(&mut layout.literal) || !layout.tag(&body[..end], rest) {
                    layout.append("<");
                    layout.append(&body[..=end]);
                }
                continue;
            }
        }
        layout.append("<");
    }
    layout.append(rest);
    for i in 0..STYLES.len() { layout.style(i, false); }
    layout.line.effects.sort_by_key(|s| s.start);
    layout.line
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nested_styles_follow_displayed_utf16_offsets() {
        let row = displayed("🌙<c112233><B>星<i>光</i></B><C aabbcc>と</c><l>空</l>色</c><cr><t3>日");
        assert_eq!(row.text, "🌙星光と空色日");
        let colors: Vec<_> = row.colors.iter().map(|s| (s.start, s.end, s.color.as_str())).collect();
        assert_eq!(colors, [(2,4,"#112233"),(4,5,"#aabbcc"),(6,7,"#112233")]);
        let styles: Vec<_> = row.effects.iter().map(|s| (s.start, s.end, s.kind.as_str())).collect();
        assert_eq!(styles, [(2,4,"bold"),(3,4,"italic"),(5,6,"link")]);
        let controls: Vec<_> = row.controls.iter().map(|c| (c.at,c.kind.as_str(),c.value.as_deref())).collect();
        assert_eq!(controls, [(7,"cursor",Some("left")),(7,"delay",Some("3"))]);
    }

    #[test]
    fn window_bold_is_a_default_and_inline_changes_win() {
        let raw = "前</b>続<b>太</b>終";
        for (enabled, expected) in [
            (true, vec![(0,1,"true"),(1,2,"false"),(2,3,"true"),(3,4,"false")]),
            (false, vec![(0,2,"false"),(2,3,"true"),(3,4,"false")]),
        ] {
            let mut row = displayed(raw);
            apply_bold(&mut row, raw, enabled);
            let runs: Vec<_> = row.effects.iter().map(|e| (e.start, e.end, e.value.as_str())).collect();
            assert_eq!(runs, expected);
        }
    }

    #[test]
    fn ruby_is_local_longest_first_and_can_be_redefined() {
        let row = displayed("<ruby 空,そら><ruby空色,そらいろ>空色<R\tくう>空</R>空");
        assert_eq!(row.text, "空色空空");
        let spans: Vec<_> = row.readings.iter().map(|s| (s.start, s.end, s.reading.as_str())).collect();
        assert_eq!(spans, [(0,2,"そらいろ"),(2,3,"くう"),(3,4,"くう")]);
        assert!(displayed("空").readings.is_empty());
        let broken = displayed("</><b>空</><unknown><R くう>雲");
        assert_eq!(broken.text, "<b>空<unknown>雲");
        assert!(broken.effects.is_empty() && broken.readings.is_empty());
        assert_eq!(displayed("霧<未完").text,"霧<未完");
    }
}
