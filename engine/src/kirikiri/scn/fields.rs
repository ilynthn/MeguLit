// SPDX-License-Identifier: GPL-3.0-or-later
//! The compiled scene keeps a text pool and, separately, its instruction stream.
use super::{clean,lang_tags,Value};
use crate::model::{ColorSpan, Control, Effect, Kind, Line, MessageWindow, VoiceTrack};

#[derive(Default, Clone, Copy)]
pub(super) struct State<'a> {
    pub clear: bool,
    no_text: bool,
    chat: Option<&'a [Value]>,
    ambiguous: bool,
}

// Only scalar integers at the instruction level reference texts, starting at 1.
// Tuples contain unrelated line numbers, checkpoints, and command parameters.
// Older exports omit the stream and store the messages directly.
pub(super) fn messages(scene: &Value, fields: bool) -> impl Iterator<Item=(&Value, State<'_>)> {
    let texts = scene["texts"].as_array().map_or(&[][..], Vec::as_slice);
    let stream = scene.get("lines").filter(|_| fields);
    let direct = if stream.is_some() { &[] } else { texts };
    let mut pending = State::default();
    let refs = stream.and_then(Value::as_array).into_iter().flatten().filter_map(move |op| {
        if let Some(index) = op.as_u64() {
            let state = std::mem::take(&mut pending);
            let slot = usize::try_from(index.checked_sub(1)?).ok()?;
            return Some((texts.get(slot)?,state));
        }
        let command = op.as_array()?;
        match command.first()?.as_str()? {
            "er" if command.len()==1 || (command.len()==3 && command[1]=="all" && command[2]=="true") => pending.clear=true,
            "phonechat" => match command.get(1).and_then(Value::as_str) {
                Some("add"|"delay") => {
                    pending.ambiguous |= pending.chat.replace(&command[1..]).is_some();
                }
                Some("sync") => {}
                _ => { pending.chat=None; pending.ambiguous=false; }
            },
            "startline" => pending.no_text=command[1..].chunks_exact(2).any(|p|p[0]=="notext" && p[1]==1),
            _ => {}
        }
        None
    });
    direct.iter().map(|t| (t, State::default())).chain(refs)
}

fn literal(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| !s.trim().is_empty() && !s.starts_with(['&','%']))
}

pub(super) fn tracks(line: &mut Line, voices: &Value) {
    for clip in voices.as_array().into_iter().flatten() {
        let Some(voice)=literal(&clip["voice"]) else { continue };
        // A reference retained for history or another use need not play here.
        let play=&clip["noplay"];
        if !play.is_null() && play!=0 && play!=false {
            let mut control=Control::new(0,"noplay");
            control.value=Some(voice.into());
            line.controls.push(control);
            continue;
        }
        let voice_owner=literal(&clip["name"]).map(String::from);
        line.voice_tracks.push(VoiceTrack{voice:voice.into(),voice_owner,channel:None});
    }
    // Concurrent tracks have no declared lead. A suppressed clip never
    // enters this list, so one remaining track is still unambiguous.
    if let [track] = line.voice_tracks.as_slice() {
        line.voice=Some(track.voice.clone());
        line.voice_owner=track.voice_owner.clone();
    }
}

// A notext line can be a message printed by the phone plug-in instead.
// Its displayed text must agree with this very command. The saved chat
// buffer may still end with the PREVIOUS message for delayed delivery.
fn chat(line:&mut Line,raw:&str,args:&[Value])->bool {
    if args.len()%2!=0 {return false;}
    let arg=|key:&str|args.chunks_exact(2).find(|a| a[0]==key).and_then(|a|a[1].as_str());
    let Some(text)=arg("text").filter(|s|!s.is_empty()) else {return false};
    if text!=raw && (!raw.contains("\\[") || raw.replace("\\[","[")!=text) {return false;}
    match args[0].as_str() {
        Some("add") if arg("add")==Some("true")=>{},
        Some("delay")=>{
            let Some(ms)=arg("delay").and_then(|s|s.parse::<u32>().ok()) else {return false};
            let mut delay=Control::new(0,"delay");
            delay.value=Some(format!("{ms}ms"));
            line.controls.push(delay);
        }
        _=>return false,
    }
    let side=match arg("right"){
        Some("0")=>Some("left".into()),Some("1")=>Some("right".into()),_=>None
    };
    line.window=Some(MessageWindow{kind:Some("bubble".into()),id:Some("phonechat".into()),side,..Default::default()});
    true
}

pub(super) fn message(line:&mut Line,t:&[Value],slot:usize,state:State<'_>) {
    line.speaker_id=super::str_in(t,0);
    if line.speaker_id.is_some() && line.speaker.is_none() {
        // The plate can be suppressed independently of the actor slot.
        line.kind=Some(Kind::Unknown);
        line.role=Some("body".into());
    }
    if state.clear {
        line.page=true;
        line.controls.push(Control::new(0,"clear"));
    }
    if let Some(v)=t.get(slot+1) { tracks(line,v); }
    if state.no_text {
        let raw=t[slot].get(0).and_then(|s|s.get(1)).and_then(Value::as_str);
        if !state.ambiguous && state.chat.zip(raw).is_some_and(|(cmd,text)|chat(line,text,cmd)) {return;}
        line.kind=Some(Kind::Unknown);
        line.role=Some("notext".into());
        return;
    }
    if let Some(env)=t.get(slot+3) {
        if let Some(id)=literal(&env["meswinchange"]).or_else(||literal(&env["_meswinchange"])) {
            line.window=Some(MessageWindow{id:Some(id.into()),..Default::default()});
        }
    }
}

// A scene title describes the chapter. It does not consume the preceding
// message as the anchor of a select-only scene.
pub(super) fn title(root:&Value, scene:&Value) -> Option<Line> {
    let title=scene.get("title")?;
    let main=title.as_str().or_else(||title.get(0)?.as_str())?;
    let text=clean(main);
    if text.trim().is_empty() { return None; }
    let mut line=Line{kind:Some(Kind::Title),text,..Default::default()};
    if let Some(slots)=title.as_array() {
        let tags=lang_tags(root,slots.len());
        for (k,v) in slots.iter().enumerate().skip(1) {
            if let (Some(tag), Some(s))=(tags.get(k),v.as_str().filter(|s|!s.is_empty())) {
                line.langs.insert(tag.clone(),clean(s));
            }
        }
    }
    Some(line)
}

// "tag" can be the branch flag key. "storage" and "target" are the
// destination pair, written in the same form as KAG link/button records.
pub(super) fn destination(o:&Value) -> Option<String> {
    let target=literal(&o["target"])?;
    if !target.starts_with('*') || target.len()==1 {return None;}
    let storage=match o.get("storage") {
        None|Some(Value::Null)=>"",
        Some(v) if v==""=>"",
        Some(v)=>literal(v)?,
    };
    Some(format!("{storage}{target}"))
}

#[derive(Default)]
pub(super) struct Inline {
    color: Option<(usize,String)>,
    font: Option<(usize,String)>,
}

impl Inline {
    fn close_color(&mut self, line:&mut Line, end:usize) {
        if let Some((start,color))=self.color.take().filter(|(start,_)| *start<end) {
            line.colors.push(ColorSpan{start,end,color});
        }
    }
    fn close_font(&mut self, line:&mut Line, end:usize) {
        if let Some((start,value))=self.font.take().filter(|(start,_)| *start<end) {
            line.effects.push(Effect{start,end,kind:"font".into(),value});
        }
    }
    pub(super) fn command(&mut self,line:&mut Line,offset:usize,tag:&[char]) {
        match tag {
            ['#',hex @ ..,';']=>{
                self.close_color(line,offset);
                self.color=crate::kirikiri::ks::color_of(&hex.iter().collect::<String>()).map(|color|(offset,color));
            }
            ['%','f',chars @ ..,';']=>{
                self.close_font(line,offset);
                let name=chars.iter().collect::<String>();
                if !name.is_empty() && name!="user" { self.font=Some((offset,name)); }
            }
            ['%','r']=>self.finish(line,offset),
            _=>{}
        }
    }
    pub(super) fn finish(&mut self,line:&mut Line,end:usize) {
        self.close_color(line,end);
        self.close_font(line,end);
    }
}
