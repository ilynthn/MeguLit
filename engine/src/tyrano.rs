// SPDX-License-Identifier: GPL-3.0-or-later
//! TyranoScript scenario tags and the release's data/others/lang dictionaries.
use crate::kirikiri::ks::{color_of,parse_tag,Tag};
use crate::model::{Choice,ChoiceOption,Kind,Line,RubySpan,Script};
use serde_json::Value;
use std::collections::{BTreeMap,HashMap,HashSet};
use std::io::BufRead;
mod window;
use window::{Config,Windows};
mod fields;
use fields::{Marker,Sequence,Style};

#[derive(Clone)]
enum Op { Text(String), Name(String), Tag(Tag), Label(String), Comment(String), End }
type Program=Vec<(usize,Op)>;
type Macros=HashMap<String,Vec<Op>>;

fn attr<'a>(tag:&'a Tag,args:&'a HashMap<String,String>,key:&str)->&'a str {
    let s=tag.attrs.get(key).map(String::as_str).unwrap_or("");
    let Some(expr)=s.strip_prefix('%') else{return s};
    let (key,default)=expr.split_once('|').unwrap_or((expr,s));
    args.get(key.trim()).map(String::as_str).unwrap_or(default.trim())
}

// Resolve a choice macro's actual target at its call sites. Its formal
// "%target" does not by itself make every label a possible entry point.
fn jump_targets(tag:&Tag, macros:&Macros, args:&HashMap<String,String>, stack:&mut HashSet<String>, out:&mut HashSet<String>) {
    if let Some(body)=macros.get(&tag.name) {
        if !stack.insert(tag.name.clone()) {out.insert("&".into());return}
        let params=tag.attrs.keys().map(|k|(k.clone(),attr(tag,args,k).to_owned())).collect();
        for op in body {if let Op::Tag(t)=op {jump_targets(t,macros,&params,stack,out);}}
        stack.remove(&tag.name);
    } else if tag.attrs.contains_key("target") {
        out.insert(attr(tag,args,"target").trim_start_matches('*').to_owned());
    }
}

fn after_code<'a>(source:&'a str,close:&str)->Option<&'a str>{
    if source.strip_prefix('@').is_some_and(|tag|tag.trim().eq_ignore_ascii_case(close)){
        return Some("");
    }
    source.match_indices('[').find_map(|(at,_)|{
        let (tag,after)=source[at+1..].split_once(']')?;
        tag.trim().eq_ignore_ascii_case(close).then_some(after)
    })
}

fn tokenize(source:&str,detailed:bool)->Program{
    let mut out=Vec::new();let mut block=false;let mut code=String::new();
    for (idx,raw) in source.lines().enumerate(){
        let pos=idx+1;let mut s=raw.trim();
        if block{let Some((_,after))=s.split_once("*/")else{continue};s=after.trim_start();block=false;}
        while let Some(t)=s.strip_prefix("/*"){if let Some((_,r))=t.split_once("*/"){s=r.trim_start()}else{block=true;s="";break;}}
        if s.is_empty(){continue;}
        if !code.is_empty(){
            let Some(after)=after_code(s,&code) else{continue;};
            s=after.trim_start();code.clear();
            if s.is_empty(){continue;}
        }
        if let Some(t)=s.strip_prefix(';'){out.push((pos,Op::Comment(t.trim().into())));continue;}
        if s.starts_with('*'){out.push((pos,Op::Label(s.split('|').next().unwrap_or(s).to_owned())));continue;}
        if let Some(t)=s.strip_prefix('#'){out.push((pos,Op::Name(t.split(':').next().unwrap_or("").trim().into())));continue;}
        if let Some(t)=s.strip_prefix('@'){let tag=parse_tag(t);match tag.name.as_str(){
            "iscript"=>{code="endscript".into();out.push((pos,Op::Tag(tag)));},"html"=>code="endhtml".into(),_=>out.push((pos,Op::Tag(tag)))
        }continue;}
        if detailed {s=s.strip_prefix('_').unwrap_or(s);}
        while !s.is_empty(){
            let Some(i)=s.find('[')else{out.push((pos,Op::Text(s.into())));break;};
            if i>0{out.push((pos,Op::Text(s[..i].into())));}
            s=&s[i+1..];
            if let Some(t)=s.strip_prefix('['){out.push((pos,Op::Text("[".into())));s=t;continue;}
            let mut quote=None;let mut escape=false;let mut end=None;
            for (j,c) in s.char_indices(){
                if escape{escape=false;continue;}
                if let Some(q)=quote{if c=='\\'{escape=true;}else if c==q{quote=None;}}
                else if c=='"'||c=='\''{quote=Some(c);}else if c==']'{end=Some(j);break;}
            }
            let Some(j)=end else{out.push((pos,Op::Text(format!("[{s}"))));break;};
            let tag=parse_tag(&s[..j]);s=&s[j+1..];
            let close=match tag.name.as_str(){"iscript"=>Some("endscript"),"html"=>Some("endhtml"),_=>None};
            if let Some(close)=close{if tag.name=="iscript"{out.push((pos,Op::Tag(tag)));}if let Some(after)=after_code(s,close){s=after;}else{code=close.into();break;}}
            else{out.push((pos,Op::Tag(tag)));}
        }
        out.push((pos,Op::End));
    }
    out
}

fn split(program:Program,macros:&mut Macros)->Program{
    let mut body=Vec::new();let mut definition=None;
    for (pos,op) in program{
        if let Op::Tag(t)=&op {
            if t.name=="macro"{definition=t.attrs.get("name").map(|n|(n.clone(),Vec::new()));continue;}
            if t.name=="endmacro"{if let Some((name,ops))=definition.take(){// A nowait nameplate writes a single literal and a break before logging it.
                let mut ops:Vec<Op>=ops;
                let has=|name:&str|ops.iter().any(|op|matches!(op,Op::Tag(t) if t.name==name));
                if has("nowait")&&has("endnowait")&&has("pushlog")&&has("r"){
                    let labels:Vec<_>=ops.iter().filter_map(|op|if let Op::Text(s)=op{Some(s.clone())}else{None}).collect();
                    if labels.len()==1{ops.push(Op::Name(labels[0].clone()));}
                }
                macros.insert(name,ops);}continue;}
        }
        if let Some((_,ops))=&mut definition{ops.push(op);}else{body.push((pos,op));}
    }
    body
}

fn lang(s:&str)->Option<&'static str>{
    match s.to_ascii_lowercase().as_str(){"ja"|"jp"|"japanese"=>Some("ja"),"ch"|"sc"|"zh"|"cn"|"zh-cn"|"zh_cn"|"zh-hans"|"schinese"=>Some("zh-Hans"),"tc"|"zh-tw"|"zh_tw"|"zh-hant"|"tchinese"=>Some("zh-Hant"),"en"|"english"=>Some("en"),"ko"|"korean"=>Some("ko"),_=>None}
}
fn literal(v:&str)->bool{!v.is_empty()&&!v.starts_with(['&','%'])}
fn kana(s:&str)->bool{s.chars().any(|c|('ぁ'..='ヺ').contains(&c))}
fn body(row:&Line)->bool{matches!(row.kind,Some(Kind::Dialogue|Kind::Narration))||row.role.as_deref()==Some("body")}
fn japanese_text(s:&str)->bool{kana(s)||s.chars().any(|c|('㐀'..='鿿').contains(&c))}

fn project_japanese(scene:&mut Script){
    let mut anchors=Vec::with_capacity(scene.lines.len());
    let mut after=-1;
    scene.lines.retain_mut(|row|{
        let Some(ja)=row.langs.remove("ja") else{anchors.push(after);return false;};
        after+=1;anchors.push(after);
        row.index=after as u32;
        row.text=ja;
        // Formatting offsets belong to the source text; a different script needs its own ranges.
        row.effects.clear();row.controls.clear();row.colors.clear();row.readings.clear();row.ruby.clear();
        true
    });
    scene.choices.retain_mut(|group|{
        if !group.options.iter().all(|o|o.langs.contains_key("ja")){return false;}
        if group.after>=0{group.after=anchors[group.after as usize];}
        for opt in &mut group.options{opt.text=opt.langs.remove("ja").unwrap();}
        true
    });
}

#[derive(Clone)]
struct Actor {
    name:String,
    color:Option<String>,
}

#[derive(Default)]
struct Reader<'a>{
    speaker_color:Option<String>,
    speaker_id:Option<String>, speaker_ref:Option<String>, voice_owner:Option<String>, backlog:Option<bool>,
    detailed:bool, log_disabled:bool, unknown_speaker:bool, previous:Option<usize>, style:Style, defaults:Style, marker:Option<Marker>,
    windows: Windows,
    script:Script, macros:Option<&'a Macros>, names:HashMap<String,Actor>, maps:BTreeMap<String,&'a Value>,
    line:Line,pos:usize,speaker:Option<String>,reading:Option<String>,voice:Option<String>,
    auto:HashMap<String,Sequence>,vo_on:bool,broken:bool,continued:bool,
    voice_buffers:HashSet<String>,active_buffer:Option<String>,
    options:Vec<ChoiceOption>,link:Option<ChoiceOption>,menu_pos:usize,serial:u32,
}


impl Reader<'_>{
    fn finish(&mut self){
        let mut row=std::mem::take(&mut self.line);
        if !self.broken && !row.text.is_empty(){
            row.index=self.script.lines.len() as u32;
            row.id=format!("{}#{}:{}",self.script.name,self.pos,self.serial);self.serial+=1;
            row.speaker_id=self.speaker_id.clone();row.speaker_ref=self.speaker_ref.clone();
            row.speaker_color=self.speaker_color.clone();
            if self.detailed {self.previous=Some(row.index as usize);}else{row.backlog=self.backlog;}
            row.voice_owner=self.voice_owner.take();
            row.speaker=self.speaker.clone();row.voice=self.voice.take();self.active_buffer=None;
            row.kind=Some(if self.unknown_speaker {
                row.role=Some("body".into());Kind::Unknown
            }else if row.speaker.is_some()||row.speaker_id.is_some()||row.speaker_ref.is_some(){Kind::Dialogue}else{Kind::Narration});
            row.langs.retain(|_,s|s!=&row.text);
            self.script.lines.push(row);
        }else if self.broken{self.voice=None;self.voice_owner=None;self.previous=None;self.active_buffer=None;}
        self.broken=false;self.continued=false;self.reading=None;
    }
    fn group(&mut self){
        if self.options.is_empty(){return;}
        self.script.choices.push(Choice{id:format!("{}#{}:menu",self.script.name,self.menu_pos),
            after:self.script.lines.len() as i64-1,options:std::mem::take(&mut self.options),..Default::default()});
    }
    fn text(&mut self,pos:usize,s:&str){
        if s.is_empty(){return;}
        self.previous=None;
        if let Some(opt)=&mut self.link{
            if self.detailed {
                if let Some(reading)=self.reading.take(){
                    let start=opt.text.encode_utf16().count();
                    let first=s.chars().next().unwrap();
                    opt.readings.push(RubySpan{start,end:start+first.len_utf16(),reading:reading.clone()});
                    opt.ruby.push([first.to_string(),reading]);
                }
            }
            self.reading=None;
            for (lang,map) in &self.maps{opt.langs.entry(lang.clone()).or_default().push_str(map["scenario"][s].as_str().unwrap_or(s));}
            opt.text.push_str(s);return;
        }
        self.group();
        let layout=self.windows.layout();
        if self.detailed {
            let window=self.windows.message();
            if self.line.text.is_empty(){
                self.line.window=window;
                self.line.size=self.windows.size();
                self.line.backlog=self.backlog;
            }else{
                if self.line.window!=window {self.line.window=None;}
                if self.line.size!=self.windows.size() {self.line.size=None;}
                if self.line.backlog!=self.backlog {self.line.backlog=None;}
            }
        }
        if self.line.text.is_empty(){self.pos=pos;self.line.layout=layout;}
        else if self.line.layout!=layout{self.line.layout=None;}
        let start=self.line.text.encode_utf16().count();self.line.text.push_str(s);
        for (lang,map) in &self.maps{self.line.langs.entry(lang.clone()).or_default().push_str(map["scenario"][s].as_str().unwrap_or(s));}
        self.style.span(&mut self.line,start,start+s.encode_utf16().count(),self.marker.as_ref());
        if let Some(r)=self.reading.take(){let first=s.chars().next().unwrap().to_string();
            self.line.readings.push(RubySpan{start,end:start+first.encode_utf16().count(),reading:r.clone()});self.line.ruby.push([first,r]);}
        self.continued=false;
    }
    fn name(&mut self,key:&str){
        self.finish();self.previous=None;
        self.unknown_speaker=self.detailed&&!key.is_empty()&&!literal(key);
        let mut id=key;
        self.speaker_ref=None;
        if self.detailed && literal(key) {
            // chara_ptext accepts jname too. A shared display name is not a
            // reliable cast key, even when a single voice is configured.
            let mut aliases=self.names.iter().filter(|(_,actor)|actor.name==key);
            if let Some((alias,_))=aliases.next().filter(|_|aliases.next().is_none()) {id=alias;}
        }
        let actor=self.names.get(id);
        self.speaker_color=actor.and_then(|a|a.color.clone());
        self.speaker=literal(id).then(||actor.map(|a|a.name.clone()).unwrap_or_else(||id.into()));
        self.speaker_id=(literal(id)&&(!self.detailed||self.names.contains_key(id)||self.auto.contains_key(id))).then(||id.into());
        if self.detailed && self.speaker.as_deref().is_some_and(|n|!literal(n)) {
            // Store a direct variable, never the value of a JS expression.
            self.speaker_ref=self.speaker.take().and_then(|name|name.strip_prefix('&')
                .filter(|s|matches!(s.split_once('.'),Some(("f"|"sf"|"tf",_)))
                    && s.split('.').all(|part|!part.is_empty()&&part.chars().all(|c|c.is_alphanumeric()||c=='_')))
                .map(str::to_owned));
        }
        self.voice=None;self.voice_owner=None;self.active_buffer=None;
        if self.vo_on {
            if let Some(sequence)=self.auto.get_mut(id) {
                if let Some(number)=sequence.number {
                    if literal(&sequence.template) {
                        self.voice_owner=Some(id.into());
                        self.active_buffer=sequence.buffer.clone();
                        self.voice=Some(sequence.template.replace("{number}",&number.to_string()));
                    }
                    sequence.number=if self.detailed {number.checked_add(1)}else{Some(number.saturating_add(1))};
                }
            }
        }
    }
    fn tag(&mut self,pos:usize,t:&Tag,args:&HashMap<String,String>,stack:&mut HashSet<String>){
        let value=|k:&str|attr(t,args,k);
        self.windows.tag(&t.name,&t.attrs,|key|value(key).to_owned());
        if self.detailed {
            if !matches!(t.name.as_str(),"l"|"p"|"r"|"er"|"cm"|"ct"|"wait"){self.previous=None;}
            if t.attrs.contains_key("cond") && !matches!(t.name.as_str(),"glink"|"link"){
                self.forget_fields();
                return;
            }
            if matches!(t.name.as_str(),"if"|"elsif"|"else"|"endif"|"ignore"|"endignore"|"jump"|"call"|"return"|"iscript"|"eval"){
                self.finish();self.forget_fields();
            }
        }
        match t.name.as_str(){
            "chara_new"=>{
                let key=if self.detailed {"name"}else{"jname"};
                if literal(value(key)){
                    let color=if self.detailed {color_of(value("color"))} else {None};
                    self.names.insert(value("name").into(),Actor{name:value("jname").into(),color});
                }
            }
            "chara_delete" if self.detailed=>{self.names.remove(value("name"));}
            "chara_ptext"=>self.name(value("name")),
            "r"=>{
                if self.detailed&&self.link.is_some(){self.text(pos,"\n");}
                else if !self.line.text.is_empty(){self.text(pos,"\n");self.continued=true;}
                else if self.detailed{self.control("break",None);}
            }
            "wait" if self.detailed=>if let Ok(ms)=value("time").parse::<u32>(){
                self.control("pause",Some(format!("{ms}ms")));
            },
            "p"|"l"|"cm"|"ct"|"er"=>{
                let kind=match t.name.as_str() {"p"=>"page","l"=>"wait",_=>"clear"};
                if self.detailed{
                    if t.name=="p" {self.control("wait",None);}
                    self.control(kind,None);
                }else{self.line.controls.push(crate::model::Control::new(self.line.text.encode_utf16().count(), kind));}
                self.finish();
                if self.detailed&&kind=="clear"{self.style=self.defaults.clone();self.previous=None;}
                else if t.name=="er"{self.style=Style::default();}
            }
            "startlog" if !self.detailed=>self.backlog=Some(true),
            "stoplog" if !self.detailed=>self.backlog=Some(false),
            "nolog" if self.detailed=>self.backlog=Some(false),
            "endnolog" if self.detailed=>self.backlog=Some(!self.log_disabled),
            "title"|"pushlog"|"ptext"|"mtext"|"dialog" if self.detailed=>self.auxiliary(pos,t,args),
            "font"=>self.style.patch(t,args,self.detailed),
            "deffont" if self.detailed=>self.defaults.patch(t,args,true),
            "resetfont"=>self.style=self.defaults.clone(),
            "mark" if self.detailed=>self.mark(t,args),
            "endmark" if self.detailed=>self.marker=None,
            "ruby"=>{let r=value("text");if literal(r){
                let base=value("str");
                if literal(base){let start=self.line.text.encode_utf16().count();self.text(pos,base);
                    if self.link.is_none(){
                        self.line.ruby.push([base.into(),r.into()]);self.line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:r.into()});
                    }}
                else{self.reading=Some(r.into());}
            }}
            "voconfig" if self.detailed=>self.voice_config(t,args),
            "voconfig"=>if let Ok(number)=value("number").parse(){
                if literal(value("vostorage")){
                    self.auto.insert(value("name").into(),Sequence{template:value("vostorage").into(),number:Some(number),buffer:None});
                }
            },
            "playse"|"stopse" if self.detailed=>self.sound(t,args),
            "vostart"=>self.vo_on=true,"vostop"=>self.vo_on=false,
            "voice"|"playvoice"=>{
                self.active_buffer=None;
                self.voice_owner=None;
                self.voice=literal(value("storage")).then(||value("storage").into());
            }
            "emb"=>self.broken=true,
            "jump"|"call"|"if"|"elsif"|"else"|"return"=>self.auto.clear(),
            "glink"|"link"=>{
                if self.options.is_empty(){self.menu_pos=pos;}
                let (text,target,storage)=(value("text"),value("target"),value("storage"));
                let fixed=!self.detailed||[target.trim_start_matches('*'),storage].iter().all(|v|v.is_empty()||literal(v));
                let mut opt=ChoiceOption{text:text.into(),target:(fixed&&(!target.is_empty()||!storage.is_empty())).then(||format!("{storage}{target}")),
                    conditional:self.detailed&&t.attrs.contains_key("cond"),..Default::default()};
                for (lang,map) in &self.maps{if let Some(v)=map["tag"][&t.name]["text"][text].as_str(){opt.langs.insert(lang.clone(),v.into());}}
                if t.name=="link"{self.link=Some(opt);}else if literal(text){self.options.push(opt);}
            }
            "endlink"=>{
                if self.detailed {self.reading=None;}
                if let Some(mut o)=self.link.take(){o.langs.retain(|_,v|v!=&o.text);if !o.text.is_empty(){self.options.push(o);}}
            }
            "s"=>{self.group();self.auto.clear();}
            _=>{if let Some(ops)=self.macros.as_ref().and_then(|m|m.get(&t.name)){
                if !stack.insert(t.name.clone()){return;}
                // The dispatcher can skip the entire expansion. Keep its window writes local.
                let guarded=t.attrs.contains_key("cond").then(||std::mem::take(&mut self.windows));
                let params=t.attrs.iter().map(|(k,_)|(k.clone(),value(k).to_owned())).collect();
                for op in ops{match op{Op::Tag(inner)=>self.tag(pos,inner,&params,stack),Op::Name(n)=>self.name(n),_=>{}}}
                if let Some(unknown)=guarded { self.windows=unknown; }
                stack.remove(&t.name);
            }}
        }
    }
}

pub fn parse(input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    parse_programs(input,false)
}

pub fn parse_fields(input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    parse_programs(input,true)
}

fn parse_programs(mut input:impl BufRead,detailed:bool)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    let mut config=Config::default();
    let mut programs=BTreeMap::new();let mut dict=BTreeMap::new();
    while !input.fill_buf()?.is_empty(){
        let name=String::from_utf8(crate::frame::read(&mut input)?)?;let raw=crate::text::decode(&crate::frame::read(&mut input)?);
        if name=="@config" {config=Config::read(&raw);}
        else if let Some(locale)=name.strip_prefix("@lang/").and_then(|s|s.strip_suffix(".json")){
            if let Some(tag)=lang(locale){
                if let Ok(value)=serde_json::from_str::<Value>(&raw){dict.insert((locale.to_string(),tag),value);}
            }
        }else{programs.insert(name,tokenize(&raw,detailed));}
    }
    let mirrored:HashSet<_>=dict.keys().filter(|(folder,_)|programs.contains_key("first.ks")&&programs.contains_key(&format!("{folder}/first.ks"))).map(|(folder,_)|folder.clone()).collect();
    let track=|name:&str|name.split_once('/').filter(|(folder,_)|mirrored.contains(*folder)).map(|(folder,_)|folder.to_owned()).unwrap_or_default();
    let mut libraries:HashMap<String,Macros>=HashMap::new();
    let mut casts:HashMap<String,HashMap<String,Actor>>=HashMap::new();
    let mut labels=HashMap::new();
    for (name,ops) in &mut programs{
        let locale=track(name);
        *ops=split(std::mem::take(ops),libraries.entry(locale.clone()).or_default());
        let cast=casts.entry(locale).or_default();
        for (_,op) in &*ops{
            let Op::Tag(t)=op else{continue};
            if t.name!="chara_new" {continue}
            if let (Some(n),Some(j))=(t.attrs.get("name"),t.attrs.get("jname")) {
                if detailed && literal(n) && !t.attrs.contains_key("cond") {
                    let color=t.attrs.get("color").and_then(|value|color_of(value));
                    cast.entry(n.clone()).and_modify(|prev|{
                        if &prev.name!=j {prev.name.clear();}
                        if prev.color!=color {prev.color=None;}
                    }).or_insert_with(||Actor{name:j.clone(),color});
                } else if !detailed && literal(j) {cast.insert(n.clone(),Actor{name:j.clone(),color:None});}
            }
        }
        labels.insert(name.clone(),ops.iter().filter_map(|(pos,op)|if let Op::Label(s)=op{Some((*pos,s.clone()))}else{None}).collect::<Vec<_>>());
    }
    let mut parsed=BTreeMap::new();
    let mut targets=HashSet::new();
    for (name,ops) in &programs {
        for (_,op) in ops { if let Op::Tag(t)=op {
            jump_targets(t,&libraries[&track(name)],&HashMap::new(),&mut HashSet::new(),&mut targets);
        }}
    }
    let dynamic_target=targets.iter().any(|t|t.starts_with(['&','%']));
    for (name,ops) in programs{
        let locale=track(&name);
        let maps=dict.iter().filter_map(|((_,tag),m)|m["scenes"].get(&name).map(|v|(tag.to_string(),v))).collect();
        let mut r=Reader{detailed,windows:Windows::new(&config,detailed),script:Script{name:name.clone(),active:true,..Default::default()},macros:libraries.get(&locale),names:casts[&locale].clone(),maps,..Default::default()};
        if detailed {
            r.style=config.defaults.clone();r.defaults=config.defaults.clone();
            r.log_disabled=config.disable_log;
            r.backlog=config.disable_log.then_some(false);
        }
        for (pos,op) in ops{match op{
            Op::Name(n)=>r.name(&n),Op::Text(s)=>r.text(pos,&s),
            Op::Tag(t)=>r.tag(pos,&t,&HashMap::new(),&mut HashSet::new()),
            Op::Label(label)=>{
                r.finish();r.group();r.previous=None;
                if dynamic_target||targets.contains(label.trim_start_matches('*')){
                    r.windows.forget();if detailed {r.forget_fields();}
                }
            }
            Op::End=>{if !r.continued{r.finish();}}
            Op::Comment(s) if !s.is_empty()=>{let index=r.script.lines.len() as u32;r.script.lines.push(Line{id:format!("{name}#{pos}:comment"),index,kind:Some(Kind::Comment),text:s,..Default::default()});}
            _=>{}
        }}
        r.finish();r.group();parsed.insert(name,r.script);
    }
    // A translated script with its own entry point can change its branch graph. Only pair
    // mirrored sites with the same physical line, kind and structure; JSON keys are authoritative.
    let japanese_tracks:HashSet<_>=parsed.iter().filter(|(_,scene)|scene.lines.iter().any(|row|body(row)&&kana(&row.text)))
        .map(|(name,_)|track(name)).collect();
    let mut scripts=Vec::new();
    for (name,mut scene) in parsed.clone(){
        if name.split_once('/').is_some_and(|(p,tail)|mirrored.contains(p)&&parsed.contains_key(tail)){continue;}
        for folder in &mirrored{
            let Some(other)=parsed.get(&format!("{folder}/{name}")) else{continue};
            if labels[&name]!=labels[&other.name]{continue;}
            let tag=lang(folder).unwrap();
            if scene.lines.len()!=other.lines.len()||scene.choices.len()!=other.choices.len(){continue;}
            if !scene.lines.iter().zip(&other.lines).all(|(a,b)|a.kind==b.kind&&a.id.strip_prefix(&name)==b.id.strip_prefix(&other.name)){continue;}
            if !scene.choices.iter().zip(&other.choices).all(|(a,b)|a.after==b.after&&a.options.iter().map(|v|&v.target).eq(b.options.iter().map(|v|&v.target))){continue;}
            for (a,b) in scene.lines.iter_mut().zip(&other.lines){if a.text!=b.text{a.langs.entry(tag.into()).or_insert_with(||b.text.clone());}}
            for (a,b) in scene.choices.iter_mut().zip(&other.choices){for (o,p) in a.options.iter_mut().zip(&b.options){if o.text!=p.text{o.langs.entry(tag.into()).or_insert_with(||p.text.clone());}}}
        }
        let locale=track(&name);
        let japanese_base=scene.lines.iter().any(|row|body(row)&&kana(&row.text));
        if lang(&locale)!=Some("ja") && !japanese_base {
            if scene.lines.iter().any(|row|body(row)&&row.langs.contains_key("ja")) {
                project_japanese(&mut scene);
            } else if lang(&locale).is_some()||!japanese_tracks.contains(&locale){
                continue;
            }
        }
        if scene.lines.iter().any(|row|japanese_text(&row.text)&&(body(row)||
            detailed&&(matches!(row.kind,Some(Kind::System|Kind::Title))||row.role.as_deref()==Some("draw")))){
            scripts.push(scene);
        }
    }
    Ok(scripts)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scripts<const N:usize>(inputs:[(&str,&str);N])->Vec<Script>{
        let mut input=Vec::new();
        for (name,source) in inputs {
            for s in [name,source]{input.extend_from_slice(&(s.len() as u32).to_le_bytes());input.extend_from_slice(s.as_bytes());}
        }
        parse(std::io::Cursor::new(input)).unwrap()
    }

    #[test]
    fn tyrano_authored_name_voice_and_log_state() {
        let input="[chara_new name=hero jname=？？？]\n[voconfig name=hero vostorage=v{number}.ogg number=7][vostart][stoplog]\n#hero\n[font size=24 bold=true]星[resetfont]空です[p]\n[startlog]\n#hero\n次[l]";
        let scene=scripts([("scene.ks",input)]);
        let rows=&scene[0].lines;
        assert_eq!(rows[0].speaker.as_deref(),Some("？？？"));
        assert_eq!(rows[0].speaker_id.as_deref(),Some("hero"));
        assert_eq!(rows[0].voice.as_deref(),Some("v7.ogg"));
        assert_eq!(rows[0].voice_owner.as_deref(),Some("hero"));
        assert_eq!(rows[0].effects.len(),2);
        assert_eq!(rows[0].controls[0].kind,"page");
        assert_eq!((rows[0].backlog,rows[1].backlog),(Some(false),Some(true)));
    }

    #[test]
    fn tyrano_window_conditional_macro() {
        let rows = window_rows("[macro name=switch][current layer=message1][position layer=message1 left=4 top=5 width=500 height=100 margin=0][endmacro]\n[switch cond=f.flag]あと");
        assert!(rows.last().unwrap().layout.is_none());
    }

    fn window_rows(body: &str) -> Vec<Line> {
        let source = format!("[current layer=message1][position layer=message1 left=8 top=80 width=500 height=100 margin=0]\nまえ\n{body}");
        scripts([("@config", ";scWidth=640\n;scHeight=480\n;defaultFontSize=28\n;defaultLineSpacing=8"), ("scene.ks", &source)]).remove(0).lines
    }

    #[test]
    fn tyrano_window_visibility_alias() {
        let rows = window_rows("[layopt layer=message visible=false]かくす\n[layopt layer=message visible=true]みせる");
        assert!(rows[1].layout.is_none());
        assert_eq!(rows[2].layout,rows[0].layout);
    }

    #[test]
    fn tyrano_window_fixed_pitch() {
        let rows = window_rows("[font size=20]ちいさい");
        let layout = rows[1].layout.as_ref().unwrap();
        assert_eq!((layout.size, layout.step), (Some(20), Some(36)));
    }

    #[test]
    fn tyrano_window_er_resets_font() {
        let rows = window_rows("[font size=20]ちいさい[er]もどる");
        assert_eq!(rows.len(),3);
        assert_eq!(rows[1].layout.as_ref().unwrap().size,Some(20));
        assert_eq!(rows[2].layout,rows[0].layout);
    }

    #[test]
    fn tyrano_mirror_keeps_its_own_names_and_requires_matching_labels(){
        let scripts=scripts([("@lang/ch.json","{}"),("first.ks","*start"),("ch/first.ks","*start"),
            ("a.ks","*route\n@chara_new name=a jname=葵\n#a\nこんにちは。"),
            ("ch/a.ks","*route\n@chara_new name=a jname=小葵\n#a\n你好。"),
            ("b.ks","*ending\nさようなら。"),("ch/b.ks","*different\n错配。")]);
        assert_eq!(scripts[0].lines[0].speaker.as_deref(),Some("葵"));
        assert_eq!(scripts[0].lines[0].langs["zh-Hans"],"你好。");
        assert!(scripts[1].lines[0].langs.is_empty());
    }

    #[test]
    fn tyrano_accepts_spaced_code_endings_and_kanji_in_a_japanese_track(){
        let result=scripts([("codes.ks","前の台詞です。\n[iscript]\n除外です。\n[ endscript ]後の台詞です。\n[html]除外です。[ endhtml ]最後です。\n@iscript\n除外です。\n@ endscript\nもう一行です。"),
            ("kanji.ks","#葵\n明日出発。"),("@lang/en.json",r#"{"scenes":"#)]);
        assert_eq!(result[0].lines.iter().map(|row|row.text.as_str()).collect::<Vec<_>>(),
            ["前の台詞です。","後の台詞です。","最後です。","もう一行です。"]);
        assert_eq!(result[1].lines[0].text,"明日出発。");
        assert_eq!(result[1].lines[0].speaker.as_deref(),Some("葵"));
    }

    #[test]
    fn tyrano_reanchors_a_menu_after_untranslated_rows_are_removed(){
        let result=scripts([("menu.ks","第一行。\n第二行。\n[glink text=同意 target=*yes][glink text=取消 target=*no][s]"),
            ("@lang/ja.json",r#"{"scenes":{"menu.ks":{"scenario":{"第一行。":"最初の行です。"},"tag":{"glink":{"text":{"同意":"進む","取消":"戻る"}}}}}}"#)]);
        let scene=&result[0];
        assert_eq!(scene.lines.len(),1);
        assert_eq!((scene.lines[0].index,scene.lines[0].text.as_str()),(0,"最初の行です。"));
        assert_eq!(scene.choices[0].after,0);
        assert_eq!(scene.choices[0].options.iter().map(|o|(o.text.as_str(),o.target.as_deref())).collect::<Vec<_>>(),
            [("進む",Some("*yes")),("戻る",Some("*no"))]);
    }

    #[test]
    fn tyrano_macro_defaults_and_ruby_are_scoped_to_the_choice(){
        let result=scripts([("menu.ks",r#"
[macro name=show]
[glink text=%label|戻る target=*exit]
[endmacro]
はじめまして。
[show label=進む][show][show label=""]
[link target=*trip][ruby text=たび]旅に出る[endlink]
[link target=*stay][ruby text=まち str=町]に残る[endlink][s]
見送ります。
"#)]);
        let scene=&result[0];
        assert_eq!(scene.choices[0].options.iter().map(|o|(o.text.as_str(),o.target.as_deref())).collect::<Vec<_>>(),
            [("進む",Some("*exit")),("戻る",Some("*exit")),("旅に出る",Some("*trip")),("町に残る",Some("*stay"))]);
        assert_eq!(scene.lines.last().unwrap().text,"見送ります。");
        assert!(scene.lines.iter().all(|row|row.readings.is_empty()&&row.ruby.is_empty()));
    }
}
