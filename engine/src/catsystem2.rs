// SPDX-License-Identifier: GPL-3.0-or-later
//! CatScene CST records, including menu-only scenes and the bilingual KIF overlay.
use crate::frame::read as frame;
use crate::model::{Choice, ChoiceOption, ColorSpan, Control, Effect, Kind, Line, MessageWindow, RubySpan, Script, VoiceTrack};
use encoding_rs::{Encoding, GBK, SHIFT_JIS};
use std::io::BufRead;

const BODY: u16 = 0x2001;
const NAME: u16 = 0x2101;
const COMMAND: u16 = 0x3001;

type Record<'a> = (u16, &'a [u8]);

fn records(bytes: &[u8], physical: bool) -> Option<Vec<Record<'_>>> {
    let offset = |p| Some(u32::from_le_bytes(bytes.get(p..p+4)?.try_into().ok()?) as usize);
    let table = 16 + offset(8)?;
    let data = 16 + offset(12)?;
    let mut out = Vec::new();
    if physical || table == data {
        // An appended translation can live outside the offset directory. The original
        // index and bilingual pairing both use storage order, including those records.
        let mut tail = bytes.get(data..)?;
        while let Some(tag) = tail.get(..2) {
            let tag = u16::from_le_bytes(tag.try_into().ok()?);
            let Some(end) = tail[2..].iter().position(|&b| b==0).map(|end|end+2) else { break };
            out.push((tag,&tail[2..end]));
            tail = &tail[end+1..];
        }
        return Some(out);
    }
    for at in bytes.get(table..data)?.chunks_exact(4) {
        let i = data + u32::from_le_bytes(at.try_into().ok()?) as usize;
        let tag = u16::from_le_bytes(bytes.get(i..i+2)?.try_into().ok()?);
        let tail = bytes.get(i+2..)?;
        out.push((tag, &tail[..tail.iter().position(|&b| b == 0)?]));
    }
    Some(out)
}

// Some patches append a translated copy of the original operands. Verify the
// complete original sequence before attaching anything by ordinal.
fn appended<'a>(base: &[&[u8]], patch: &[&'a [u8]]) -> Option<Vec<&'a [u8]>> {
    let (original, translated) = patch.split_at_checked(base.len())?;
    (original == base && translated.len() == base.len()).then(|| translated.to_vec())
}

fn decode(data: &[u8], encoding: &'static Encoding) -> Option<String> {
    encoding.decode_without_bom_handling_and_without_replacement(data).map(|s|s.into_owned())
}

// CatSystem2's escape reference defines AABBGGRR, pixel sizes, window
// presets and alignment. Keep the presets symbolic without meswnd.xml.
// Offsets are in the combined display text, not in the encoded operands.
#[derive(Default)]
struct Styles(std::collections::BTreeMap<&'static str, (usize, String)>);

impl Styles {
    fn close(&mut self, row: &mut Line, key: &'static str, at: usize) {
        let Some((start,value)) = self.0.remove(key) else { return };
        if start == at { return; }
        if key == "color" {
            row.colors.push(ColorSpan {start,end:at,color:value});
        } else {
            row.effects.push(Effect {start,end:at,kind:key.into(),value});
        }
    }
    fn set(&mut self, row: &mut Line, key: &'static str, at: usize, value: String) {
        self.close(row,key,at);
        self.0.insert(key,(at,value));
    }
    fn finish(&mut self, row: &mut Line) {
        if self.0.is_empty() && row.effects.is_empty() { return; }
        let len=row.text.encode_utf16().count();
        while let Some(&key)=self.0.keys().next() { self.close(row,key,len); }
        // Only an absolute value spanning the complete row is a line
        // property. Partial, relative and named sizes stay as spans.
        row.effects.retain(|e| {
            if e.start!=0 || e.end!=len { return true; }
            if e.kind=="align" { row.align=Some(e.value.clone()); return false; }
            if e.kind=="size" && !e.value.starts_with(['+','-']) {
                if let Ok(n)=e.value.parse::<u32>() { row.size=Some(n); return false; }
            }
            true
        });
        row.effects.sort_by_key(|e|(e.start,e.end));
    }
    fn escape(&mut self, raw: &str, row: &mut Line, at: usize) -> Option<usize> {
        let begins=|prefix:&str| raw.get(..prefix.len()).is_some_and(|s|s.eq_ignore_ascii_case(prefix));
        for (key,value) in [("pl","left"),("pc","center"),("pr","right")] {
            if begins(key) { self.set(row,"align",at,value.into()); return Some(2); }
        }
        for (key,value) in [("fss","x-small"),("fll","x-large"),("fs","small"),("fn","normal"),("fl","large")] {
            if begins(key) { self.set(row,"size",at,value.into()); return Some(key.len()); }
        }
        if begins("f") {
            let ruby=begins("fr");
            let prefix=if ruby {2}else{1};
            let (number,_)=raw[prefix..].split_once(';')?;
            let n=number.parse::<i32>().ok()?;
            let value=if number.starts_with(['+','-']) && !ruby {
                match self.0.get("size").and_then(|(_,v)|v.parse::<u32>().ok().filter(|_|!v.starts_with('+'))) {
                    Some(previous) => previous.checked_add_signed(n).filter(|n|*n>0)?.to_string(),
                    None => number.into(),
                }
            } else if n>0 && !number.starts_with('+') { n.to_string() } else { return None };
            self.set(row,if ruby {"rubySize"} else {"size"},at,value);
            return Some(prefix+number.len()+1);
        }
        if begins("c") {
            let (prefix,key)=if begins("cr0x") {(2,"rubyColor")} else if begins("cs0x") {(2,"shadowColor")} else {(1,"color")};
            if !begins("c0x") && prefix==1 {
                self.close(row,"color",at);
                self.close(row,"opacity",at);
                return Some(1);
            }
            let digits=raw.get(prefix+2..prefix+10)?;
            if !digits.bytes().all(|b|b.is_ascii_hexdigit()) || raw.as_bytes().get(prefix+10)!=Some(&b';') { return None; }
            let [r,g,b,a]=u32::from_str_radix(digits,16).ok()?.to_le_bytes();
            let rgb=format!("#{r:02x}{g:02x}{b:02x}");
            if key=="color" {
                self.close(row,"opacity",at);
                if a!=255 { self.set(row,"opacity",at,a.to_string()); }
                self.set(row,key,at,rgb);
            } else {
                self.set(row,key,at,format!("{rgb}{a:02x}"));
            }
            return Some(prefix+11);
        }
        None
    }
}

fn displayed(text: &str) -> Line {
    let mut row = Line::default();
    append_text(&mut row,text,None);
    row
}

fn append_text(row: &mut Line, mut text: &str, mut styles: Option<&mut Styles>) {
    let mut offset = row.text.encode_utf16().count();
    while !text.is_empty() {
        let end = text.find(['\\','[']).unwrap_or(text.len());
        row.text.push_str(&text[..end]);
        offset += text[..end].encode_utf16().count();
        text = &text[end..];
        if text.is_empty() { break }
        if let Some(rest) = text.strip_prefix('[') {
            if let Some((content, tail)) = rest.split_once(']') {
                let Some((base, reading)) = content.split_once('/').filter(|(base,r)|!base.is_empty() && !r.is_empty() && !base.contains('[')) else {
                    row.text.push('[');
                    offset += 1;
                    text = rest;
                    continue;
                };
                let start = offset;
                row.text.push_str(base);
                offset += base.encode_utf16().count();
                if !reading.chars().all(|c|c=='・') {
                    row.readings.push(RubySpan {start,end:offset,reading:reading.into()});
                    row.ruby.push([base.into(),reading.into()]);
                } else {
                    row.effects.push(crate::model::Effect {start,end:offset,kind:"emphasis".into(),value:reading.into()});
                }
                text = tail;
                continue;
            }
            row.text.push('[');
            offset += 1;
            text = rest;
            continue;
        }
        text = &text[1..];
        if let Some(n)=styles.as_deref_mut().and_then(|s|s.escape(text,row,offset)) {
            text=&text[n..];
        } else if let Some(ch) = text.chars().next().filter(|c| matches!(c,'\\'|'['|'n') || (*c=='N' && styles.is_some())) {
            row.text.push(if matches!(ch,'n'|'N') { '\n' } else { ch });
            offset += 1;
            text = &text[ch.len_utf8()..];
        } else if let Some(cmd) = ["fll","fl","fn","fs","pc","pl","pr","@","m","r"].iter().find(|s|text.starts_with(**s)) {
            text = &text[cmd.len()..];
        } else if text.starts_with(['w','f']) {
            if let Some((n,tail)) = text[1..].split_once(';') {
                if !n.is_empty() && n.bytes().all(|b|b.is_ascii_digit()) { text=tail; }
            }
        }
    }
}

fn option(raw: &[u8]) -> Option<(u32, &str, &[u8])> {
    let rest = |data: &[u8]| data.iter().position(|b|!b.is_ascii_whitespace()).unwrap_or(data.len());
    let sep = |data: &[u8]| data.iter().position(u8::is_ascii_whitespace);
    let i = sep(raw)?;
    let ordinal = std::str::from_utf8(&raw[..i]).ok()?.parse::<u32>().ok()?;
    let args = &raw[i+rest(&raw[i..])..];
    let j = sep(args)?;
    let target = std::str::from_utf8(&args[..j]).ok()?;
    Some((ordinal,target,&args[j+rest(&args[j..])..]))
}

fn menus<'a>(records: &[Record<'a>]) -> Vec<(usize, Vec<&'a [u8]>)> {
    let mut groups = Vec::new();
    for (i, &(tag,data)) in records.iter().enumerate() {
        if tag != COMMAND || data.split(|b|b.is_ascii_whitespace()).next() != Some(b"fselect") { continue }
        let options = records[i+1..].iter().take_while(|(t,s)| *t == COMMAND && option(s).is_some())
            .map(|&(_,s)|s).collect();
        groups.push((i,options));
    }
    groups
}

// The sound banks can be automatic. Consecutive pcm play commands
// then designate simultaneous voices, not alternative speaker names.
fn pcm(args: &str, tracks: &mut Vec<VoiceTrack>) {
    let mut fields=args.split_ascii_whitespace();
    let mut file=fields.next();
    let mut channel=None;
    if let Some(bank)=file.filter(|s|s.bytes().all(|b|b.is_ascii_digit())) {
        channel=bank.parse::<u32>().ok().filter(|n|*n<=9).map(crate::model::VoiceChannel::Number);
        if channel.is_none() { tracks.clear(); return; }
        file=fields.next();
    }
    let command=file.unwrap_or_default().to_ascii_lowercase();
    match command.as_str() {
        "" | "end" => {
            tracks.retain(|t|channel.is_some() && t.channel.is_some() && t.channel!=channel);
            return;
        }
        "vol" | "fade" | "base" | "pos" | "rot" | "move" | "arc" | "quake" | "shake"
        | "mrot" | "loop" | "pause" | "replay" => return,
        _ => {}
    }
    let Some(file)=file.filter(|s|s.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'.'|b'-'))) else {
        tracks.clear();return;
    };
    if channel.is_some() { tracks.retain(|t|t.channel!=channel); }
    tracks.push(VoiceTrack{voice:file.into(),channel,voice_owner:None});
}

fn window_name(args: &str) -> Option<MessageWindow> {
    let mut fields=args.split_ascii_whitespace();
    if !matches!(fields.next(),None|Some("0"|"1")) {return None;}
    let id=fields.next().unwrap_or("meswnd");
    if !id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-')) {return None;}
    Some(MessageWindow{id:Some(id.into()),..Default::default()})
}

#[derive(Clone, Copy, PartialEq)]
enum Mode { Physical, Live, Fields }

fn scene(name: String, ja: &[Record<'_>], patch: &[Record<'_>], mode: Mode) -> Script {
    let physical = mode == Mode::Physical;
    let details = mode == Mode::Fields;
    let mut script = Script {name,active:true,..Default::default()};
    let bodies = |records: &[Record<'_>]| records.iter().filter(|(t,_)|*t==BODY).count();
    let ja_text: Vec<_> = ja.iter().filter(|(t,_)|*t==BODY).map(|&(_,s)|s).collect();
    let zh_text: Vec<_> = patch.iter().filter(|(t,_)|*t==BODY).map(|&(_,s)|s).collect();
    let translated = appended(&ja_text, &zh_text);
    let mut speaker = None;
    let mut voice = None;
    let mut n = 0;
    let mut positions = Vec::with_capacity(bodies(ja));
    let mut previous_body = false;
    let mut window=None;
    let mut tracks=Vec::new();
    let mut styles=Styles::default();
    for (i,&(tag,data)) in ja.iter().enumerate() {
        if !physical && previous_body {
            let key=tag==COMMAND && data.split(u8::is_ascii_whitespace).filter(|s|!s.is_empty())
                .eq([&b"wait"[..],&b"key"[..]]);
            if key || (data.is_empty() && matches!(tag,0x0201|0x0301)) {
                if let Some(last)=script.lines.last_mut() {
                    let at=last.text.encode_utf16().count();
                    last.controls.push(Control::new(at, "wait"));
                    if tag==0x0301 { last.controls.push(Control::new(at, "page")); }
                }
            }
        }
        match tag {
            COMMAND if details => {
                let command=SHIFT_JIS.decode_without_bom_handling(data).0;
                let (name,args)=command.split_once(char::is_whitespace).unwrap_or((&command,""));
                match name {
                    "pcm" => pcm(args,&mut tracks),
                    "view" => window=window_name(args),
                    "select" | "fselect" | "next" => {tracks.clear();window=None;}
                    _ if name.starts_with("if(") && args.split_ascii_whitespace().next()==Some("view") => window=None,
                    _ => {}
                }
            }
            COMMAND => {
                // Both existing consumers use the first operand as the voice key.
                let mut fields = data.split(u8::is_ascii_whitespace);
                if fields.next() == Some(b"pcm") {
                    if let Some(path) = fields.find(|field| !field.is_empty()) {
                        let end = path.iter().position(|&b| !b.is_ascii_alphanumeric() && !matches!(b,b'_'|b'.'|b'-')).unwrap_or(path.len());
                        if end > 0 { voice = Some(String::from_utf8_lossy(&path[..end]).into_owned()); }
                    }
                }
            }
            NAME => {
                let text = displayed(&SHIFT_JIS.decode_without_bom_handling(data).0).text;
                speaker = (!text.trim().is_empty()).then_some(text);
            }
            BODY => {
                let tr = translated.as_ref().and_then(|v|v.get(n)).filter(|b|**b!=data || (physical && data.is_ascii()))
                    .and_then(|b|decode(b,GBK)).map(|s|displayed(&s).text);
                n += 1;
                let message = SHIFT_JIS.decode_without_bom_handling(data).0;
                if !physical && previous_body && (message.starts_with("\\n") || (details && message.starts_with("\\N"))) {
                    if let Some(last) = script.lines.last_mut() {
                        append_text(last,&message,details.then_some(&mut styles));
                        if let (Some(a),Some(b))=(last.langs.get_mut("zh-Hans"),tr) {
                            a.push_str(&b);
                        } else { last.langs.remove("zh-Hans"); }
                        continue;
                    }
                }
                let mut row=Line::default();
                if !details {
                    row=displayed(&message);
                    row.voice=voice.take();
                } else {
                    if let Some(last)=script.lines.last_mut() { styles.finish(last); }
                    append_text(&mut row,&message,Some(&mut styles));
                    row.window=window.clone();
                    if let [track]=tracks.as_slice() { row.voice=Some(track.voice.clone()); }
                    if tracks.len()>1 || tracks.first().is_some_and(|t|t.channel.is_some()) {
                        row.voice_tracks=std::mem::take(&mut tracks);
                    } else { tracks.clear(); }
                }
                if let Some(text) = tr { row.langs.insert("zh-Hans".into(),text); }
                row.speaker = speaker.take();
                row.kind = Some(if row.speaker.is_some() || row.text.starts_with('「') {Kind::Dialogue} else {Kind::Narration});
                row.index = script.lines.len() as u32;
                row.id = format!("{}#{i}",script.name);
                positions.push(i);
                script.lines.push(row);
            }
            // A NAME can precede a click and an intervening sound effect
            // before its body. Preserve that pending name across the click.
            0x0201 | 0x0301 if details => tracks.clear(),
            _ => {}
        }
        previous_body = tag == BODY;
    }
    if details { if let Some(last)=script.lines.last_mut() { styles.finish(last); } }
    // Seed and patch pairing use the physical BODY ordinal, including blank or continued rows.
    if physical { return script; }
    // A blank formatting record is not a sentence; retain final positions for menus.
    let mut count=0;
    positions.retain(|_|{let keep=!script.lines[count].text.trim().is_empty(); count+=1;keep});
    script.lines.retain(|r|!r.text.trim().is_empty());
    for (index,line) in script.lines.iter_mut().enumerate() { line.index=index as u32; }
    let patch_menus = menus(patch);
    let jp_menus = menus(ja);
    for (k,(at,rows)) in jp_menus.iter().enumerate() {
        let tr = patch_menus.get(k).and_then(|(_,other)|appended(rows,other));
        let mut options = Vec::new();
        for (i,raw) in rows.iter().enumerate() {
            let Some((ordinal,target,label))=option(raw) else {continue};
            let Some(text) = decode(label,SHIFT_JIS) else {continue};
            let mut item=ChoiceOption {text,target:Some(target.into()),..Default::default()};
            if let Some((idx,dest,buf))=tr.as_ref().and_then(|v|option(v[i])) {
                if idx==ordinal && dest==target && buf!=label {
                    if let Some(text)=decode(buf,GBK) {item.langs.insert("zh-Hans".into(),text);}
                }
            }
            options.push(item);
        }
        if !options.is_empty() {
            script.choices.push(Choice {id:format!("{}#{at}/choices",script.name),
                after:positions.partition_point(|p|p<at) as i64-1, options,..Default::default()});
        }
    }
    script
}

pub fn parse(input: impl BufRead, physical: bool) -> Result<Vec<Script>,Box<dyn std::error::Error>> {
    parse_mode(input, if physical { Mode::Physical } else { Mode::Live })
}

pub fn parse_fields(input: impl BufRead) -> Result<Vec<Script>,Box<dyn std::error::Error>> {
    parse_mode(input, Mode::Fields)
}

fn parse_mode(mut input: impl BufRead, mode: Mode) -> Result<Vec<Script>,Box<dyn std::error::Error>> {
    let physical = mode == Mode::Physical;
    let mut scripts=Vec::new();
    while !input.fill_buf()?.is_empty() {
        let name=String::from_utf8(frame(&mut input)?)?;
        let ja=frame(&mut input)?;
        let zh=frame(&mut input)?;
        let original = records(&ja,physical).unwrap_or_default();
        let script=scene(name,&original,&records(&zh,true).unwrap_or_default(),mode);
        if physical || !script.lines.is_empty() || !script.choices.is_empty() {scripts.push(script);}
    }
    Ok(scripts)
}

// Original-text overlays stored before native parsing contain decoded physical operands.
pub fn decoded(input: impl BufRead) -> Result<Vec<Script>,serde_json::Error> {
    #[derive(serde::Deserialize)]
    struct Document { ja: Vec<String>, #[serde(default)] zh: Vec<String> }
    let doc: Document = serde_json::from_reader(input)?;
    let lines = doc.ja.iter().enumerate().map(|(i,s)| {
        let mut line = displayed(s);
        if let Some(t) = doc.zh.get(i).filter(|t|!t.is_empty()) {
            line.langs.insert("zh-Hans".into(),displayed(t).text);
        }
        line
    }).collect();
    Ok(vec![Script {active:true,lines,..Default::default()}])
}

#[test]
fn emphasis_dots_are_not_pronunciation() {
    let row=displayed("空🌙[夜空/・・][夜/よる]");
    assert_eq!(row.effects[0],crate::model::Effect {start:3,end:5,kind:"emphasis".into(),value:"・・".into()});
    assert_eq!(row.readings.len(),1);
    assert_eq!(row.readings[0].start,5);
}
