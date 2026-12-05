// SPDX-License-Identifier: GPL-3.0-or-later
//! Follows the message windows along the paths the KAG conductor can take: macros with their
//! parameters, conditions, subroutine calls and returns, macros registered while the game runs,
//! and the TJS that tags execute (judged by tjs.rs). A fact survives a join only if every path
//! into it proves it.

use super::ks::{MacroInfo, Tag};
use super::prog::{self, Op, Program};
use super::tjs::{MpWrite, Tjs, Val};
use super::window::Windows;
use crate::model::LineLayout;
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::rc::Rc;

pub(super) type Entries = HashMap<String, Windows>;

/// An attribute whose value the reader cannot know.
pub(super) const UNKNOWN: &str = "%?";
/// A `*` that may pass attributes the reader cannot list.
pub(super) const UNKNOWN_ATTRS: &str = "\u{1}*";
const MAX_DEPTH: usize = 48;
const MAX_STEPS: usize = 50_000;

/// Tags that change the message windows, modelled in window.rs.
const WINDOW_TAGS: &[&str] = &[
    "position", "layopt", "current", "ct", "cm", "er", "locate", "font", "style", "resetfont", "resetstyle", "backlay", "forelay", "trans", "move",
    "laycount", "copylay",
];
/// Tags that restore a saved state.
const RESTORE_TAGS: &[&str] = &["load", "tempload", "gotostart", "goback"];
/// Stock KAG tags that leave the windows' geometry, current layer and text style alone.
const QUIET_TAGS: &[&str] = &[
    "animstart", "animstop", "autowc", "bgmopt", "cancelautomode", "cancelskip", "cancelvideoevent", "cancelvideosegloop", "cclick", "ch", "checkbox",
    "clearbgmlabel", "clearbgmstop", "clearsysvar", "clearvar", "clickskip", "close", "commit", "copybookmark", "ctimeout", "cursor", "cwheel",
    "deffont", "defstyle", "delay", "disablestore", "edit", "emb", "endhact", "endindent", "endlink", "endnowait", "erasebookmark", "erasemacro",
    "fadebgm", "fadeinbgm", "fadeinse", "fadeoutbgm", "fadeoutse", "fadepausebgm", "fadese", "freeimage", "glyph", "graph", "hact", "hch",
    "hidemessage", "history", "hr", "image", "indent", "input", "l", "loadplugin", "locklink", "locksnapshot", "mapaction", "mapdisable", "mapimage",
    "mappfont", "nowait", "openvideo", "p", "pausebgm", "pausevideo", "pimage", "playbgm", "playse", "playvideo", "preparevideo", "ptext", "quake", "r",
    "rclick", "record", "resetwait", "resumebgm", "resumevideo", "rewindvideo", "ruby", "save", "seopt", "setbgmlabel", "setbgmstop", "showhistory",
    "startanchor", "stopbgm", "stopmove", "stopquake", "stopse", "stoptrans", "stopvideo", "store", "tempsave", "title", "trace", "unlocklink",
    "unlocksnapshot", "video", "videoevent", "videolayer", "videosegloop", "wa", "wait", "waitclick", "waittrig", "wb", "wc", "wf", "wl", "wm", "wp",
    "wq", "ws", "wt", "wv", "xchgbgm",
];
/// Tags that jump when the player acts, after the script stops.
const LATER: &[&str] = &["link", "button", "click", "timeout", "wheel"];

/// The macro parameters `mp` of the running macro.
#[derive(Clone, Debug, PartialEq, Default)]
pub(super) struct Frame {
    vals: BTreeMap<String, Val>,
    /// Keys not listed hold unknown values (else void).
    open: bool,
}

impl Frame {
    fn unknown() -> Self {
        Frame { vals: BTreeMap::new(), open: true }
    }
    fn get(&self, key: &str) -> Val {
        self.vals.get(key).or_else(|| self.vals.get(&key.to_ascii_lowercase())).cloned().unwrap_or(if self.open { Val::Unknown } else { Val::Void })
    }
    fn join(&mut self, other: &Frame) {
        let keys: BTreeSet<String> = self.vals.keys().chain(other.vals.keys()).cloned().collect::<BTreeSet<String>>();
        let vals = keys
            .into_iter()
            .map(|k| {
                let (a, b) = (self.get(&k), other.get(&k));
                (k, if a == b { a } else { Val::Unknown })
            })
            .collect();
        self.vals = vals;
        self.open |= other.open;
        if self.open {
            self.vals.retain(|_, v| *v != Val::Unknown);
        }
    }
    fn write(&mut self, change: MpWrite) {
        match change {
            MpWrite::All => *self = Frame::unknown(),
            MpWrite::Keys(keys) => {
                for (k, v) in keys {
                    self.vals.insert(k, v);
                }
            }
        }
    }
    /// The parameters of a macro called by this (bound) tag.
    fn of(tag: &Tag) -> Self {
        let mut vals: BTreeMap<String, Val> =
            tag.attrs.iter().filter(|(k, _)| *k != UNKNOWN_ATTRS).map(|(k, v)| (k.clone(), if v == UNKNOWN { Val::Unknown } else { Val::Str(v.clone()) })).collect();
        vals.insert("tagname".into(), Val::Str(tag.name.to_ascii_lowercase()));
        Frame { vals, open: tag.attrs.contains_key(UNKNOWN_ATTRS) }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub(super) struct Abs {
    pub win: Windows,
    mp: Frame,
}

impl Abs {
    fn opaque(mut self) -> Self {
        self.win.forget();
        self.mp = Frame::unknown();
        self
    }
    fn join(&mut self, other: &Abs) {
        self.win.intersect(&other.win);
        self.mp.join(&other.mp);
    }
}

type Live = Option<Abs>;

fn join(dest: &mut Live, src: Live) {
    if let Some(src) = src {
        match dest {
            Some(d) => d.join(&src),
            None => *dest = Some(src),
        }
    }
}

pub(super) fn insert(entries: &mut Entries, label: &str, state: &Windows) -> bool {
    if let Some(old) = entries.get_mut(label) {
        let before = old.clone();
        old.intersect(state);
        *old != before
    } else {
        entries.insert(label.into(), state.clone());
        true
    }
}

/// A transfer: `goto` for [jump] (the path continues there), else a place the path may enter
/// later or from a subroutine.
struct Edge {
    storage: String,
    label: String,
    state: Abs,
    goto: bool,
}

#[derive(Default)]
struct Out {
    /// After the tag.
    next: Live,
    /// At a [return] out of the running subroutine.
    ret: Live,
    edges: Vec<Edge>,
}

impl Out {
    fn next(s: Abs) -> Self {
        Out { next: Some(s), ..Out::default() }
    }
}

pub(super) struct Game<'a> {
    pub canvas: [u32; 2],
    pub macros: &'a HashMap<String, MacroInfo>,
    pub tjs: &'a Tjs,
    /// Scripts by lower-case path, and by file name when that is unique.
    pub programs: HashMap<String, Rc<Program>>,
    /// Macros defined while the game runs, by the name they got.
    registered: RefCell<HashMap<String, Vec<Rc<Program>>>>,
    /// Bodies defined under a name the reader could not resolve.
    wild: RefCell<Vec<Rc<Program>>>,
    /// Why window state was dropped, counted (MEGULIT_KAG_TRACE).
    trace: Option<RefCell<BTreeMap<String, usize>>>,
}

fn same_storage(a: &str, b: &str) -> bool {
    let base = |s: &str| s.rsplit('/').next().unwrap_or(s).to_ascii_lowercase();
    base(a) == base(b)
}

fn label_of(target: &str) -> String {
    if target.starts_with(['&', '%']) { "*".to_string() } else { target.trim_start_matches('*').to_string() }
}

impl<'a> Game<'a> {
    pub fn new(canvas: [u32; 2], macros: &'a HashMap<String, MacroInfo>, tjs: &'a Tjs, programs: HashMap<String, Rc<Program>>) -> Self {
        let trace = std::env::var_os("MEGULIT_KAG_TRACE").map(|_| RefCell::default());
        Game { canvas, macros, tjs, programs, registered: RefCell::default(), wild: RefCell::default(), trace }
    }

    fn note(&self, why: impl FnOnce() -> String) {
        if let Some(t) = &self.trace {
            *t.borrow_mut().entry(why()).or_default() += 1;
        }
    }

    /// The counted reasons, most frequent first.
    pub fn report(&self) -> Vec<(usize, String)> {
        let mut v: Vec<(usize, String)> = self.trace.as_ref().map(|t| t.borrow().iter().map(|(k, n)| (*n, k.clone())).collect()).unwrap_or_default();
        v.sort_by(|a, b| b.0.cmp(&a.0));
        v
    }

    fn program(&self, storage: &str) -> Option<Rc<Program>> {
        let s = storage.replace('\\', "/").to_ascii_lowercase();
        self.programs.get(&s).or_else(|| self.programs.get(s.rsplit('/').next().unwrap_or(&s))).cloned()
    }

    /// Resolves `%`, `&` and `*` in a tag as KAG does when it runs it. None: an attribute runs
    /// TJS that may change a window.
    fn bind(&self, tag: &Tag, mp: &Frame) -> Option<Tag> {
        let mut out = Tag { name: tag.name.clone(), attrs: HashMap::new() };
        let put = |out: &mut Tag, k: &str, v: Val| match v {
            Val::Void => {}
            Val::Unknown => {
                out.attrs.insert(k.to_string(), UNKNOWN.into());
            }
            v => {
                out.attrs.insert(k.to_string(), v.text().unwrap_or_default());
            }
        };
        for (k, v) in &tag.attrs {
            if k == "*" {
                continue;
            }
            if let Some(arg) = v.strip_prefix('%') {
                let (key, default) = arg.split_once('|').unwrap_or((arg, ""));
                match mp.get(key) {
                    Val::Void if !default.is_empty() => put(&mut out, k, Val::Str(default.into())),
                    v => put(&mut out, k, v),
                }
            } else if let Some(expr) = v.strip_prefix('&') {
                if let Some(why) = self.tjs.why(expr) {
                    self.note(|| format!("[{} {k}=&{expr}]: {why}", tag.name));
                    return None;
                }
                put(&mut out, k, self.tjs.eval(expr, &|key| mp.get(key)));
            } else {
                out.attrs.insert(k.clone(), v.clone());
            }
        }
        if tag.attrs.contains_key("*") {
            for (k, v) in &mp.vals {
                if k != "tagname" && !out.attrs.contains_key(k) {
                    put(&mut out, k, v.clone());
                }
            }
            if mp.open {
                out.attrs.insert(UNKNOWN_ATTRS.into(), String::new());
            }
        }
        Some(out)
    }

    fn test(&self, s: &mut Abs, exp: Option<&String>) -> Option<bool> {
        let exp = exp?;
        if let Some(why) = self.tjs.why(exp) {
            self.note(|| format!("condition {exp}: {why}"));
            *s = s.clone().opaque();
            return None;
        }
        let mp = &s.mp;
        self.tjs.eval(exp, &|k| mp.get(k)).truth()
    }

    fn script(&self, s: Abs, code: &str) -> Abs {
        if let Some(why) = self.tjs.why(code) {
            self.note(|| format!("TJS {}: {why}", code.chars().take(80).collect::<String>().replace('\n', " ")));
            return s.opaque();
        }
        let mut s = s;
        s.mp.write(self.tjs.mp_write(code));
        s
    }

    /// Runs one tag where the conductor meets it.
    fn exec(&self, s: Abs, tag: &Tag, cur: &str, depth: usize) -> Out {
        let Some(tag) = self.bind(tag, &s.mp) else { return Out::next(s.opaque()) };
        let mut s = s;
        match tag.attrs.get("cond").cloned() {
            None => self.apply(s, &tag, cur, depth),
            Some(cond) => match self.test(&mut s, Some(&cond)) {
                Some(false) => Out::next(s),
                Some(true) => self.apply(s, &tag, cur, depth),
                None => {
                    let mut out = self.apply(s.clone(), &tag, cur, depth);
                    join(&mut out.next, Some(s));
                    out
                }
            },
        }
    }

    fn apply(&self, mut s: Abs, tag: &Tag, cur: &str, depth: usize) -> Out {
        let name = tag.name.to_ascii_lowercase();
        let get = |k: &str| tag.attrs.get(k).map(String::as_str);
        if let Some(m) = self.macros.get(&name) {
            let body = m.body.clone();
            return self.invoke(&body, Frame::of(tag), s, cur, depth);
        }
        match name.as_str() {
            "eval" => return Out::next(match get("exp") { Some(code) => self.script(s, code), None => s }),
            "return" => return Out { ret: Some(s), ..Out::default() },
            "s" => return Out::default(),
            "jump" | "call" => {
                let storage = get("storage").filter(|v| !v.is_empty()).unwrap_or("").to_ascii_lowercase();
                let label = label_of(get("target").unwrap_or(""));
                let dynamic = storage.starts_with(['&', '%']) || label == "*";
                if name == "jump" {
                    return Out { edges: vec![Edge { storage, label, state: s, goto: !dynamic }], ..Out::default() };
                }
                if dynamic {
                    let edge = Edge { storage, label, state: s.clone(), goto: false };
                    return Out { next: Some(s.opaque()), edges: vec![edge], ..Out::default() };
                }
                let mut out = self.call(if storage.is_empty() { cur } else { &storage }, &label, s.clone(), depth);
                out.edges.push(Edge { storage, label, state: s, goto: false });
                return out;
            }
            n if LATER.contains(&n) => {
                if get("storage").is_none() && get("target").is_none() {
                    return Out::next(s);
                }
                let storage = get("storage").filter(|v| !v.is_empty()).unwrap_or("").to_ascii_lowercase();
                let label = label_of(get("target").unwrap_or(""));
                // the expression runs on the click, before the jump
                let state = match get("exp") {
                    Some(code) => self.script(s.clone(), code),
                    None => s.clone(),
                };
                return Out { next: Some(s), edges: vec![Edge { storage, label, state, goto: false }], ..Out::default() };
            }
            _ => {}
        }
        if let Some(harmless) = self.tjs.handler(&name) {
            if !harmless {
                self.note(|| format!("[{name}] handler"));
            }
            return Out::next(if harmless { s } else { s.opaque() });
        }
        if WINDOW_TAGS.contains(&name.as_str()) {
            if tag.attrs.contains_key(UNKNOWN_ATTRS) || (self.tjs.hooks_opaque && matches!(name.as_str(), "backlay" | "forelay" | "trans")) {
                self.note(|| format!("[{name}] unknown attributes or plugin hooks"));
                s.win.forget();
            } else {
                s.win.tag(tag);
            }
            return Out::next(s);
        }
        if RESTORE_TAGS.contains(&name.as_str()) {
            self.note(|| format!("[{name}] restores"));
            return Out::next(s.opaque());
        }
        if QUIET_TAGS.contains(&name.as_str()) {
            return Out::next(s);
        }
        // A macro the game defined while running, such as a character tag registered by name.
        let mut bodies = self.registered.borrow().get(&name).cloned().unwrap_or_default();
        bodies.extend(self.wild.borrow().iter().cloned());
        if bodies.is_empty() || self.tjs.dynamic_handlers {
            self.note(|| format!("[{name}] unknown tag"));
            return Out::next(s.opaque());
        }
        let mut out = Out::default();
        for body in bodies {
            let o = self.invoke(&body, Frame::of(tag), s.clone(), cur, depth);
            join(&mut out.next, o.next);
            join(&mut out.ret, o.ret);
            out.edges.extend(o.edges);
        }
        out
    }

    fn invoke(&self, body: &Program, frame: Frame, s: Abs, cur: &str, depth: usize) -> Out {
        if depth > MAX_DEPTH {
            return Out::next(s.opaque());
        }
        let caller = s.mp.clone();
        let mut out = self.run(body, 0, Abs { win: s.win, mp: frame }, cur, false, depth + 1);
        for state in out.next.iter_mut().chain(out.ret.iter_mut()).chain(out.edges.iter_mut().map(|e| &mut e.state)) {
            state.mp = caller.clone();
        }
        out
    }

    /// A [call]: the state when the subroutine returns.
    fn call(&self, storage: &str, label: &str, s: Abs, depth: usize) -> Out {
        let start = self.program(storage).and_then(|p| if label.is_empty() { Some((p, 0)) } else { p.labels.get(label).copied().map(|i| (p, i)) });
        let Some((program, start)) = start.filter(|_| depth <= MAX_DEPTH) else { return Out::next(s.opaque()) };
        let o = self.run(&program, start, s.clone(), storage, true, depth + 1);
        let mut next = o.ret;
        // fell off the end, or went to another script that returns in its own time
        if o.next.is_some() || o.edges.iter().any(|e| e.goto) {
            join(&mut next, Some(s.opaque()));
        }
        let edges = o.edges.into_iter().map(|e| Edge { goto: false, ..e }).collect();
        Out { next, ret: None, edges }
    }

    fn define(&self, tag: &Tag, body: &Rc<Program>, mp: &Frame) {
        let Some(name) = tag.attrs.get("name") else { return };
        let name = match name.strip_prefix('%') {
            Some(key) => mp.get(key.split('|').next().unwrap_or(key)).text(),
            None if name.starts_with('&') => None,
            None => Some(name.clone()),
        };
        match name.map(|n| n.to_ascii_lowercase()) {
            Some(n) if self.macros.contains_key(&n) => {}
            Some(n) => {
                let mut registered = self.registered.borrow_mut();
                let bodies = registered.entry(n).or_default();
                if !bodies.iter().any(|b| Rc::ptr_eq(b, body)) {
                    bodies.push(body.clone());
                }
            }
            None => {
                let mut wild = self.wild.borrow_mut();
                if !wild.iter().any(|b| Rc::ptr_eq(b, body)) {
                    wild.push(body.clone());
                }
            }
        }
    }

    /// Runs a body from `start` to its end or its [return]s. `own`: the body is the script `cur`,
    /// so its labels are jump targets.
    fn run(&self, program: &Program, start: usize, entry: Abs, cur: &str, own: bool, depth: usize) -> Out {
        fn arrive(seen: &mut HashMap<usize, Abs>, work: &mut BTreeSet<usize>, pc: usize, s: Abs) {
            match seen.get_mut(&pc) {
                Some(old) => {
                    let before = old.clone();
                    old.join(&s);
                    if *old != before {
                        work.insert(pc);
                    }
                }
                None => {
                    seen.insert(pc, s);
                    work.insert(pc);
                }
            }
        }
        let give_up = |mut out: Out| {
            self.note(|| format!("gave up in {cur}"));
            let lost = entry.clone().opaque();
            out.next = Some(lost.clone());
            out.ret = Some(lost);
            out
        };
        let mut out = Out::default();
        let mut seen: HashMap<usize, Abs> = HashMap::new();
        let mut work: BTreeSet<usize> = BTreeSet::new();
        arrive(&mut seen, &mut work, start, entry.clone());
        let mut steps = 0;
        while let Some(pc) = work.pop_first() {
            steps += 1;
            if steps > MAX_STEPS {
                return give_up(out);
            }
            let s = seen[&pc].clone();
            let Some(op) = program.ops.get(pc) else {
                join(&mut out.next, Some(s));
                continue;
            };
            match op {
                Op::Label(_) => arrive(&mut seen, &mut work, pc + 1, s),
                Op::Def(tag, body) => {
                    self.define(tag, body, &s.mp);
                    arrive(&mut seen, &mut work, pc + 1, s);
                }
                Op::Text => {
                    let mut s = s;
                    s.win.text_consumed();
                    arrive(&mut seen, &mut work, pc + 1, s);
                }
                Op::Opaque => arrive(&mut seen, &mut work, pc + 1, s.opaque()),
                Op::Script(code) => arrive(&mut seen, &mut work, pc + 1, self.script(s, code)),
                Op::Tag(tag) => {
                    let name = tag.name.to_ascii_lowercase();
                    if prog::control(&name) {
                        if !program.balanced {
                            return give_up(out);
                        }
                        match name.as_str() {
                            "if" | "ignore" => {
                                let clauses = &program.clauses[&pc];
                                let mut rest = Some(s);
                                for at in std::iter::once(pc).chain(clauses[..clauses.len() - 1].iter().copied()) {
                                    let Some(mut s) = rest.take() else { break };
                                    let Op::Tag(clause) = &program.ops[at] else { unreachable!() };
                                    let mut test = if clause.name.eq_ignore_ascii_case("else") {
                                        Some(true)
                                    } else {
                                        match self.bind(clause, &s.mp) {
                                            Some(bound) => self.test(&mut s, bound.attrs.get("exp")),
                                            None => {
                                                s = s.opaque();
                                                None
                                            }
                                        }
                                    };
                                    if name == "ignore" {
                                        test = test.map(|t| !t);
                                    }
                                    if test != Some(false) {
                                        arrive(&mut seen, &mut work, at + 1, s.clone());
                                    }
                                    if test != Some(true) {
                                        rest = Some(s);
                                    }
                                }
                                if let Some(s) = rest {
                                    arrive(&mut seen, &mut work, *clauses.last().unwrap(), s);
                                }
                            }
                            "elsif" | "else" => arrive(&mut seen, &mut work, program.end[&pc], s),
                            _ => arrive(&mut seen, &mut work, pc + 1, s),
                        }
                        continue;
                    }
                    let o = self.exec(s, tag, cur, depth);
                    if let Some(n) = o.next {
                        arrive(&mut seen, &mut work, pc + 1, n);
                    }
                    join(&mut out.ret, o.ret);
                    for e in o.edges {
                        if own && e.goto && (e.storage.is_empty() || same_storage(&e.storage, cur)) {
                            let to = if e.label.is_empty() { Some(0) } else { program.labels.get(&e.label).copied() };
                            if let Some(to) = to {
                                arrive(&mut seen, &mut work, to, e.state);
                                continue;
                            }
                        }
                        out.edges.push(e);
                    }
                }
            }
        }
        out
    }
}

struct Branch {
    remaining: Live,
    finished: Live,
}

/// The windows along one script as ks.rs reads it, line by line.
pub(super) struct PathState<'g> {
    name: String,
    game: Option<&'g Game<'g>>,
    live: Live,
    branches: Vec<Branch>,
    pub edges: HashMap<String, Entries>,
}

impl<'g> PathState<'g> {
    pub fn new(name: &str, game: Option<&'g Game<'g>>, entries: &Entries) -> Self {
        let game = game.filter(|g| !g.canvas.contains(&0));
        let live = entries.get("").map(|w| Abs { win: w.clone(), mp: Frame::unknown() });
        Self { name: name.to_lowercase(), game, live, branches: Vec::new(), edges: HashMap::new() }
    }
    pub fn label(&mut self, label: &str, entries: &Entries) {
        for key in [label, "*"] {
            let mut found: Vec<Windows> = entries.get(key).cloned().into_iter().collect();
            found.extend(self.edges.get(&self.name).and_then(|map| map.get(key)).cloned());
            for w in found {
                join(&mut self.live, Some(Abs { win: w, mp: Frame::unknown() }));
            }
        }
    }
    pub fn layout(&self) -> Option<LineLayout> {
        self.live.as_ref()?.win.layout()
    }
    pub fn text_consumed(&mut self) {
        if let Some(s) = &mut self.live {
            s.win.text_consumed();
        }
    }
    pub fn opaque(&mut self) {
        self.live = self.live.take().map(Abs::opaque);
    }
    pub fn script(&mut self, code: &str) {
        if let (Some(game), Some(s)) = (self.game, self.live.take()) {
            self.live = Some(game.script(s, code));
        }
    }

    fn test(&self, game: &Game, s: &mut Abs, tag: &Tag) -> Option<bool> {
        match game.bind(tag, &s.mp) {
            Some(bound) => game.test(s, bound.attrs.get("exp")),
            None => {
                *s = s.clone().opaque();
                None
            }
        }
    }

    pub fn tag(&mut self, tag: &Tag) {
        let Some(game) = self.game else { return };
        let name = tag.name.to_ascii_lowercase();
        match name.as_str() {
            "if" | "ignore" => {
                let mut live = self.live.take();
                let test = live.as_mut().and_then(|s| self.test(game, s, tag)).map(|v| v == (name == "if"));
                let rest = if test == Some(true) { None } else { live.clone() };
                self.live = if test == Some(false) { None } else { live };
                self.branches.push(Branch { remaining: rest, finished: None });
                return;
            }
            "else" | "elsif" => {
                let Some(mut b) = self.branches.pop() else {
                    self.opaque();
                    return;
                };
                join(&mut b.finished, self.live.take());
                let mut next = b.remaining.take();
                let test = if name == "else" { Some(true) } else { next.as_mut().and_then(|s| self.test(game, s, tag)) };
                self.live = if test == Some(false) { None } else { next.clone() };
                b.remaining = if test == Some(true) { None } else { next };
                self.branches.push(b);
                return;
            }
            "endif" | "endignore" => {
                if let Some(b) = self.branches.pop() {
                    join(&mut self.live, b.remaining);
                    join(&mut self.live, b.finished);
                } else {
                    self.opaque();
                }
                return;
            }
            _ => {}
        }
        let Some(s) = self.live.take() else { return };
        let out = game.exec(s, tag, &self.name, 0);
        self.live = out.next;
        for e in out.edges {
            let dest = if e.storage.is_empty() { self.name.clone() } else { e.storage };
            insert(self.edges.entry(dest).or_default(), &e.label, &e.state.win);
        }
    }
}
