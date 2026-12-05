// SPDX-License-Identifier: GPL-3.0-or-later
//! Decides, without running it, whether TJS run by a KAG tag can change a message window.
//!
//! Code reaches a message layer only through the KAG window (`kag`, or the `window` member of
//! layers and plugins), through layer links (`parent`, `children`, `primaryLayer`), through the
//! global object, through classes of the window itself (KAGWindow, MessageLayer, Conductor and
//! their subclasses), through dynamic code (`Scripts`, `Plugins`, the `!` operator, embedded
//! strings), or through a name that some code filled from one of those. The analysis follows such
//! values through assignments, calls and returns, scoped per function, and marks a function
//! opaque when its body may use one beyond reading screen sizes and character layers. A tag's
//! code is harmless when it uses no such value and calls no opaque function.
//!
//! Functions and members are matched by name over the whole game, so an opaque method makes
//! every method of that name opaque; that can only lose layout. Code the engine runs outside a
//! tag (timers, input hooks) is assumed to leave the windows alone, and the stock KAG classes are
//! taken to implement the stock tags.

use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug, PartialEq)]
pub(super) enum Tok {
    Id(String),
    Num(String),
    Str(String),
    /// `@"…"` with embedded expressions.
    Code,
    P(&'static str),
}
use Tok::{Id, P};

const PUNCT: &[&str] = &[
    ">>>=", "===", "!==", "<<=", ">>=", ">>>", "<->", "&&=", "||=", "...", "==", "!=", "<=", ">=", "=>", "&&", "||", "++", "--", "+=", "-=", "*=", "/=",
    "%=", "&=", "|=", "^=", "\\=", "<<", ">>", "(", ")", "[", "]", "{", "}", ".", ",", ";", ":", "?", "=", "+", "-", "*", "/", "%", "&", "|", "^", "!",
    "~", "<", ">", "\\", "#", "$",
];
const ASSIGN: &[&str] = &["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "\\=", "<<=", ">>=", ">>>=", "&&=", "||=", "<->"];
const KEYWORDS: &[&str] = &[
    "if", "else", "for", "while", "do", "switch", "case", "default", "break", "continue", "return", "var", "function", "class", "extends", "property",
    "getter", "setter", "new", "delete", "typeof", "instanceof", "isvalid", "invalidate", "void", "null", "true", "false", "this", "super", "global",
    "in", "try", "catch", "throw", "static", "const", "int", "real", "string", "incontextof", "with", "debugger",
];
/// After these a `/` starts a regular expression.
const NOT_OPERAND: &[&str] = &[
    "return", "typeof", "instanceof", "in", "case", "delete", "new", "throw", "else", "do", "isvalid", "invalidate", "incontextof", "int", "real",
    "string",
];
/// Names that always reach the windows or run code the reader cannot see.
const DOORS: &[&str] = &["Scripts", "Plugins", "KAGWindow", "MessageLayer", "Conductor", "Window"];
/// Roots of the classes whose instances are windows, message layers or the scenario conductor.
const WINDOW_ROOTS: &[&str] = &["Window", "KAGWindow", "MessageLayer", "Conductor"];
/// Plain values of the KAG window that code may read.
const WINDOW_VALUES: &[&str] = &[
    "scWidth", "scHeight", "skipMode", "autoMode", "numCharacterLayers", "numMessageLayers", "cursorDefault", "cursorPointed", "cursorWaitingClick",
    "cursorDraggable", "chDefaultAntialiased", "chDefaultFace", "currentPageName", "currentLabel", "chSpeed", "actualChSpeed", "autoModePageWait",
    "autoModeLineWait",
];
/// The game's variable dictionaries (f, sf, tf), which code may read and write.
const WINDOW_DATA: &[&str] = &["flags", "sflags", "tflags"];
/// Native functions that only read the window references they are given.
const NATIVE_PASS: &[&str] = &["Layer", "add", "push", "insert", "remove", "find", "dm", "inform"];
/// Members of the KAG window that hold windows, layers or conductors.
const WINDOW_MEMBERS: &[&str] = &[
    "fore", "back", "current", "messages", "conductor", "mainConductor", "extraConductor", "primaryLayer", "historyLayer", "tempLayer", "base",
    "children", "parent", "layers", "focusedLayer",
];
/// Members that hold plain values on layers and the objects games build alike.
const PLAIN_MEMBERS: &[&str] = &[
    "left", "top", "width", "height", "visible", "opacity", "imageWidth", "imageHeight", "imageLeft", "imageTop", "absolute", "type", "name", "count",
    "length", "cursorX", "cursorY", "hitThreshold", "hitType", "enabled", "focused", "order", "face", "color",
];
/// KAG's dictionaries: macro parameters and the game's variables. Their members are entries,
/// tracked by key, never properties of game classes.
const DICTS: &[&str] = &["mp", "f", "sf", "tf"];
/// Native methods that keep their argument in the receiver.
const NATIVE_STORE: &[&str] = &["add", "push", "insert", "unshift", "assign", "assignStruct"];
/// Methods the window calls on plugins during [backlay], [trans] and waits, and transition overrides.
const HOOKS: &[&str] = &["onCopyLayer", "onExchangeForeBack", "onStableStateChanged", "beginTransition"];
const LOST: &str = "\u{1}lost";
/// Binary operators: their result is a plain value.
const BINARY: &[&str] = &["+", "-", "*", "/", "%", "\\", "==", "!=", "===", "!==", "<", ">", "<=", ">=", "&&", "||", "&", "|", "^", "<<", ">>", ">>>"];

pub(super) fn lex(src: &str) -> Vec<Tok> {
    let c: Vec<char> = src.chars().collect();
    let mut out: Vec<Tok> = Vec::new();
    let mut i = 0;
    let string = |i: usize| -> (String, usize) {
        let q = c[i];
        let mut j = i + 1;
        let mut s = String::new();
        while j < c.len() && c[j] != q {
            if c[j] == '\\' {
                j += 1;
            }
            if let Some(&ch) = c.get(j) {
                s.push(ch);
            }
            j += 1;
        }
        (s, j + 1)
    };
    while i < c.len() {
        let ch = c[i];
        let next = c.get(i + 1).copied();
        if ch.is_whitespace() {
            i += 1;
        } else if ch == '/' && next == Some('/') {
            while i < c.len() && c[i] != '\n' {
                i += 1;
            }
        } else if ch == '/' && next == Some('*') {
            i += 2;
            while i + 1 < c.len() && !(c[i] == '*' && c[i + 1] == '/') {
                i += 1;
            }
            i += 2;
        } else if ch.is_ascii_digit() || (ch == '.' && next.is_some_and(|d| d.is_ascii_digit())) {
            let s = i;
            let hex = ch == '0' && matches!(next, Some('x' | 'X'));
            while i < c.len() && (c[i].is_ascii_alphanumeric() || c[i] == '.' || (!hex && matches!(c[i], '+' | '-') && matches!(c[i - 1], 'e' | 'E'))) {
                i += 1;
            }
            out.push(Tok::Num(c[s..i].iter().collect()));
        } else if ch.is_alphabetic() || ch == '_' || !ch.is_ascii() {
            let s = i;
            while i < c.len() && (c[i].is_alphanumeric() || c[i] == '_' || (!c[i].is_ascii() && !c[i].is_whitespace())) {
                i += 1;
            }
            out.push(Id(c[s..i].iter().collect()));
        } else if ch == '"' || ch == '\'' {
            let (s, j) = string(i);
            out.push(Tok::Str(s));
            i = j;
        } else if ch == '@' && matches!(next, Some('"' | '\'')) {
            let (s, j) = string(i + 1);
            out.push(if s.contains('&') || s.contains("${") { Tok::Code } else { Tok::Str(s) });
            i = j;
        } else if ch == '<' && next == Some('%') {
            while i + 1 < c.len() && !(c[i] == '%' && c[i + 1] == '>') {
                i += 1;
            }
            i += 2;
            out.push(Tok::Num("0".into()));
        } else if ch == '/' && !operand(out.last()) {
            i += 1;
            let mut class = false;
            while i < c.len() && c[i] != '\n' && (class || c[i] != '/') {
                match c[i] {
                    '\\' => i += 1,
                    '[' => class = true,
                    ']' => class = false,
                    _ => {}
                }
                i += 1;
            }
            i += 1;
            while i < c.len() && c[i].is_ascii_alphabetic() {
                i += 1;
            }
            out.push(Tok::Str(String::new()));
        } else {
            let rest: String = c[i..(i + 4).min(c.len())].iter().collect();
            match PUNCT.iter().find(|p| rest.starts_with(**p)) {
                Some(p) => {
                    out.push(P(p));
                    i += p.len();
                }
                None => i += 1,
            }
        }
    }
    out
}

fn operand(t: Option<&Tok>) -> bool {
    match t {
        Some(Id(s)) => !NOT_OPERAND.contains(&s.as_str()),
        Some(Tok::Num(_) | Tok::Str(_) | Tok::Code) => true,
        Some(P(p)) => matches!(*p, ")" | "]"),
        None => false,
    }
}

fn keyword(s: &str) -> bool {
    KEYWORDS.contains(&s)
}

/// Index of the bracket closing the one at `i` (or the end).
fn close(t: &[Tok], i: usize) -> usize {
    let (o, c) = match t.get(i) {
        Some(P("(")) => ("(", ")"),
        Some(P("[")) => ("[", "]"),
        Some(P("{")) => ("{", "}"),
        _ => return i,
    };
    let mut depth = 0;
    for (j, tok) in t.iter().enumerate().skip(i) {
        if *tok == P(o) {
            depth += 1;
        } else if *tok == P(c) {
            depth -= 1;
            if depth == 0 {
                return j;
            }
        }
    }
    t.len()
}

/// End of the expression starting at `s`: the first `;` `,` or unmatched closer.
fn expr_end(t: &[Tok], s: usize, b: usize) -> usize {
    let mut depth = 0i32;
    for j in s..b {
        match t[j] {
            P("(" | "[" | "{") => depth += 1,
            P(")" | "]" | "}") => {
                if depth == 0 {
                    return j;
                }
                depth -= 1;
            }
            P(";" | ",") if depth == 0 => return j,
            _ => {}
        }
    }
    b
}

/// After `new` at `j`: the class name and the index past the constructor call.
fn skip_new(t: &[Tok], j: usize, b: usize) -> (Option<&str>, usize) {
    let mut k = j + 1;
    let mut class = None;
    while k < b {
        match &t[k] {
            Id(c) => {
                class = Some(c.as_str());
                k += 1;
            }
            P(".") => k += 1,
            _ => break,
        }
    }
    if k < b && t[k] == P("(") {
        k = close(t, k) + 1;
    }
    (class, k.max(j + 1))
}

/// The name an assignment at `k` stores into: Some(Some(index)) for a variable, member or
/// element of one; Some(None) when it cannot be named; None for a temporary array.
fn target_of(t: &[Tok], a: usize, k: usize) -> Option<Option<usize>> {
    let mut m = k;
    while m > a {
        match &t[m - 1] {
            Id(_) => return Some(Some(m - 1)),
            P("]") => {
                let mut depth = 0;
                let mut i = m - 1;
                loop {
                    match t[i] {
                        P("]") => depth += 1,
                        P("[") => {
                            depth -= 1;
                            if depth == 0 {
                                break;
                            }
                        }
                        _ => {}
                    }
                    if i == a {
                        return Some(None);
                    }
                    i -= 1;
                }
                match t.get(i.wrapping_sub(1)).filter(|_| i > a) {
                    Some(Id(_) | P("]")) => m = i,
                    Some(P(")")) => return Some(None),
                    _ => return None,
                }
            }
            _ => return Some(None),
        }
    }
    Some(None)
}

/// Opening bracket of the argument list that contains `j`, if `j` is directly inside one.
fn enclosing_paren(t: &[Tok], a: usize, j: usize) -> Option<(usize, usize)> {
    let mut depth = 0;
    let mut commas = 0;
    for k in (a..j).rev() {
        match t[k] {
            P(")" | "]" | "}") => depth += 1,
            P("(") if depth == 0 => return Some((k, commas)),
            P("[" | "{") if depth == 0 => return None,
            P("(" | "[" | "{") => depth -= 1,
            P(",") if depth == 0 => commas += 1,
            _ => {}
        }
    }
    None
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum Kind {
    /// The KAG window: screen sizes and character layers may be read from it.
    Alias,
    /// Some window, message layer or other reference into them.
    Carrier,
}

#[derive(Clone, Copy, PartialEq)]
enum This {
    /// Global code: `this` is the global object.
    Door,
    /// A method of the KAG window's class: `this` is the window.
    Main,
    /// A method of another window class (message layer, conductor): `this` reaches a window.
    Window,
    /// A method of another class.
    Plain,
}

#[derive(Clone, Copy, PartialEq)]
enum Params {
    Clean,
    One(usize),
    All,
}

struct Func {
    name: String,
    params: Vec<String>,
    locals: HashSet<String>,
    /// Locals that only ever hold a new array or dictionary.
    containers: HashSet<String>,
    src: usize,
    body: (usize, usize),
    this: This,
    /// Defined by a window class: callable only on a window.
    window: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub(super) enum Val {
    Void,
    Str(String),
    /// A number, in TJS's text form.
    Num(String),
    Unknown,
}

impl Val {
    pub fn text(&self) -> Option<String> {
        match self {
            Val::Str(s) | Val::Num(s) => Some(s.clone()),
            _ => None,
        }
    }
    pub fn truth(&self) -> Option<bool> {
        match self {
            Val::Void => Some(false),
            Val::Num(n) => n.parse::<f64>().ok().map(|v| v != 0.0),
            Val::Str(s) if s.is_empty() => Some(false),
            _ => None,
        }
    }
}

fn bool_val(b: Option<bool>) -> Val {
    b.map_or(Val::Unknown, |b| Val::Num(if b { "1" } else { "0" }.into()))
}

fn number(s: &str) -> Val {
    let v = if let Some(h) = s.strip_prefix("0x").or_else(|| s.strip_prefix("0X")) { i64::from_str_radix(h, 16).ok().map(|v| v as f64) } else { s.parse::<f64>().ok() };
    v.map_or(Val::Unknown, |v| Val::Num(if v.fract() == 0.0 && v.abs() < 1e15 { format!("{}", v as i64) } else { v.to_string() }))
}

/// How a piece of code changes the macro parameters `mp`.
#[derive(Debug, PartialEq)]
pub(super) enum MpWrite {
    /// Every key may change.
    All,
    /// These keys change, to a known value when the code is one literal assignment.
    Keys(Vec<(String, Val)>),
}

#[derive(Default)]
pub(super) struct Tjs {
    srcs: Vec<Vec<Tok>>,
    funcs: Vec<Func>,
    top: Vec<(usize, usize, usize)>,
    classes: HashMap<String, Vec<String>>,
    window_classes: HashSet<String>,
    defined: HashSet<String>,
    /// Methods of window classes, called only on a window.
    window_methods: HashSet<String>,
    /// Functions defined outside classes.
    global_funcs: HashSet<String>,
    /// Parameters given one of KAG's dictionaries: (function, index) → its scope in `marks`.
    dict_params: HashMap<(String, usize), usize>,
    /// (scope, name): scope 0 holds globals and members, scope i + 1 the locals of function i.
    marks: HashMap<(usize, String), Kind>,
    recv: HashMap<(String, usize), Kind>,
    danger: HashSet<(String, usize)>,
    tainted: HashSet<String>,
    returns: HashSet<String>,
    uses_mp: HashSet<String>,
    handlers: HashMap<String, Vec<usize>>,
    opaque_handlers: HashSet<String>,
    pub dynamic_handlers: bool,
    pub hooks_opaque: bool,
    /// The fixed point was not reached: nothing is harmless.
    broken: bool,
    memo: RefCell<HashMap<String, Option<String>>>,
    /// Where each mark first came from (diagnostics).
    origin: HashMap<String, String>,
}

impl Tjs {
    /// The game's TJS: script files and `[iscript]` blocks.
    pub fn build<'a>(sources: impl IntoIterator<Item = &'a str>) -> Self {
        let mut tjs = Tjs::default();
        for (k, v) in [("kag", Kind::Alias), ("window", Kind::Alias), ("parent", Kind::Carrier), ("children", Kind::Carrier), ("primaryLayer", Kind::Carrier)] {
            tjs.marks.insert((0, k.to_string()), v);
        }
        for src in sources {
            let t = lex(src);
            let i = tjs.srcs.len();
            let n = t.len();
            tjs.srcs.push(t);
            tjs.declare(i, 0, n, None);
        }
        tjs.classify();
        tjs.settle();
        tjs
    }

    fn declare(&mut self, src: usize, a: usize, b: usize, class: Option<&str>) {
        let mut j = a;
        let mut stray: Option<usize> = None;
        let this = class.map_or(This::Door, |_| This::Plain);
        let flush = |tjs: &mut Tjs, stray: &mut Option<usize>, end: usize| {
            if let Some(s) = stray.take() {
                match class {
                    None => tjs.top.push((src, s, end)),
                    Some(c) => tjs.add_func(c, Vec::new(), src, (s, end), this),
                }
            }
        };
        while j < b {
            let t = &self.srcs[src];
            let name = match t.get(j + 1) {
                Some(Id(n)) => Some(n.clone()),
                _ => None,
            };
            match (&t[j], name) {
                (Id(k), Some(name)) if k == "class" => {
                    flush(self, &mut stray, j);
                    let mut bases = Vec::new();
                    let mut k = j + 2;
                    while k < b && self.srcs[src][k] != P("{") {
                        if let Id(base) = &self.srcs[src][k] {
                            if base != "extends" {
                                bases.push(base.clone());
                            }
                        }
                        k += 1;
                    }
                    let e = close(&self.srcs[src], k).min(b);
                    self.classes.insert(name.clone(), bases);
                    self.declare(src, k + 1, e, Some(&name));
                    j = e + 1;
                }
                (Id(k), Some(name)) if k == "function" && self.srcs[src].get(j + 2) == Some(&P("(")) => {
                    flush(self, &mut stray, j);
                    let pe = close(&self.srcs[src], j + 2).min(b);
                    let params = self.params(src, j + 3, pe);
                    let open = (pe..b).find(|&k| self.srcs[src][k] == P("{")).unwrap_or(b);
                    let e = close(&self.srcs[src], open).min(b);
                    let this = if class.is_some() { This::Plain } else { This::Door };
                    self.add_func(&name, params, src, (open + 1, e), this);
                    j = e + 1;
                }
                (Id(k), Some(name)) if k == "property" => {
                    flush(self, &mut stray, j);
                    let open = (j..b).find(|&k| self.srcs[src][k] == P("{")).unwrap_or(b);
                    let e = close(&self.srcs[src], open).min(b);
                    let mut k = open + 1;
                    while k < e {
                        if matches!(&self.srcs[src][k], Id(g) if g == "getter" || g == "setter") {
                            let mut params = Vec::new();
                            let mut m = k + 1;
                            if self.srcs[src].get(m) == Some(&P("(")) {
                                let pe = close(&self.srcs[src], m);
                                params = self.params(src, m + 1, pe);
                                m = pe + 1;
                            }
                            if self.srcs[src].get(m) == Some(&P("{")) {
                                let be = close(&self.srcs[src], m).min(e);
                                self.add_func(&name, params, src, (m + 1, be), this);
                                k = be;
                            }
                        }
                        k += 1;
                    }
                    j = e + 1;
                }
                _ => {
                    stray.get_or_insert(j);
                    j += 1;
                }
            }
        }
        flush(self, &mut stray, b);
    }

    fn params(&self, src: usize, a: usize, b: usize) -> Vec<String> {
        let t = &self.srcs[src];
        let mut out = Vec::new();
        let mut k = a;
        while k < b {
            if let Id(p) = &t[k] {
                out.push(p.clone());
            }
            k = expr_end(t, k, b) + 1;
        }
        out
    }

    fn add_func(&mut self, name: &str, params: Vec<String>, src: usize, body: (usize, usize), this: This) {
        let t = &self.srcs[src];
        let mut locals: HashSet<String> = params.iter().cloned().collect();
        for k in body.0..body.1.saturating_sub(1) {
            if t[k] == Id("var".into()) {
                if let Id(v) = &t[k + 1] {
                    locals.insert(v.clone());
                }
            }
        }
        let mut containers: HashSet<String> = HashSet::new();
        let mut other: HashSet<String> = HashSet::new();
        for k in body.0..body.1 {
            let (Id(v), Some(P("="))) = (&t[k], t.get(k + 1)) else { continue };
            if !locals.contains(v) || params.contains(v) || (k > 0 && t[k - 1] == P(".")) {
                continue;
            }
            let fresh = match (t.get(k + 2), t.get(k + 3), t.get(k + 4)) {
                (Some(P("[")), Some(P("]")), _) => true,
                (Some(P("%")), Some(P("[")), _) => true,
                (Some(Id(n)), Some(Id(c)), _) if n == "new" && (c == "Array" || c == "Dictionary") => true,
                _ => false,
            };
            if fresh { containers.insert(v.clone()) } else { other.insert(v.clone()) };
        }
        containers.retain(|v| !other.contains(v));
        self.funcs.push(Func { name: name.to_string(), params, locals, containers, src, body, this, window: false });
    }

    /// Window classes; tag handlers and overrides installed by global code.
    fn classify(&mut self) {
        let mut window: HashSet<String> = WINDOW_ROOTS.iter().map(|s| s.to_string()).collect();
        loop {
            let before = window.len();
            for (name, bases) in &self.classes {
                if bases.iter().any(|b| window.contains(b)) {
                    window.insert(name.clone());
                }
            }
            if window.len() == before {
                break;
            }
        }
        // Methods are recorded under their own name; find their class by position.
        let mut spans: Vec<(usize, usize, usize, String)> = Vec::new();
        for (src, t) in self.srcs.iter().enumerate() {
            let mut j = 0;
            while j < t.len() {
                if let (Id(k), Some(Id(name))) = (&t[j], t.get(j + 1)) {
                    if k == "class" {
                        let open = (j..t.len()).find(|&k| t[k] == P("{")).unwrap_or(t.len());
                        spans.push((src, open, close(t, open), name.clone()));
                    }
                }
                j += 1;
            }
        }
        let mut main: HashSet<String> = ["Window".to_string()].into();
        loop {
            let before = main.len();
            for (name, bases) in &self.classes {
                if bases.iter().any(|b| main.contains(b)) {
                    main.insert(name.clone());
                }
            }
            if main.len() == before {
                break;
            }
        }
        for f in &mut self.funcs {
            if let Some((.., class)) = spans.iter().filter(|s| s.0 == f.src && s.1 < f.body.0 && f.body.1 <= s.2).max_by_key(|s| s.1) {
                if window.contains(class) {
                    f.window = true;
                    f.this = if main.contains(class) { This::Main } else { This::Window };
                }
            }
        }
        let mut extra = Vec::new();
        for &(src, a, b) in &self.top {
            let t = &self.srcs[src];
            for j in a..b {
                if !matches!(&t[j], Id(s) if s == "tagHandlers") {
                    continue;
                }
                let (name, at) = match (t.get(j + 1), t.get(j + 2), t.get(j + 3)) {
                    (Some(P(".")), Some(Id(n)), _) => (Some(n.clone()), j + 3),
                    (Some(P("[")), Some(Tok::Str(n)), Some(P("]"))) => (Some(n.clone()), j + 4),
                    (Some(P("[")), ..) => (None, j + 2),
                    _ => continue,
                };
                if t.get(at) != Some(&P("=")) {
                    continue;
                }
                let Some(name) = name else {
                    self.dynamic_handlers = true;
                    continue;
                };
                match (t.get(at + 1), t.get(at + 2)) {
                    (Some(Id(f)), Some(P("("))) if f == "function" => extra.push((format!("\u{1}{name}"), src, at + 2)),
                    _ => {
                        self.opaque_handlers.insert(name);
                    }
                }
            }
            // `X.method = function (…) {…}` replaces a method of every instance.
            for j in a + 1..b {
                if let (Id(m), Some(P("=")), Some(Id(f)), Some(P("("))) = (&t[j], t.get(j + 1), t.get(j + 2), t.get(j + 3)) {
                    if t[j - 1] == P(".") && f == "function" && HOOKS.contains(&m.as_str()) {
                        extra.push((m.clone(), src, j + 3));
                    }
                }
            }
        }
        for (name, src, open) in extra {
            let t = &self.srcs[src];
            let pe = close(t, open);
            let params = self.params(src, open + 1, pe);
            let body = (pe..t.len()).find(|&k| t[k] == P("{")).unwrap_or(t.len());
            let e = close(&self.srcs[src], body);
            self.add_func(&name, params, src, (body + 1, e), This::Door);
            if let Some(tag) = name.strip_prefix('\u{1}') {
                self.handlers.entry(tag.to_string()).or_default().push(self.funcs.len() - 1);
            }
        }
        self.defined = self.funcs.iter().filter(|f| !f.window).map(|f| f.name.clone()).collect();
        self.window_methods = self.funcs.iter().filter(|f| f.window).map(|f| f.name.clone()).collect();
        self.global_funcs = self.funcs.iter().filter(|f| f.this == This::Door).map(|f| f.name.clone()).collect();
        self.window_classes = window;
    }

    fn settle(&mut self) {
        for round in 0.. {
            if round == 64 {
                self.broken = true;
                return;
            }
            let snapshot = (self.dict_params.len(), self.marks.len(), self.marks.values().filter(|k| **k == Kind::Carrier).count(), self.recv.len(), self.danger.len(), self.tainted.len(), self.returns.len(), self.uses_mp.len());
            let mut marks = Vec::new();
            let mut recv = Vec::new();
            let mut dicts = Vec::new();
            let units: Vec<(usize, usize, usize, usize, This)> = self
                .funcs
                .iter()
                .enumerate()
                .map(|(i, f)| (f.src, f.body.0, f.body.1, i + 1, f.this))
                .chain(self.top.iter().map(|&(s, a, b)| (s, a, b, 0, This::Door)))
                .collect();
            for &(src, a, b, scope, this) in &units {
                self.flows(&self.srcs[src], a, b, scope, this, &mut marks, &mut recv, &mut dicts);
            }
            for (key, kind, why) in marks {
                // the KAG window stays itself, whatever else is stored under its names
                if key.0 == 0 && (key.1 == "kag" || key.1 == "window") {
                    continue;
                }
                if !self.marks.contains_key(&key) && std::env::var_os("MEGULIT_KAG_SEEDS").is_some() {
                    eprintln!("seed r{round} {}:{} {kind:?} <- {why}", key.0, key.1);
                }
                let e = self.marks.entry(key.clone()).or_insert(kind);
                if *e < kind || !self.origin.contains_key(&format!("{}:{}", key.0, key.1)) {
                    self.origin.insert(format!("{}:{}", key.0, key.1), format!("{kind:?} {why}"));
                }
                *e = (*e).max(kind);
            }
            self.dict_params.extend(dicts);
            for (key, kind, why) in recv {
                if !self.recv.contains_key(&key) && std::env::var_os("MEGULIT_KAG_SEEDS").is_some() {
                    eprintln!("seed r{round} param {}#{} {kind:?} <- {why}", key.0, key.1);
                }
                let e = self.recv.entry(key.clone()).or_insert(kind);
                self.origin.entry(format!("param {}#{}", key.0, key.1)).or_insert(format!("{kind:?} {why}"));
                *e = (*e).max(kind);
            }
            for (i, f) in self.funcs.iter().enumerate() {
                if f.window {
                    continue;
                }
                let t = &self.srcs[f.src];
                let (a, b) = f.body;
                let mut tainted = Vec::new();
                if self.effect(t, a, b, i + 1, f.this, Params::Clean).is_some() {
                    tainted.push(f.name.clone());
                }
                let mut danger = Vec::new();
                for p in 0..f.params.len() {
                    if self.recv.contains_key(&(f.name.clone(), p)) && self.effect(t, a, b, i + 1, f.this, Params::One(p)).is_some() {
                        danger.push((f.name.clone(), p));
                    }
                }
                let returns = (a..b).any(|k| t[k] == Id("return".into()) && self.value(t, k + 1, expr_end(t, k + 1, b), i + 1, f.this, Params::Clean).is_some());
                let mp = (a..b).any(|k| matches!(&t[k], Id(s) if (s == "mp" && (k == 0 || t[k - 1] != P("."))) || self.uses_mp.contains(s)));
                self.tainted.extend(tainted);
                self.danger.extend(danger);
                if returns {
                    self.returns.insert(f.name.clone());
                }
                if mp {
                    self.uses_mp.insert(f.name.clone());
                }
            }
            let now = (self.dict_params.len(), self.marks.len(), self.marks.values().filter(|k| **k == Kind::Carrier).count(), self.recv.len(), self.danger.len(), self.tainted.len(), self.returns.len(), self.uses_mp.len());
            if now == snapshot {
                break;
            }
        }
        if self.marks.contains_key(&(0, LOST.to_string())) {
            self.broken = true;
        }
        let hooks: Vec<bool> = self.funcs.iter().filter(|f| !f.window && HOOKS.contains(&f.name.as_str())).map(|f| self.tainted.contains(&f.name)).collect();
        self.hooks_opaque = hooks.into_iter().any(|t| t);
    }

    fn func(&self, scope: usize) -> Option<&Func> {
        scope.checked_sub(1).and_then(|i| self.funcs.get(i))
    }

    /// The mark of the name at `j`, and whether it is a local of the scope.
    fn lookup(&self, t: &[Tok], j: usize, scope: usize, params: Params) -> (Option<Kind>, bool) {
        let Id(name) = &t[j] else { return (None, false) };
        if let Some(d) = self.dict_entry(t, j, scope) {
            return (self.marks.get(&(d, name.clone())).or_else(|| self.marks.get(&(d, "*".into()))).copied(), true);
        }
        let member = j > 0 && t[j - 1] == P(".");
        if !member {
            if let Some(f) = self.func(scope) {
                if let Some(p) = f.params.iter().position(|p| p == name) {
                    let on = match params {
                        Params::Clean => false,
                        Params::One(i) => i == p,
                        Params::All => true,
                    };
                    let recv = if on { self.recv.get(&(f.name.clone(), p)).copied() } else { None };
                    return (recv.max(self.marks.get(&(scope, name.clone())).copied()), true);
                }
                if f.locals.contains(name) {
                    return (self.marks.get(&(scope, name.clone())).copied(), true);
                }
            }
        }
        (self.marks.get(&(0, name.clone())).copied(), false)
    }

    /// The dictionary whose entry the member at `j` is: its scope in `marks`.
    fn dict_entry(&self, t: &[Tok], j: usize, scope: usize) -> Option<usize> {
        if j < 2 || t[j - 1] != P(".") {
            return None;
        }
        let Id(d) = &t[j - 2] else { return None };
        let i = DICTS.iter().position(|x| x == d)?;
        let global = !(j >= 3 && t[j - 3] == P(".")) && !self.func(scope).is_some_and(|f| f.locals.contains(d));
        global.then(|| usize::MAX - i)
    }

    /// Whether the receiver of the method at `j` is a local array or dictionary.
    fn container_call(&self, t: &[Tok], j: usize, scope: usize) -> bool {
        j >= 2 && t[j - 1] == P(".") && matches!(&t[j - 2], Id(x) if self.func(scope).is_some_and(|f| f.containers.contains(x)) && !(j >= 3 && t[j - 3] == P(".")))
    }

    fn door(&self, s: &str) -> bool {
        DOORS.contains(&s) || self.window_classes.contains(s)
    }

    /// For the KAG window at `j`: the index after a read of screen sizes or character layers.
    fn window_read(&self, t: &[Tok], j: usize, b: usize) -> Option<usize> {
        let at = |k: usize| if k < b { t.get(k) } else { None };
        let writes = |k: usize| matches!(at(k), Some(P(p)) if ASSIGN.contains(p) || matches!(*p, "++" | "--" | "(" | "." | "["));
        if j > 0 && (matches!(t[j - 1], P("++" | "--" | "&" | "*")) || t[j - 1] == Id("delete".into())) {
            return None;
        }
        let layers = !matches!(self.marks.get(&(0, "layers".into())), Some(Kind::Carrier));
        match (at(j + 1), at(j + 2)) {
            (Some(P(".")), Some(Id(m))) if WINDOW_VALUES.contains(&m.as_str()) && !writes(j + 3) => Some(j + 3),
            (Some(P(".")), Some(Id(m))) if WINDOW_DATA.contains(&m.as_str()) => Some(j + 3),
            (Some(P(".")), Some(Id(m))) if m == "conductor" && at(j + 3) == Some(&P(".")) && at(j + 4) == Some(&Id("macroParams".into())) => Some(j + 5),
            (Some(P(".")), Some(Id(m))) if (m == "fore" || m == "back") && layers && at(j + 3) == Some(&P(".")) && at(j + 4) == Some(&Id("layers".into())) => {
                match (at(j + 5), at(j + 6)) {
                    (Some(P("[")), _) => Some(j + 5),
                    (Some(P(".")), Some(Id(c))) if c == "count" && !writes(j + 7) => Some(j + 7),
                    _ => None,
                }
            }
            (Some(P(".")), Some(Id(m))) if m == "conductor" && at(j + 3) == Some(&P(".")) && at(j + 4) == Some(&Id("macros".into())) && at(j + 5) == Some(&P("[")) => {
                let e = close(t, j + 5);
                (!writes(e + 1)).then_some(j + 5)
            }
            (Some(P("[")), _) if layers => {
                let e = close(t, j + 1);
                (at(e + 1) == Some(&P(".")) && at(e + 2) == Some(&Id("layers".into())) && at(e + 3) == Some(&P("["))).then_some(j + 2)
            }
            _ => None,
        }
    }

    /// For a window value at `j` that is only passed along: None when it is used otherwise; the
    /// callee and position when it is an argument of a game function.
    fn passed(&self, t: &[Tok], a: usize, b: usize, j: usize, scope: usize) -> Option<Option<(String, usize)>> {
        let prev = if j > a { t.get(j - 1) } else { None };
        let next = if j + 1 < b { t.get(j + 1) } else { None };
        let ends = |n: Option<&Tok>| matches!(n, None | Some(P(";" | "," | ")" | "}")));
        let compare = |n: Option<&Tok>| matches!(n, Some(P("===" | "!==" | "==" | "!=")));
        // compared, or overwritten by an assignment
        if compare(prev) || compare(next) || next == Some(&P("=")) {
            return Some(None);
        }
        if matches!(prev, Some(Id(k)) if k == "typeof" || k == "isvalid") && !matches!(next, Some(P("." | "[" | "("))) {
            return Some(None);
        }
        if (prev == Some(&P("=")) || matches!(prev, Some(Id(k)) if k == "return")) && ends(next) {
            return Some(None);
        }
        if matches!(prev, Some(P("(" | ","))) && matches!(next, Some(P("," | ")"))) {
            let (open, index) = enclosing_paren(t, a, j)?;
            let callee = match open.checked_sub(1).map(|k| &t[k]) {
                Some(Id(c)) => c.clone(),
                _ => return None,
            };
            if matches!(callee.as_str(), "if" | "while" | "switch") {
                let e = close(t, open);
                return (!matches!(t.get(e + 1), Some(P("." | "[" | "(")))).then_some(None);
            }
            if self.defined.contains(&callee) && !self.container_call(t, open - 1, scope) {
                return Some(Some((callee, index)));
            }
            return NATIVE_PASS.contains(&callee.as_str()).then_some(None);
        }
        None
    }

    /// Why the code at [a, b) may change a message window, if it may.
    fn effect(&self, t: &[Tok], a: usize, b: usize, scope: usize, this: This, params: Params) -> Option<String> {
        let mut j = a;
        while j < b {
            match &t[j] {
                Tok::Code => return Some("embedded expression".into()),
                P("!") if j > a && operand(Some(&t[j - 1])) => return Some("eval operator".into()),
                Id(s) => {
                    let s = s.as_str();
                    if s == "new" {
                        if let Some(Id(c)) = t.get(j + 1) {
                            if self.door(c) || self.tainted.contains(c) {
                                return Some(format!("new {c}"));
                            }
                            j += 2;
                            continue;
                        }
                    }
                    let mut kind = None;
                    let mut local = false;
                    if s == "this" {
                        match this {
                            This::Door => return Some("this".into()),
                            This::Main => kind = Some(Kind::Alias),
                            This::Window => kind = Some(Kind::Carrier),
                            This::Plain => {}
                        }
                    } else if s == "global" {
                        if t.get(j + 1) != Some(&P(".")) {
                            return Some("global".into());
                        }
                    } else if s == "incontextof" {
                        if let Some(Id(_)) = t.get(j + 1) {
                            if self.lookup(t, j + 1, scope, params).0.is_some() || matches!(&t[j + 1], Id(n) if self.door(n)) {
                                return Some("incontextof a window".into());
                            }
                        }
                    } else if keyword(s) {
                    } else if self.door(s) {
                        return Some(s.to_string());
                    } else if self.dict_entry(t, j, scope).is_some() && t.get(j + 1) == Some(&P("(")) {
                        return Some(format!("calls a function kept in a dictionary ({s})"));
                    } else if j > 0 && t[j - 1] == P(".") && PLAIN_MEMBERS.contains(&s) && !matches!(t.get(j + 1), Some(P(p)) if ASSIGN.contains(p) || matches!(*p, "(" | "++" | "--")) {
                        // reading a plain property
                        local = true;
                    } else if self.container_call(t, j, scope) {
                        // a method of a local array or dictionary
                        local = true;
                    } else {
                        (kind, local) = self.lookup(t, j, scope, params);
                    }
                    if kind == Some(Kind::Alias) {
                        if let Some(n) = self.window_read(t, j, b) {
                            j = n;
                            continue;
                        }
                    }
                    if kind.is_some() {
                        match self.passed(t, a, b, j, scope) {
                            Some(None) => {}
                            Some(Some(call)) => {
                                if self.danger.contains(&call) || self.tainted.contains(&call.0) {
                                    return Some(format!("{s} passed to {}", call.0));
                                }
                            }
                            None => return Some(format!("{s} used")),
                        }
                    } else if !local && (self.tainted.contains(s) || self.returns.contains(s)) {
                        return Some(format!("calls {s}"));
                    }
                }
                _ => {}
            }
            j += 1;
        }
        None
    }

    /// Whether the expression at [a, b) may evaluate to a window reference. Arithmetic,
    /// comparisons and casts give plain values; member, element and call chains on a window
    /// reference, and calls that may return one, give window references.
    fn value(&self, t: &[Tok], a: usize, b: usize, scope: usize, this: This, params: Params) -> Option<Kind> {
        if a >= b {
            return None;
        }
        // `x = y if c;` stores y
        let mut depth = 0;
        let b = (a..b)
            .find(|&k| {
                match &t[k] {
                    P("(" | "[" | "{") => depth += 1,
                    P(")" | "]" | "}") => depth -= 1,
                    _ => {}
                }
                depth == 0 && k > a && t[k] == Id("if".into())
            })
            .unwrap_or(b);
        // the top level: an assignment passes its right side on, `?:` either branch, other
        // binary operators a plain value
        let mut depth = 0;
        let mut question = None;
        let mut binary = false;
        for k in a..b {
            match &t[k] {
                P("(" | "[" | "{") => depth += 1,
                P(")" | "]" | "}") => depth -= 1,
                P(op) if depth == 0 && ASSIGN.contains(op) => return self.value(t, k + 1, b, scope, this, params),
                P("?") if depth == 0 && question.is_none() => question = Some(k),
                P(op) if depth == 0 && k > a && operand(Some(&t[k - 1])) && BINARY.contains(op) => binary = true,
                Id(op) if depth == 0 && k > a && (op == "instanceof" || op == "in") => binary = true,
                _ => {}
            }
        }
        if let Some(q) = question {
            let mut depth = 0;
            for k in q + 1..b {
                match &t[k] {
                    P("(" | "[" | "{") => depth += 1,
                    P(")" | "]" | "}") => depth -= 1,
                    P(":") if depth == 0 => return self.value(t, q + 1, k, scope, this, params).max(self.value(t, k + 1, b, scope, this, params)),
                    _ => {}
                }
            }
            return self.coarse(t, a, b, scope, this, params);
        }
        if binary {
            return None;
        }
        let mut j = a;
        // a prefix operator or cast gives a plain value
        match &t[j] {
            P("+" | "-" | "!" | "~" | "#" | "$") => return None,
            Id(k) if matches!(k.as_str(), "typeof" | "int" | "real" | "string" | "isvalid" | "delete" | "void" | "null" | "true" | "false") => return None,
            _ => {}
        }
        let mut kind: Option<Kind> = None;
        match &t[j] {
            Id(k) if k == "new" => {
                let (class, next) = skip_new(t, j, b);
                kind = class.filter(|c| self.door(c)).map(|_| Kind::Carrier);
                j = next;
            }
            Id(k) if k == "function" => {
                let open = (j..b).find(|&m| t[m] == P("{")).unwrap_or(b);
                j = close(t, open) + 1;
            }
            Id(k) if k == "this" => {
                kind = match this {
                    This::Main => Some(Kind::Alias),
                    This::Window | This::Door => Some(Kind::Carrier),
                    This::Plain => None,
                };
                j += 1;
            }
            Id(k) if k == "global" => {
                if t.get(j + 1) != Some(&P(".")) {
                    return Some(Kind::Carrier);
                }
                j += 2;
                if let Some(Id(x)) = t.get(j) {
                    kind = if self.door(x) { Some(Kind::Carrier) } else { self.marks.get(&(0, x.clone())).copied() };
                }
                j += 1;
            }
            Id(x) if !keyword(x) => {
                kind = if self.door(x) { Some(Kind::Carrier) } else { self.lookup(t, j, scope, params).0 };
                j += 1;
                // an entry of mp, f, sf or tf
                if t.get(j) == Some(&P(".")) && matches!(t.get(j + 1), Some(Id(_))) && self.dict_entry(t, j + 1, scope).is_some() {
                    kind = self.lookup(t, j + 1, scope, params).0;
                    j += 2;
                }
            }
            P("(") => {
                let e = close(t, j);
                kind = self.value(t, j + 1, e, scope, this, params);
                j = e + 1;
            }
            P("%") if t.get(j + 1) == Some(&P("[")) => {
                let e = close(t, j + 1);
                kind = self.coarse(t, j + 2, e, scope, this, params).map(|_| Kind::Carrier);
                j = e + 1;
            }
            P("[") => {
                let e = close(t, j);
                kind = self.coarse(t, j + 1, e, scope, this, params).map(|_| Kind::Carrier);
                j = e + 1;
            }
            Tok::Num(_) | Tok::Str(_) => j += 1,
            _ => return self.coarse(t, a, b, scope, this, params),
        }
        if kind == Some(Kind::Alias) {
            if let Some(n) = self.window_read(t, j - 1, b) {
                kind = None;
                j = n;
            }
        }
        while j < b {
            match (&t[j], t.get(j + 1)) {
                (P("."), Some(Id(m))) => {
                    let call = matches!(t.get(j + 2), Some(P("(")));
                    let plain = PLAIN_MEMBERS.contains(&m.as_str()) && !matches!(t.get(j + 2), Some(P("(" | "." | "[")));
                    // A member holds a window only if it is one of the window's own members, a
                    // native link between layers, or a name some code stored a window in.
                    let held = self.marks.get(&(0, m.clone())).copied();
                    kind = match kind {
                        _ if plain => None,
                        Some(_) if call => Some(Kind::Carrier),
                        Some(_) if WINDOW_MEMBERS.contains(&m.as_str()) => Some(Kind::Carrier),
                        _ => held,
                    };
                    j += 2;
                    if kind == Some(Kind::Alias) {
                        if let Some(n) = self.window_read(t, j - 1, b) {
                            kind = None;
                            j = n;
                        }
                    }
                }
                (P("["), _) => {
                    let e = close(t, j);
                    kind = kind.map(|_| Kind::Carrier);
                    j = e + 1;
                }
                // a function bound to a context is still that function
                (Id(k), _) if k == "incontextof" => return kind,
                (P("("), _) => {
                    let e = close(t, j);
                    let callee = match &t[j - 1] {
                        Id(c) => c.as_str(),
                        _ => "",
                    };
                    // a game function may hand back what it was given; a native one gives values
                    let args = self.defined.contains(callee) && self.coarse(t, j + 1, e, scope, this, params).is_some();
                    kind = (kind.is_some() || self.returns.contains(callee) || args).then_some(Kind::Carrier);
                    j = e + 1;
                }
                _ => return self.coarse(t, a, b, scope, this, params),
            }
        }
        kind
    }

    /// Whether any part of [a, b) may evaluate to a window reference.
    fn coarse(&self, t: &[Tok], a: usize, b: usize, scope: usize, this: This, params: Params) -> Option<Kind> {
        if b == a + 1 {
            if let (Some(Kind::Alias), _) = self.lookup(t, a, scope, params) {
                return Some(Kind::Alias);
            }
        }
        let mut j = a;
        while j < b {
            match &t[j] {
                Tok::Code => return Some(Kind::Carrier),
                P("!") if j > a && operand(Some(&t[j - 1])) => return Some(Kind::Carrier),
                // a key of a dictionary literal
                Id(_) if t.get(j + 1) == Some(&P(":")) && j > a && matches!(t[j - 1], P("[" | ",")) => {}
                Id(s) => {
                    let s = s.as_str();
                    if s == "new" {
                        // a new instance; its arguments reach the constructor's parameters
                        let (class, next) = skip_new(t, j, b);
                        if class.is_some_and(|c| self.door(c)) {
                            return Some(Kind::Carrier);
                        }
                        j = next;
                        continue;
                    }
                    let compare =matches!(t.get(j + 1), Some(P("===" | "!==" | "==" | "!="))) || (j > a && matches!(t[j - 1], P("===" | "!==" | "==" | "!=")));
                    if s == "function" {
                        // a function object; its body runs only when called
                        let open = (j..b).find(|&k| t[k] == P("{")).unwrap_or(b);
                        j = close(t, open) + 1;
                        continue;
                    }
                    if s == "this" {
                        if this == This::Main && b == a + 1 {
                            return Some(Kind::Alias);
                        }
                        if this != This::Plain && !compare {
                            return Some(Kind::Carrier);
                        }
                    } else if s == "global" {
                        if t.get(j + 1) != Some(&P(".")) {
                            return Some(Kind::Carrier);
                        }
                    } else if keyword(s) {
                    } else if self.door(s) {
                        return Some(Kind::Carrier);
                    } else {
                        let (kind, local) = self.lookup(t, j, scope, params);
                        if kind == Some(Kind::Alias) {
                            if let Some(n) = self.window_read(t, j, b) {
                                j = n;
                                continue;
                            }
                        }
                        if kind.is_some() && !compare {
                            return Some(Kind::Carrier);
                        }
                        if !local && self.returns.contains(s) {
                            return Some(Kind::Carrier);
                        }
                    }
                }
                _ => {}
            }
            j += 1;
        }
        None
    }

    /// Names that receive a window reference in [a, b): assignment targets, receivers of native
    /// calls and parameters of game functions.
    #[allow(clippy::too_many_arguments)]
    fn flows(
        &self,
        t: &[Tok],
        a: usize,
        b: usize,
        scope: usize,
        this: This,
        marks: &mut Vec<((usize, String), Kind, String)>,
        recv: &mut Vec<((String, usize), Kind, String)>,
        dicts: &mut Vec<((String, usize), usize)>,
    ) {
        let snip = |k: usize| -> String {
            if std::env::var_os("MEGULIT_KAG_TRACE").is_none() {
                return String::new();
            }
            let from = k.saturating_sub(6).max(a);
            let shown: Vec<String> = t[from..(k + 8).min(b)].iter().map(|x| match x { Id(s) | Tok::Num(s) => s.clone(), Tok::Str(s) => format!("'{s}'"), Tok::Code => "@code".into(), P(p) => p.to_string() }).collect();
            format!("{} @{}", shown.join(" "), self.func(scope).map_or("top".to_string(), |f| f.name.clone()))
        };
        let key = |k: usize| -> Option<(usize, String)> {
            let Id(name) = &t[k] else { return None };
            if keyword(name) {
                return None;
            }
            if let Some(d) = self.dict_entry(t, k, scope) {
                return Some((d, name.clone()));
            }
            let dict = DICTS.contains(&name.as_str()) && !(k > 0 && t[k - 1] == P(".")) && !self.func(scope).is_some_and(|f| f.locals.contains(name));
            if dict {
                // the whole dictionary: an entry under a key the reader cannot name
                let d = DICTS.iter().position(|x| x == name).unwrap();
                return Some((usize::MAX - d, "*".into()));
            }
            let member = k > 0 && t[k - 1] == P(".");
            let local = !member && self.func(scope).is_some_and(|f| f.locals.contains(name));
            Some((if local { scope } else { 0 }, name.clone()))
        };
        for k in a..b {
            match &t[k] {
                P(op) if ASSIGN.contains(op) && k > a => {
                    let target = target_of(t, a, k);
                    // The window classes keep their references in their own members, reached only
                    // through the window; follow only what they put in globals.
                    let global = matches!(target, Some(Some(i)) if i >= a + 2 && t[i - 1] == P(".") && t[i - 2] == Id("global".into()));
                    if matches!(this, This::Main | This::Window) && !global {
                        continue;
                    }
                    let e = expr_end(t, k + 1, b);
                    let Some(kind) = self.value(t, k + 1, e, scope, this, Params::All) else { continue };
                    // a store through a parameter that holds a dictionary
                    if let (Some(Some(mut i)), Some(f)) = (target, self.func(scope)) {
                        // into an entry of it, not rebinding the parameter
                        let entry = t.get(i + 1) == Some(&P("[")) || (i >= a + 2 && t[i - 1] == P("."));
                        while i >= a + 2 && t[i - 1] == P(".") && matches!(t[i - 2], Id(_)) {
                            i -= 2;
                        }
                        if let (true, Id(base)) = (entry, &t[i]) {
                            if let Some(p) = f.params.iter().position(|p| p == base) {
                                if let Some(&d) = self.dict_params.get(&(f.name.clone(), p)) {
                                    marks.push(((d, "*".into()), Kind::Carrier, snip(k)));
                                }
                            }
                        }
                    }
                    match target.map(|i| i.and_then(key)) {
                        Some(Some(name)) if name.0 == 0 && PLAIN_MEMBERS.contains(&name.1.as_str()) => {}
                        Some(Some(name)) => marks.push((name, kind, snip(k))),
                        // into a temporary array
                        None => {}
                        // stored where the reader cannot name it
                        Some(None) => {
                            if std::env::var_os("MEGULIT_KAG_TRACE").is_some() {
                                let from = k.saturating_sub(8);
                                eprintln!("lost store: {:?}", &t[from..(k + 4).min(b)]);
                            }
                            marks.push(((0, LOST.into()), Kind::Carrier, snip(k)))
                        }
                    }
                    if *op == "<->" {
                        if let Some(name) = key(k + 1) {
                            marks.push((name, Kind::Carrier, snip(k)));
                        }
                    }
                }
                P("(") if k > a => {
                    let callee = match &t[k - 1] {
                        Id(c) if !keyword(c) || c == "super" => c.clone(),
                        _ => continue,
                    };
                    let constructor = k >= 2 && (t[k - 2] == Id("new".into()) || (k >= 4 && t[k - 2] == P(".") && t[k - 4] == Id("new".into())));
                    // A method of the window itself, called on it or (inside a window class) on
                    // `this`, is not the game's function of the same name.
                    let on_window = !constructor
                        && if k >= 3 && t[k - 2] == P(".") {
                            match &t[k - 3] {
                                Id(r) if r == "this" => matches!(this, This::Main | This::Window),
                                Id(_) => {
                                    let (kind, local) = self.lookup(t, k - 3, scope, Params::All);
                                    kind == Some(Kind::Alias) || (matches!(this, This::Main | This::Window) && !local && (k < 4 || t[k - 4] != P(".")))
                                }
                                _ => false,
                            }
                        } else {
                            matches!(this, This::Main | This::Window) && !self.global_funcs.contains(&callee)
                        };
                    let e = close(t, k).min(b);
                    // `f(...)` passes this function's own arguments on
                    if e == k + 2 && t[k + 1] == P("...") && self.defined.contains(&callee) {
                        if let Some(f) = self.func(scope) {
                            for (i, p) in f.params.iter().enumerate() {
                                if let Some(kind) = self.recv.get(&(f.name.clone(), i)) {
                                    recv.push(((callee.clone(), i), *kind, format!("... {p}")));
                                }
                            }
                        }
                        continue;
                    }
                    let mut s = k + 1;
                    let mut index = 0;
                    while s < e {
                        let end = expr_end(t, s, e);
                        if end == s + 1 && self.defined.contains(&callee) {
                            if let Id(x) = &t[s] {
                                let own = self.func(scope);
                                let d = match DICTS.iter().position(|d| d == x) {
                                    Some(i) if !own.is_some_and(|f| f.locals.contains(x)) => Some(usize::MAX - i),
                                    _ => own.and_then(|f| f.params.iter().position(|p| p == x).and_then(|p| self.dict_params.get(&(f.name.clone(), p)).copied())),
                                };
                                if let Some(d) = d {
                                    dicts.push(((callee.clone(), index), d));
                                }
                            }
                        }
                        if let Some(kind) = self.value(t, s, end, scope, this, Params::All) {
                            if on_window {
                            } else if self.defined.contains(&callee) && !self.container_call(t, k - 1, scope) {
                                recv.push(((callee.clone(), index), kind, snip(s)));
                            } else if NATIVE_STORE.contains(&callee.as_str()) {
                                // a native call may keep the reference in its receiver
                                let r = k - 1;
                                if r >= a + 2 && t[r - 1] == P(".") && matches!(t[r - 2], Id(_)) {
                                    if let Some(name) = key(r - 2) {
                                        marks.push((name, Kind::Carrier, snip(s)));
                                    }
                                }
                            }
                        }
                        index += 1;
                        s = end + 1;
                    }
                }
                _ => {}
            }
        }
    }

    fn code_ranges(&self, code: &str) -> (Vec<Tok>, Vec<(usize, usize)>) {
        let t = lex(code);
        let mut tmp = Tjs { srcs: vec![t], ..Tjs::default() };
        let n = tmp.srcs[0].len();
        tmp.declare(0, 0, n, None);
        let ranges = tmp.top.iter().map(|&(_, a, b)| (a, b)).collect();
        (tmp.srcs.pop().unwrap(), ranges)
    }

    /// Why running this code (an [eval] expression, an [iscript] block, an attribute) may change
    /// a message window; None when it cannot.
    pub fn why(&self, code: &str) -> Option<String> {
        if self.broken {
            return Some("TJS analysis did not settle".into());
        }
        if let Some(v) = self.memo.borrow().get(code) {
            return v.clone();
        }
        let (t, ranges) = self.code_ranges(code);
        let why = ranges.iter().find_map(|&(a, b)| self.effect(&t, a, b, 0, This::Door, Params::Clean));
        self.memo.borrow_mut().insert(code.to_string(), why.clone());
        why
    }

    /// State of the analysis (diagnostics).
    pub fn summary(&self) -> String {
        let hooks: Vec<String> = self.funcs.iter().filter(|f| !f.window && HOOKS.contains(&f.name.as_str()) && self.tainted.contains(&f.name)).map(|f| f.name.clone()).collect();
        let carriers: Vec<String> = self.marks.iter().filter(|((s, _), _)| *s == 0).map(|((_, n), k)| format!("{n}:{k:?}")).collect();
        format!(
            "TJS: {} functions, {} opaque, broken={}, dynamic handlers={}, hooks opaque={} {:?} {:?}\nglobal marks: {}",
            self.funcs.len(),
            self.tainted.len(),
            self.broken,
            self.dynamic_handlers,
            self.hooks_opaque,
            hooks,
            hooks.first().map(|h| self.explain(h)),
            carriers.join(" ")
        )
    }

    /// Where a mark came from (diagnostics): "0:name", "param f#i".
    pub fn origin(&self, key: &str) -> Option<&String> {
        self.origin.get(key).or_else(|| {
            let (dict, k) = key.split_once(':')?;
            let i = DICTS.iter().position(|d| *d == dict)?;
            self.origin.get(&format!("{}:{k}", usize::MAX - i))
        })
    }

    /// Why each function of this name is opaque (diagnostics).
    pub fn explain(&self, name: &str) -> Vec<String> {
        self.funcs
            .iter()
            .enumerate()
            .filter(|(_, f)| f.name == name && !f.window)
            .filter_map(|(i, f)| self.effect(&self.srcs[f.src], f.body.0, f.body.1, i + 1, f.this, Params::Clean))
            .collect()
    }

    pub fn harmless(&self, code: &str) -> bool {
        self.why(code).is_none()
    }

    /// Whether the handler installed for this tag by TJS leaves the windows alone; None when TJS
    /// installs no handler of that name.
    pub fn handler(&self, tag: &str) -> Option<bool> {
        if self.opaque_handlers.contains(tag) {
            return Some(false);
        }
        self.handlers.get(tag).map(|fs| !self.broken && fs.iter().all(|&i| !self.tainted.contains(&self.funcs[i].name)))
    }

    /// How harmless code changes `mp`.
    pub fn mp_write(&self, code: &str) -> MpWrite {
        let t = lex(code);
        let n = if t.last() == Some(&P(";")) { t.len() - 1 } else { t.len() };
        if n == 5 && t[0] == Id("mp".into()) && t[1] == P(".") && t[3] == P("=") {
            if let (Id(k), Some(v)) = (&t[2], literal(&t[4])) {
                return MpWrite::Keys(vec![(k.clone(), v)]);
            }
        }
        let mut keys = Vec::new();
        for j in 0..t.len() {
            let Id(s) = &t[j] else { continue };
            if self.uses_mp.contains(s) {
                return MpWrite::All;
            }
            if j > 0 && t[j - 1] == P(".") {
                continue;
            }
            if s != "mp" {
                continue;
            }
            match (t.get(j + 1), t.get(j + 2)) {
                (Some(P(".")), Some(Id(k))) => {
                    let after = t.get(j + 3);
                    let changes = matches!(after, Some(P(p)) if ASSIGN.contains(p) || matches!(*p, "++" | "--" | "." | "[" | "("))
                        || (j > 0 && (matches!(t[j - 1], P("++" | "--" | "&")) || t[j - 1] == Id("delete".into())));
                    if changes {
                        keys.push((k.clone(), Val::Unknown));
                    }
                }
                _ => return MpWrite::All,
            }
        }
        MpWrite::Keys(keys)
    }

    /// The value of a side-effect-free expression over literals and `mp`.
    pub fn eval(&self, code: &str, mp: &dyn Fn(&str) -> Val) -> Val {
        let t = lex(code);
        let mut at = 0;
        let v = expr(&t, &mut at, mp);
        if at == t.len() { v } else { Val::Unknown }
    }
}

fn literal(t: &Tok) -> Option<Val> {
    match t {
        Tok::Num(n) => Some(number(n)),
        Tok::Str(s) => Some(Val::Str(s.clone())),
        Id(k) if k == "void" => Some(Val::Void),
        Id(k) if k == "true" => Some(Val::Num("1".into())),
        Id(k) if k == "false" => Some(Val::Num("0".into())),
        _ => None,
    }
}

fn expr(t: &[Tok], at: &mut usize, mp: &dyn Fn(&str) -> Val) -> Val {
    let mut v = and(t, at, mp);
    while t.get(*at) == Some(&P("||")) {
        *at += 1;
        let r = and(t, at, mp);
        v = match (v.truth(), r.truth()) {
            (Some(true), _) | (_, Some(true)) => bool_val(Some(true)),
            (Some(false), Some(false)) => bool_val(Some(false)),
            _ => Val::Unknown,
        };
    }
    v
}

fn and(t: &[Tok], at: &mut usize, mp: &dyn Fn(&str) -> Val) -> Val {
    let mut v = equal(t, at, mp);
    while t.get(*at) == Some(&P("&&")) {
        *at += 1;
        let r = equal(t, at, mp);
        v = match (v.truth(), r.truth()) {
            (Some(false), _) | (_, Some(false)) => bool_val(Some(false)),
            (Some(true), Some(true)) => bool_val(Some(true)),
            _ => Val::Unknown,
        };
    }
    v
}

fn equal(t: &[Tok], at: &mut usize, mp: &dyn Fn(&str) -> Val) -> Val {
    let v = unary(t, at, mp);
    let Some(P(op)) = t.get(*at) else { return v };
    if !matches!(*op, "===" | "!==" | "==" | "!=") {
        return v;
    }
    *at += 1;
    let r = unary(t, at, mp);
    let strict = op.len() == 3;
    let same = match (&v, &r) {
        (Val::Unknown, _) | (_, Val::Unknown) => None,
        (Val::Void, Val::Void) => Some(true),
        (Val::Str(a), Val::Str(b)) => Some(a == b),
        (Val::Num(a), Val::Num(b)) => Some(a == b),
        _ if strict => Some(false),
        _ => None,
    };
    bool_val(same.map(|s| s == op.starts_with('=')))
}

fn unary(t: &[Tok], at: &mut usize, mp: &dyn Fn(&str) -> Val) -> Val {
    match t.get(*at) {
        Some(P("!")) => {
            *at += 1;
            bool_val(unary(t, at, mp).truth().map(|b| !b))
        }
        Some(P("(")) => {
            *at += 1;
            let v = expr(t, at, mp);
            if t.get(*at) == Some(&P(")")) {
                *at += 1;
                v
            } else {
                *at = t.len() + 1;
                Val::Unknown
            }
        }
        Some(Id(m)) if m == "mp" && t.get(*at + 1) == Some(&P(".")) => match t.get(*at + 2) {
            Some(Id(k)) if !matches!(t.get(*at + 3), Some(P("." | "[" | "("))) => {
                *at += 3;
                mp(k)
            }
            _ => {
                *at = t.len() + 1;
                Val::Unknown
            }
        },
        Some(tok) => match literal(tok) {
            Some(v) => {
                *at += 1;
                v
            }
            None => {
                *at = t.len() + 1;
                Val::Unknown
            }
        },
        None => {
            *at = t.len() + 1;
            Val::Unknown
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game(code: &[&str]) -> Tjs {
        Tjs::build(code.iter().copied())
    }

    #[test]
    fn code_that_keeps_off_the_windows_is_harmless() {
        let g = game(&[
            "function setValue(val, name) { if (typeof(sf.Opts[name]) != 'undefined') sf.Opts[name] = val; }\n\
             function numerize(dic) { var ary = []; ary.assign(dic); for (var i = ary.count-2; i >= 0; i -= 2) dic[ary[i]] = +ary[i+1]; return dic; }\n\
             class Chars extends KAGPlugin { var data = %[]; function Chars(win) { this.window = win; } function getLayer(name) { return data[name]; }\n\
               function prepare(name) { var l = window.fore.layers[data[name]]; l.visible = true; } }\n\
             class KAGLayer extends Layer { var window; function KAGLayer(win, par) { super.Layer(win, par); window = win; } }\n\
             class Pic extends KAGLayer { function Pic(win, par) { super.KAGLayer(win, par); } }\n\
             class Fx extends KAGPlugin { function onCopyLayer(toback) { var p = window[toback ? 'back' : 'fore'].layers[1]; var q = new Pic(window, p); } }",
        ]);
        for code in [
            "mp.ary = []",
            "mp.ary.assign(numerize(mp))",
            "for (var i = mp.ary.count-2; i >= 0; i-=2) { setValue(mp.ary[i+1], mp.ary[i]); }",
            "mp.layer = chars.getLayer(mp.name)",
            "chars.prepare(mp.name)",
            "mp.tmpw = kag.fore.layers[mp.tmplayer].width",
            "mp.tmpy = kag.scHeight",
            "kag.conductor.macros[mp.name] === void",
            "typeof(global.chars) != 'undefined'",
            "mp.names.split(/ /, mp.name)",
        ] {
            assert_eq!(g.why(code), None, "{code}");
        }
        assert!(!g.hooks_opaque, "{:?}", g.explain("onCopyLayer"));
    }

    #[test]
    fn code_that_reaches_a_window_is_opaque() {
        let g = game(&[
            "function hide() { kag.fore.messages[0].visible = false; }\n\
             function keep(l) { saved = l; }\n\
             function first() { return kag.current; }\n\
             class Holder { var owner; function Holder(w) { owner = w; } function shift() { owner.current.left = 0; } }
             global.holder = new Holder(kag);\n\
             kag.tagHandlers.quiet = function(elm) { return 0; };\n\
             kag.tagHandlers.loud = function(elm) { kag.current.visible = false; return 0; };",
            "function store() { keep(kag.fore.messages[1]); }",
        ]);
        for code in [
            "hide()",
            "saved.visible = false",
            "first().left = 3",
            "holder.shift()",
            "kag.fore.base.visible = false",
            "kag.scWidth = 3",
            "Scripts.eval('1')",
            "f.x = global['kag']",
            "mp.layer = kag.fore.layers[0].parent.children[0]",
            "\"kag.current.visible=0\"!",
        ] {
            assert!(g.why(code).is_some(), "{code}");
        }
        assert_eq!(g.handler("quiet"), Some(true));
        assert_eq!(g.handler("loud"), Some(false));
        assert_eq!(g.handler("other"), None);
    }

    #[test]
    fn plugin_hooks_that_touch_a_window_make_transitions_opaque() {
        let g = game(&["class P extends KAGPlugin { function onExchangeForeBack() { window.current.visible = true; } }"]);
        assert!(g.hooks_opaque);
    }

    #[test]
    fn macro_parameters_written_and_tested() {
        let g = game(&["function touch() { mp.x = 1; }"]);
        assert_eq!(g.mp_write("mp.trans = true"), MpWrite::Keys(vec![("trans".into(), Val::Num("1".into()))]));
        assert_eq!(g.mp_write("mp.names.split(/ /, mp.name)"), MpWrite::Keys(vec![("names".into(), Val::Unknown)]));
        assert_eq!(g.mp_write("mp.ary.assign(numerize_dic(mp))"), MpWrite::All);
        assert_eq!(g.mp_write("touch()"), MpWrite::All);
        let look = |k: &str| match k {
            "trans" => Val::Num("1".into()),
            "storage" => Val::Str("体".into()),
            _ => Val::Void,
        };
        assert_eq!(g.eval("mp.trans", &look).truth(), Some(true));
        assert_eq!(g.eval("mp.from === void", &look).truth(), Some(true));
        assert_eq!(g.eval("mp.storage !== void && mp.storage != ''", &look).truth(), Some(true));
        assert_eq!(g.eval("mp.motion !== void && mp.motion != ''", &look).truth(), Some(false));
        assert_eq!(g.eval("kag.skipMode<=1", &look), Val::Unknown);
    }
}
