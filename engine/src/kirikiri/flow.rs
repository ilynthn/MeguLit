// SPDX-License-Identifier: GPL-3.0-or-later
use super::ks::{MacroInfo, Tag};
use super::window::Windows;
use crate::model::LineLayout;
use std::collections::HashMap;

pub(super) type Entries = HashMap<String, Windows>;
type Live = Option<Windows>;

fn join(dest:&mut Live,src:&Live) {
    if let Some(src)=src {
        if let Some(dest)=dest {dest.intersect(src);} else {*dest=Some(src.clone());}
    }
}
pub(super) fn insert(entries:&mut Entries,label:&str,state:&Windows)->bool {
    if let Some(old)=entries.get_mut(label) {
        let before=old.clone();
        old.intersect(state);
        *old!=before
    } else {entries.insert(label.into(),state.clone());true}
}

struct Branch { remaining:Live, finished:Live }
pub(super) struct PathState {
    name:String,
    live:Live,
    branches:Vec<Branch>,
    enabled:bool,
    pub edges:HashMap<String, Entries>,
}

impl PathState {
    pub fn new(name:&str,canvas:[u32;2],entries:&Entries)->Self {
        Self {name:name.to_lowercase(),live:entries.get("").cloned(),branches:Vec::new(),enabled:!canvas.contains(&0),edges:HashMap::new()}
    }
    pub fn label(&mut self,label:&str,entries:&Entries) {
        for key in [label,"*"] {
            if let Some(state)=entries.get(key) {join(&mut self.live,&Some(state.clone()));}
            if let Some(state)=self.edges.get(&self.name).and_then(|map|map.get(key)) {
                join(&mut self.live,&Some(state.clone()));
            }
        }
    }
    pub fn layout(&self)->Option<LineLayout> { self.live.as_ref()?.layout() }
    pub fn text_consumed(&mut self) { if let Some(s)=&mut self.live {s.text_consumed();} }
    pub fn opaque(&mut self) {if let Some(s)=&mut self.live {s.forget();}}

    pub fn tag(&mut self,tag:&Tag,macros:&HashMap<String,MacroInfo>,stack:&mut Vec<String>) {
        if !self.enabled {return}
        let name=tag.name.to_ascii_lowercase();
        let val=|k:&str|tag.attrs.get(k).map(String::as_str);
        match name.as_str() {
            "if"|"ignore" => {
                let test=val("exp").and_then(truth).map(|v|v==(name=="if"));
                let mut rest=self.live.clone();
                if test==Some(true) {rest=None;}
                if test==Some(false) {self.live=None;}
                self.branches.push(Branch{remaining:rest,finished:None});
                return
            }
            "else"|"elsif" => {
                if let Some(b)=self.branches.last_mut() {
                    join(&mut b.finished,&self.live);
                    let test=if name=="else" {Some(true)} else {val("exp").and_then(truth)};
                    self.live=if test==Some(false) {None} else {b.remaining.clone()};
                    if test==Some(true) {b.remaining=None;}
                } else {self.opaque();}
                return
            }
            "endif"|"endignore" => {
                if let Some(b)=self.branches.pop() {
                    join(&mut self.live,&b.remaining);
                    join(&mut self.live,&b.finished);
                } else {self.opaque();}
                return
            }
            _=>{}
        }
        if self.live.is_none(){return}
        let guard=val("cond");
        if guard.and_then(truth)==Some(false){return}
        let skipped=if guard.is_some() && guard.and_then(truth).is_none(){self.live.clone()}else{None};
        if let Some(m)=macros.get(&name) {
            if stack.contains(&name)||stack.len()>=24 {self.opaque();}
            else {
                stack.push(name);
                for inner in &m.window_tags {
                    if inner.attrs.values().any(|v|v.starts_with('%')) || inner.attrs.contains_key("*") {
                        let mut bound=inner.clone();
                        if bound.attrs.remove("*").is_some() {
                            for (k,v) in &tag.attrs {if k!="cond" {bound.attrs.entry(k.clone()).or_insert_with(||v.clone());}}
                        }
                        for v in bound.attrs.values_mut() {
                            if let Some(arg)=v.strip_prefix('%') {
                                let (key,default)=arg.split_once('|').unwrap_or((arg,""));
                                if let Some(actual)=tag.attrs.get(key) {*v=actual.clone();}
                                else if !default.is_empty() {*v=default.into();}
                            }
                        }
                        self.tag(&bound,macros,stack);
                    } else {self.tag(inner,macros,stack);}
                }
                stack.pop();
            }
        } else {
            let transfer=matches!(name.as_str(),"jump"|"call"|"link"|"button");
            if transfer && (val("storage").is_some() || val("target").is_some()) {
                let dest=val("storage").filter(|s|!s.is_empty()).unwrap_or(&self.name).to_lowercase();
                let raw=val("target").unwrap_or("");
                let label=if raw.starts_with(['&','%']) {"*"} else {raw.trim_start_matches('*')};
                insert(self.edges.entry(dest).or_default(),label,self.live.as_ref().unwrap());
            }
            match name.as_str() {
                "jump"|"return"|"s" => self.live=None,
                _=>self.live.as_mut().unwrap().tag(tag)
            }
        }
        join(&mut self.live,&skipped);
    }
}

fn truth(value:&str)->Option<bool> {
    match value.trim() {"true"|"1"=>Some(true),"false"|"0"=>Some(false),_=>None}
}
