// SPDX-License-Identifier: GPL-3.0-or-later
use crate::model::{Choice, ChoiceOption, Kind, Line, RubySpan, Script};

fn display(raw: &str) -> Line {
    let mut line=Line::default();
    let mut rest=raw.trim();
    while let Some((before,tail))=rest.split_once('[') {
        let Some((tag,after))=tail.split_once(']') else {break};
        line.text.push_str(before);
        if tag=="n" {line.text.push('\n');}
        if let Some((base,reading))=tag.strip_prefix("rb,").and_then(|s|s.split_once(',')) {
            let start=line.text.encode_utf16().count();
            line.text.push_str(base);
            line.ruby.push([base.into(),reading.into()]);
            line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:reading.into()});
        }
        rest=after;
    }
    line.text.push_str(rest);
    line
}

fn select(raw:&str)->Vec<ChoiceOption> {
    let mut options=Vec::new();
    let mut in_tag=false;
    let mut start=0;
    for (at,c) in raw.char_indices().chain(std::iter::once((raw.len(),','))) {
        match c {
            '['=>in_tag=true, ']'=>in_tag=false,
            ',' if !in_tag=>{
                let text=display(&raw[start..at]).text;
                if !text.is_empty(){options.push(ChoiceOption{text,..Default::default()});}
                start=at+1;
            }
            _=>{}
        }
    }
    options
}

pub fn scene(name:&str,data:&[u8])->Option<Script> {
    let source=std::str::from_utf8(data).ok()?;
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut speaker=None;
    let mut body_at=-1;
    for (position,raw) in source.lines().enumerate(){
        let raw=raw.trim();
        let id=format!("{name}#{}",position+1);
        if raw.is_empty(){continue;}
        if let Some(choices)=raw.get(..8).filter(|s|s.eq_ignore_ascii_case("^select,")).and_then(|_|raw.get(8..)){
            let options=select(choices);
            if !options.is_empty(){script.choices.push(Choice{id,after:body_at,options,..Default::default()});}
            continue;
        }
        let (kind,mut row)=if let Some(comment)=raw.strip_prefix("//").or_else(||raw.strip_prefix(';')) {
            if comment.trim().is_empty(){continue;}
            (Kind::Comment,Line{text:comment.trim().into(),..Default::default()})
        } else if let Some(caption)=raw.strip_prefix(r#"\sub,@@!DialogShowAnswer,self,""#).and_then(|t|t.strip_suffix('"')){
            (Kind::Ui,display(caption))
        } else if raw.starts_with(['@','^','\\','％','%']) {
            continue;
        } else if let Some(name)=raw.strip_prefix('【').and_then(|s|s.strip_suffix('】')){
            speaker=Some(name.to_owned());continue;
        } else {
            let mut args=raw.splitn(3,',');
            let fields=(args.next()?,args.next(),args.next());
            let mut row=match fields {
                (voice,Some(who),Some(body)) if !voice.is_empty() && voice.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_')=>{
                    let mut r=display(body);
                    r.speaker=(!who.is_empty()).then(||who.to_owned());
                    r.voice=(!voice.eq_ignore_ascii_case("none")).then(||voice.to_owned());
                    r
                }
                _ if !raw.is_ascii()=>{let mut r=display(raw);r.speaker=speaker.take();r}
                _=>continue,
            };
            speaker=None;
            if row.text.is_empty(){continue;}
            let kind=if row.speaker.is_some(){Kind::Dialogue}else{Kind::Narration};
            if let Some(who)=&row.speaker {row.aliases.push(format!("{who}{}",row.text));}
            body_at=script.lines.len() as i64;
            (kind,row)
        };
        row.index=script.lines.len() as u32; row.id=id;row.kind=Some(kind);script.lines.push(row);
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
