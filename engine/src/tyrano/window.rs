// SPDX-License-Identifier: GPL-3.0-or-later
use super::fields::Style;
use crate::model::{LineLayout, MessageWindow};
use std::collections::HashMap;

#[derive(Clone, Default)]
pub(super) struct Config {
    canvas: [u32; 2],
    size: Option<u32>,
    gap: Option<i32>,
    rect: [Option<i32>; 4],
    vertical: Option<bool>,
    pub defaults: Style,
    pub disable_log: bool,
}

impl Config {
    pub fn read(text: &str) -> Self {
        let mut config = Self::default();
        let mut shadow = false;
        let mut edge = false;
        for line in text.lines() {
            let Some((key,value)) = line.trim().strip_prefix(';').and_then(|s| s.split_once('=')) else { continue };
            let value = value.split_once("//").map_or(value, |(v,_)|v).trim().trim_end_matches(';').trim();
            match key.trim() {
                "scWidth" => config.canvas[0] = value.parse().unwrap_or(0),
                "scHeight" => config.canvas[1] = value.parse().unwrap_or(0),
                "defaultFontSize" => config.size = value.parse().ok(),
                "defaultLineSpacing" => config.gap = value.parse().ok(),
                "maxBackLogNum" => config.disable_log = value.parse::<i32>().is_ok_and(|n| n<1),
                "vertical" => config.vertical = value.parse().ok(),
                "defaultBold" => config.defaults.font.bold = value.parse().ok(),
                "defaultChColor" => config.defaults.color = super::color_of(value),
                "defaultShadow" => shadow = value=="true",
                "defaultEdge" => edge = value=="true",
                "defaultShadowColor" => config.defaults.shadow = super::color_of(value),
                "defaultEdgeColor" => config.defaults.edge = super::color_of(value),
                // Config.tjs also permits JS expressions. Never evaluate them.
                "ml" => config.rect[0] = value.parse().ok(),
                "mt" => config.rect[1] = value.parse().ok(),
                "mw" => config.rect[2] = value.parse().ok(),
                "mh" => config.rect[3] = value.parse().ok(),
                _ => {}
            }
        }
        if !shadow { config.defaults.shadow=None; }
        if !edge { config.defaults.edge=None; }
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
    back: HashMap<String,Area>,
    back_page: bool,
    detailed: bool,
    vertical: Option<bool>,
    bubble: Option<String>,
    current: String,
    size: Option<u32>,
    default_size: Option<u32>,
    gap: Option<i32>,
    conditional: usize,
}

impl Windows {
    pub fn new(config: &Config, detailed: bool) -> Self {
        let mut state=Self {config:config.clone(), detailed, vertical:config.vertical, size:config.size,
            default_size:config.size, gap:config.gap, current:"message0".into(), ..Self::default()};
        if detailed {
            state.layers.entry("message0".into()).or_default().values[..4].copy_from_slice(&config.rect);
        }
        state
    }
    pub fn forget(&mut self) {
        self.layers.clear();
        self.back.clear();
        self.back_page=false;
        self.vertical=None;
        self.bubble=None;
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
            "fuki_start" if self.detailed => {
                let layer=if attrs.contains_key("layer"){value("layer")}else{"message0".into()};
                if super::literal(&layer) && matches!(value("page").as_str(),""|"fore") {
                    self.bubble=Some(layer);
                } else {self.forget();}
            }
            "fuki_stop" if self.detailed => self.bubble=None,
            "call" | "jump" | "return" | "trans" | "backlay" | "fuki_start" | "iscript" | "eval" => self.forget(),
            "current" => {
                let page=value("page");
                self.back_page=self.detailed && page=="back";
                if self.back_page || matches!(page.as_str(),""|"fore") {
                    if attrs.contains_key("layer") { self.current=value("layer"); }
                } else { self.current.clear(); }
            }
            "resetfont" | "cm" | "ct" | "er" => {
                self.size=self.default_size;
                if name=="ct" { self.current="message0".into(); self.back_page=false; }
            }
            "font" if attrs.contains_key("size") => self.size=value("size").parse().ok(),
            "deffont" if attrs.contains_key("size") => self.default_size=value("size").parse().ok(),
            "message_config" if attrs.contains_key("line_spacing") => self.gap=value("line_spacing").parse().ok(),
            "position" | "layopt" => {
                let alias=name=="layopt" && value("layer")=="message";
                // A layer alias is meaningful only when the current page is known.
                if alias && self.current.is_empty() { return }
                let page=if alias { self.page().to_owned() } else {value("page")};
                if page=="back" && !self.detailed { return }
                let layer=if alias {self.current.clone()} else if attrs.contains_key("layer") {value("layer")} else {"message0".into()};
                if !matches!(page.as_str(),""|"fore"|"back") || layer.starts_with(['&','%']) {
                    self.forget(); return
                }
                let layers=if page=="back" {&mut self.back} else {&mut self.layers};
                let area=layers.entry(layer).or_default();
                if attrs.contains_key("visible") { area.hidden=value("visible")!="true"; }
                if name!="position" {
                    // layopt moves the entire layer. Its offset cannot replace
                    // message_outer.left/top or supply a canvas coordinate.
                    if self.detailed {
                        if attrs.contains_key("left") {area.values[0]=None;}
                        if attrs.contains_key("top") {area.values[1]=None;}
                    }
                    return
                }
                if attrs.contains_key("vertical") {
                    self.vertical=value("vertical").parse().ok();
                    area.vertical=self.vertical!=Some(false);
                }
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
    pub fn size(&self) -> Option<u32> {
        self.size.filter(|&s|s>0 && s<=20000)
    }
    fn page(&self) -> &'static str { if self.back_page {"back"} else {"fore"} }
    // Outer coordinates are valid metadata even without canvas dimensions
    // or text insets. They must never substitute for the drawable layout.
    pub fn message(&self) -> Option<MessageWindow> {
        if !super::literal(&self.current) || self.conditional>0 { return None }
        let mut window=MessageWindow {
            id:Some(self.current.clone()),page:Some(self.page().into()),
            vertical:self.vertical,..Default::default()
        };
        if !self.back_page && self.bubble.as_ref()==Some(&self.current) {
            window.kind=Some("bubble".into());
        } else if let Some(a)=(if self.back_page {&self.back} else {&self.layers}).get(&self.current) {
            window.x=a.values[0];
            window.y=a.values[1];
            window.w=a.values[2].and_then(|v|u32::try_from(v).ok());
            window.h=a.values[3].and_then(|v|u32::try_from(v).ok());
        }
        Some(window)
    }
    pub fn layout(&self) -> Option<LineLayout> {
        if self.back_page || self.bubble.is_some() || (self.detailed && self.vertical==Some(true)) {return None}
        let a=self.layers.get(&self.current)?;
        if a.hidden || a.vertical || self.conditional>0 || self.config.canvas.contains(&0) { return None }
        let [Some(x),Some(y),Some(w),Some(h),Some(l),Some(t),Some(r),Some(b)]=a.values else { return None };
        if [x,y,w,h,l,t,r,b].iter().any(|n| !(0..=20000).contains(n)) {return None}
        // refMessageLayer places message_inner ten pixels inside message_outer
        // and subtracts ten from each dimension before applying text padding.
        let (w,h)=(u32::try_from(w-10-l-r).ok()?,u32::try_from(h-10-t-b).ok()?);
        if w==0 || h==0 {return None}
        let size=self.size();
        let step=self.config.size.zip(self.gap).and_then(|(s,g)|s.checked_add_signed(g)).filter(|&s|s>0);
        Some(LineLayout {client:self.config.canvas,x:x+10+l,y:y+10+t,w,h,size,step,align:None})
    }
}
