// SPDX-License-Identifier: GPL-3.0-or-later
//! Per-box AST fields for explicit script reads. Only commands can present a
//! resource. A pool entry by itself does not define a line or a branch.
use super::{lua, render, Value, LANGUAGES};
use crate::model::{Kind, VoiceTrack};
use crate::{Choice, ChoiceOption, Line, Result, Script};
use std::collections::HashMap;

fn push(script: &mut Script, key: &str, mut row: Line) {
    row.index = script.lines.len() as u32;
    row.id = format!("{}#{key}",script.name);
    script.lines.push(row);
}

fn nonempty(s: &str) -> bool { !s.trim().is_empty() }

fn name(line: &mut Line, data: &Value, slot: &Value, page: &Value, count: usize) {
    let local = page.get("name");
    let shared = slot.get("name").or_else(||data.get("name"));
    let Some(table) = local.or(shared) else {
        line.kind = Some(Kind::Narration);
        return;
    };
    // An entry name cannot identify several independent boxes. Do not
    // silently copy one character to them all, or label them as narration.
    line.kind = Some(Kind::Unknown);
    if (shared.is_some() && (local.is_some() || count!=1)) ||
        (slot.get("name").is_some() && data.get("name").is_some()) { return; }
    let (id, display) = if slot.get("name").is_some() && table.tag()==Some("name") {
        (None,table.attr("text").or_else(||table.attr("name")))
    } else if let Some(first) = table.items().next() {
        let last = table.items().last().and_then(Value::string);
        (local.and_then(|_|first.string()),last)
    } else {
        let id = table.attr("name");
        let display = if table.get("ja").is_some() {table.attr("ja")} else {id};
        (id,display)
    };
    line.speaker_id = id.filter(|s|nonempty(s)).map(str::to_owned);
    line.speaker = display.filter(|s|nonempty(s)).map(str::to_owned);
    if line.speaker.is_some() || line.speaker_id.is_some() { line.kind = Some(Kind::Dialogue); }
}

fn voices(line: &mut Line, layer: &Value) {
    let mut complete = true;
    for vo in layer.items().filter(|v|v.tag()==Some("vo")) {
        let Some(file) = vo.attr("file").filter(|s|nonempty(s)) else {
            complete = false;
            continue;
        };
        let owner = vo.attr("ch").filter(|s|nonempty(s));
        line.voice_tracks.push(VoiceTrack {
            voice:owner.map_or_else(||file.into(),|ch|format!("{ch}/{file}")),
            voice_owner:owner.map(str::to_owned),channel:None
        });
    }
    if let [track] = line.voice_tracks.as_slice() {
        if complete {
            line.voice = Some(track.voice.clone());
            line.voice_owner = track.voice_owner.clone();
        }
    }
}

fn boxes(script: &mut Script, key: &str, data: &Value) {
    let Some(slot) = data.get("ja") else { return };
    let count = slot.items().count();
    let translated: Vec<_> = LANGUAGES.into_iter().filter_map(|(tag,lang)| {
        let pages: Vec<_> = data.get(tag)?.items().collect();
        (pages.len()==count).then_some((lang,pages))
    }).collect();
    for (i,page) in slot.items().enumerate() {
        let mut line = Line::default();
        if render(&mut line,page,0,true).is_none() { continue; }
        if !nonempty(&line.text) && line.refs.is_empty() { continue; }
        name(&mut line,data,slot,page,count);
        if !nonempty(&line.text) { line.kind = Some(Kind::Template); }
        if let Some(layer) = page.get("vo").or_else(||data.get("vo").filter(|_|count==1)) {
            voices(&mut line,layer);
        }
        for (lang,pages) in &translated {
            let mut other = Line::default();
            if render(&mut other,pages[i],0,true).is_some() && nonempty(&other.text) && other.refs.is_empty() {
                line.langs.insert((*lang).into(),other.text);
            }
        }
        push(script,&format!("{key}.{i}"),line);
    }
}

fn attribute<'a>(cmd: &'a Value, field: &str, tag: &str) -> Option<&'a str> {
    let localized = cmd.get(&format!("{field}_{tag}"));
    let short = cmd.get(tag).filter(|_|field=="text");
    if localized.is_some() && short.is_some() { return None; }
    // A default may stand in for Japanese, but is not evidence of a
    // separate translation (it may even be a command placeholder).
    localized.or(short).or_else(||cmd.get(field).filter(|_|tag=="ja"))?.string().filter(|s|nonempty(s))
}

fn localized_line(script: &mut Script, key: &str, op: &Value, field: &str, kind: Kind) {
    let Some(s) = attribute(op,field,"ja") else { return };
    let mut row = Line {text:s.into(),kind:Some(kind),..Default::default()};
    for (tag,lang) in LANGUAGES {
        if let Some(other) = attribute(op,field,tag).filter(|&t|t!=s) {
            row.langs.insert(lang.into(),other.into());
        }
    }
    push(script,key,row);
}

fn choices(script: &mut Script, key: &str, block: &Value, menu: Option<&Value>, direct: bool) {
    // The final {"select",name=...} dispatches the menu and has no caption.
    let commands: Vec<_> = block.items().filter(|op| op.tag()==Some("select") &&
        (op.get("file").is_some() || op.get("text").is_some() || op.get("text_ja").is_some() || op.get("ja").is_some())).collect();
    let mut options = Vec::new();
    let mut partial = false;
    if let Some(menu) = menu {
        let captions: Vec<_> = menu.get("ja").unwrap_or(menu).items().collect();
        let aligned = commands.len()==captions.len();
        let translated: Vec<_> = LANGUAGES.into_iter().filter_map(|(tag,lang)| {
            let list: Vec<_> = menu.get(tag)?.items().collect();
            (list.len()==captions.len()).then_some((lang,list))
        }).collect();
        for (i,caption) in captions.iter().enumerate() {
            let Some(s) = caption.string().filter(|s|nonempty(s)) else {partial=true;continue};
            let target = commands.get(i).filter(|_|aligned).and_then(|v|v.attr("file")).filter(|s|nonempty(s));
            let mut option = ChoiceOption {text:s.into(),target:target.map(str::to_owned),..Default::default()};
            for (lang,list) in &translated {
                if let Some(other) = list[i].string().filter(|v|nonempty(v)) {
                    option.langs.insert((*lang).into(),other.into());
                }
            }
            options.push(option);
        }
    } else if direct {
        for (i,op) in commands.iter().enumerate() {
            let Some(s) = attribute(op,"text","ja") else { partial=true; continue };
            let target = op.attr("file").filter(|v|nonempty(v)).map(str::to_owned);
            let mut option = ChoiceOption {text:s.into(),target,..Default::default()};
            for (tag,lang) in LANGUAGES {
                if let Some(other) = attribute(op,"text",tag).filter(|&v|v!=s) {
                    option.langs.insert(lang.into(),other.into());
                }
            }
            localized_line(script,&format!("{key}.mw{i}"),op,"mw",Kind::Ui);
            options.push(option);
        }
    }
    if !options.is_empty() {
        script.choices.push(Choice {id:format!("{}@{key}",script.name),after:script.lines.len() as i64-1,options,partial,..Default::default()});
    }
}

pub fn parse_fields(name: &str, bytes: &[u8]) -> Result<Option<Script>> {
    let Some(ast) = std::str::from_utf8(bytes).ok().and_then(|s|lua::ast(s,true)) else { return Ok(None) };
    let mut script = Script {name:name.into(),active:true,..Default::default()};
    let mut pool = HashMap::new();
    let mut has_selection = false;
    for (_,table) in ast.entries().iter().filter(|(k,_)|k.as_deref()==Some("text")) {
        for (key,value) in table.entries() {
            has_selection |= value.get("select").is_some();
            if let Some(i) = key.as_ref().and_then(|k|k.parse::<usize>().ok()) {
                // Resolve only a unique language index. A repeated definition
                // depends on how the loader assembled the script.
                pool.entry(i).and_modify(|v|*v=None).or_insert(Some(value));
            }
        }
    }
    for (ordinal,(key,block)) in ast.entries().iter().enumerate() {
        if matches!(key.as_deref(),Some("text"|"label")) { continue }
        let data = block.get("text").or_else(|| {
            let i = block.attr("lang")?.strip_prefix("lang_")?.parse::<usize>().ok()?;
            *pool.get(&i.checked_add(1)?)?
        });
        let menu = block.get("select").or_else(||data?.get("select"));
        let mut opened = false;
        for (i,op) in block.items().enumerate() {
            let source = format!("{ordinal}.{i}");
            match op.tag() {
                Some("savetitle") => localized_line(&mut script,&source,op,"text",Kind::Title),
                Some("text") => if let Some(data) = data {boxes(&mut script,&source,data)},
                Some("select") if !opened => {
                    choices(&mut script,&source,block,menu,key.is_none() && !has_selection);
                    opened = true;
                }
                _ => {}
            }
        }
    }
    Ok((!script.lines.is_empty() || !script.choices.is_empty()).then_some(script))
}
