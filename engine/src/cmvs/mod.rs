// SPDX-License-Identifier: GPL-3.0-or-later
//! PS2A / PSS0. CPZ selection, decompression and edition keys belong to the archive provider.
mod bytecode;
pub use bytecode::classify;
use bytecode::{dword,Analysis};
use crate::frame::read;
use crate::model::{Choice,ChoiceOption,Kind,Line,RubySpan,Script};
use encoding_rs::{Encoding,SHIFT_JIS,GBK};
use std::io::BufRead;

fn literal<'a>(script:&'a [u8], pool:&'a [u8], pc:usize, codec:&'static Encoding) -> Option<String> {
    let tail=pool.get(dword(script,pc+4)? as usize..)?;
    let end=tail.iter().take(0x2000).position(|&b|b==0)?;
    Some(codec.decode_without_bom_handling_and_without_replacement(&tail[..end])?.into_owned())
}

fn displayed(text:&str) -> Option<Line> {
    let plain=text.replace("\\n","\n").replace("\\t","\t");
    let mut source=plain.trim();
    let mut row=Line::default();
    let mut offset=0;
    while let Some((prefix,group))=source.split_once('{') {
        row.text.push_str(prefix);
        offset+=prefix.encode_utf16().count();
        let (pair,tail)=group.split_once('}')?;
        let (base,reading)=pair.split_once('/')?;
        let end=offset+base.encode_utf16().count();
        row.text.push_str(base);
        if end>offset && !reading.is_empty() {
            row.readings.push(RubySpan{start:offset,end,reading:reading.into()});
            row.ruby.push([base.into(),reading.into()]);
        }
        offset=end;
        source=tail;
    }
    row.text.push_str(source);
    Some(row)
}

fn scene(name:&str, data:&[u8], codec:&'static Encoding, info:Analysis, separate_history:bool) -> Option<Script> {
    if info.incomplete {return None;}
    let base=48+4*dword(data,16)? as usize;
    let start=base+dword(data,20)? as usize+dword(data,24)? as usize;
    let pool=data.get(start..start+dword(data,28)? as usize)?;
    let get=|at|literal(data,pool,at,codec);
    let mut script=Script{name:name.into(),active:true,..Default::default()};
    let mut positions=Vec::new();
    for (at,m) in info.messages {
        let raw=get(at)?;
        let mut line=displayed(&raw)?;
        if line.text.is_empty() {continue;}
        let speaker=get(m.speaker)?.trim().to_owned();
        let voice=get(m.voice)?;
        line.kind=Some(if !speaker.is_empty() || line.text.starts_with(['「','『']) {Kind::Dialogue} else {Kind::Narration});
        if !speaker.is_empty() {
            line.aliases.push(format!("{speaker}{}",line.text));
            line.speaker=Some(speaker);
        }
        if !voice.is_empty() {line.voice=Some(voice);}
        m.fields.apply(&mut line);
        if separate_history && m.fields.history_only {
            line.kind=Some(Kind::System);
            line.voice=None;
            line.speaker=None;
            line.aliases.clear();
        } else if raw.trim()!=line.text {line.aliases.push(raw.trim().into());}
        let pc=at-base;
        line.id=match m.line_id {
            Some(id)=>format!("{name}#{id}@{pc}"),None=>format!("{name}@{pc}"),
        };
        line.index=script.lines.len() as u32;
        positions.push(at);
        script.lines.push(line);
    }
    for (at,labels) in info.choices {
        let options:Option<Vec<_>>=labels.into_iter().enumerate().map(|(index,p)|{
            let mut item=ChoiceOption{text:displayed(&get(p)?)?.text,..Default::default()};
            if let Some(dest)=info.targets.get(&at).and_then(|targets|targets.get(index)) {
                item.target=Some(format!("{name}@{dest}"));
                item.target_kind=Some("byte");
            }
            Some(item)
        }).collect();
        script.choices.push(Choice{id:format!("{name}@{}/choices",at-base),
            after:positions.partition_point(|p|*p<at) as i64-1,options:options?,..Default::default()});
    }
    Some(script)
}

// A FileHook replacement is paired only when it preserves the compiled positions and scenario IDs.
fn pair(ja:&mut Script, zh:&Script) -> bool {
    if ja.lines.len()!=zh.lines.len() || ja.choices.len()!=zh.choices.len() {return false;}
    if !ja.lines.iter().zip(&zh.lines).all(|(a,b)| a.id==b.id)
        || !ja.choices.iter().zip(&zh.choices).all(|(a,b)| a.id==b.id && a.options.len()==b.options.len()) {
        return false;
    }
    for (a,b) in ja.lines.iter_mut().zip(&zh.lines) {
        if a.text!=b.text {a.langs.insert("zh-Hans".into(),b.text.clone());}
        if let Some(name)=&b.speaker {a.aliases.push(format!("{name}{}",b.text));}
    }
    for (a,b) in ja.choices.iter_mut().zip(&zh.choices) {
        for (left,right) in a.options.iter_mut().zip(&b.options) {
            if left.text!=right.text {left.langs.insert("zh-Hans".into(),right.text.clone());}
        }
    }
    true
}

pub fn parse(mut input:impl BufRead, separate_history:bool) -> Result<Vec<Script>,Box<dyn std::error::Error>> {
    let mut scripts=Vec::new();
    while !input.fill_buf()?.is_empty() {
        let name=String::from_utf8(read(&mut input)?)?;
        let japanese=read(&mut input)?;
        let chinese=read(&mut input)?;
        let Some(info)=bytecode::analyze(&japanese,true) else {continue;};
        let Some(mut parsed)=scene(&name,&japanese,SHIFT_JIS,info,separate_history) else {continue;};
        if !chinese.is_empty() {
            if let Some(translation)=classify(&chinese).and_then(|info|scene(&name,&chinese,GBK,info,false)) {
                pair(&mut parsed,&translation);
            }
        }
        if !parsed.lines.is_empty() || !parsed.choices.is_empty() {scripts.push(parsed);}
    }
    Ok(scripts)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn cmvs_ruby_uses_body_utf16_positions() {
        // Format-level case only: the trial contains no inline ruby or colour operands.
        let line=displayed("　🌸{夢/ゆめ}の{中/なか}").unwrap();
        assert_eq!(line.text,"🌸夢の中");
        assert_eq!((line.readings[0].start,line.readings[0].end),(2,3));
        assert_eq!(line.ruby[1],["中","なか"]);
    }

    #[test]
    fn cmvs_language_pair_requires_the_same_message_and_menu_sites() {
        fn script(text: &str) -> Script {
            Script {
                lines: vec![Line { id: "scene#42@88".into(), text: text.into(),
                    kind: Some(Kind::Narration), ..Default::default() }],
                choices: vec![Choice { id: "scene@112/choices".into(), after: 0,
                    options: vec![ChoiceOption { text: text.into(), ..Default::default() }], ..Default::default() }],
                ..Default::default()
            }
        }
        let mut japanese = script("先へ");
        let mut chinese = script("继续");
        chinese.lines[0].kind=Some(Kind::Dialogue);
        assert!(pair(&mut japanese, &chinese));
        assert_eq!(japanese.lines[0].langs["zh-Hans"], "继续");
        assert_eq!(japanese.choices[0].options[0].langs["zh-Hans"], "继续");
        chinese.choices[0].id = "scene@216/choices".into();
        let mut unpaired = script("先へ");
        chinese.lines[0].speaker = Some("人物".into());
        assert!(!pair(&mut unpaired, &chinese));
        assert!(unpaired.lines[0].langs.is_empty());
        assert!(unpaired.lines[0].aliases.is_empty());
        assert!(unpaired.choices[0].options[0].langs.is_empty());
        chinese.lines[0].id = "scene#43@88".into();
        assert!(!pair(&mut script("先へ"), &chinese));
    }
}
