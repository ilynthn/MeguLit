// SPDX-License-Identifier: GPL-3.0-or-later
mod layout;
use crate::model::{Choice, ChoiceOption, ColorSpan, Effect, Kind, Line, RubySpan, Script};

fn quoted<'a>(raw: &'a str, command: &str) -> Option<&'a str> {
    let s=raw.strip_prefix(command)?.strip_prefix('"')?.strip_suffix('"')?;
    (!s.is_empty() && !s.contains('"')).then_some(s)
}

fn opaque(raw: &str) -> Option<String> {
    let value=raw.strip_prefix('$')?;
    if value.len()!=8 || !value.bytes().all(|b|b.is_ascii_hexdigit()) {return None;}
    // The available editor output has opaque white. Keep a CSS value only
    // when reversing red/blue cannot change it; no channel-order guess.
    if !value[..2].eq_ignore_ascii_case("ff") || !value[2..4].eq_ignore_ascii_case(&value[6..]) {
        return None;
    }
    Some(format!("#{}",value[2..].to_ascii_lowercase()))
}

fn square(raw: &str) -> Option<u32> {
    let (x,y)=raw.split_once(',')?;
    let size=x.parse::<u32>().ok()?;
    (size>0 && y.parse::<u32>().ok()?==size).then_some(size)
}

fn spans<T>(changes:Vec<(usize,Option<T>)>, len:usize)->Vec<(usize,usize,T)> {
    let mut settings=changes.into_iter().peekable();
    let mut result=Vec::new();
    while let Some((start,value))=settings.next() {
        let end=settings.peek().map_or(len,|p|p.0);
        if let Some(v)=value.filter(|_|start<end) {result.push((start,end,v));}
    }
    result
}

fn display(raw:&str,fields:bool)->Line {
    let mut line=Line::default();
    let mut rest=raw.trim();
    let mut pos=0;
    let mut colors=Vec::new();
    let mut sizes=Vec::new();
    while let Some((before,tail))=rest.split_once('[') {
        let Some((tag,after))=tail.split_once(']') else {break};
        line.text.push_str(before);
        pos+=before.encode_utf16().count();
        if tag=="n" {
            line.text.push('\n');
            pos+=1;
        } else if let Some((base,reading))=tag.strip_prefix("rb,").and_then(|s|s.split_once(',')) {
            let start=pos;
            line.text.push_str(base);
            pos+=base.encode_utf16().count();
            line.ruby.push([base.into(),reading.into()]);
            line.readings.push(RubySpan{start,end:pos,reading:reading.into()});
        } else if fields {
            if let Some(text)=tag.strip_prefix("pc,") {
                line.text.push_str(text);
                pos+=text.encode_utf16().count();
            } else if let Some(raw)=tag.strip_prefix("s,") {
                sizes.push((pos,square(raw)));
            } else if let Some(raw)=tag.strip_prefix("c,") {
                colors.push((pos,opaque(raw)));
            }
        }
        rest=after;
    }
    line.text.push_str(rest);
    pos+=rest.encode_utf16().count();
    for (start,end,color) in spans(colors,pos) {
        if start==0 && end==pos {line.color=Some(color);}
        else {line.colors.push(ColorSpan{start,end,color});}
    }
    for (start,end,size) in spans(sizes,pos) {
        if start==0 && end==pos {line.size=Some(size);}
        else {line.effects.push(Effect{start,end,kind:"size".into(),value:size.to_string()});}
    }
    line
}

fn select(raw:&str,fields:bool)->Vec<ChoiceOption> {
    let mut options=Vec::new();
    let mut in_tag=false;
    let mut start=0;
    for (at,c) in raw.char_indices().chain(std::iter::once((raw.len(),','))) {
        match c {
            '['=>in_tag=true, ']'=>in_tag=false,
            ',' if !in_tag=>{
                let text=display(&raw[start..at],fields).text;
                if !text.is_empty(){options.push(ChoiceOption{text,..Default::default()});}
                start=at+1;
            }
            _=>{}
        }
    }
    options
}

pub fn scene(name:&str,data:&[u8])->Option<Script> {
    parse(name,data,false)
}

pub fn scene_fields(name:&str,data:&[u8])->Option<Script> {
    parse(name,data,true)
}

fn parse(name:&str,data:&[u8],fields:bool)->Option<Script> {
    let source=std::str::from_utf8(data).ok()?;
    let mut script=Script{name:name.into(),active:true,..Script::default()};
    let mut drawings=if fields {layout::captions(source)} else {Default::default()};
    let mut speaker=None;
    let mut voice=None;
    let mut voice_directory=false;
    let mut body_at=-1;
    for (position,raw) in source.lines().enumerate(){
        let raw=raw.trim();
        let id=format!("{name}#{}",position+1);
        if raw.is_empty(){continue;}
        if let Some(choices)=raw.get(..8).filter(|s|s.eq_ignore_ascii_case("^select,")).and_then(|_|raw.get(8..)){
            let options=select(choices,fields);
            if !options.is_empty(){script.choices.push(Choice{id,after:body_at,options,..Default::default()});}
            if fields {speaker=None;voice=None;}
            continue;
        }
        let (kind,mut row)=if let Some(comment)=raw.strip_prefix("//").or_else(||raw.strip_prefix(';')) {
            if comment.trim().is_empty(){continue;}
            (Kind::Comment,Line{text:comment.trim().into(),..Default::default()})
        } else if let Some(caption)=raw.strip_prefix(r#"\sub,@@!DialogShowAnswer,self,""#).and_then(|t|t.strip_suffix('"')){
            if fields {speaker=None;voice=None;}
            (Kind::Ui,display(caption,fields))
        } else if let Some(caption)=drawings.remove(&position) {
            (Kind::Ui,caption)
        } else if let Some(title)=quoted(raw,"^savetext,").filter(|_|fields) {
            // Caption of a save slot. Do not classify it as a story title.
            speaker=None;
            voice=None;
            (Kind::Ui,display(title,true))
        } else if raw.starts_with(['@','^','\\','％','%']) {
            if fields {
                if raw.starts_with("^voicedir,") {
                    voice_directory=quoted(raw,"^voicedir,").is_some();
                }
                if let Some(file)=raw.strip_prefix("％voice,") {
                    voice=(!file.is_empty() && !file.contains(',') && !file.eq_ignore_ascii_case("none"))
                        .then(||file.to_owned());
                } else {
                    voice=None;
                    if raw.starts_with(['@','\\']) {speaker=None;}
                }
            }
            continue;
        } else if let Some(name)=raw.strip_prefix('【').and_then(|s|s.strip_suffix('】')){
            speaker=Some(name.to_owned());continue;
        } else {
            let mut args=raw.splitn(3,',');
            let parts=(args.next()?,args.next(),args.next());
            let mut row=match parts {
                (file,Some(who),Some(body)) if !file.is_empty() && file.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_')=>{
                    let mut r=display(body,fields);
                    r.speaker=(!who.is_empty()).then(||who.to_owned());
                    r.voice=(!file.eq_ignore_ascii_case("none")).then(||file.to_owned());
                    if voice_directory && r.voice.is_some() {
                        // The clip and character share this spoken record.
                        // A concealed label cannot identify a voice owner.
                        r.voice_owner=r.speaker.as_ref().filter(|name|
                            name.chars().any(|c|!matches!(c,'?'|'？') && !c.is_whitespace())
                        ).cloned();
                    }
                    r
                }
                _ if !raw.is_ascii()=>{
                    let mut r=display(raw,fields);
                    r.speaker=speaker.take();
                    r.voice=voice.take();
                    r
                }
                _=>{
                    if fields {speaker=None;voice=None;}
                    continue;
                }
            };
            speaker=None;
            voice=None;
            if row.text.is_empty(){continue;}
            let kind=if row.speaker.is_some(){Kind::Dialogue}else{Kind::Narration};
            if let Some(who)=&row.speaker {row.aliases.push(format!("{who}{}",row.text));}
            body_at=script.lines.len() as i64;
            (kind,row)
        };
        row.index=script.lines.len() as u32;
        row.id=id;
        row.kind=Some(kind);
        script.lines.push(row);
    }
    (!script.lines.is_empty()||!script.choices.is_empty()).then_some(script)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn qlie_format_choice_and_ruby(){
        // Grammar case: no story select or inline annotation in the supplied trial excerpts.
        let s=scene("format.s","[rb,星,ほし]だ[n]🌙[rb,月,つき]\n^select,[rb,空,そら],戻る".as_bytes()).unwrap();
        assert_eq!(s.lines[0].text,"星だ\n🌙月");
        assert_eq!((s.lines[0].readings[1].start,s.lines[0].readings[1].end),(5,6));
        assert_eq!(s.choices[0].after,0);
        assert_eq!(s.choices[0].options.iter().map(|o|o.text.as_str()).collect::<Vec<_>>(),["空","戻る"]);
    }
}
