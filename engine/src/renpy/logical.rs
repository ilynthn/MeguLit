// SPDX-License-Identifier: GPL-3.0-or-later
//! A Ren'Py statement may span several physical lines. Only the source
//! reader needs these rules. The compiled AST has already applied them.
use super::source;

fn delimiter(s:&str)->Option<&str> {
    let quote=*s.as_bytes().first()?;
    if !matches!(quote,b'\''|b'"'|b'`') {return None;}
    Some(&s[..if s.as_bytes().starts_with(&[quote;3]) {3} else {1}])
}

// Return the number of bytes up to the closing delimiter. A backslash
// protects the next character even in a raw string.
fn end_quote(s:&str,delim:&str)->Option<usize> {
    let mut escaped=false;
    for (i,c) in s.char_indices() {
        if escaped {escaped=false;}
        else if c=='\\' {escaped=true;}
        else if s[i..].starts_with(delim) {return Some(i);}
    }
    None
}

fn decoded(s:&str)->String {
    let mut compact=String::new();
    for ch in s.chars() {
        if matches!(ch,' '|'\n') {
            if !compact.ends_with(' ') {compact.push(' ');}
        } else {compact.push(ch);}
    }
    let mut out=String::new();
    let mut chars=compact.chars();
    while let Some(ch)=chars.next() {
        if ch!='\\' {out.push(ch);continue;}
        match chars.next() {
            Some('[')=>out.push_str("[["),
            Some('{')=>out.push_str("{{"),
            Some('%')=>out.push_str("%%"),
            Some('n')=>out.push('\n'),
            Some('u')=>{
                let n=chars.as_str().bytes().take(4).take_while(u8::is_ascii_hexdigit).count();
                if n==0 {out.push('u');continue;}
                let code=u32::from_str_radix(&chars.as_str()[..n],16).ok().and_then(char::from_u32);
                out.push(code.unwrap_or(char::REPLACEMENT_CHARACTER));
                chars=chars.as_str()[n..].chars();
            }
            Some(c)=>out.push(c),
            None=>out.push('\\'),
        }
    }
    out
}

pub(super) fn quoted(s:&str)->Option<(String,&str)> {
    let s=s.trim_start();
    let raw=s.starts_with('r');
    let s=s.strip_prefix('r').unwrap_or(s);
    let delim=delimiter(s)?;
    let content=&s[delim.len()..];
    let i=end_quote(content,delim)?;
    let body=if raw {content[..i].to_owned()} else {decoded(&content[..i])};
    Some((body,content[i+delim.len()..].trim_start()))
}

type Row=(usize,usize,String);

// Monologue mode splits a single triple-quoted statement into several
// Say nodes. Its name is not evidence that the speaker is thinking.
fn paragraphs(out:&mut Vec<Row>,at:usize,indent:usize,s:&str,separator:&str)->Option<()> {
    let i=s.find(['"','\'','`'])?;
    let delimiter=delimiter(&s[i..]).filter(|d|d.len()==3)?;
    let prefix=&s[..i];
    if prefix.ends_with('r') && (prefix.len()==1 || prefix[..prefix.len()-1].ends_with(' ')) {return None;}
    if !prefix.split_whitespace().all(|word|source::ident(word)||word=="@") {return None;}
    let content=&s[i+3..];
    let end=end_quote(content,delimiter)?;
    let suffix=&content[end+3..];
    let body=content[..end].split('\n').map(|line|line.trim_matches(' ')).collect::<Vec<_>>().join("\n");
    let mut start=at;
    let mut emit=|part:&str| {
        let leading=part.len()-part.trim_start().len();
        let n=start+part[..leading].matches('\n').count();
        start+=part.matches('\n').count()+separator.len();
        let part=part.trim();
        if part.is_empty() {return;}
        let statement=if part=="{clear}" {"nvl clear".to_owned()} else {
            let value=if separator.is_empty() {part.replace('\n',"\\n")} else {part.to_owned()};
            format!("{prefix}{delimiter}{value}{delimiter}{suffix}")
        };
        out.push((n,indent,statement));
    };
    if separator.is_empty() {emit(&body);} else {for part in body.split(separator) {emit(part);}}
    Some(())
}

pub(super) fn rows(text:&str)->Vec<Row> {
    let mut out=Vec::new();
    let mut separator="\n\n";
    let mut lines=text.lines().enumerate();
    while let Some((idx,line))=lines.next() {
        let first=line.trim_start();
        let indent=line.len()-first.len();
        if first.is_empty() {continue;}
        if first.starts_with('#') {out.push((idx+1,indent,first.trim_end().into())); continue;}
        let mut s=String::new();
        let mut parens=Vec::new();
        let mut quote=None;
        let mut rest=first;
        loop {
            while !rest.is_empty() {
                if let Some(d)=quote {
                    if let Some(end)=end_quote(rest,d) {
                        let size=end+d.len();
                        s.push_str(&rest[..size]);
                        rest=&rest[size..];
                        quote=None;
                        continue;
                    }
                    s.push_str(rest);
                    break;
                }
                if let Some(d)=delimiter(rest) {
                    s.push_str(d);
                    quote=Some(d);
                    rest=&rest[d.len()..];
                    continue;
                }
                let Some(ch)=rest.chars().next() else {break};
                match ch {
                    '#'=>break,
                    '('=>parens.push(')'), '['=>parens.push(']'), '{'=>parens.push('}'),
                    ')'|']'|'}'=>{parens.pop();}
                    _=>{}
                }
                s.push(ch);
                rest=&rest[ch.len_utf8()..];
            }
            if quote.is_none() && parens.is_empty() {break;}
            let Some((_,line))=lines.next() else {break;};
            s.push('\n');
            rest=line;
        }
        let s=s.trim_end();
        match s {
            "rpy monologue single"=>separator="\n",
            "rpy monologue double"=>separator="\n\n",
            "rpy monologue none"=>separator="",
            _=>if paragraphs(&mut out,idx+1,indent,s,separator).is_none() {
                out.push((idx+1,indent,s.into()));
            }
        }
    }
    // An unindented comment must neither terminate a label nor own
    // subsequent statements as its children. Keep translation comments.
    let mut next=0;
    for (_,indent,s) in out.iter_mut().rev() {
        if s.starts_with('#') {*indent=(*indent).max(next);} else {next=*indent;}
    }
    out
}
