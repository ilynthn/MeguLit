// SPDX-License-Identifier: GPL-3.0-or-later
mod avg;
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
    text_line(raw,fields,false)
}

fn text_line(raw:&str,fields:bool,player:bool)->Line {
    let mut line=Line::default();
    let mut rest=raw.trim();
    let mut pos=0;
    let mut colors=Vec::new();
    let mut sizes=Vec::new();
    while let Some((before,tail))=rest.split_once('[') {
        let Some((tag,after))=tail.split_once(']') else {break};
        avg::literal(&mut line,&mut pos,before,player);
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
    avg::literal(&mut line,&mut pos,rest,player);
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

fn select(raw:&str,fields:bool,targets:Option<&[Option<&str>]>) -> (Vec<ChoiceOption>,bool) {
    let raw = if fields {avg::separate(raw).0} else {raw};
    let mut options=Vec::new();
    let mut in_tag=false;
    let mut quoted=false;
    let mut ambiguous=false;
    let mut start=0;
    let mut ordinal=0;
    let mut partial=false;
    for (at,c) in raw.char_indices().chain(std::iter::once((raw.len(),','))) {
        match c {
            '"' if fields => quoted=!quoted,
            '[' if !quoted=>in_tag=true, ']' if !quoted=>in_tag=false,
            // QLIE text tags contain commas. The AVG dispatch grammar
            // protects quoted fields only, so the ordinals can disagree.
            ',' if in_tag && !quoted=>ambiguous=true,
            ',' if !in_tag && !quoted=>{
                let row=display(&raw[start..at],fields);
                if row.text.is_empty() {
                    partial=fields;
                } else {
                    let mut item=ChoiceOption{text:row.text,..Default::default()};
                    if fields {
                        item.ruby=row.ruby;
                        item.readings=row.readings;
                        if let Some(Some(label))=targets.and_then(|v|v.get(ordinal)) {
                            item.target=Some((*label).into());
                            item.target_kind=Some("label");
                        }
                    }
                    options.push(item);
                }
                ordinal+=1;
                start=at+1;
            }
            _=>{}
        }
    }
    if targets.is_some_and(|v|v.len()!=ordinal || in_tag || quoted || ambiguous) {
        for option in &mut options { option.target=None;option.target_kind=None; }
    }
    (options,partial)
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
    let mut avg_session=false;
    let mut player=false;
    let mut after_body=None;
    let routes=if fields {avg::routes(source)} else {Default::default()};
    let mut body_at=-1;
    for (position,raw) in source.lines().enumerate(){
        let raw=raw.trim();
        let id=format!("{name}#{}",position+1);
        if fields {
            if after_body==Some(position) {
                if let Some(row)=script.lines.last_mut() {avg::wait(raw,row);}
            }
            if let Some(on)=avg::session(raw){avg_session=on;}
            if raw.starts_with(['@','\\','^']) {
                // Do not infer a player name across a join or an unknown call.
                player=avg_session && avg::name_entry(raw);
            }
            if avg_session && raw.is_empty(){speaker=None;voice=None;}
        }
        if raw.is_empty(){continue;}
        if let Some(choices)=avg::select(raw){
            let (options,partial)=select(choices,fields,routes.get(&position).map(Vec::as_slice));
            if !options.is_empty(){script.choices.push(Choice{id,after:body_at,options,partial,..Default::default()});}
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
                } else if avg_session && raw.starts_with('％') {
                    voice=avg::clip(raw);
                } else {
                    voice=None;
                    if raw.starts_with(['@','\\']) || avg_session {speaker=None;}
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
                    let mut r=text_line(raw,fields,player);
                    r.speaker=speaker.take();
                    r.voice=voice.take();
                    if avg_session {avg::actor(&mut r,player);}
                    r
                }
                _=>{
                    if fields {speaker=None;voice=None;}
                    continue;
                }
            };
            speaker=None;
            voice=None;
            if row.text.is_empty() && row.refs.is_empty(){continue;}
            let kind=if row.speaker.is_some() || row.speaker_ref.is_some(){Kind::Dialogue}else{Kind::Narration};
            if let Some(who)=&row.speaker {row.aliases.push(format!("{who}{}",row.text));}
            body_at=script.lines.len() as i64;
            after_body=Some(position+1);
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
    fn a_selection_value_alone_is_not_a_route() {
        let direct = "@@@!AVG/preselect.s\n";
        let labels = "@@A\n空\n@@B\n山";
        let dispatch = "\\jmp,AVG_SelectCurLabel,self";
        let menu = |prelude:&str, values:&str, action:&str, destinations:&str| {
            let data = format!("{prelude}^select,甲,乙\n^selectlabel,{values}\n{action}\n{destinations}");
            let tmp = scene_fields("route.s", data.as_bytes()).unwrap();
            tmp.choices[0].options.iter().map(|o|o.target.clone()).collect::<Vec<_>>()
        };
        let none = vec![None,None];
        assert_eq!(menu("", "@@A,@@B", dispatch, labels),none);
        assert_eq!(menu(direct, "0,1", dispatch, labels),none);
        let tagged=format!("{direct}^select,[rb,空,そら],山^selectlabel,@@A,@@B\n{dispatch}\n{labels}");
        let guarded=scene_fields("tagged.s",tagged.as_bytes()).unwrap();
        assert!(guarded.choices[0].options.iter().all(|o|o.target.is_none()));
        assert_eq!(guarded.choices[0].options[0].readings[0].reading,"そら");
        assert_eq!(menu(direct, "@@top,@@!top", dispatch, "@@top\n朝\n@@!top\n昼\n@@main\n夜"),none);
        assert_eq!(menu("@@@!avg/preselect.s\n@@@!avg/footer.s\n", "@@A,@@B", dispatch, labels),none);
        assert_eq!(menu(direct, "@@A", dispatch, labels),none);
        assert_eq!(menu(direct, "@@A,@@B", "\\jmp,AVG_SelectCurLabel,\"other.s\"", labels),none);
        assert_eq!(menu(direct, "@@A,@@B", "\\cal,AVG_SelectCurLabel=other\n\\jmp,AVG_SelectCurLabel", labels),none);
        assert_eq!(menu(direct, "@@A,@@B", "\\jmp,ResultStr[0]", labels),none);
        assert_eq!(menu(direct, "@@A,@@B", dispatch,"@@A\n空\n@@a\n雨\n@@B"),none);
        assert_eq!(menu(direct, "@@A,Choice[1]", dispatch,labels),[Some("@@A".into()),None]);
        assert_eq!(menu(direct, "@@missing,@@b", dispatch,labels),[None,Some("@@B".into())]);
    }

    #[test]
    fn legacy_result_index_selects_an_explicit_case_not_an_address() {
        let routes = |header:&str, slot:&str, cases:&str| {
            let data=format!("@@@!{header}\n^select,夜,朝\n\\case,{slot}\n{cases}\n@@Moon\n月\n@@Sun\n太陽");
            scene_fields("legacy.s",data.as_bytes()).unwrap().choices[0].options
                .iter().map(|o|o.target.clone()).collect::<Vec<_>>()
        };
        let header="library/avg/header.s";
        let slot="ResultBtnInt[0]";
        let table="\\ans,1\n\\go,@@Sun,self\n\\ans,0\n\\jmp,@@Moon\n\\end";
        let none=vec![None,None];
        assert_eq!(routes(header,slot,table),[Some("@@Moon".into()),Some("@@Sun".into())]);
        assert_eq!(routes("avg/header.s",slot,table),none);
        assert_eq!(routes(header,"ResultInt[0]",table),none);
        for invalid in [
            table.replace("ans,1","ans,0"), table.replace("ans,1","ans,999999999"),
            table.replace("ans,0","ans,var"), table.replace("go,@@Sun,self","go,@@Sun,elsewhere.s"),
            table.replace("\\end",""), table.replace("@@Moon","@@Unknown"),
            table.replace("\\go","\\if,flag\\then\n\\go"),
        ] {assert_eq!(routes(header,slot,&invalid),none);}
    }

    #[test]
    fn actor_and_voice_markers_require_a_live_avg_paragraph() {
        let data = "【東＠？？？】\n％unused\n「日」\n@@@!avg/header.s\n％old\n\n【東＠？？？】\n「月」\n％v01\n@@join\n「星」\n％v02\n【？？？】\n「夜」\n@@@!avg/footer.s\n％end\n【東＠霞】\n「雪」";
        let script=scene_fields("voices.s",data.as_bytes()).unwrap();
        let r=&script.lines;
        assert_eq!(r.len(),5);
        assert_eq!(r[0].speaker.as_deref(),Some("東＠？？？"));
        assert!(r[0].speaker_id.is_none()&&r[0].voice.is_none());
        assert_eq!(r[1].speaker_id.as_deref(),Some("東"));
        assert_eq!(r[1].speaker.as_deref(),Some("？？？"));
        assert!(r[1].voice.is_none()&&r[2].voice.is_none());
        assert_eq!(r[3].voice.as_deref(),Some("v02"));
        assert!(r[3].voice_owner.is_none());
        assert_eq!(r[4].speaker.as_deref(),Some("東＠霞"));
        assert!(r[4].voice.is_none());
    }

    #[test]
    fn user_slots_and_waits_use_visible_utf16_positions_only() {
        let source="@@@!avg2/header.s\n【＄ユーザー＄】\n「＄ユーザー＄」\n\\sub,@@TOP,\"scenario\\name\\name.s\"\n【主＠＄ユーザー＄】\n🌙「＄ユーザー＄[s,16,16][c,$FFFFFFFF][rb,星,ほし][c,$FF123456][n]雨＄ユーザー＄」\n\\clk,2000\n一瞬\n\\wait,120\n@@join\n「＄ユーザー＄」\n^bg,foo\n\\clk,900";
        let script=scene_fields("name.s",source.as_bytes()).unwrap();
        let rows=&script.lines;
        assert_eq!(rows[0].text,"「＄ユーザー＄」");
        assert_eq!(rows[0].speaker.as_deref(),Some("＄ユーザー＄"));
        assert!(rows[0].speaker_ref.is_none()&&rows[0].refs.is_empty());
        let row=&rows[1];
        assert_eq!(row.speaker_ref.as_deref(),Some("_avg_username"));
        assert_eq!(row.speaker_id.as_deref(),Some("主"));
        assert!(row.speaker.is_none());
        assert_eq!(row.text,"🌙「星\n雨」");
        assert_eq!(row.refs.iter().map(|r|(r.start,r.end)).collect::<Vec<_>>(),[(3,3),(6,6)]);
        assert_eq!((row.readings[0].start,row.readings[0].end),(3,4));
        assert_eq!((row.colors[0].start,row.colors[0].end),(3,4));
        assert_eq!((row.effects[0].start,row.effects[0].end),(3,7));
        assert_eq!((row.controls[0].at,row.controls[0].kind.as_str(),row.controls[0].value.as_deref()),(7,"wait",Some("2000ms")));
        assert_eq!(rows[2].controls[0].kind,"pause");
        assert_eq!(rows[3].text,"「＄ユーザー＄」");
        assert!(rows[3].controls.is_empty());
    }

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
