// SPDX-License-Identifier: GPL-3.0-or-later
//! The literal table grammar of an Artemis AST. No Lua code is executed.

#[derive(Debug)]
pub(super) enum Value {
    Scalar(String),
    // Non-strings can be table keys and numeric arguments, never printed literals.
    Atom(String),
    Table(Vec<(Option<String>, Value)>),
}

impl Value {
    pub fn string(&self) -> Option<&str> {
        match self { Self::Scalar(s) => Some(s), _ => None }
    }
    fn key(&self) -> Option<&str> {
        match self { Self::Scalar(s) | Self::Atom(s) => Some(s), _ => None }
    }
    pub fn argument(&self, key: &str) -> Option<&str> {
        let v = self.get(key)?;
        v.string().or_else(|| {
            let atom = v.key()?;
            (atom.parse::<u32>().is_ok() || atom.starts_with("0x") || atom.starts_with("0X")).then_some(atom)
        })
    }
    pub fn entries(&self) -> &[(Option<String>, Value)] {
        match self { Self::Table(fields) => fields, _ => &[] }
    }
    pub fn get(&self, key: &str) -> Option<&Self> {
        self.entries().iter().find(|(k,_)| k.as_deref() == Some(key)).map(|(_,v)| v)
    }
    pub fn items(&self) -> impl Iterator<Item=&Self> {
        self.entries().iter().filter(|(k,_)| k.is_none()).map(|(_,v)| v)
    }
    pub fn attr(&self, key: &str) -> Option<&str> { self.get(key)?.string() }
    pub fn tag(&self) -> Option<&str> { self.items().next()?.string() }
}

#[derive(Clone)]
struct Parser<'a>(&'a str, bool);
impl Parser<'_> {
    fn space(&mut self) {
        loop {
            self.0 = self.0.trim_start();
            let Some(comment) = self.0.strip_prefix("--") else { break };
            if let Some(open) = comment.strip_prefix('[') {
                let equals = open.bytes().take_while(|&b| b == b'=').count();
                if let Some(rest) = open[equals..].strip_prefix('[') {
                    let close = format!("]{}]", "=".repeat(equals));
                    self.0 = rest.split_once(&close).map_or("", |(_,s)| s);
                    continue;
                }
            }
            self.0 = comment.split_once('\n').map_or("", |(_,s)| s);
        }
    }
    fn eat(&mut self, token: char) -> bool {
        self.space();
        if let Some(rest) = self.0.strip_prefix(token) { self.0 = rest; true } else { false }
    }
    fn long_open(&self) -> Option<usize> {
        let rest = self.0.strip_prefix('[')?;
        let n = rest.bytes().take_while(|&b| b == b'=').count();
        (self.1 && rest[n..].starts_with('[')).then_some(n)
    }
    // AST strings are Lua byte strings. In explicit reads decode decimal
    // escapes before UTF-8, so a multibyte character keeps one range.
    fn quoted(&mut self, quote: char) -> Option<String> {
        let mut chars = self.0[1..].chars();
        let mut bytes = Vec::new();
        let mut buf = [0;4];
        while let Some(c) = chars.next() {
            if c == quote {
                self.0 = chars.as_str();
                return String::from_utf8(bytes).ok();
            }
            if c != '\\' {
                bytes.extend_from_slice(c.encode_utf8(&mut buf).as_bytes());
                continue;
            }
            match chars.next()? {
                d @ '0'..='9' => {
                    let mut v = d.to_digit(10)?;
                    for _ in 0..2 {
                        if !chars.as_str().as_bytes().first().is_some_and(u8::is_ascii_digit) { break; }
                        v = v*10 + chars.next()?.to_digit(10)?;
                    }
                    bytes.push(u8::try_from(v).ok()?);
                }
                'x' => bytes.push((chars.next()?.to_digit(16)? * 16 + chars.next()?.to_digit(16)?) as u8),
                'z' => while chars.as_str().as_bytes().first().is_some_and(u8::is_ascii_whitespace) { chars.next(); },
                '\r' => {
                    if chars.as_str().starts_with('\n') { chars.next(); }
                    bytes.push(b'\n');
                }
                ch => bytes.push(match ch {
                    'n'|'\n' => b'\n', 'r' => b'\r', 't' => b'\t',
                    'a' => 7, 'b' => 8, 'v' => 11, 'f' => 12,
                    '\\' | '"' | '\'' => ch as u8,
                    _ => return None,
                }),
            }
        }
        None
    }
    fn scalar(&mut self) -> Option<String> {
        self.space();
        if let Some(n) = self.long_open() {
            let close = format!("]{}]", "=".repeat(n));
            let (s, rest) = self.0[n+2..].split_once(&close)?;
            self.0 = rest;
            let s = s.replace("\r\n","\n").replace('\r',"\n");
            return Some(s.strip_prefix('\n').unwrap_or(&s).into());
        }
        let first = self.0.chars().next()?;
        if first == '"' || first == '\'' {
            if self.1 { return self.quoted(first); }
            let mut chars = self.0[first.len_utf8()..].chars();
            let mut s = String::new();
            while let Some(c) = chars.next() {
                if c == first { self.0 = chars.as_str(); return Some(s) }
                s.push(if c == '\\' { match chars.next()? { 'n' => '\n', 't' => '\t', 'r' => '\r', x => x } } else { c });
            }
            return None;
        }
        let n = self.0.find(|c:char| c.is_whitespace() || "{}[];,=".contains(c)).unwrap_or(self.0.len());
        if n == 0 { return None }
        let (s,rest) = self.0.split_at(n); self.0 = rest; Some(s.into())
    }
    fn value(&mut self, depth: usize) -> Option<Value> {
        if !self.eat('{') {
            let quoted = self.0.starts_with(['"', '\'']) || self.long_open().is_some();
            let s = self.scalar()?;
            return Some(if self.1 && !quoted { Value::Atom(s) } else { Value::Scalar(s) });
        }
        if depth >= 128 { return None }
        let mut fields = Vec::new();
        while !self.eat('}') {
            let (key, value) = if self.long_open().is_none() && self.eat('[') {
                let key = self.scalar()?;
                if !self.eat(']') || !self.eat('=') { return None }
                (Some(key), self.value(depth+1)?)
            } else {
                let first = self.value(depth+1)?;
                if self.eat('=') {
                    (Some(first.key()?.to_owned()), self.value(depth+1)?)
                } else { (None,first) }
            };
            fields.push((key,value));
            if !self.eat(',') && !self.eat(';') {
                if !self.eat('}') { return None }
                break;
            }
        }
        Some(Value::Table(fields))
    }
}

pub(super) fn ast(source: &str, fields: bool) -> Option<Value> {
    let mut p = Parser(source.trim_start_matches('\u{feff}'), fields);
    loop {
        let key = p.scalar()?;
        if !p.eat('=') { return None }
        let value = p.value(0)?;
        if key == "ast" { return Some(value) }
        p.eat(';');
    }
}
