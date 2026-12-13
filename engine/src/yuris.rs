// SPDX-License-Identifier: GPL-3.0-or-later
//! YSTB compiled instructions, identified by this release's YSCM command table.
mod eris;
mod names;
mod selection;
use eris::{Eris,Header};
use std::collections::{HashMap,HashSet};
use crate::model::{Choice, ChoiceOption, Control, Kind, Line, RubySpan, Script, TextRef, VoiceTrack};
use encoding_rs::SHIFT_JIS;
use std::borrow::Cow;
use std::io::BufRead;
use crate::frame::read as frame;

struct Arg<'a> {
    id: u16,
    kind: u16,
    data: &'a [u8],
    jump: Option<usize>,
}

fn sjis(bytes: &[u8]) -> Option<Cow<'_, str>> {
    SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes)
}

impl Arg<'_> {
    fn literal(&self) -> Option<Cow<'_, str>> {
        let [b'M', lo, hi, quote @ (b'\'' | b'"'), text @ .., end] = self.data else { return None };
        if self.kind != 3 || end != quote || u16::from_le_bytes([*lo,*hi]) as usize != text.len()+2 {
            return None;
        }
        sjis(text)
    }
}

struct Command<'a> { name:&'a str, args:Vec<Arg<'a>> }

struct File { name:String, code:Vec<u8>, args:Vec<u8>, resource:Vec<u8> }

impl File {
    fn number(&self)->Option<u16> {
        self.name.strip_prefix("yst")?.strip_suffix(".ybn")?.parse().ok()
    }

    fn decode<'a>(&'a self,commands:&'a [String],live:bool)->Option<Vec<Command<'a>>> {
        let mut records=self.args.chunks_exact(12);
        let mut program=Vec::with_capacity(self.code.len()/4);
        let command=|i:usize|commands.get(*self.code.get(i.checked_mul(4)?)? as usize).map(String::as_str);
        for (at,instruction) in self.code.chunks_exact(4).enumerate() {
            let name=command(at)?;
            let mut args=Vec::with_capacity(instruction[1] as usize);
            for index in 0..instruction[1] {
                let rec=records.next()?;
                let id=u16::from_le_bytes([rec[0],rec[1]]);
                let kind=u16::from_le_bytes([rec[2],rec[3]]);
                let size=u32::from_le_bytes(rec[4..8].try_into().ok()?) as usize;
                let start=u32::from_le_bytes(rec[8..12].try_into().ok()?) as usize;
                let bytes=self.resource.get(start..start.checked_add(size)?);
                // The old live model skipped a file when any record overran the
                // pool. Preserve its matching scope while enriching offline reads.
                if live && bytes.is_none() {return None;}
                let control=match (name,index,kind) {
                    ("IF"|"ELSE",1,0)=>Some("ELSE"),
                    ("IF",2,0)=>Some("IFEND"),
                    ("LOOP",1,0)=>Some("LOOPEND"),
                    _=>None,
                };
                // Control records store (instruction number, resource cursor),
                // not a length at that cursor. Validate both fields separately.
                let jump=control.filter(|expected|size>at && start<=self.resource.len()
                    && command(size)==Some(*expected)).map(|_|size);
                let data=if jump.is_some() {&[][..]} else {bytes?};
                args.push(Arg{id,kind,data,jump});
            }
            program.push(Command{name,args});
        }
        Some(program)
    }
}

#[derive(Default)]
struct Message {
    at: Option<usize>,
    text: String,
    dynamic: bool,
    voice: Option<String>,
    tracks:Vec<VoiceTrack>,
    uncertain_voice:bool,
    cues:Vec<(usize,char)>,
    slots:Vec<(usize,String)>,
}

// Both bracket styles are stripped by Yuris6Clean before it sends the source
// event. Keep readings in the reader's UTF-16 offsets, including repeated bases.
fn displayed(mut source: &str) -> Line {
    let mut line = Line::default();
    let mut offset = 0;
    while let Some(open) = source.find(['≪','＜']) {
        let (prefix, markup) = source.split_at(open);
        line.text.push_str(prefix);
        offset += prefix.encode_utf16().count();
        let bracket = markup.chars().next().unwrap();
        source = &markup[bracket.len_utf8()..];
        let close = if bracket == '≪' { '≫' } else { '＞' };
        if let Some((pair, rest)) = source.split_once(close) {
            if let Some((base, reading)) = pair.split_once('／') {
                if !pair.contains(['\r','\n','≪','＜']) {
                    let end = offset + base.encode_utf16().count();
                    line.text.push_str(base);
                    if end > offset && !reading.is_empty() {
                        line.readings.push(RubySpan { start:offset, end, reading:reading.into() });
                        line.ruby.push([base.into(),reading.into()]);
                    }
                    offset = end;
                    source = rest;
                    continue;
                }
            }
        }
        line.text.push(bracket);
        offset += bracket.len_utf16();
    }
    line.text.push_str(source);
    line
}

impl Message {
    fn finish(mut self, script:&mut Script, eris:&Eris) {
        let Some(at)=self.at else {return};
        if self.dynamic || self.text.trim().is_empty() {return;}
        if self.uncertain_voice {self.clear_voice();}
        // Whitespace next to an unresolved edge slot belongs to the line.
        let start=self.text.len()-self.text.trim_start().len();
        let end=self.text.trim_end().len();
        let start=self.slots.first().map_or(start,|(pos,_)|start.min(*pos));
        let end=self.slots.last().map_or(end,|(pos,_)|end.max(*pos));
        let shown=&self.text[start..end];
        // Preserve the established hook spelling. Offline, ERIS can explicitly
        // register both the script name and the name drawn on the name plate.
        let quote=shown.find('「').filter(|_|shown.ends_with('」'));
        let legacy=quote.and_then(|i|{
            let name=displayed(&shown[..i]).text;
            (!name.is_empty() && name.chars().count()<=12 &&
                !name.chars().any(|c|c.is_whitespace() || "、。！？「」『』…".contains(c))).then_some((i,name))
        });
        let registered=shown.char_indices().find_map(|(i,mark)|{
            if i==0 || !eris.marks.contains(&mark) {return None;}
            let id=displayed(&shown[..i]).text;
            eris.names.contains_key(&id).then_some((i,id))
        });
        let offset=if eris.live {legacy.as_ref()} else {registered.as_ref().or(legacy.as_ref())}
            .map(|(n,_)|*n).unwrap_or(0);
        let speaker_id=registered.as_ref().map(|(_,id)|id.clone()).filter(|_|offset>0);
        let speaker=if !eris.live && speaker_id.is_some() {
            // A blank PSTR2 can refer to an image or a player-editable name.
            // Keep the internal key without inventing a displayed name.
            speaker_id.as_ref().and_then(|id|eris.names.get(id)?.clone())
        } else {legacy.map(|(_,name)|name)};
        let speaker_ref=if speaker.is_none() {
            speaker_id.as_deref().and_then(|key|eris.slots.speaker(key))
        } else {None};
        let body=&shown[offset..];
        let mut row=displayed(body);
        let kind=if offset!=0 || quote==Some(0) {Kind::Dialogue} else {Kind::Narration};
        for key in speaker.iter().chain(speaker_id.iter()) {
            let alias=format!("{key}{}",row.text);
            if !row.aliases.contains(&alias) {row.aliases.push(alias);}
        }
        let prefix=start+offset;
        for (at,reference) in self.slots {
            // A name inside ruby markup, a non-literal speaker or an
            // ambiguous control boundary cannot be re-projected safely.
            // R consumes a byte in self.text, so its order is unambiguous.
            if at<prefix || at>end || self.cues.iter().any(|(pos,code)|*pos==at && *code!='R') {return;}
            let before=&body[..at-prefix];
            if before.rfind(['≪','＜'])>before.rfind(['≫','＞']) {return;}
            let p=displayed(before).text.encode_utf16().count();
            row.refs.push(TextRef {start:p,end:p,reference});
        }
        let mut body_len=None;
        for (pos,code) in self.cues {
            // Preserve only authored R instructions lost to edge trimming.
            // An interior newline already emits a break in scriptFields.
            if code=='R' && (start..end).contains(&pos) {continue;}
            let index=if pos<=prefix {0} else if pos>=end {
                *body_len.get_or_insert_with(||row.text.encode_utf16().count())
            } else {displayed(&body[..pos-prefix]).text.encode_utf16().count()};
            let mut cue=|kind| {
                let mut control=Control::new(index,kind);
                if eris.fields && pos<start && row.refs.first().is_some_and(|r|r.start==0) {
                    control.before_ref=Some(true);
                }
                row.controls.push(control);
            };
            match code {
                'R'=>cue("break"),
                'C'=>cue("wait"),
                'P'=>{cue("page");cue("clear");}
                _=>{}
            }
        }
        script.lines.push(Line {
            id:format!("{}#{at}",script.name),index:script.lines.len() as u32,
            kind:Some(kind),speaker,speaker_id,speaker_ref,voice:self.voice,voice_tracks:self.tracks,..row
        });
    }

    fn clear_voice(&mut self) {
        self.voice=None;
        self.tracks.clear();
    }

    fn sound(&mut self, cmd:&Command, eris:&Eris) {
        if eris.live {
            if cmd.args.iter().any(|a|a.id==1 && a.data==[b'B',1,0,21]) {
                self.voice=cmd.args.iter().find(|a|a.id==22).and_then(Arg::literal).map(Cow::into_owned);
            }
            return;
        }
        let mode=cmd.arg(1).and_then(Arg::number);
        if mode.is_some_and(|n|!(21..=30).contains(&n)) {return;}
        // An unresolved playback could replace or accompany another channel.
        // Keep the text as negative evidence for a saved-line lookup.
        let Some((n,voice))=mode.filter(|&n|n==21 || eris.channels)
            .zip(cmd.arg(22).and_then(Arg::literal)) else {
            self.uncertain_voice=true;
            return;
        };
        if !eris.channels {self.voice=Some(voice.into_owned());return;}
        let channel=Some(crate::model::VoiceChannel::Number((n-20) as u32));
        self.tracks.retain(|v|v.channel!=channel);
        if !voice.is_empty() {
            self.tracks.push(VoiceTrack{voice:voice.into_owned(),channel,voice_owner:None});
        }
        self.voice=match self.tracks.as_slice() {[one]=>Some(one.voice.clone()),_=>None};
    }

    fn expression(&mut self,args:&[Arg],eris:&Eris,at:usize) {
        let code=match args {
            [a] if a.kind==3 && !eris.live=>eris.inline.get(a.data),
            _=>None,
        };
        match code {
            Some('R')=>{
                if eris.fields {self.cues.push((self.text.len(),'R'));}
                self.text.push('\n');
            }
            Some(&c @ ('C'|'P'))=>self.cues.push((self.text.len(),c)),
            _=>{
                if let [a]=args {
                    if !eris.live && a.kind==3 && a.id==0 {
                        if let Some(reference)=eris.slots.body(a) {
                            self.at.get_or_insert(at);
                            self.slots.push((self.text.len(),reference));
                            return;
                        }
                    }
                }
                self.dynamic=true;
            }
        }
    }
}

fn selection(code:&[Command],at:usize,script:&mut Script,eris:&Eris) {
    let mut slots:Vec<_>=code[at].args.iter().filter(|a|(21..=30).contains(&a.id)).collect();
    slots.sort_by_key(|a|a.id);
    let mut options=Vec::new();
    let mut visible=Vec::new();
    for slot in slots {
        let Some(label)=slot.literal() else {return};
        if !label.is_empty() {
            visible.push(slot.id-20);
            options.push(ChoiceOption{text:label.into_owned(),..Default::default()});
        }
    }
    if options.is_empty() {return;}
    if let Some(targets)=selection::targets(code,at,&visible,eris) {
        for (item,target) in options.iter_mut().zip(targets) {
            item.target=Some(target);
            item.target_kind=Some("label");
        }
    }
    script.choices.push(Choice{id:format!("{}#{at}/choices",script.name),
        after:script.lines.len() as i64-1,options,..Default::default()});
}

fn scene(name:String,code:&[Command],eris:&Eris,entries:Option<&HashSet<usize>>)->Option<Script> {
    let mut script=Script{name,active:true,..Script::default()};
    let mut message=Message::default();
    for (at,cmd) in code.iter().enumerate() {
        // A jump can enter here without executing the preceding es.SND.
        if entries.is_some_and(|sites|sites.contains(&at)) {message.clear_voice();}
        match cmd.name {
            "WORD"=>{
                message.at.get_or_insert(at);
                if let [arg]=cmd.args.as_slice() {
                    if arg.kind==0 {
                        if let Some(text)=sjis(arg.data) {
                            message.text.push_str(&text);
                            continue;
                        }
                    }
                }
                message.dynamic=true;
            }
            "_"=>message.expression(&cmd.args,eris,at),
            "RETURNCODE"=>std::mem::take(&mut message).finish(&mut script,eris),
            "GOSUB" if cmd.calls("es.SND")=>message.sound(cmd,eris),
            "GOSUB" if cmd.calls("es.SEL.SET")=>selection(code,at,&mut script,eris),
            "IF"|"ELSE"|"ELSEIF"|"IFEND"|"GOTO"|"RETURN"|"GO"=>{
                if cmd.name=="GO" && eris.live {continue;}
                if message.at.is_some() {message.dynamic=true;}
                message.clear_voice();
            }
            _=>{}
        }
    }
    (!script.lines.is_empty() || !script.choices.is_empty()).then_some(script)
}

pub fn parse(input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>> {
    parse_mode(input,false)
}

pub fn parse_fields(input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>> {
    parse_mode(input,true)
}

fn parse_mode(mut input:impl BufRead,fields:bool)->Result<Vec<Script>,Box<dyn std::error::Error>> {
    let (commands,labels,live)=match serde_json::from_slice(&frame(&mut input)?)? {
        Header::Legacy(commands)=>(commands,Vec::new(),true),
        Header::Indexed{commands,labels}=>(commands,labels,false),
    };
    let mut eris=Eris{live,fields:fields && !live,..Default::default()};
    let mut files=Vec::new();
    let mut scripts=Vec::new();
    let mut lengths=HashMap::new();
    while !input.fill_buf()?.is_empty() {
        let file=File{name:String::from_utf8(frame(&mut input)?)?,
            code:frame(&mut input)?,args:frame(&mut input)?,resource:frame(&mut input)?};
        // Live callers and old frames use the original command array. Retain
        // their streaming memory use and do not apply any offline metadata.
        if live {
            if let Some(code)=file.decode(&commands,true) {
                if let Some(parsed)=scene(file.name.clone(),&code,&eris,None) {scripts.push(parsed);}
            }
            continue;
        }
        if let Some(id)=file.number() {lengths.insert(id,file.code.len()/4);}
        files.push(file);
    }
    // A release can put the ERIS libraries after its scenarios. Gather only
    // declared helpers and standalone character definitions before projecting.
    let mut locations=HashMap::<u16,Vec<_>>::new();
    let mut entries=HashMap::<u16,HashSet<usize>>::new();
    let mut unique=HashSet::new();
    let mut ambiguous=HashSet::new();
    for label in &labels {
        if !unique.insert(label.label.to_ascii_uppercase()) {ambiguous.insert(label.label.to_ascii_uppercase());}
    }
    for label in labels {
        let key=label.label.to_ascii_uppercase();
        if !lengths.get(&label.script).is_some_and(|&n|label.index<n) {continue;}
        // Duplicate label names cannot prove a helper, but each is a possible entry.
        entries.entry(label.script).or_default().insert(label.index);
        if ambiguous.contains(&key) {continue;}
        eris.labels.insert(label.label);
        if matches!(key.as_str(),"ES.CHAR.NAME"|"ES.CHAR.NAME.SEARCH"|"ES.TX.CRPREPLACE"|"ES.SEL.BTN.SEL.ON"|"ES.SND") {
            locations.entry(label.script).or_default().push((key,label.index));
        }
    }
    let word=commands.iter().position(|s|s=="WORD");
    for file in &files {
        let routines=file.number().and_then(|id|locations.get(&id));
        let definitions=!file.code.chunks_exact(4).any(|c|Some(c[0] as usize)==word);
        if routines.is_none() && !definitions {continue;}
        let Some(code)=file.decode(&commands,live) else {continue;};
        if definitions {eris.names(&code);}
        if let Some(entries)=routines {
            for (name,at) in entries {eris.routine(name,*at,&code);}
        }
    }
    for file in files {
        if let Some(code)=file.decode(&commands,live) {
            let sites=file.number().and_then(|id|entries.get(&id));
            if let Some(parsed)=scene(file.name.clone(),&code,&eris,sites) {scripts.push(parsed);}
        }
    }
    Ok(scripts)
}
