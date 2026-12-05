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

#[derive(Default, Clone)]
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

#[derive(Default)]
pub(super) struct Windows {
    canvas: [u32; 2],
    pages: [HashMap<String, Area>; 2],
    current: Option<(usize, String)>,
    conditional: usize,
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
            "if" | "ignore" => {self.conditional += 1; self.forget();}
            "endif" | "endignore" => {self.conditional = self.conditional.saturating_sub(1); self.forget();}
            _ if self.conditional > 0 => {}
            _ if get("cond").is_some() && matches!(name.as_str(), "position"|"current"|"layopt"|"locate"|
                "font"|"style"|"resetfont"|"resetstyle"|"cm"|"er"|"ct"|"trans"|"backlay") => self.forget(),
            "eval" | "iscript" | "jump" | "call" | "return" | "load" => self.forget(),
            "current" => self.current = page.zip(layer.filter(|l| l.starts_with("message")).map(str::to_owned)),
            "backlay" | "trans" if layer.is_none() && get("children") != Some("false") => {
                if name == "backlay" {self.pages[1] = self.pages[0].clone();}
                else {self.pages.swap(0,1);}
            }
            "trans" | "backlay" => self.forget(),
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
                let target = match layer {
                    None | Some("message") => self.current.clone(),
                    Some(l) if l.starts_with("message") => page.map(|p|(p,l.to_owned())),
                    Some(l) if l.starts_with(['&','%']) => {self.forget(); return}
                    _ => return
                };
                let Some((p,l)) = target else {self.forget(); return};
                let area = self.pages[p].entry(l).or_default();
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
