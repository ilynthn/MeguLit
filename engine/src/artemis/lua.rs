// SPDX-License-Identifier: GPL-3.0-or-later
//! The literal table grammar of an Artemis AST. No Lua code is executed.

#[derive(Debug)]
pub(super) enum Value {
    Scalar(String),
    Table(Vec<(Option<String>, Value)>),
}

impl Value {
    pub fn string(&self) -> Option<&str> {
        match self { Self::Scalar(s) => Some(s), _ => None }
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
struct Parser<'a>(&'a str);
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
    fn scalar(&mut self) -> Option<String> {
        self.space();
        let first = self.0.chars().next()?;
        if first == '"' || first == '\'' {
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
        if !self.eat('{') { return self.scalar().map(Value::Scalar) }
        if depth >= 128 { return None }
        let mut fields = Vec::new();
        while !self.eat('}') {
            let (key, value) = if self.eat('[') {
                let key = self.scalar()?;
                if !self.eat(']') || !self.eat('=') { return None }
                (Some(key), self.value(depth+1)?)
            } else {
                let first = self.value(depth+1)?;
                if self.eat('=') {
                    (Some(first.string()?.to_owned()), self.value(depth+1)?)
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

pub(super) fn ast(source: &str) -> Option<Value> {
    let mut p = Parser(source.trim_start_matches('\u{feff}'));
    loop {
        let key = p.scalar()?;
        if !p.eat('=') { return None }
        let value = p.value(0)?;
        if key == "ast" { return Some(value) }
        p.eat(';');
    }
}
