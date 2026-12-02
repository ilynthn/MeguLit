// SPDX-License-Identifier: GPL-3.0-or-later
//! TyranoScript scenario tags and the release's data/others/lang dictionaries.
use crate::kirikiri::ks::{color_of,parse_tag,Tag};
use crate::model::{Choice,ChoiceOption,ColorSpan,Kind,Line,RubySpan,Script};
use serde_json::Value;
use std::collections::{BTreeMap,HashMap,HashSet};
use std::io::BufRead;

#[derive(Clone)]
enum Op { Text(String), Name(String), Tag(Tag), Label(String), Comment(String), End }
type Program=Vec<(usize,Op)>;
type Macros=HashMap<String,Vec<Op>>;

fn tokenize(source:&str)->Program{
    let mut out=Vec::new();let mut block=false;let mut code=String::new();
    for (idx,raw) in source.lines().enumerate(){
        let pos=idx+1;let mut s=raw.trim();
        if block{let Some((_,after))=s.split_once("*/")else{continue};s=after.trim_start();block=false;}
        while let Some(t)=s.strip_prefix("/*"){if let Some((_,r))=t.split_once("*/"){s=r.trim_start()}else{block=true;s="";break;}}
        if s.is_empty(){continue;}
        if !code.is_empty(){
            if s.eq_ignore_ascii_case(&format!("@{code}")){code.clear();continue;}
            let end=format!("[{code}]");let Some(i)=s.to_ascii_lowercase().find(&end) else{continue};s=&s[i+end.len()..];code.clear();
        }
        if let Some(t)=s.strip_prefix(';'){out.push((pos,Op::Comment(t.trim().into())));continue;}
        if s.starts_with('*'){out.push((pos,Op::Label(s.split('|').next().unwrap_or(s).to_owned())));continue;}
        if let Some(t)=s.strip_prefix('#'){out.push((pos,Op::Name(t.split(':').next().unwrap_or("").trim().into())));continue;}
        if let Some(t)=s.strip_prefix('@'){let tag=parse_tag(t);match tag.name.as_str(){
            "iscript"=>code="endscript".into(),"html"=>code="endhtml".into(),_=>out.push((pos,Op::Tag(tag)))
        }continue;}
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
            if let Some(close)=close{let marker=format!("[{close}]");if let Some(i)=s.to_ascii_lowercase().find(&marker){s=&s[i+marker.len()..];}else{code=close.into();break;}}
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

#[derive(Default)]
struct Reader<'a>{
    script:Script, macros:Option<&'a Macros>, names:HashMap<String,String>, maps:BTreeMap<String,&'a Value>,
    line:Line,pos:usize,speaker:Option<String>,color:Option<String>,reading:Option<String>,voice:Option<String>,
    auto:HashMap<String,(String,u32)>,vo_on:bool,broken:bool,continued:bool,
    options:Vec<ChoiceOption>,link:Option<ChoiceOption>,menu_pos:usize,serial:u32,
}


impl Reader<'_>{
    fn finish(&mut self){
        let mut row=std::mem::take(&mut self.line);
        if !self.broken && !row.text.is_empty(){
            row.index=self.script.lines.len() as u32;
            row.id=format!("{}#{}:{}",self.script.name,self.pos,self.serial);self.serial+=1;
            row.speaker=self.speaker.clone();row.voice=self.voice.take();row.kind=Some(if row.speaker.is_some(){Kind::Dialogue}else{Kind::Narration});
            row.langs.retain(|_,s|s!=&row.text);
            self.script.lines.push(row);
        }else if self.broken{self.voice=None;}
        self.broken=false;self.continued=false;self.reading=None;
    }
    fn group(&mut self){
        if self.options.is_empty(){return;}
        self.script.choices.push(Choice{id:format!("{}#{}:menu",self.script.name,self.menu_pos),
            after:self.script.lines.len() as i64-1,options:std::mem::take(&mut self.options),..Default::default()});
    }
    fn text(&mut self,pos:usize,s:&str){
        if s.is_empty(){return;}
        if let Some(opt)=&mut self.link{
            for (lang,map) in &self.maps{opt.langs.entry(lang.clone()).or_default().push_str(map["scenario"][s].as_str().unwrap_or(s));}
            opt.text.push_str(s);return;
        }
        self.group();
        if self.line.text.is_empty(){self.pos=pos;}
        let start=self.line.text.encode_utf16().count();self.line.text.push_str(s);
        for (lang,map) in &self.maps{self.line.langs.entry(lang.clone()).or_default().push_str(map["scenario"][s].as_str().unwrap_or(s));}
        if let Some(color)=&self.color{
            let end=start+s.encode_utf16().count();
            if let Some(span)=self.line.colors.last_mut().filter(|span|span.end==start && &span.color==color){span.end=end;}
            else{self.line.colors.push(ColorSpan{start,end,color:color.clone()});}
        }
        if let Some(r)=self.reading.take(){let first=s.chars().next().unwrap().to_string();
            self.line.readings.push(RubySpan{start,end:start+first.encode_utf16().count(),reading:r.clone()});self.line.ruby.push([first,r]);}
        self.continued=false;
    }
    fn name(&mut self,key:&str){
        self.finish();self.speaker=literal(key).then(||self.names.get(key).cloned().unwrap_or_else(||key.into()));
        self.voice=None;
        if self.vo_on{if let Some((template,number))=self.auto.get_mut(key){
            self.voice=Some(template.replace("{number}",&number.to_string()));*number=number.saturating_add(1);
        }}
    }
    fn tag(&mut self,pos:usize,t:&Tag,args:&HashMap<String,String>,stack:&mut HashSet<String>){
        let value=|k:&str|{
            let s=t.attrs.get(k).map(String::as_str).unwrap_or("");
            s.strip_prefix('%').and_then(|p|args.get(p)).map(String::as_str).unwrap_or(s)
        };
        match t.name.as_str(){
            "chara_new"=>{if literal(value("jname")){self.names.insert(value("name").into(),value("jname").into());}}
            "chara_ptext"=>self.name(value("name")),
            "r"=>{if !self.line.text.is_empty(){self.text(pos,"\n");self.continued=true;}}
            "p"|"l"|"cm"|"ct"=>self.finish(),
            "font"=>{if t.attrs.contains_key("color"){let v=value("color");self.color=v.is_ascii().then(||color_of(v)).flatten();}}
            "resetfont"=>self.color=None,
            "ruby"=>{let r=value("text");if literal(r){
                let base=value("str");
                if literal(base){let start=self.line.text.encode_utf16().count();self.text(pos,base);
                    self.line.ruby.push([base.into(),r.into()]);self.line.readings.push(RubySpan{start,end:start+base.encode_utf16().count(),reading:r.into()});}
                else{self.reading=Some(r.into());}
            }}
            "voconfig"=>{if let Ok(number)=value("number").parse(){if literal(value("vostorage")){self.auto.insert(value("name").into(),(value("vostorage").into(),number));}}}
            "vostart"=>self.vo_on=true,"vostop"=>self.vo_on=false,
            "voice"|"playvoice"=>self.voice=literal(value("storage")).then(||value("storage").into()),
            "emb"=>self.broken=true,
            "jump"|"call"|"if"|"elsif"|"else"|"return"=>self.auto.clear(),
            "glink"|"link"=>{
                if self.options.is_empty(){self.menu_pos=pos;}
                let (text,target,storage)=(value("text"),value("target"),value("storage"));
                let mut opt=ChoiceOption{text:text.into(),target:(!target.is_empty()||!storage.is_empty()).then(||format!("{storage}{target}")),..Default::default()};
                for (lang,map) in &self.maps{if let Some(v)=map["tag"][&t.name]["text"][text].as_str(){opt.langs.insert(lang.clone(),v.into());}}
                if t.name=="link"{self.link=Some(opt);}else if literal(text){self.options.push(opt);}
            }
            "endlink"=>{if let Some(mut o)=self.link.take(){o.langs.retain(|_,v|v!=&o.text);if !o.text.is_empty(){self.options.push(o);}}}
            "s"=>{self.group();self.auto.clear();}
            _=>{if let Some(ops)=self.macros.as_ref().and_then(|m|m.get(&t.name)){
                if !stack.insert(t.name.clone()){return;}
                let params=t.attrs.iter().map(|(k,_)|(k.clone(),value(k).to_owned())).collect();
                for op in ops{match op{Op::Tag(inner)=>self.tag(pos,inner,&params,stack),Op::Name(n)=>self.name(n),_=>{}}}
                stack.remove(&t.name);
            }}
        }
    }
}

pub fn parse(mut input:impl BufRead)->Result<Vec<Script>,Box<dyn std::error::Error>>{
    let mut programs=BTreeMap::new();let mut dict=BTreeMap::new();
    while !input.fill_buf()?.is_empty(){
        let name=String::from_utf8(crate::frame::read(&mut input)?)?;let raw=crate::text::decode(&crate::frame::read(&mut input)?);
        if let Some(locale)=name.strip_prefix("@lang/").and_then(|s|s.strip_suffix(".json")){
            if let Some(tag)=lang(locale){dict.insert((locale.to_string(),tag),serde_json::from_str::<Value>(&raw)?);}
        }else{programs.insert(name,tokenize(&raw));}
    }
    let mirrored:HashSet<_>=dict.keys().filter(|(folder,_)|programs.contains_key("first.ks")&&programs.contains_key(&format!("{folder}/first.ks"))).map(|(folder,_)|folder.clone()).collect();
    let track=|name:&str|name.split_once('/').filter(|(folder,_)|mirrored.contains(*folder)).map(|(folder,_)|folder.to_owned()).unwrap_or_default();
    let mut libraries:HashMap<String,Macros>=HashMap::new();
    let mut casts:HashMap<String,HashMap<String,String>>=HashMap::new();
    let mut labels=HashMap::new();
    for (name,ops) in &mut programs{
        let locale=track(name);
        *ops=split(std::mem::take(ops),libraries.entry(locale.clone()).or_default());
        let cast=casts.entry(locale).or_default();
        for (_,op) in &*ops{if let Op::Tag(t)=op{if t.name=="chara_new"{if let (Some(n),Some(j))=(t.attrs.get("name"),t.attrs.get("jname")){if literal(j){cast.insert(n.clone(),j.clone());}}}}}
        labels.insert(name.clone(),ops.iter().filter_map(|(pos,op)|if let Op::Label(s)=op{Some((*pos,s.clone()))}else{None}).collect::<Vec<_>>());
    }
    let mut parsed=BTreeMap::new();
    for (name,ops) in programs{
        let locale=track(&name);
        let maps=dict.iter().filter_map(|((_,tag),m)|m["scenes"].get(&name).map(|v|(tag.to_string(),v))).collect();
        let mut r=Reader{script:Script{name:name.clone(),active:true,..Default::default()},macros:libraries.get(&locale),names:casts[&locale].clone(),maps,..Default::default()};
        for (pos,op) in ops{match op{
            Op::Name(n)=>r.name(&n),Op::Text(s)=>r.text(pos,&s),
            Op::Tag(t)=>r.tag(pos,&t,&HashMap::new(),&mut HashSet::new()),
            Op::Label(_)=>{r.finish();r.group();}
            Op::End=>{if !r.continued{r.finish();}}
            Op::Comment(s) if !s.is_empty()=>{let index=r.script.lines.len() as u32;r.script.lines.push(Line{id:format!("{name}#{pos}:comment"),index,kind:Some(Kind::Comment),text:s,..Default::default()});}
            _=>{}
        }}
        r.finish();r.group();parsed.insert(name,r.script);
    }
    // A translated script with its own entry point can change its branch graph. Only pair
    // mirrored sites with the same physical line, kind and structure; JSON keys are authoritative.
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
        let japanese_base=scene.lines.iter().any(|l|matches!(l.kind,Some(Kind::Dialogue|Kind::Narration)) && kana(&l.text));
        if !japanese_base {
            scene.lines.retain_mut(|row|{
                let Some(ja)=row.langs.remove("ja") else{return false;};
                row.text=ja;
                // Formatting offsets belong to the source text; a different script needs its own ranges.
                row.colors.clear();row.readings.clear();row.ruby.clear();
                true
            });
            scene.choices.retain_mut(|group|group.options.iter().all(|o|o.langs.contains_key("ja")));
            for group in &mut scene.choices{for opt in &mut group.options{opt.text=opt.langs.remove("ja").unwrap();}}
        }
        if scene.lines.iter().any(|l|matches!(l.kind,Some(Kind::Dialogue|Kind::Narration)) && kana(&l.text)){scripts.push(scene);}
    }
    Ok(scripts)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tyrano_mirror_keeps_its_own_names_and_requires_matching_labels(){
        let mut input=Vec::new();
        for (name,source) in [("@lang/ch.json","{}"),("first.ks","*start"),("ch/first.ks","*start"),
            ("a.ks","*route\n@chara_new name=a jname=葵\n#a\nこんにちは。"),
            ("ch/a.ks","*route\n@chara_new name=a jname=小葵\n#a\n你好。"),
            ("b.ks","*ending\nさようなら。"),("ch/b.ks","*different\n错配。")] {
            for s in [name,source]{input.extend_from_slice(&(s.len() as u32).to_le_bytes());input.extend_from_slice(s.as_bytes());}
        }
        let scripts=parse(std::io::Cursor::new(input)).unwrap();
        assert_eq!(scripts[0].lines[0].speaker.as_deref(),Some("葵"));
        assert_eq!(scripts[0].lines[0].langs["zh-Hans"],"你好。");
        assert!(scripts[1].lines[0].langs.is_empty());
    }
}
