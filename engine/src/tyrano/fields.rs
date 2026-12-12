// SPDX-License-Identifier: GPL-3.0-or-later
//! Additional fields for the explicitly requested offline reading.
use super::{attr, color_of, literal, Reader, Tag};
use crate::kirikiri::ks::Font;
use crate::model::{ColorSpan, Control, Effect, Kind, Line, MessageWindow};
use std::collections::HashMap;

#[derive(Clone,Default)]
pub(super) struct Style {
    pub font: Font,
    pub color: Option<String>,
    pub shadow: Option<String>,
    pub edge: Option<String>,
    pub effect: Option<String>,
}

#[derive(Default)]
pub(super) struct Marker {
    color: Option<String>,
    ink: Option<String>,
    coverage: Option<u32>,
}

pub(super) struct Sequence {
    pub template: String,
    pub number: Option<u32>,
    pub buffer: Option<String>,
}

impl Style {
    pub fn patch(&mut self,t:&Tag,args:&HashMap<String,String>,detailed:bool) {
        let get=|key:&str|attr(t,args,key);
        let has=|key:&str|t.attrs.contains_key(key);
        if has("size") { self.font.size=get("size").parse().ok().filter(|n|!detailed||*n>0); }
        if has("bold") { self.font.bold=get("bold").parse().ok(); }
        if has("italic") { self.font.italic=get("italic").parse().ok(); }
        if has("color") {
            let v=get("color");
            self.color=v.is_ascii().then(||color_of(v)).flatten();
        }
        if !detailed { return }
        if has("shadow") { self.shadow=color_of(get("shadow")); }
        if has("edge") {
            self.edge=color_of(get("edge"));
            if self.edge.is_none() && get("edge")!="none" { self.shadow=None; }
        }
        if has("effect") {
            let v=get("effect");
            self.effect=(literal(v)&&v!="none").then(||v.to_owned());
        }
    }

    pub fn span(&self,row:&mut Line,start:usize,end:usize,marker:Option<&Marker>) {
        self.font.span(start,end,&mut row.effects);
        let mut add=|kind:&str,value:&str|row.effects.push(Effect{start,end,kind:kind.into(),value:value.into()});
        // The text renderer uses the shadow only in the absence of an edge.
        if let Some(edge)=&self.edge { add("outline",edge); }
        else if let Some(shadow)=&self.shadow { add("shadow",shadow); }
        if let Some(effect)=&self.effect { add("animation",effect); }
        let ink=if let Some(m)=marker {
            if let Some(color)=&m.color {add("highlight",color);}
            if let Some(size)=m.coverage {add("highlight-size",&format!("{size}%"));}
            &m.ink
        } else {&self.color};
        if let Some(color)=ink {
            if let Some(last)=row.colors.last_mut().filter(|c|c.end==start&&c.color==*color) {last.end=end;}
            else {row.colors.push(ColorSpan{start,end,color:color.clone()});}
        }
    }
}

impl Reader<'_> {
    // voconfig assigns an SE buffer independently of the optional automatic
    // voice sequence. A later call can reset just the number or the template.
    pub(super) fn voice_config(&mut self,t:&Tag,args:&HashMap<String,String>) {
        let get=|key:&str|attr(t,args,key);
        let buffer=match get("sebuf"){""=>"0",s=>s};
        if literal(buffer) {self.voice_buffers.insert(buffer.into());}
        let id=get("name");
        if !literal(id) {return}
        let voice=self.auto.entry(id.to_owned()).or_insert_with(||Sequence{
            template:String::new(),number:Some(0),buffer:literal(buffer).then(||buffer.into())
        });
        if !get("vostorage").is_empty() {voice.template=get("vostorage").into();}
        if !get("number").is_empty() {voice.number=get("number").parse().ok();}
    }

    pub(super) fn sound(&mut self,t:&Tag,args:&HashMap<String,String>) {
        let get=|key:&str|attr(t,args,key);
        let buf=match get("buf"){""=>"0",s=>s};
        if get("clear")=="true"||self.active_buffer.as_deref()==Some(buf)
            ||get("buf_all")=="true"||!literal(buf) {
            self.active_buffer=None;self.voice=None;self.voice_owner=None;
        }
        if t.name=="playse" && self.voice_buffers.contains(buf) && literal(get("storage")) {
            self.voice=Some(get("storage").into());
            self.voice_owner=None;
            self.active_buffer=Some(buf.into());
        }
    }

    pub(super) fn mark(&mut self,t:&Tag,args:&HashMap<String,String>) {
        let get=|key:&str|attr(t,args,key);
        self.marker=Some(Marker {
            color:if t.attrs.contains_key("color"){color_of(get("color"))}else{Some("#ffff00".into())},
            ink:if t.attrs.contains_key("font_color"){color_of(get("font_color"))}else{self.style.color.clone()},
            coverage:get("size").parse().ok().filter(|&n|n<=100),
        });
    }

    // A click may have finished the row already. Only adjacent display
    // controls may extend it, never a label, another layer, or a menu.
    pub(super) fn control(&mut self,kind:&str,value:Option<String>) {
        if self.broken || self.link.is_some() {return}
        let row=if !self.line.text.is_empty(){&mut self.line}
            else if let Some(index)=self.previous {&mut self.script.lines[index]}
            else {return};
        let mut control=Control::new(row.text.encode_utf16().count(),kind);
        control.value=value;
        row.controls.push(control);
    }

    pub(super) fn forget_fields(&mut self) {
        self.previous=None;
        self.marker=None;
        self.style=Style::default();
        self.defaults=Style::default();
        self.backlog=self.log_disabled.then_some(false);
        self.unknown_speaker|=self.speaker.is_some()||self.speaker_id.is_some();
        self.speaker=None;
        self.speaker_id=None;
        self.speaker_color=None;
        self.speaker_ref=None;
        self.voice=None;
        self.voice_owner=None;
        self.active_buffer=None;
        self.voice_buffers.clear();
        self.auto.clear();
    }

    // These tags do not write to the dialogue layer. Their text, alignment
    // and coordinates must never change the next spoken line.
    pub(super) fn auxiliary(&mut self,pos:usize,t:&Tag,args:&HashMap<String,String>) {
        let get=|key:&str|attr(t,args,key);
        let raw=get(if t.name=="title" {"name"}else{"text"});
        if !literal(raw) || self.link.is_some() {return}
        let text=if t.name=="title"{raw.to_owned()}else{
            raw.replace("<br>","\n").replace("<br/>","\n").replace("<br />","\n")
        };
        if text.contains('<') || text.trim().is_empty() {return}
        let mut row=Line{text,..Default::default()};
        match t.name.as_str() {
            "title"=>row.kind=Some(Kind::Title),
            "dialog"=>row.kind=Some(Kind::System),
            "pushlog"=>{
                if self.backlog==Some(false) {return}
                row.kind=Some(Kind::System);
                row.role=Some("history".into());
                row.backlog=self.backlog;
            }
            "ptext"|"mtext"=>{
                if !t.attrs.contains_key("x") || !t.attrs.contains_key("y")
                    || (t.name=="ptext" && (!t.attrs.contains_key("layer")
                        || !matches!(get("overwrite"),""|"false"))) {return}
                let layer=match get("layer") {"" if t.name=="mtext"=>"0",v=>v};
                row.kind=Some(Kind::Unknown);
                row.role=Some("draw".into());
                row.window=Some(MessageWindow{
                    id:literal(layer).then(||layer.to_owned()),
                    page:match get("page"){""|"fore"=>Some("fore".into()),"back"=>Some("back".into()),_=>None},
                    x:get("x").parse().ok(),y:get("y").parse().ok(),
                    w:get("width").parse().ok(),vertical:get("vertical").parse().ok(),
                    ..Default::default()
                });
                row.align=match get("align"){v@("left"|"center"|"right")=>Some(v.to_owned()),_=>None};
                row.size=get("size").parse().ok().filter(|&n|n>0);
                let mut style=Style::default();
                style.patch(t,args,true);
                let end=row.text.encode_utf16().count();
                style.span(&mut row,0,end,None);
            }
            _=>return,
        }
        self.finish();
        self.group();
        self.previous=None;
        row.index=self.script.lines.len() as u32;
        row.id=format!("{}#{pos}:{}:{}",self.script.name,t.name,row.index);
        self.script.lines.push(row);
    }
}
