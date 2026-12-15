// SPDX-License-Identifier: GPL-3.0-or-later
//! Static Character declarations. Python expressions stay opaque; only
//! their literal keyword arguments are decoded. Both readers share this.
use super::{color, source, Kind, Line};
use crate::model::MessageWindow;
use std::collections::{BTreeMap,HashMap};

pub(super) type Args=BTreeMap<String,String>;
pub(super) type Cast=HashMap<String,Args>;

pub(super) fn literal(raw:&str)->Option<String> {
    let raw=raw.trim();
    let raw=raw.strip_prefix("_(").and_then(|s|s.strip_suffix(')')).unwrap_or(raw);
    let raw=raw.strip_prefix('u').filter(|s|s.starts_with(['\'','"'])).unwrap_or(raw);
    let (s,rest)=source::quoted(raw)?;
    rest.is_empty().then_some(s)
}

// Stop at the matching parenthesis. Quotes and nested calls protect
// commas, right parentheses, and the # in an authored colour.
pub(super) fn arguments(s:&str, declaration:bool)->Option<(Args,&str)> {
    let s=s.strip_prefix('(')?;
    let mut result=Args::new();
    let mut start=0;
    let mut stack=Vec::new();
    let mut quote=None;
    let mut escaped=false;
    for (i,c) in s.char_indices() {
        if escaped {escaped=false; continue;}
        if let Some(delim)=quote {
            if c==delim {quote=None;} else if c=='\\' {escaped=true;}
            continue;
        }
        match c {
            '\''|'"'=>quote=Some(c),
            '('=>stack.push(')'), '['=>stack.push(']'), '{'=>stack.push('}'),
            ')'|']'|'}' if !stack.is_empty()=>if stack.pop()!=Some(c){return None;},
            ','|')' if stack.is_empty()=>{
                let part=s[start..i].trim();
                if !part.is_empty() {
                    let (key,expr)=match part.split_once('=').filter(|(k,_)|source::ident(k.trim())) {
                        Some((k,v))=>(k.trim(),v.trim()),
                        None if declaration && start==0 && !part.starts_with('*')=>("name",part),
                        _=>return None,
                    };
                    if expr.is_empty() || result.insert(key.into(),expr.into()).is_some() {return None;}
                } else if c==',' {return None;}
                if c==')' {return Some((result,s[i+1..].trim_start()));}
                start=i+1;
            }
            '#'|']'|'}'=>return None,
            _=>{}
        }
    }
    None
}

// finish_say accepts id, nointeract, arguments and with in any order.
// Leave transition expressions opaque rather than scanning for keywords.
pub(super) fn modifiers(mut tail:&str)->Option<(String,Args)> {
    let mut id=String::new();
    let mut args=None;
    while !tail.is_empty() && !tail.starts_with('#') {
        if tail.starts_with('(') && args.is_none() {
            let (parsed,rest)=arguments(tail,false)?;
            args=Some(parsed);
            tail=rest;
        } else if let Some(s)=tail.strip_prefix("id ").filter(|_|id.is_empty()) {
            let s=s.trim_start();
            let name=s.split([' ','(']).next().filter(|s|source::ident(s))?;
            id=name.into();
            tail=s[name.len()..].trim_start();
        } else if let Some(s)=tail.strip_prefix("with ") {
            let s=s.trim_start();
            let transition=s.split_whitespace().next()?;
            if !source::ident(transition) {break;}
            tail=s[transition.len()..].trim_start();
        } else if let Some(s)=tail.strip_prefix("nointeract") {
            tail=s.trim_start();
        } else {
            return None;
        }
    }
    Some((id,args.unwrap_or_default()))
}

pub(super) fn character(expr:&str)->Option<Args> {
    let at=expr.find('(')?;
    let ty=expr[..at].trim();
    if !matches!(ty,"Character"|"ADVCharacter"|"DynamicCharacter") {return None;}
    let (mut args,tail)=arguments(&expr[at..],true)?;
    if !tail.is_empty() && !tail.starts_with('#') {return None;}
    if ty=="DynamicCharacter" {args.insert("dynamic".into(),"True".into());}
    Some(args)
}

fn word<'a>(args:&'a Args,k:&str)->Option<&'a str> {args.get(k).map(String::as_str)}

fn plain(args:&Args,key:&str)->Option<String> {
    literal(word(args,key)?).filter(|s|!s.is_empty() && !s.contains(['[','{']))
}

// Omitted properties are inherited through kind=. Stop on cycles and
// unresolved bases, retaining only what the derived declaration states.
pub(super) fn resolve(cast:&Cast, key:&str)->Args {
    let mut path=Vec::new();
    let mut cur=key;
    while let Some(item)=cast.get(cur) {
        if path.len()>=32 || path.contains(&cur) {return Args::new();}
        path.push(cur);
        let Some(kind)=word(item,"kind") else {break};
        if matches!(kind,"adv"|"nvl"|"bubble"|"None") || !source::ident(kind) {break;}
        cur=kind;
    }
    let mut props=Args::new();
    for k in path.into_iter().rev() {
        if cast[k].contains_key("who_color") {props.remove("color");}
        for (name,value) in &cast[k] {
            if name=="kind" && cast.contains_key(value) {continue;}
            props.insert(name.clone(),value.clone());
        }
    }
    props
}

fn positive(raw:&str)->Option<u32> {raw.parse::<u32>().ok().filter(|&n|n!=0)}

fn align(raw:&str)->Option<String> {
    Some(match raw.parse::<f64>().ok()? {0.0=>"left",0.5=>"center",1.0=>"right",_=>return None}.into())
}

fn window(args:&Args)->Option<MessageWindow> {
    let mut w=MessageWindow::default();
    if args.contains_key("screen") || args.contains_key("show_function") || args.contains_key("show_screen") {
        w.id=plain(args,"screen").or_else(||plain(args,"show_screen"));
        w.kind=w.id.as_ref().map(|_|"custom".to_owned());
        return w.kind.is_some().then_some(w);
    }
    w.kind=Some(match word(args,"kind").unwrap_or("adv") {
        "adv"|"None"=>"adv",
        "nvl"=>"nvl",
        "bubble" if plain(args,"image").is_some()=>"bubble",
        _=>return None,
    }.into());
    // Do not turn a relative position or an unverified anchor into a
    // screen coordinate. Width/height expressed as integers are pixels.
    if w.kind.as_deref()==Some("adv") && !args.keys().any(|k|matches!(k.as_str(),
        "window_area"|"window_pos"|"window_anchor"|"window_offset"|"window_xalign"|"window_yalign"|
        "window_align"|"window_xoffset"|"window_yoffset"|"window_at"|"window_transform")) {
        w.w=word(args,"window_xsize").and_then(positive);
        w.h=word(args,"window_ysize").and_then(positive);
        if word(args,"window_xanchor").is_some_and(|x|matches!(x,"0"|"0.0")) {
            w.x=word(args,"window_xpos").and_then(|x|x.parse().ok());
        }
        if word(args,"window_yanchor").is_some_and(|x|matches!(x,"0"|"0.0")) {
            w.y=word(args,"window_ypos").and_then(|y|y.parse().ok());
        }
    }
    Some(w)
}

// ADVCharacter.__call__ builds a temporary character for literal per-Say
// properties. In particular a who_color override replaces an inherited color.
pub(super) fn properties<'a>(base:Option<&'a Args>,extra:&Args)->Option<std::borrow::Cow<'a,Args>> {
    if extra.is_empty() { return base.map(std::borrow::Cow::Borrowed); }
    let mut args=base.cloned().unwrap_or_default();
    if extra.contains_key("who_color") { args.remove("color"); }
    args.extend(extra.clone());
    Some(std::borrow::Cow::Owned(args))
}

// Prefixes and suffixes are part of the displayed text, including any
// tags that surround a message. Expressions that require Python remain opaque.
pub(super) fn affixes<'a>(body:&'a str,args:Option<&Args>,who:bool)->std::borrow::Cow<'a,str> {
    let Some(args)=args else { return body.into(); };
    let (start,end)=if who {("who_prefix","who_suffix")} else {("what_prefix","what_suffix")};
    if !args.contains_key(start) && !args.contains_key(end) { return body.into(); }
    let prefix=word(args,start).and_then(literal).unwrap_or_default();
    let suffix=word(args,end).and_then(literal).unwrap_or_default();
    format!("{prefix}{body}{suffix}").into()
}

pub(super) fn apply(row:&mut Line, key:&str, declared:bool, args:Option<&Args>) {
    if !declared && matches!(key,"centered"|"vcentered") {
        row.speaker_id=None;
        row.kind=Some(Kind::Narration);
        row.layout=None;
        row.align=Some("center".into());
        row.window=Some(MessageWindow {kind:Some("center".into()),vertical:Some(key=="vcentered"),..Default::default()});
    }
    let Some(args)=args else {return;};
    let dynamic=word(args,"dynamic");
    if !key.starts_with('=') {
        let plain_name=!args.contains_key("who_prefix") && !args.contains_key("who_suffix");
        if dynamic.is_some_and(|v|v!="False") {
            row.speaker=None;
            if plain_name && dynamic==Some("True") {
                row.speaker_ref=plain(args,"name").filter(|s|source::ident(s));
            }
        } else if plain_name {
            if let Some(label)=word(args,"name").and_then(literal) {
                let slot=label.strip_prefix('[').and_then(|v|v.strip_suffix(']')).filter(|v|source::ident(v));
                if let Some(id)=slot {
                    row.speaker=None;
                    row.speaker_ref=Some(id.into());
                }
            }
        }
    }
    // Ren'Py uses this explicit tag for the voice mute group. It need
    // not be unique and never supplies a character's display name.
    if row.voice.is_some() { row.voice_owner=plain(args,"voice_tag"); }
    if row.speaker.is_some() || row.speaker_ref.is_some() {
        let key=if args.contains_key("color") {"color"} else {"who_color"};
        row.speaker_color=plain(args,key).and_then(|v|color(&v));
    }
    row.color=plain(args,"what_color").and_then(|v|color(&v));
    row.size=word(args,"what_size").and_then(positive);
    row.align=word(args,"what_textalign").and_then(align).or(row.align.take());
    if declared || args.contains_key("screen") || args.contains_key("show_screen") ||
        ((key=="narrator" || key.starts_with('=')) && args.keys().any(|k|k.starts_with("window_"))) {
        row.window=window(args);
        if row.window.as_ref().and_then(|w|w.kind.as_deref())==Some("bubble") {
            // Speech bubbles can be deliberately nameless.
            row.kind=Some(Kind::Dialogue);
        }
    }
    if args.keys().any(|k|k=="screen" || k.starts_with("window_") || k.starts_with("show_") ||
        matches!(k.as_str(),"what_style"|"what_size"|"what_font"|"what_textalign")) {row.layout=None;}
}

// The built-in extend repeats the last Say with its character and
// arguments and appends the new text after a fast tag. Render the whole
// statement once so styles, ruby and pause offsets stay in one coordinate
// system. Never cross a control-flow boundary or reuse a previous voice.
pub(super) struct Delivery {
    pub who:String,
    pub text:String,
    pub args:Args,
    translated:bool,
}

impl Delivery {
    pub fn next(previous:Option<Self>,who:&str,text:&str,args:&Args,extend:bool,translated:bool)->Option<Self> {
        // Partial translations can switch tracks at any Say. Keep the new
        // fragment without inheriting another track's text, speaker or style.
        if !extend || previous.as_ref().is_some_and(|p|p.translated!=translated) {
            let who=if extend {"?"} else {who};
            return Some(Self {who:who.into(),text:text.into(),args:args.clone(),translated});
        }
        let mut combined=previous?;
        // Bound repeated expansion even on malformed or untrusted input.
        if combined.text.len().saturating_add(text.len())>65536 {return None;}
        combined.text.push_str("{fast}");
        combined.text.push_str(text);
        combined.args.extend(args.clone());
        Some(combined)
    }
}

// A voice statement associates the following interaction with a character
// tag. A direct "play voice" goes to a mixer channel instead.
pub(super) type Voice = (String,bool);
pub(super) fn voice(s:&str)->Option<Option<Voice>> {
    let s=s.trim();
    if s=="stop voice" || s.starts_with("stop voice ") || s.starts_with("queue voice ") {return Some(None);}
    let direct=s.starts_with("play voice ");
    let after=s.strip_prefix("voice ").or_else(||s.strip_prefix("play voice "))?;
    let Some((filename,tail))=source::quoted(after) else {return Some(None)};
    Some((!filename.is_empty() && (tail.is_empty() || tail.starts_with('#'))).then_some((filename,!direct)))
}
