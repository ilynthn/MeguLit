// SPDX-License-Identifier: GPL-3.0-or-later
use super::ks::Tag;
use crate::model::LineLayout;
use std::collections::HashMap;

pub(super) fn canvas(text: &str) -> [u32; 2] {
    let mut size = [0; 2];
    for line in text.lines() {
        let Some((key, value)) = line.trim().strip_prefix(';').and_then(|s| s.split_once('=')) else { continue };
        let i = match key.trim() { "scWidth" => 0, "scHeight" => 1, _ => continue };
        size[i] = value.split(';').next().unwrap_or("").trim().parse().unwrap_or(0);
    }
    size
}

#[derive(Default, Clone, PartialEq, Debug)]
struct Area {
    bounds: [Option<u32>; 8],
    hidden: bool,
    vertical: bool,
    size: Option<u32>,
    spacing: Option<i32>,
    line_size: Option<u32>,
    align: Option<String>,
    cursor: Option<[Option<u32>; 2]>,
}

#[derive(Default, Clone, PartialEq, Debug)]
pub(super) struct Windows {
    canvas: [u32; 2],
    pages: [HashMap<String, Area>; 2],
    current: Option<(usize, String)>,
}

impl Area {
    fn clear_text(&mut self) {
        self.cursor=None;
        self.size=None;
        self.spacing=None;
        self.line_size=None;
        self.align=None;
    }
}

impl Windows {
    pub fn new(canvas: [u32; 2]) -> Self {
        Self { canvas, current: Some((0, "message0".into())), ..Self::default() }
    }
    pub fn forget(&mut self) {
        self.pages = Default::default();
        self.current = None;
    }
    /// Intersection at a control-flow join. Keep each fact only if both paths prove it.
    pub fn intersect(&mut self, other: &Self) {
        if self.current != other.current {self.current=None;}
        for (page,rhs) in self.pages.iter_mut().zip(&other.pages) {
            page.retain(|layer,a| {
                let Some(b)=rhs.get(layer) else {return false};
                for (v,other) in a.bounds.iter_mut().zip(b.bounds) {if *v!=other {*v=None;}}
                a.hidden |= b.hidden;
                a.vertical |= b.vertical;
                if a.size!=b.size {a.size=None;}
                if a.line_size!=b.line_size {a.line_size=None;}
                if a.spacing!=b.spacing {a.spacing=None;}
                if a.align!=b.align {a.align=None;}
                if a.cursor!=b.cursor {a.cursor=Some([None,None]);}
                true
            });
        }
    }
    pub fn text_consumed(&mut self) {
        if let Some((page, key)) = &self.current {
            if let Some(area) = self.pages[*page].get_mut(key) {area.cursor = None;}
        }
    }
    pub fn tag(&mut self, tag: &Tag) {
        if self.canvas.contains(&0) {return}
        let name = tag.name.to_ascii_lowercase();
        let get = |k: &str| tag.attrs.get(k).map(String::as_str);
        let page = match get("page") {None | Some("fore") => Some(0), Some("back") => Some(1), _ => None};
        let layer = get("layer");
        match name.as_str() {
            "current" => {
                let number = match layer {
                    None | Some("message") => self.current.as_ref().map(|(_, key)| key.clone()),
                    Some(key) if message_layer(key) => Some(key.to_owned()),
                    _ => None,
                };
                self.current = page.zip(number);
            }
            "backlay" | "forelay" if layer.is_none() => {
                let dest=usize::from(name=="backlay");
                self.pages[dest]=self.pages[1-dest].clone();
            }
            "trans" if matches!(layer,None|Some("base")) => {
                match (get("children"),get("exchange")) {
                    (Some("false"|"0"),_) => {}
                    (None|Some("true"|"1"),None|Some("false"|"0")) => self.pages[0]=self.pages[1].clone(),
                    (None|Some("true"|"1"),Some("true"|"1")) => self.pages.swap(0,1),
                    _ => {self.pages=Default::default();}
                }
            }
            "trans"|"backlay"|"forelay" if layer.is_some_and(|l|l.parse::<u32>().is_ok()||l=="base") => {}
            // A moving message layer has no fixed origin; copylay and laycount replace layers.
            "move" | "copylay" | "laycount" => {
                let target = match name.as_str() {"move" => layer, "copylay" => get("destlayer"), _ => get("messages").map(|_|"message")};
                match target {
                    None => {}
                    Some(l) if l=="base" || l.parse::<u32>().is_ok() => {}
                    Some(l) if message_layer(l) => {
                        let dest=match get(if name=="copylay" {"destpage"} else {"page"}) {None|Some("fore")=>Some(0),Some("back")=>Some(1),_=>None};
                        match dest {Some(p)=>{self.pages[p].remove(l);} None=>{for p in &mut self.pages {p.remove(l);}}}
                    }
                    Some(_) => self.pages=Default::default(),
                }
            }
            "trans"|"backlay"|"forelay" => {
                if let Some(l)=layer.filter(|s|s.starts_with("message") && s[7..].parse::<u32>().is_ok()) {
                    let dest=usize::from(name=="backlay");
                    let old=self.pages[dest].remove(l);
                    if let Some(src)=self.pages[1-dest].get(l).cloned(){self.pages[dest].insert(l.into(),src);}
                    if name=="trans" && get("exchange").is_some_and(|s|s!="false"&&s!="0") {
                        self.pages[1-dest].remove(l);
                        if matches!(get("exchange"),Some("true"|"1")) {if let Some(old)=old {self.pages[1-dest].insert(l.into(),old);}}
                    }
                } else {self.pages=Default::default();}
            }
            "ct" => {
                for page in &mut self.pages {
                    for area in page.values_mut() {area.clear_text();}
                }
                self.current=Some((0,"message0".into()));
            }
            "cm" => {
                for page in &mut self.pages {
                    for area in page.values_mut() {area.clear_text();}
                }
            }
            "position" | "layopt" => {
                // [layopt] changes a window only through these; other options leave it alone
                if name == "layopt" && !["left","top","visible"].iter().any(|k|get(k).is_some()) {return}
                let target = match layer {
                    None if get("page").is_none() => self.current.clone(),
                    None | Some("message") => page.zip(self.current.as_ref().map(|(_, key)| key.clone())),
                    Some(l) if message_layer(l) => page.map(|p|(p,l.to_owned())),
                    Some(l) if l.starts_with(['&','%']) => {self.forget(); return}
                    _ => return
                };
                let Some((p,l)) = target else {self.forget(); return};
                let area = self.pages[p].entry(l).or_default();
                // MessageLayer.setPosition ends with clear(): cursor, font and style reset.
                if name == "position" {area.clear_text();}
                for (i,k) in ["left","top","width","height","marginl","margint","marginr","marginb"].iter().enumerate() {
                    if let Some(v) = get(k) {area.bounds[i] = v.parse().ok();}
                }
                if let Some(v) = get("visible") {area.hidden = v != "true";}
                if let Some(v) = get("vertical") {area.vertical = v != "false";}
            }
            _ => {
                let Some((p,l)) = &self.current else {return};
                let Some(area) = self.pages[*p].get_mut(l) else {return};
                match name.as_str() {
                    "font" if get("size").is_some() => area.size = get("size").and_then(|v|v.parse().ok()),
                    "style" => {
                        if let Some(v) = get("linespacing") {area.spacing = v.parse().ok();}
                        if let Some(v) = get("linesize") {area.line_size = v.parse().ok();}
                        if let Some(v) = get("align") {area.align = matches!(v,"left"|"center"|"right").then(||v.into());}
                    }
                    "locate" => area.cursor = Some([get("x").and_then(|v|v.parse().ok()),get("y").and_then(|v|v.parse().ok())]),
                    "resetfont" => area.size = None,
                    "resetstyle" => {area.spacing=None;area.line_size=None;area.align=None;}
                    "er" => area.clear_text(),
                    _ => {}
                }
            }
        }
    }
    pub fn layout(&self) -> Option<LineLayout> {
        let (p,l) = self.current.as_ref()?;
        let a = self.pages[0].get(l)?;
        if *p != 0 || a.hidden || a.vertical || self.canvas.contains(&0) {return None}
        let [Some(x),Some(y),Some(w),Some(h),Some(left),Some(top),Some(right),Some(bottom)] = a.bounds else {return None};
        let [Some(dx),Some(dy)] = a.cursor.unwrap_or([Some(0),Some(0)]) else {return None};
        let left=left.checked_add(dx)?;
        let top=top.checked_add(dy)?;
        let w=w.checked_sub(left)?.checked_sub(right)?;
        let h=h.checked_sub(top)?.checked_sub(bottom)?;
        if w==0 || h==0 {return None}
        let step=a.line_size.zip(a.size).zip(a.spacing).and_then(|((line,font),gap)|line.max(font).checked_add_signed(gap));
        Some(LineLayout {client:self.canvas,x:x.checked_add(left)?.try_into().ok()?,y:y.checked_add(top)?.try_into().ok()?,
                         w,h,size:a.size,step,align:a.align.clone()})
    }
}

fn message_layer(name: &str) -> bool {
    name.strip_prefix("message").is_some_and(|n| n.parse::<u32>().is_ok())
}
