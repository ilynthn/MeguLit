// SPDX-License-Identifier: GPL-3.0-or-later
//! Source statements and compiled AST nodes feed the same track and display model.
mod compiled;
mod fields;
mod logical;
mod source;
mod text_fields;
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
    original_who: Option<String>,
    caption: bool,
    args: fields::Args,
    audio: Option<fields::Voice>,
}

struct Arm {
    label: String,
    target: Option<String>,
    condition: Option<String>,
    selection: Option<u64>,
}

enum Event {
    Say(Say),
    Menu(usize, Vec<Arm>, bool, Option<String>),
    Comment(usize, String),
    Voice(Option<fields::Voice>),
    Boundary,
    EnterIf,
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
    rich:bool,
    declarations:fields::Cast,
    windows: HashMap<String, Option<bool>>,
    events: Vec<Event>,
    cast: HashMap<String, Option<String>>,
    translations: Vec<(String, Say)>,
    strings: Vec<(String, String, String)>,
}

impl Document {
    fn character(&mut self,key:&str,expr:&str) {
        if self.rich || key=="extend" {
            if let Some(args)=fields::character(expr) { self.declarations.insert(key.into(),args); }
            else { self.declarations.remove(key); }
        }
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

// Only a translate declaration names a track. The folder, interface,
// character names and voice files are not evidence of a dialogue language.
fn locale(name: &str) -> Option<String> {
    static ALIASES: std::sync::LazyLock<HashMap<String,String>> = std::sync::LazyLock::new(|| {
        let groups: HashMap<String,Vec<String>> = serde_json::from_str(
            include_str!("../../../services/original-engines/renpy-languages.json")
        ).expect("Ren'Py translation aliases");
        let mut aliases = HashMap::new();
        for (code, names) in groups {
            for key in names { aliases.insert(key,code.clone()); }
            aliases.insert(code.to_ascii_lowercase(),code);
        }
        aliases
    });
    if name.is_empty() || name.eq_ignore_ascii_case("none") { return None; }
    let key = name.to_ascii_lowercase().replace('_', "-");
    // Keep unrecognized tracks distinct until the service can observe their
    // text. A project-defined name must never become a language declaration.
    Some(ALIASES.get(&key).cloned().unwrap_or_else(||format!("?{name}")))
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

#[cfg(test)]
fn txt(rest:&str) -> Option<Line> { display(rest,false) }

fn display(mut rest: &str, fields:bool) -> Option<Line> {
    let mut line = Line::default();
    let mut colors = Vec::new();
    let mut color_start = 0;
    let mut styles: Vec<(&str,usize,&str)> = Vec::new();
    let mut ruby = None;
    let mut ruby_end = None;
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
        if rest.starts_with('[') {
            if !fields {return None;}
            rest=text_fields::reference(&mut line,units,rest)?;
            continue;
        }
        if fields && rest.starts_with('【') {
            if let Some(after)=text_fields::brackets(&mut line,&mut units,rest) {
                rest=after;
                continue;
            }
        }
        if let Some((tag, after)) = rest.strip_prefix('{').and_then(|s| s.split_once('}')) {
            rest = after;
            if fields {
                if tag=="done" {line.backlog=Some(false);break;}
                // Only a standalone {clear} in monologue mode is an NVL
                // command. The source lexer or compiled AST emits it.
                if tag=="clear" {continue;}
            }
            if text_fields::control(&mut line,&mut units,tag,fields) {continue;}
            match tag {
                "clear" => line.controls.push(crate::model::Control::new(units, "clear")),
                "b" | "i" | "u" | "s" => styles.push((tag,units,"true")),
                _ if tag.starts_with("size=") => styles.push(("size",units,&tag[5..])),
                "/b" | "/i" | "/u" | "/s" | "/size" => {
                    if let Some(i) = styles.iter().rposition(|s| s.0 == &tag[1..]) {
                        let (key,start,value) = styles.remove(i);
                        add_style(&mut line, key, start, units, value);
                    }
                }
                "rb" => {ruby = Some((line.text.len(), units, line.refs.len())); ruby_end=None;},
                "/rb" if fields => ruby_end=Some(units),
                "rt" | "art" => {
                    let close = if tag == "rt" { "{/rt}" } else { "{/art}" };
                    let (reading, tail) = rest.split_once(close)?;
                    if fields {
                        // A reference has unknown width. A reading for
                        // it must not attach to an adjacent literal.
                        let mark=match ruby.take() {
                            Some((byte,start,count)) if ruby_end.is_none_or(|end|end==units)=>
                                (count==line.refs.len()).then_some((byte,start)),
                            _ if line.refs.last().is_some_and(|r|r.end==units)=>None,
                            _=>line.text.char_indices().next_back().filter(|(_,c)|*c!='\n')
                                .map(|(b,c)|(b,units-c.len_utf16())),
                        };
                        if let Some((byte,start))=mark {
                            let base=line.text[byte..].to_owned();
                            text_fields::ruby(&mut line,start,&base,reading);
                        }
                    } else if let Some((byte, start,_)) = ruby.take() {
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
    (!line.text.trim().is_empty() || !line.refs.is_empty()).then_some(line)
}

#[derive(Clone, Default, PartialEq, Eq)]
struct Details {
    who:String,
    voice:Option<fields::Voice>,
    args:fields::Args,
}

// An untranslated continuation must resume the original, even if the
// previous row displayed a translation. Keep each script's own raw tags.
#[derive(Default)]
struct Continuations {
    original:Option<fields::Delivery>,
    japanese:Option<fields::Delivery>,
}

// Only this track's own extend command may carry a preceding segment.
// A translation can start a new sentence where another language continues.
fn paired_text(raw:&str, append:bool, previous:Option<&str>, fields:bool) -> Option<String> {
    let text=display(raw,fields)?.text;
    if !append {return Some(text);}
    let prefix=previous?;
    if prefix.len().saturating_add(text.len())>fields::MAX_DELIVERY {return None;}
    Some(format!("{prefix}{text}"))
}

#[derive(Clone,PartialEq,Eq)]
struct Translation {
    text:String,
    extend:bool,
}

#[derive(Default)]
struct Track {
    ids: HashMap<String, Option<Translation>>,
    sources: HashMap<(String, String), Option<String>>,
    pairs: HashMap<(String, String), Option<Translation>>,
    id_details: HashMap<String,Option<Details>>,
}

fn remember<K: std::hash::Hash + Eq, V:Clone+PartialEq>(map: &mut HashMap<K, Option<V>>, key: K, item: &V) {
    let value = map.entry(key).or_insert_with(|| Some(item.clone()));
    if value.as_ref()!=Some(item) { *value = None; }
}

impl Track {
    fn put(&mut self, s: Say, rich:bool) {
        // A translation unit may supply its own character and voice.
        // Keep conflicting metadata unknown without losing a unique text.
        if s.id.is_empty() {return;}
        let translation=Translation {text:s.text,extend:s.who=="extend"};
        if !s.original.is_empty() {
            let who=s.original_who.unwrap_or_else(||s.who.clone());
            let pair=(who,s.original);
            remember(&mut self.sources, pair.clone(), &s.id);
            remember(&mut self.pairs, pair, &translation);
        }
        if rich {
            let details=Details {who:s.who,voice:s.audio,args:s.args};
            remember(&mut self.id_details,s.id.clone(),&details);
        }
        remember(&mut self.ids, s.id, &translation);
    }
    fn renamed(&self, s: &Say) -> Option<&Translation> {
        let key = (s.who.clone(), s.text.clone());
        if self.sources.get(&key)?.as_deref()? != s.id { return None; }
        self.get(s)
    }
    fn get(&self, s: &Say) -> Option<&Translation> {
        self.ids.get(&s.id).and_then(Option::as_ref)
    }
    fn alternative(&self, s: &Say) -> Option<&Translation> {
        if !s.id.is_empty() { return self.get(s); }
        // Several units may repeat the same line and agree on its text,
        // without providing a unique id for speaker and voice metadata.
        self.pairs.get(&(s.who.clone(),s.text.clone()))?.as_ref()
    }
}

// Recover an absent or stale id only when no local track recognizes it.
// A conflicting id is still a known id: never override it by matching text.
fn identify(s: &Say, tracks: &Tracks, renamed_ja: &Track) -> Option<String> {
    let pair = (s.who.clone(), s.text.clone());
    let mut ids = tracks.values().filter_map(|t|t.sources.get(&pair));
    let Some(first) = ids.next() else {
        // A changed id is only recoverable inside the matching script.
        if !s.id.is_empty() { return None; }
        return renamed_ja.sources.get(&pair)?.clone();
    };
    if ids.all(|id|id == first) { first.clone() } else { None }
}

type Strings = BTreeMap<String, HashMap<String, Option<String>>>;
type Tracks = BTreeMap<String, Track>;

fn scene(name: String, events: Vec<Event>, tracks: &Tracks, renamed_ja: &Track, strings: &Strings,
         cast: &HashMap<String, Option<String>>,gui:&window::Gui,windows:&HashMap<String,Option<bool>>,
    fields:bool,declarations:&fields::Cast) -> Option<Script> {
    let txt=|s:&str|display(s,fields);
    let ja = tracks.get("ja");
    // A partially localized file can contain several source languages.
    // Protect an already Japanese statement without suppressing its neighbors.
    let has_kana = |text: &str| text.chars().any(|c| matches!(c,
        'ぁ'..='ゖ' | 'ゝ'..='ゟ' | 'ァ'..='ヺ' | 'ヽ'..='ヿ' | 'ｦ'..='ﾝ'));
    let builtin_extend = !declarations.contains_key("extend");
    let japanese = |raw: &str| strings.get("ja")?.get(raw)?.as_deref();
    let menu_tracks = |raw: &str| strings.iter().filter_map(|(tag,map)| {
        if tag=="ja" {return None;}
        let value=txt(map.get(raw)?.as_deref()?)?;
        Some((tag.clone(),value.text))
    }).collect();
    let mut script = Script { name: name.clone(), active: true, ..Default::default() };
    let mut voice = None;
    let mut after = -1;
    let mut nvl_empty=false;
    let mut previous:Option<Continuations>=None;
    for event in events {
        match event {
            Event::Voice(s) => voice=s,
            Event::Boundary => {voice = None;nvl_empty=false;previous=None;}
            // An immediately preceding Say dominates the first arm. This
            // does not imply anything about the last speaker at the join.
            Event::EnterIf => {voice=None;nvl_empty=false;}
            Event::NvlClear => {nvl_empty=true;previous=None;}
            Event::Comment(at, text) => {
                script.lines.push(Line {
                    id: format!("{name}#{at}:comment"), index: script.lines.len() as u32,
                    kind: Some(Kind::Comment), text, ..Default::default()
                });
            }
            Event::Say(mut s) => {
                let base_audio=voice.take();
                if !s.caption && (s.id.is_empty() ||
                    (!tracks.values().any(|t|t.ids.contains_key(&s.id)) && renamed_ja.renamed(&s).is_none())) {
                    s.id=identify(&s,tracks,renamed_ja).unwrap_or_default();
                }
                let prior=previous.as_ref().and_then(|_|script.lines.get(after as usize));
                let before=previous.take().unwrap_or_default();
                let original=fields::Delivery::next(before.original,&s.who,&s.text,&s.args,builtin_extend && s.who=="extend");
                let base_jp = has_kana(&s.text);
                let unit = if base_jp || s.caption || s.id.is_empty() {None} else {
                    ja.and_then(|t| t.get(&s)).or_else(|| renamed_ja.renamed(&s))
                        .filter(|u|!builtin_extend || !u.extend || before.japanese.is_some())
                };
                let translated = if s.caption && !base_jp {japanese(&s.text)}
                    else {unit.map(|u|u.text.as_str())};
                let primary = translated.unwrap_or(&s.text);
                let localized=fields && translated.is_some() && !s.caption;
                let details=if localized {
                    let track=ja.filter(|t|t.get(&s).is_some()).unwrap_or(renamed_ja);
                    track.id_details.get(&s.id).and_then(Option::as_ref)
                } else {None};
                // Conflicting translations may agree on their text but not
                // on the speaker or audio. Do not fall back to the base tag.
                let ambiguous=localized && details.is_none();
                let audio=if localized {details.and_then(|d|d.voice.clone())} else {base_audio};
                let actor=original.as_ref().map_or(s.who.as_str(),|d|d.who.as_str());
                let who=details.map_or(actor,|d|&d.who);
                let args=details.map_or(&s.args,|d|&d.args);
                let japanese_line=if translated.is_none() || ambiguous {None} else {
                    fields::Delivery::next(before.japanese,who,primary,args,builtin_extend && unit.is_some_and(|u|u.extend))
                };
                let current=if translated.is_some() {japanese_line.as_ref()} else {original.as_ref()};
                if current.is_none() && !ambiguous {continue;}
                let who=current.map_or("?",|d|d.who.as_str());
                let key=if who.is_empty() {"narrator"} else {who};
                let actor=declarations.get(if who.starts_with('=') {"name_only"} else {key});
                let properties=current.filter(|_|fields).and_then(|d|fields::properties(actor,&d.args));
                let attrs=properties.as_deref();
                let text=current.map_or(primary,|d|d.text.as_str());
                let mode=windows.get(key).copied().unwrap_or_else(|| (key=="narrator" || key.starts_with('=')).then_some(false));
                let layout=mode.filter(|&nvl| !nvl || nvl_empty)
                    .and_then(|nvl|gui.layout(nvl,cast.get(key)==Some(&None)));
                let cleared=nvl_empty;
                if mode!=Some(false) {nvl_empty=false;}
                let Some(mut line) = txt(&fields::affixes(text,attrs,false)) else {continue;};
                line.layout=layout;
                line.window=mode.map(|nvl| crate::model::MessageWindow {
                    kind:Some(if nvl {"nvl"} else {"adv"}.into()), ..Default::default()
                });
                if !who.is_empty() && !who.starts_with('=') && (!fields || source::ident(who)) {
                    line.speaker_id=Some(who.to_owned());
                }
                line.lang=Some(if translated.is_some() {"ja"} else {"und"}.into());
                if translated.is_some() {
                    if let Some(raw)=original.as_ref().and_then(|d|txt(&d.text)) {
                        if raw.text!=line.text {line.aliases.push(raw.text.clone());}
                        line.source_text=Some(raw.text);
                    }
                }
                if s.caption {
                    line.langs=menu_tracks(&s.text);
                } else {
                    for (tag, track) in tracks {
                        if tag == "ja" { continue; }
                        let Some(alt)=track.alternative(&s) else {continue;};
                        let prefix=prior.and_then(|r|r.langs.get(tag)).map(String::as_str);
                        if let Some(text)=paired_text(&alt.text,builtin_extend && alt.extend,prefix,fields) {
                            line.langs.insert(tag.clone(),text);
                        }
                    }
                }
                let speaker=cast.get(who);
                let label=speaker.and_then(|v|v.as_deref()).or_else(||who.strip_prefix('='));
                let declared=attrs.filter(|_|!who.starts_with('=')).and_then(|a|a.get("name"));
                let supplied=declared.and_then(|name|fields::literal(name));
                let raw_name=if declared.is_some() {supplied.as_deref()} else {label};
                let name_line=raw_name.and_then(|name| {
                    let name=if localized {japanese(name).unwrap_or(name)} else {name};
                    txt(&fields::affixes(name,attrs,true))
                }).filter(|r|r.refs.is_empty());
                let name_color=name_line.as_ref().and_then(|r|match r.colors.as_slice() {
                    [span] if span.start==0 && span.end==r.text.encode_utf16().count()=>Some(span.color.clone()),
                    _=>None,
                });
                line.speaker=name_line.map(|r|if translated.is_none() || fields {r.text}
                    else {japanese(&r.text).unwrap_or(&r.text).to_owned()});
                let narration=declared.map_or_else(||
                    who.is_empty() || speaker==Some(&None) || (fields && who=="narrator" && speaker.is_none()),
                    |name|name=="None");
                line.kind=Some(if narration {Kind::Narration}else{Kind::Dialogue});
                line.index = script.lines.len() as u32;
                let tagged=audio.as_ref().is_some_and(|v|v.1);
                line.voice = audio.map(|v|v.0);
                if fields {
                    fields::apply(&mut line,key,actor.is_some(),attrs);
                    if name_color.is_some() && line.speaker.is_some() {line.speaker_color=name_color;}
                    if args.get("_call_done").is_some_and(|v|v=="False") {line.backlog=Some(false);}
                    if cleared && line.window.as_ref().and_then(|w|w.kind.as_deref())==Some("nvl") {
                        line.page=true;
                        line.controls.insert(0,crate::model::Control::new(0,"clear"));
                    }
                    if !tagged {line.voice_owner=None;}
                    if ambiguous {
                        line.speaker_id=None;
                        line.kind=Some(Kind::Unknown);
                    }
                }
                line.id = format!("{name}#{}:{}", s.at, line.index);
                after = line.index as i64;
                previous=Some(Continuations{original,japanese:japanese_line});
                script.lines.push(line);
            }
            Event::Menu(at,items,mut partial,menu_set) => {
                voice = None;
                previous=None;
                partial|=menu_set.is_some();
                let options: Vec<_> = items.into_iter().filter_map(|Arm{label:raw,target,condition,selection}| {
                    let translated = if has_kana(&raw) { None } else { japanese(&raw) };
                    let Some(label) = txt(translated.unwrap_or(&raw)) else { partial = true; return None; };
                    if !label.refs.is_empty() {partial=true;return None;}
                    let mut option = ChoiceOption {text:label.text,target,..Default::default()};
                    option.lang=Some(if translated.is_some() {"ja"} else {"und"}.into());
                    if translated.is_some() {option.source_text=txt(&raw).map(|r|r.text);}
                    if fields {
                        option.target_kind=option.target.as_ref().map(|_|"label");
                        option.conditional=condition.is_some() || menu_set.is_some();
                        option.selection=selection;
                        option.set_expression=menu_set.clone().filter(|s|s!="?");
                        option.condition=condition.filter(|s|s!="?");
                        option.colors=label.colors;
                        option.effects=label.effects;
                        option.controls=label.controls;
                        option.readings=label.readings;
                        option.ruby=label.ruby;
                    }
                    option.langs=menu_tracks(&raw);
                    Some(option)
                }).collect();
                if !options.is_empty() {
                    script.choices.push(Choice { id: format!("{name}#{at}/menu"), after, options, partial, ..Default::default() });
                }
            }
        }
    }
    let body=script.lines.iter().any(|r| matches!(r.kind, Some(Kind::Dialogue | Kind::Narration)));
    (body || !script.choices.is_empty()).then_some(script)
}

pub fn parse(input: impl BufRead) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    parse_mode(input,false)
}

pub fn parse_fields(input: impl BufRead) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    parse_mode(input,true)
}

fn parse_mode(mut input: impl BufRead, fields:bool) -> Result<Vec<Script>, Box<dyn std::error::Error>> {
    let mut files = BTreeMap::new();
    let mut cast = HashMap::new();
    let mut people=fields::Cast::new();
    let mut tracks: HashMap<String, Tracks> = HashMap::new();
    let mut renamed_ja = Track::default();
    let mut strings = Strings::new();
    let mut gui=window::Gui::default();
    let mut windows=HashMap::new();
    while !input.fill_buf()?.is_empty() {
        let path = String::from_utf8(crate::frame::read(&mut input)?)?;
        let data = crate::frame::read(&mut input)?;
        let (name, doc) = if path.ends_with(".rpyc") {
            let Ok(doc) = compiled::document(&data,fields) else { continue };
            (path.trim_end_matches('c'), doc)
        } else {
            let text=crate::text::decode(&data);
            if !path.starts_with("tl/") {gui.read(&text);}
            (path.as_str(), source::document(&text,fields))
        };
        let mirror = name.strip_prefix("tl/").and_then(|p| p.split_once('/'));
        let base = mirror.map(|(_, p)| p).unwrap_or(name);
        for (lang, say) in doc.translations {
            if let Some(tag) = locale(&lang) {
                if tag == "ja" { renamed_ja.put(say.clone(),fields); }
                tracks.entry(base.into()).or_default().entry(tag).or_default().put(say,fields);
            }
        }
        for (lang, old, new) in doc.strings {
            if let Some(tag) = locale(&lang) {
                if !new.is_empty() { remember(strings.entry(tag).or_default(), old, &new); }
            }
        }
        if mirror.is_none() { people.extend(doc.declarations);cast.extend(doc.cast);windows.extend(doc.windows); files.insert(name.to_owned(), doc.events); }
    }
    let empty = Tracks::new();
    let declarations=people.keys().map(|k|(k.clone(),fields::resolve(&people,k))).collect();
    Ok(files.into_iter().filter_map(|(name, events)| {
        let local = tracks.get(&name).unwrap_or(&empty);
        scene(name, events, local, &renamed_ja, &strings, &cast,&gui,&windows,fields,&declarations)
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

    fn read_tracks(files: &[(&str, &str)], fields: bool) -> Vec<Script> {
        let mut frames = Vec::new();
        for &(name, source) in files {
            for value in [name, source] {
                frames.extend_from_slice(&(value.len() as u32).to_le_bytes());
                frames.extend_from_slice(value.as_bytes());
            }
        }
        parse_mode(std::io::Cursor::new(frames), fields).unwrap()
    }

    #[test]
    fn japanese_translation_ids_do_not_depend_on_neighboring_dialogue() {
        use std::fmt::Write;
        let mut japanese = String::from("label start:\n");
        let mut chinese = String::new();
        let mut translations = String::new();
        for i in 0..3000 {
            writeln!(japanese, "    \"今日は晴れだね。 {i}\" id msg_{i}").unwrap();
        }
        for i in 3000..3300 {
            writeln!(chinese, "    \"你现在要去哪里？ {i}\" id msg_{i}").unwrap();
            writeln!(translations, "translate japanese msg_{i}:\n    # \"你现在要去哪里？ {i}\"\n    \"明日どこへ行くの？ {i}\"\n").unwrap();
        }
        let mixed = format!("{japanese}{chinese}");
        let separate = format!("label next:\n{chinese}");
        for fields in [false, true] {
            for files in [
                vec![("script.rpy", mixed.as_str()), ("tl/japanese/script.rpy", &translations)],
                vec![("a.rpy", &japanese), ("b.rpy", &separate), ("tl/japanese/b.rpy", &translations)],
            ] {
                let scripts = read_tracks(&files, fields);
                let lines: Vec<_> = scripts.iter().flat_map(|s| &s.lines).collect();
                assert_eq!(lines.len(), 3300);
                assert_eq!(lines.iter().filter(|l| l.source_text.is_some()).count(), 300);
                for (i, line) in lines.iter().enumerate() {
                    if i < 3000 {
                        assert_eq!(line.text, format!("今日は晴れだね。 {i}"));
                    } else {
                        assert_eq!(line.lang.as_deref(), Some("ja"));
                        assert_eq!(line.text, format!("明日どこへ行くの？ {i}"));
                        assert_eq!(line.source_text.as_ref().unwrap(), &format!("你现在要去哪里？ {i}"));
                    }
                }
            }
        }
    }

    #[test]
    fn japanese_menu_keys_are_selected_per_caption_and_option() {
        let source = "label start:\n    \"今日は晴れだね。\"\n    \"出発だ。\"\n    menu:\n        \"你要去哪里？\"\n        \"回家吧\":\n            pass\n        \"待って\":\n            pass\n";
        let translations = "translate japanese strings:\n    old \"你要去哪里？\"\n    new \"どこへ行く？\"\n    old \"回家吧\"\n    new \"帰ろう\"\n    old \"待って\"\n    new \"置換しない\"\n";
        let scripts = read_tracks(&[("script.rpy", source), ("tl/japanese/script.rpy", translations)], true);
        let scene = &scripts[0];
        let caption = scene.lines.last().unwrap();
        assert_eq!(caption.text, "どこへ行く？");
        assert_eq!(caption.source_text.as_deref(), Some("你要去哪里？"));
        let options = &scene.choices[0].options;
        assert_eq!(options[0].text, "帰ろう");
        assert_eq!(options[0].source_text.as_deref(), Some("回家吧"));
        assert_eq!(options[1].text, "待って");
        assert!(options[1].source_text.is_none());
    }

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
    fn unresolved_readings_never_annotate_an_adjacent_literal() {
        let line=display("空[name]{rt}なまえ{/rt}と{rb}人[id]{/rb}{rt}ひと{/rt}星{rt}[reading]{/rt}",true).unwrap();
        assert_eq!(line.text,"空と人星");
        assert_eq!(line.refs.len(),2);
        assert!(line.readings.is_empty());
        let escaped=display("【【字】と【括弧】と【音|おと】",true).unwrap();
        assert_eq!(escaped.text,"【字】と【括弧】と音");
        assert_eq!(escaped.readings[0].start,9);
    }

    #[test]
    fn controls_apply_to_the_visible_segment_only() {
        let line=display("次{p=1.5}の{fast}行{w=.005}{clear}です{done}あと",true).unwrap();
        assert_eq!(line.text,"次\nの行です");
        assert_eq!(line.backlog,Some(false));
        assert_eq!(line.controls.len(),2);
        assert_eq!(line.controls[0],crate::model::Control::new(3,"fast"));
        assert_eq!(line.controls[1].value.as_deref(),Some("5ms"));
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
