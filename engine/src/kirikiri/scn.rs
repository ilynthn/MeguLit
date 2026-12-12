// SPDX-License-Identifier: GPL-3.0-or-later
//! KiriKiri Z scene files (.scn PSB): every line with its speaker, voice and, in multilingual Steam releases, every
//! language of the release. Follows services/original-engines/cx-worker.cjs (textsOf / rubyOf).
//!
//! A text entry is `[name, display, [[speaker, text, length, plain, plain] per language], voices, ...]` in the
//! multilingual releases, or `[name, [[speaker, text, ...]], voices, ...]` in single-language ones. Ruby is written
//! `[reading]kanji`; a reading padded with full-width spaces spans several kanji. `\n` is a line break.

mod fields;
use super::psb;
use crate::model::{Choice, ChoiceOption, Line, Script};
use crate::{Result, ScriptParser};
use serde_json::Value;
use std::collections::BTreeMap;

pub struct ScnParser;

fn is_slots(v: &Value) -> bool {
    v.as_array().map_or(false, |a| a.iter().any(|s| s.as_array().map_or(false, |s| s.get(1).map_or(false, Value::is_string))))
}

/// Length in chars of a TextRender inline command at `i`, 0 when there is none. The game draws none of them: `%n;` `%n2;`
/// (ライムライト・レモネードジャム, 20 513 narration lines open with one), `%144;`, `%fＭＳ ゴシック;` / `%f$ハート$;`, `%p-1;`, `%D$vl1;`,
/// `%;`, colour `#00ffadd6;` / `#;`, and `%r` (style reset, no semicolon: `♥%r」`). A `%` or `#` that opens none of these is text.
fn inline_len(chars: &[char], i: usize) -> usize {
    match chars[i] {
        // %l…;…%l groups hold alternatives, not styling: left as written (core/language-tracks.cjs inlineAlternatives)
        '%' if chars.get(i + 1) == Some(&'l') => 0,
        '%' => {
            let mut j = i + 1;
            while j < chars.len() && j - i <= 40 && !matches!(chars[j], ';' | '%' | '\n' | '「' | '」' | '。') {
                j += 1;
            }
            if chars.get(j) == Some(&';') {
                return j - i + 1;
            }
            let reset = chars.get(i + 1) == Some(&'r') && !chars.get(i + 2).map_or(false, |c| c.is_ascii_alphanumeric());
            if reset { 2 } else { 0 }
        }
        '#' => {
            let hex = chars[i + 1..].iter().take_while(|c| c.is_ascii_hexdigit()).count();
            if (hex == 0 || hex == 6 || hex == 8) && chars.get(i + 1 + hex) == Some(&';') { hex + 2 } else { 0 }
        }
        _ => 0,
    }
}

/// Ruby markup and inline commands removed, `\n` as a real line break.
pub fn clean(s: &str) -> String { render(s,None) }

fn render(s: &str, mut details: Option<&mut Line>) -> String {
    let mut style=fields::Inline::default();
    let mut offset=0;
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let last_close=chars.iter().rposition(|&c|c==']');
    let mut i = 0;
    while i < chars.len() {
        match chars[i] {
            '\\' if details.is_some() && chars.get(i+1)==Some(&'[') => {
                i+=1;
                offset+=1;
                out.push('[');
            }
            '[' if details.is_none() || last_close.is_some_and(|last|i<last) => {
                while i < chars.len() && chars[i] != ']' {
                    i += 1;
                }
            }
            '\\' if chars.get(i + 1) == Some(&'n') => {
                i += 1;
                out.push('\n');
                offset+=1;
            }
            c => {
                let n = inline_len(&chars, i);
                if n > 0 {
                    if let Some(line)=details.as_deref_mut() { style.command(line,offset,&chars[i..i+n]); }
                    i += n;
                    continue;
                }
                offset+=c.len_utf16();
                out.push(c);
            }
        }
        i += 1;
    }
    if let Some(line)=details { style.finish(line,offset); }
    out
}

fn padded(r: &str) -> bool {
    let f = |c: char| c.is_whitespace() || c == '\u{3000}';
    r.starts_with(f) || r.ends_with(f)
}

fn has_kana(s: &str) -> bool {
    s.chars().any(|c| ('\u{3041}'..='\u{30ff}').contains(&c))
}

/// The game's own readings: `[し]志[な]那[つ]都荘` -> 志那都 / しなつ (neighbouring marks make one word).
pub fn ruby_of(s: &str) -> Vec<[String; 2]> { ruby_ranges(s,false).0 }

fn ruby_ranges(s: &str,detailed:bool) -> (Vec<[String; 2]>, Vec<crate::model::RubySpan>) {
    struct Mark {
        plain_start: usize,
        at: usize,
        end: usize,
        reading: String,
        base: char,
    }
    let chars: Vec<char> = s.chars().collect();
    let last_close=chars.iter().rposition(|&c|c==']');
    let mut marks = Vec::new();
    let mut i = 0;
    let mut offset = 0;
    while i < chars.len() {
        if detailed && chars[i]=='\\' && chars.get(i+1)==Some(&'[') {
            i+=2;
            offset+=1;
            continue;
        }
        if chars[i] == '[' && last_close.is_some_and(|last|i<last) {
            if let Some(close) = chars[i + 1..].iter().position(|&c| c == ']').map(|p| i + 1 + p) {
                // A ruby mark applies to one visible base character. Do
                // not assign the first character of a command or a break.
                if detailed && (close+1==chars.len() || chars[close+1]=='['
                    || chars[close+1]=='\\' && matches!(chars.get(close+2),Some('n'|'['))
                    || inline_len(&chars,close+1)>0) {
                    i=close+1;
                    continue;
                }
                if close + 1 < chars.len() {
                    marks.push(Mark { plain_start:offset, at: i, end: close + 2, reading: chars[i + 1..close].iter().collect(), base: chars[close + 1] });
                    offset += chars[close + 1].len_utf16();
                    i = close + 2;
                    continue;
                }
            }
        }
        let skip = inline_len(&chars, i);
        if skip > 0 {
            i += skip;
            continue;
        }
        if chars[i] == '\\' && chars.get(i+1) == Some(&'n') { i += 1; }
        offset += chars[i].len_utf16();
        i += 1;
    }
    let mut ranges = Vec::new();
    let mut out = Vec::new();
    let mut k = 0;
    while k < marks.len() {
        let pad = padded(&marks[k].reading);
        let mut base = marks[k].base.to_string();
        let mut reading = marks[k].reading.clone();
        let mut j = k;
        while j + 1 < marks.len() && marks[j + 1].at == marks[j].end && padded(&marks[j + 1].reading) == pad {
            j += 1;
            base.push(marks[j].base);
            reading.push_str(&marks[j].reading);
        }
        if pad {
            reading.retain(|c| !(c.is_whitespace() || c == '\u{3000}'));
        }
        if has_kana(&reading) {
            let start = marks[k].plain_start;
            ranges.push(crate::model::RubySpan {start, end:start+base.encode_utf16().count(), reading:reading.clone()});
            out.push([base, reading]);
        }
        k = j + 1;
    }
    (out, ranges)
}

fn voice_of(t: &[Value]) -> Option<String> {
    for k in [3, 2] {
        if let Some(a) = t.get(k).and_then(Value::as_array) {
            if let Some(v) = a.iter().find_map(|x| x.get("voice").and_then(Value::as_str)) {
                return Some(v.to_string());
            }
        }
    }
    None
}

/// BCP 47 tags of the language slots: the document's own `languages` list, else by slot count.
fn lang_tags(root: &Value, slots: usize) -> Vec<String> {
    let norm = |s: &str| -> String {
        let l = s.to_ascii_lowercase().replace('-', "_");
        match l.as_str() {
            "ja" | "jp" | "jpn" | "japanese" => "ja",
            "en" | "eng" | "english" => "en",
            "cn" | "chs" | "sc" | "zh" | "zh_cn" | "zh_hans" | "schinese" => "zh-Hans",
            "tw" | "cht" | "tc" | "zh_tw" | "zh_hant" | "tchinese" => "zh-Hant",
            _ => return s.to_string(),
        }
        .to_string()
    };
    if let Some(list) = root.get("languages").and_then(Value::as_array) {
        let tags: Vec<String> = list.iter().filter_map(|v| v.as_str().map(norm).or_else(|| v.get("name").and_then(Value::as_str).map(norm))).collect();
        if tags.len() >= slots && slots > 0 {
            return tags;
        }
    }
    match slots {
        4 => vec!["ja", "en", "zh-Hans", "zh-Hant"],
        3 => vec!["ja", "zh-Hans", "zh-Hant"],
        2 => vec!["ja", "en"],
        _ => vec!["ja"],
    }
    .into_iter()
    .map(String::from)
    .collect()
}

fn string_at(v: &Value, i: usize) -> Option<String> {
    v.get(i).and_then(Value::as_str).filter(|s| !s.is_empty()).map(String::from)
}

fn str_in(a: &[Value], i: usize) -> Option<String> {
    a.get(i).and_then(Value::as_str).filter(|s| !s.is_empty()).map(String::from)
}

/// Saved, already decoded scene files use the same field reader as XP3.
pub fn scene_fields(name:&str,data:&[u8])->Option<Script> {
    if !psb::is_psb(data) {return None;}
    let doc=psb::parse(data).ok()?;
    ScnParser::from_doc_mode(name,&doc.root,true)
}

impl ScnParser {
    pub fn from_doc(entry: &str, root: &Value) -> Option<Script> {
        Self::from_doc_mode(entry,root,false)
    }

    pub(super) fn from_doc_mode(entry:&str,root:&Value,fields:bool)->Option<Script> {
        let scenes = root.get("scenes")?.as_array()?;
        let name = root.get("name").and_then(Value::as_str).filter(|s| !s.is_empty()).unwrap_or(entry).to_string();
        let mut lines: Vec<Line> = Vec::new();
        let mut choices = Vec::new();
        let mut tags: Option<Vec<String>> = None;
        let mut title_at:Option<usize>=None;
        let mut after=-1;
        let mut number=0;
        for (seq,scene) in scenes.iter().enumerate() {
            if fields {
                if let Some(mut title)=fields::title(root,scene) {
                    if !title_at.is_some_and(|i|lines[i].text==title.text && lines[i].langs==title.langs) {
                        title.index=lines.len() as u32;
                        title.id=format!("{name}/title/{seq}");
                        title_at=Some(lines.len());
                        lines.push(title);
                    }
                }
            }
            for (t,state) in fields::messages(scene,fields) {
                let Some(t) = t.as_array() else { continue };
                let slot = [2,1].into_iter().find(|&i| t.get(i).is_some_and(is_slots));
                let mut line = Line::default();
                if let Some(slots) = slot.and_then(|i|t[i].as_array()) {
                    let tags = tags.get_or_insert_with(|| lang_tags(root, slots.len()));
                    let first = &slots[0];
                    let raw = first.get(1).and_then(Value::as_str).unwrap_or("");
                    line.text = render(raw,fields.then_some(&mut line));
                    (line.ruby, line.readings) = ruby_ranges(raw,fields);
                    // the speaker as shown: the slot's own name, else the entry's display name, else its name
                    let display = if slot==Some(2) { str_in(t, 1) } else { None };
                    // Null inherits the default. A literal empty name hides the plate.
                    let plate=first.get(0).and_then(Value::as_str)
                        .or_else(||if slot==Some(2){t[1].as_str()}else{None});
                    if !fields || plate!=Some("") {
                        line.speaker = string_at(first, 0).or(display).or_else(|| str_in(t, 0));
                    }
                    for (k, s) in slots.iter().enumerate().skip(1) {
                        if let Some(txt) = s.get(1).and_then(Value::as_str) {
                            if !txt.is_empty() {
                                line.langs.insert(tags.get(k).cloned().unwrap_or_else(|| format!("slot{}", k)), clean(txt));
                            }
                        }
                    }
                } else if let Some(s) = t.get(2).and_then(Value::as_str) {
                    line.text = render(s,fields.then_some(&mut line));
                    (line.ruby, line.readings) = ruby_ranges(s,fields);
                    line.speaker = str_in(t, 0);
                } else {
                    continue;
                }
                line.kind = Some(if line.speaker.is_some() { crate::model::Kind::Dialogue } else { crate::model::Kind::Narration });
                if fields {
                    fields::message(&mut line,t,slot.unwrap_or(2),state);
                } else {
                    line.voice = voice_of(t);
                    line.page = true;
                }
                line.index = lines.len() as u32;
                line.id = format!("{name}#{number}");
                number+=1;
                if line.role.as_deref()!=Some("notext") {
                    after=line.index as i64;
                }
                lines.push(line);
            }
            if let Some(sel) = scene.get("selects").and_then(Value::as_array) {
                let options: Vec<ChoiceOption> = sel
                    .iter()
                    .filter_map(|o| {
                        let text = o.get("text").and_then(Value::as_str)?;
                        let mut langs = BTreeMap::new();
                        if let Some(ls) = o.get("language").and_then(Value::as_array) {
                            let tags = lang_tags(root, ls.len());
                            for (k, l) in ls.iter().enumerate().skip(1) {
                                if let Some(x) = l.get("text").and_then(Value::as_str) {
                                    langs.insert(tags.get(k).cloned().unwrap_or_else(|| format!("slot{}", k)), clean(x));
                                }
                            }
                        }
                        let mut option=ChoiceOption{langs,..Default::default()};
                        if fields {
                            let mut spans=Line::default();
                            option.text=render(text,Some(&mut spans));
                            if option.text.trim().is_empty() {return None;}
                            option.colors=spans.colors;
                            option.effects=spans.effects;
                            (option.ruby,option.readings)=ruby_ranges(text,true);
                            option.target=fields::destination(o);
                            option.target_kind=option.target.as_ref().map(|_|"label");
                            let expr=|k:&str|o[k].as_str().filter(|v|!v.trim().is_empty()).map(String::from);
                            option.condition=expr("eval");
                            option.conditional=option.condition.is_some();
                            option.set_expression=expr("exp");
                            option.selection=o["selidx"].as_u64();
                        } else {
                            option.text=clean(text);
                            option.target=o.get("tag").and_then(Value::as_str).map(String::from);
                        }
                        Some(option)
                    })
                    .collect();
                if !options.is_empty() {
                    choices.push(Choice { id: format!("{}@{}", name, choices.len()), after, options, ..Default::default() });
                }
            }
        }
        if lines.is_empty() && choices.is_empty() {
            return None;
        }
        Some(Script { name, archive: String::new(), active: true, lines, choices })
    }
}

impl ScriptParser for ScnParser {
    fn parse(&self, name: &str, data: &[u8]) -> Result<Option<Script>> {
        if !psb::is_psb(data) {
            return Ok(None);
        }
        let doc = psb::parse(data)?;
        Ok(Self::from_doc(name, &doc.root))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn phonechat_uses_the_current_instruction_even_while_the_buffer_displays_the_previous_message() {
        use crate::model::Kind;
        let no_text=json!(["startline","vflag",3,"name","a","text",1,"notext",1]);
        let add=json!(["phonechat","add","true","right","1","text","[連絡]"]);
        let doc=json!({"scenes":[{
            "lines":[["phonechat","show","true"],no_text,add,1,["phonechat","sync","true"],
                ["phonechat","delay","2000","right","0","text","今行くよ。"],no_text,2,
                ["phonechat","add","true","text","","photo","photo.png"],no_text,3,
                add,no_text,2,add,add,no_text,1,4],
            "texts":[["a",[[null,"\\[連絡]"]],null],
                ["a",[[null,"今行くよ。"]],[{"voice":"reply","name":"a"}],64,
                  {"phonechat":[{"text":"前の発言"}],"_meswinchange":"MSGWIN"}],
                ["a",[[null,"静止画"]],null],
                [null,[[null,"静かだ。"]],null,64,{"_meswinchange":"MSGWIN"}]]
        }]});
        let script=ScnParser::from_doc_mode("phone.scn",&doc,true).unwrap();
        let rows=&script.lines;
        assert_eq!(rows.len(),6);
        assert_eq!(rows[0].text,"[連絡]");
        assert_eq!(rows[0].window.as_ref().unwrap().side.as_deref(),Some("right"));
        assert_eq!(rows[1].kind,Some(Kind::Dialogue));
        assert_eq!(rows[1].voice_owner.as_deref(),Some("a"));
        let win=rows[1].window.as_ref().unwrap();
        assert_eq!((win.id.as_deref(),win.kind.as_deref(),win.side.as_deref()),(Some("phonechat"),Some("bubble"),Some("left")));
        assert_eq!(rows[1].controls[0].value.as_deref(),Some("2000ms"));
        assert!(rows[1].align.is_none());
        for row in &rows[2..5] {
            assert_eq!(row.kind,Some(Kind::Unknown));
            assert_eq!(row.role.as_deref(),Some("notext"));
            assert!(row.window.is_none());
        }
        assert_eq!(rows[5].window.as_ref().unwrap().id.as_deref(),Some("MSGWIN"));
        assert!(rows[5].controls.is_empty());
    }

    #[test]
    fn explicit_empty_plate_does_not_expose_an_actor_or_leave_dangling_ranges() {
        use crate::model::Kind;
        let doc=json!({"scenes":[{
            "lines":[0,-1,["er"],4,1,2],
            "texts":[["hidden","名",[["","\\[🌠]#ff0099;[そら]空#;[未完"]],null],
                ["hidden","",[[null,"[よみ]%n;文字[まつ]\\n[つき]月"]],[{"voice":"absent","noplay":1},
                   {"voice":"solo","name":"soloist"}]]],
            "selects":[{"text":"行こう","selidx":0,"target":"*next","storage":"&file"}]
        }]});
        let s=ScnParser::from_doc_mode("mask.scn",&doc,true).unwrap();
        assert_eq!(s.lines.len(),2);
        for r in &s.lines {
            assert_eq!(r.kind,Some(Kind::Unknown));
            assert_eq!(r.role.as_deref(),Some("body"));
            assert_eq!(r.speaker_id.as_deref(),Some("hidden"));
            assert!(r.speaker.is_none());
        }
        let a=&s.lines[0];
        assert!(!a.page);
        assert_eq!(a.text,"[🌠]空[未完");
        assert_eq!(a.readings.len(),1);
        assert_eq!((a.readings[0].start,a.readings[0].end),(4,5));
        assert_eq!((a.colors[0].start,a.colors[0].end),(4,5));
        let b=&s.lines[1];
        assert_eq!(b.text,"文字\n月");
        assert_eq!((b.readings.len(),b.readings[0].start),(1,3));
        assert_eq!(b.voice.as_deref(),Some("solo"));
        assert_eq!(b.voice_owner.as_deref(),Some("soloist"));
        assert_eq!(b.voice_tracks.len(),1);
        assert_eq!(s.choices[0].after,1);
        assert_eq!(s.choices[0].options[0].selection,Some(0));
        assert!(s.choices[0].options[0].target.is_none());
    }

    #[test]
    fn ruby_words_and_padding() {
        assert_eq!(ruby_of("[し]志[な]那[つ]都荘"), vec![["志那都".to_string(), "しなつ".to_string()]]);
        assert_eq!(ruby_of("[　げんじ　]玄[　ゅう]十"), vec![["玄十".to_string(), "げんじゅう".to_string()]]);
        assert_eq!(clean("[し]志那\\nです"), "志那\nです");
    }

    /// ライムライト・レモネードジャム（聚光灯下的青柠恋曲）FANZA 1.10: the scene text keeps TextRender's inline commands, which the
    /// game never draws. Left in, the reader showed 「%n;ダイナミックなドラムと…」 and no hooked line found its script line.
    #[test]
    fn inline_commands_are_not_text() {
        assert_eq!(clean("%n;そこは熱気に満たされていた。"), "そこは熱気に満たされていた。");
        assert_eq!(clean("%n2;渦巻く熱がさらに高まっていく。"), "渦巻く熱がさらに高まっていく。");
        assert_eq!(clean("%144;「――ベーシストっ」"), "「――ベーシストっ」");
        assert_eq!(clean("「うっふ～ん……%f$ハート$;#00ffadd6;♥%r」"), "「うっふ～ん……♥」");
        assert_eq!(clean("%p-1;%fＭＳ ゴシック;――%p;%fuser;あなた#;"), "――あなた");
        assert_eq!(clean("%n;ダイナミックなドラムと、\\nそして力強い歌声。"), "ダイナミックなドラムと、\nそして力強い歌声。");
        assert_eq!(clean("50%の確率で#1位。"), "50%の確率で#1位。", "a plain percent or hash sign is text");
        assert_eq!(clean("%n;%lあの;that%lね"), "%lあの;that%lね", "alternative groups stay for inlineAlternatives");
        let (ruby, spans) = ruby_ranges("%n;%144;「[か]火[じ]事だ！」",false);
        assert_eq!(ruby, vec![["火事".to_string(), "かじ".to_string()]]);
        assert_eq!(spans, vec![crate::model::RubySpan { start: 1, end: 3, reading: "かじ".into() }], "offsets in the text as shown");
    }

    #[test]
    fn multilingual_scene_with_speaker_voice_and_choice() {
        let root = json!({
            "name": "s01",
            "languages": ["ja", "zh_cn"],
            "scenes": [{
                "texts": [
                    ["kaoru", "薫", [["薫", "「[か]火[じ]事だ！」", 5], ["薫", "「着火了！」", 5]], [{"voice": "kao_001"}]],
                    [null, null, [[null, "静かな夜。", 5], [null, "安静的夜晚。", 5]], null]
                ],
                "selects": [{"text": "逃げる", "tag": "run", "language": [null, {"text": "逃跑"}]}]
            }]
        });
        let s = ScnParser::from_doc("e.scn", &root).unwrap();
        assert_eq!(s.lines.len(), 2);
        assert_eq!(s.lines[0].kind, Some(crate::model::Kind::Dialogue));
        assert_eq!(s.lines[1].kind, Some(crate::model::Kind::Narration));
        assert_eq!(s.lines[0].readings, vec![crate::model::RubySpan {
            start: 1, end: 3, reading: "かじ".into()
        }]);
        assert_eq!(s.lines[0].speaker.as_deref(), Some("薫"));
        assert_eq!(s.lines[0].text, "「火事だ！」");
        assert_eq!(s.lines[0].ruby, vec![["火事".to_string(), "かじ".to_string()]]);
        assert_eq!(s.lines[0].voice.as_deref(), Some("kao_001"));
        assert_eq!(s.lines[0].langs.get("zh-Hans").map(String::as_str), Some("「着火了！」"));
        assert_eq!(s.lines[1].speaker, None);
        assert_eq!(s.choices[0].after, 1);
        assert_eq!(s.choices[0].options[0].langs.get("zh-Hans").map(String::as_str), Some("逃跑"));
        assert_eq!(s.choices[0].options[0].target.as_deref(), Some("run"));
    }
}
