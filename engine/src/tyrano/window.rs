// SPDX-License-Identifier: GPL-3.0-or-later
use crate::model::LineLayout;
use std::collections::HashMap;

#[derive(Clone, Copy, Default)]
pub(super) struct Config {
    canvas: [u32; 2],
    size: Option<u32>,
    gap: Option<i32>,
}

impl Config {
    pub fn read(text: &str) -> Self {
        let mut config = Self::default();
        for line in text.lines() {
            let Some((key,value)) = line.trim().strip_prefix(';').and_then(|s| s.split_once('=')) else { continue };
            let value = value.split_once("//").map_or(value, |(v,_)|v).trim().trim_end_matches(';').trim();
            match key.trim() {
                "scWidth" => config.canvas[0] = value.parse().unwrap_or(0),
                "scHeight" => config.canvas[1] = value.parse().unwrap_or(0),
                "defaultFontSize" => config.size = value.parse().ok(),
                "defaultLineSpacing" => config.gap = value.parse().ok(),
                _ => {}
            }
        }
        config
    }
}

// position tags can set the outer rectangle and its padding in separate calls.
#[derive(Default)]
struct Area {
    values: [Option<i32>; 8],
    hidden: bool,
    vertical: bool,
}

#[derive(Default)]
pub(super) struct Windows {
    config: Config,
    layers: HashMap<String,Area>,
    current: String,
    size: Option<u32>,
    default_size: Option<u32>,
    gap: Option<i32>,
    conditional: usize,
}

impl Windows {
    pub fn new(config: Config) -> Self {
        Self {config, size:config.size, default_size:config.size, gap:config.gap, current:"message0".into(), ..Self::default()}
    }
    pub fn forget(&mut self) {
        self.layers.clear();
        self.current.clear();
        self.size=None;
        self.default_size=None;
        self.gap=None;
    }
    pub fn tag(&mut self, name: &str, attrs: &HashMap<String,String>, value: impl Fn(&str)->String) {
        match name {
            "if" | "ignore" => { self.conditional+=1; self.forget(); }
            "endif" | "endignore" => { self.conditional=self.conditional.saturating_sub(1); self.forget(); }
            _ if self.conditional>0 => {}
            _ if attrs.contains_key("cond") => self.forget(),
            "call" | "jump" | "return" | "trans" | "backlay" | "fuki_start" | "iscript" | "eval" => self.forget(),
            "current" => {
                if matches!(value("page").as_str(),""|"fore") {
                    if attrs.contains_key("layer") { self.current=value("layer"); }
                } else { self.current.clear(); }
            }
            "resetfont" | "cm" | "ct" | "er" => {
                self.size=self.default_size;
                if name=="ct" { self.current="message0".into(); }
            }
            "font" if attrs.contains_key("size") => self.size=value("size").parse().ok(),
            "deffont" if attrs.contains_key("size") => self.default_size=value("size").parse().ok(),
            "message_config" if attrs.contains_key("line_spacing") => self.gap=value("line_spacing").parse().ok(),
            "position" | "layopt" => {
                let alias=name=="layopt" && value("layer")=="message";
                // current is empty while the back page or an unknown page is active.
                if alias && self.current.is_empty() { return }
                let page=if alias { "fore".into() } else {value("page")};
                if page=="back" { return }
                let layer=if alias {self.current.clone()} else if attrs.contains_key("layer") {value("layer")} else {"message0".into()};
                if !matches!(page.as_str(),""|"fore") || layer.starts_with(['&','%']) {
                    self.forget(); return
                }
                let area=self.layers.entry(layer).or_default();
                if attrs.contains_key("visible") { area.hidden=value("visible")!="true"; }
                if name!="position" { return }
                if attrs.contains_key("vertical") { area.vertical=value("vertical")!="false"; }
                // A shorthand may depend on a variable. Never carry the previous insets through it.
                if attrs.contains_key("margin") {
                    let raw=value("margin");
                    let margins:Vec<_>=raw.split(',').map(|v|v.trim().parse::<i32>().ok()).collect();
                    let padding=match margins.as_slice() {
                        [v]=>[*v;4], [v,h]=>[*h,*v,*h,*v], [t,h,b]=>[*h,*t,*h,*b],
                        [t,r,b,l]=>[*l,*t,*r,*b], _=>[None;4],
                    };
                    area.values[4..].copy_from_slice(&padding);
                }
                for (i,key) in ["left","top","width","height","marginl","margint","marginr","marginb"].iter().enumerate() {
                    if attrs.contains_key(*key) { area.values[i]=value(key).parse().ok(); }
                }
            }
            _ => {}
        }
    }
    pub fn layout(&self) -> Option<LineLayout> {
        let a=self.layers.get(&self.current)?;
        if a.hidden || a.vertical || self.conditional>0 || self.config.canvas.contains(&0) { return None }
        let [Some(x),Some(y),Some(w),Some(h),Some(l),Some(t),Some(r),Some(b)]=a.values else { return None };
        if [x,y,w,h,l,t,r,b].iter().any(|n| !(0..=20000).contains(n)) {return None}
        // refMessageLayer places message_inner ten pixels inside message_outer
        // and subtracts ten from each dimension before applying text padding.
        let (w,h)=(u32::try_from(w-10-l-r).ok()?,u32::try_from(h-10-t-b).ok()?);
        if w==0 || h==0 {return None}
        let size=self.size.filter(|&s|s>0 && s<=20000);
        let step=self.config.size.zip(self.gap).and_then(|(s,g)|s.checked_add_signed(g)).filter(|&s|s>0);
        Some(LineLayout {client:self.config.canvas,x:x+10+l,y:y+10+t,w,h,size,step,align:None})
    }
}
