// SPDX-License-Identifier: GPL-3.0-or-later
//! Artemis message and selection instructions, with their inline or indexed language tables.
mod lua;
use crate::model::{ColorSpan, Kind, RubySpan};
use crate::{Choice, ChoiceOption, Line, Result, Script, ScriptParser};
use lua::Value;

pub struct Ast;

fn message(data: &Value, lang: &str) -> Option<Line> {
    let slot = data.get(lang)?;
    let mut line = Line::default();
    let name = slot.get("name").or_else(|| data.get("name"));
    line.speaker = name.and_then(|n| n.attr("name").or_else(|| n.tag().filter(|&s| s != "name")))
        .filter(|s| !s.is_empty()).map(str::to_owned);
    line.kind = Some(if line.speaker.is_some() { Kind::Dialogue } else { Kind::Narration });
    let mut offset = 0;
    for page in slot.items() {
        if !line.text.is_empty() { line.text.push('\n'); offset += 1; }
        let mut ink: Option<String> = None;
        let mut sizes = vec![None::<u32>];
        let mut ruby: Option<(usize,usize,&str)> = None;
        for token in page.items() {
            if let Some(s) = token.string() {
                let start = offset;
                line.text.push_str(s);
                offset += s.encode_utf16().count();
                if let Some(n) = sizes.last().copied().flatten().filter(|_|start<offset) {
                    line.effects.push(crate::model::Effect{start,end:offset,kind:"size".into(),value:n.to_string()});
                }
                if let Some(color) = &ink {
                    if let Some(span) = line.colors.last_mut().filter(|r| r.end == start && r.color == *color) {
                        span.end = offset;
                    } else { line.colors.push(ColorSpan {start,end:offset,color:color.clone()}); }
                }
            } else {
                match token.tag() {
                    Some("font") => {
                        ink = token.attr("color").and_then(crate::kirikiri::ks::color_of);
                        sizes.push(token.attr("size").map(|s| s.parse().ok()).unwrap_or(*sizes.last().unwrap()));
                    }
                    Some("/font") => {ink=None; if sizes.len()>1 {sizes.pop();}}
                    Some("ruby") => ruby = token.attr("text").map(|s| (offset,line.text.len(),s)),
                    Some("/ruby") => if let Some((start,byte,reading)) = ruby.take() {
                        if start < offset {
                            line.ruby.push([line.text[byte..].into(),reading.into()]);
                            line.readings.push(RubySpan {start,end:offset,reading:reading.into()});
                        }
                    },
                    _ => {}
                }
            }
        }
    }
    let voice = data.get("vo").and_then(|v| v.items().find(|i| i.tag() == Some("vo")));
    if let Some(v) = voice {
        line.voice_owner = v.attr("ch").filter(|s| !s.is_empty()).map(str::to_owned);
        line.voice = v.attr("file").map(|f| v.attr("ch").filter(|s| !s.is_empty()).map_or_else(|| f.into(), |ch| format!("{ch}/{f}")));
    }
    (!line.text.trim().is_empty()).then_some(line)
}

const LANGUAGES: [(&str,&str);3] = [("cn","zh-Hans"),("tw","zh-Hant"),("en","en")];

impl ScriptParser for Ast {
    fn parse(&self, name: &str, bytes: &[u8]) -> Result<Option<Script>> {
        let Some(ast) = std::str::from_utf8(bytes).ok().and_then(lua::ast) else { return Ok(None) };
        let mut script = Script {name:name.into(),active:true,..Default::default()};
        // lang_00000 addresses text[1]; the command list controls whether the entry is actually displayed.
        let pool: std::collections::HashMap<_,_> = ast.get("text").into_iter().flat_map(Value::entries)
            .filter_map(|(k,v)| Some((k.as_deref()?.parse::<usize>().ok()?,v))).collect();
        for (ordinal,(key,block)) in ast.entries().iter().enumerate() {
            if matches!(key.as_deref(),Some("text"|"label")) { continue }
            let data = block.get("text").or_else(|| {
                let i = block.attr("lang")?.strip_prefix("lang_")?.parse::<usize>().ok()?;
                pool.get(&i.checked_add(1)?).copied()
            });
            let Some(data) = data else { continue };
            let source = key.clone().unwrap_or_else(|| ordinal.to_string());
            if block.items().any(|v| v.tag() == Some("text")) {
                if let Some(mut line) = message(data,"ja") {
                    line.index = script.lines.len() as u32;
                    line.id = format!("{name}#{source}");
                    for (slot, lang) in LANGUAGES {
                        if let Some(other) = message(data,slot) { line.langs.insert(lang.into(),other.text); }
                    }
                    script.lines.push(line);
                }
            }
            if let Some(menu) = data.get("select") {
                let targets: Vec<_> = block.items().filter(|v| v.tag()==Some("select")).filter_map(|v| v.attr("file")).collect();
                let labels: Vec<_> = menu.get("ja").into_iter().flat_map(Value::items).filter_map(Value::string).collect();
                if targets.is_empty() || labels.len() != targets.len() { continue }
                let mut options: Vec<_> = labels.iter().zip(targets).map(|(s,t)| ChoiceOption {
                    text:(*s).into(),target:Some(t.into()),..Default::default()
                }).collect();
                for (slot,lang) in LANGUAGES {
                    let translated: Vec<_> = menu.get(slot).into_iter().flat_map(Value::items).filter_map(Value::string).collect();
                    if translated.len() == options.len() {
                        for (o,s) in options.iter_mut().zip(translated) { o.langs.insert(lang.into(),s.into()); }
                    }
                }
                script.choices.push(Choice {id:format!("{name}@{source}"),after:script.lines.len() as i64-1,options,..Default::default()});
            }
        }
        Ok((!script.lines.is_empty() || !script.choices.is_empty()).then_some(script))
    }
}
