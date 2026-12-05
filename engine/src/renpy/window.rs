// SPDX-License-Identifier: GPL-3.0-or-later
use crate::model::LineLayout;
use std::collections::{HashMap, HashSet};

#[derive(Default)]
pub(super) struct Gui {
    canvas: [u32; 2],
    values: HashMap<String,String>,
    styles: HashMap<String,HashMap<String,String>>,
    screens: HashSet<String>,
}

impl Gui {
    pub fn read(&mut self, text: &str) {
        let rows: Vec<_> = text.lines().map(|line|line.split('#').next().unwrap_or("").trim_end())
            .filter(|s|!s.is_empty()).collect();
        let mut i=0;
        while i<rows.len() {
            let line=rows[i];
            i+=1;
            if line.starts_with(char::is_whitespace) {continue}
            let body_start=i;
            while i<rows.len() && rows[i].starts_with(char::is_whitespace) {i+=1;}
            let body=&rows[body_start..i];
            if let Some((key,v))=line.strip_prefix("define gui.").and_then(|s|s.split_once('=')) {
                self.values.insert(key.trim().into(),v.trim().into());
            } else if line.starts_with("init") && line.ends_with("python:") {
                for row in body.iter().filter(|r|r.len()-r.trim_start().len()==4) {
                    if let Some(args)=row.trim().strip_prefix("gui.init(").and_then(|v|v.strip_suffix(')')) {
                        self.canvas=args.split(',').map(|v|v.trim().parse().unwrap_or(0)).collect::<Vec<_>>()
                            .try_into().unwrap_or_default();
                    }
                }
            } else if let Some(name)=line.strip_prefix("style ").and_then(|s|s.strip_suffix(':')) {
                if body.iter().any(|s|s.trim_start().starts_with("variant ")) {continue}
                let style=self.styles.entry(name.into()).or_default();
                for row in body {
                    if let Some((key,value))=row.trim().split_once(char::is_whitespace) {
                        style.insert(key.into(),value.trim().into());
                    }
                }
            } else if let Some((name,_))=line.strip_prefix("screen ").and_then(|s|s.split_once('(')) {
                if body.iter().any(|s|s.trim_start().starts_with("variant ")) {continue}
                let has=|line:&str|body.contains(&line);
                let supported=match name {
                    "say" => body.iter().position(|s|*s=="    window:").is_some_and(|i| {
                        let children:Vec<_>=body[i+1..].iter().copied().take_while(|s|s.starts_with("        "))
                            .filter(|s|!s.starts_with("         ")).map(str::trim).collect();
                        children.contains(&"id \"window\"") && children.contains(&"text what id \"what\"")
                            && children.iter().all(|s|matches!(*s,"id \"window\""|"if who is not None:"|"text what id \"what\""))
                    }),
                    "nvl" => body.iter().position(|s|*s=="    window:").is_some_and(|i| {
                        let mut children=body[i+1..].iter().copied().take_while(|s|s.starts_with("        "))
                            .filter(|s|!s.starts_with("         ")).map(str::trim);
                        children.all(|s|matches!(s,"style \"nvl_window\""|"has vbox:"|"if gui.nvl_height:"|"else:"|"for i in items:"))
                    }) && has("        style \"nvl_window\"") && has("        has vbox:")
                        && has("            use nvl_dialogue(dialogue)") && has("                cols 1"),
                    "nvl_dialogue" => has("    for d in dialogue:") && has("        window:")
                        && has("            fixed:") && has("                text d.what:") && has("                    id d.what_id"),
                    _=>false
                };
                self.screens.remove(name);
                if supported {self.screens.insert(name.into());}
            }
        }
    }
    fn resolve<'a>(&'a self, value:&'a str)->Option<&'a str> {
        if let Some(key)=value.strip_prefix("gui.") {self.values.get(key).map(String::as_str)} else {Some(value)}
    }
    fn prop(&self,style:&str,key:&str)->Option<&str> {
        self.resolve(self.styles.get(style)?.get(key)?)
    }
    pub fn layout(&self,nvl:bool,thought:bool)->Option<LineLayout> {
        if self.canvas.contains(&0) {return None}
        let height=i32::try_from(self.canvas[1]).ok()?;
        let (left,top,max_h,style) = if nvl {
            if !self.screens.contains("nvl") || !self.screens.contains("nvl_dialogue")
                || self.prop("nvl_window","xfill")!=Some("True") || self.prop("nvl_window","yfill")!=Some("True") {return None}
            if self.styles.get("nvl_window")?.keys().any(|key| !matches!(key.as_str(),"xfill"|"yfill"|"background"|"padding")) {return None}
            let var=self.styles.get("nvl_window")?.get("padding")?.strip_suffix(".padding")?;
            let borders=self.resolve(var)?.strip_prefix("Borders(")?.strip_suffix(')')?;
            let [l,t,_,_]:[i32;4]=borders.split(',').map(|v|v.trim().parse()).collect::<Result<Vec<_>,_>>().ok()?.try_into().ok()?;
            (l,t,self.prop("nvl_entry","ysize")?.parse::<i32>().ok()?,if thought {"nvl_thought"} else {"nvl_dialogue"})
        } else {
            if !self.screens.contains("say") || self.prop("window","xfill")!=Some("True") {return None}
            let h=self.prop("window","ysize")?.parse::<i32>().ok()?;
            let anchor=self.prop("window","yalign")?.parse::<f64>().ok()?;
            if !(0.0..=1.0).contains(&anchor) || !(1..=height).contains(&h) {return None}
            (0,(f64::from(height-h)*anchor) as i32,h,"say_dialogue")
        };
        // Additional offsets, transforms and padding require actual displayable measurements.
        let box_style=if nvl {"nvl_entry"} else {"window"};
        if self.styles.get(box_style)?.keys().any(|k| !matches!(k.as_str(),"xalign"|"xfill"|"ysize"|"yalign"|"background")) ||
            self.styles.get(style)?.keys().any(|k| !matches!(k.as_str(),"properties"|"xpos"|"ypos"|"xsize"|"min_width"|"xanchor"|
                "textalign"|"adjust_spacing"|"size"|"layout"|"font"|"color"|"line_spacing"|"line_leading"|"ruby_style")) {return None}
        let xpos=self.prop(style,"xpos")?.parse::<i32>().ok()?;
        let ypos=self.prop(style,"ypos")?.parse::<i32>().ok()?;
        let w=self.prop(style,"xsize")?.parse::<u32>().ok()?;
        let anchor=self.prop(style,"xanchor").unwrap_or("0").parse::<f64>().ok()?;
        if !(0.0..=1.0).contains(&anchor) || w==0 || ypos<0 || ypos>=max_h {return None}
        let x=left.checked_add(xpos)?.checked_sub((f64::from(w)*anchor) as i32)?;
        let align=self.prop(style,"textalign").or_else(||self.values.get("dialogue_text_xalign").map(String::as_str))
            .and_then(|v| match v.parse::<f64>().ok()? {0.0=>Some("left"),0.5=>Some("center"),1.0=>Some("right"),_=>None});
        let size=self.prop(style,"size").or_else(||self.values.get("dialogue_text_size").or_else(||self.values.get("text_size")).map(String::as_str))
            .and_then(|v|v.parse().ok());
        Some(LineLayout{client:self.canvas,x,y:top.checked_add(ypos)?,w,h:(max_h-ypos) as u32,size,step:None,align:align.map(str::to_owned)})
    }
}
