// SPDX-License-Identifier: GPL-3.0-or-later
//! A KAG script in the order the conductor runs it: labels, tags, text, script blocks and macro
//! definitions. ks.rs reads the text itself; this form is for following calls and macros.

use super::ks::{parse_tag, tags_in, Tag};
use std::collections::HashMap;
use std::rc::Rc;

#[derive(Debug)]
pub(super) enum Op {
    Label(String),
    Tag(Tag),
    /// Characters written to the current message layer.
    Text,
    /// TJS between `[iscript]` and `[endscript]`.
    Script(String),
    /// `[macro name=…] … [endmacro]`: running it defines the macro.
    Def(Tag, Rc<Program>),
    /// A tag continued over several lines, which the reader does not follow.
    Opaque,
}

#[derive(Debug, Default)]
pub(super) struct Program {
    pub ops: Vec<Op>,
    pub labels: HashMap<String, usize>,
    /// `if` / `ignore` → its `elsif` and `else` tags, then its closing tag.
    pub clauses: HashMap<usize, Vec<usize>>,
    /// `elsif` / `else` → the closing tag of its `if`.
    pub end: HashMap<usize, usize>,
    /// Every conditional is closed in this body.
    pub balanced: bool,
}

pub(super) fn control(name: &str) -> bool {
    matches!(name, "if" | "elsif" | "else" | "endif" | "ignore" | "endignore")
}

pub(super) fn parse(text: &str) -> Program {
    let mut outer: Vec<Op> = Vec::new();
    let mut def: Option<(Tag, Vec<Op>)> = None;
    let mut script: Option<String> = None;
    let mut continued = false;
    for raw in text.split('\n') {
        let line = raw.trim_matches(|c: char| c == '\r' || c == ' ' || c == '\t');
        let ops = def.as_mut().map_or(&mut outer, |d| &mut d.1);
        if let Some(code) = &mut script {
            let lower = line.to_ascii_lowercase();
            if lower.starts_with("@endscript") || lower.starts_with("[endscript") {
                ops.push(Op::Script(std::mem::take(code)));
                script = None;
            } else {
                code.push_str(raw);
                code.push('\n');
            }
            continue;
        }
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if continued {
            continued = line.ends_with('\\');
            continue;
        }
        if (line.starts_with('@') || line.starts_with('[')) && line.ends_with('\\') {
            ops.push(Op::Opaque);
            continued = true;
            continue;
        }
        if let Some(label) = line.strip_prefix('*') {
            ops.push(Op::Label(label.split('|').next().unwrap_or("").trim().to_string()));
            continue;
        }
        let tags = match line.strip_prefix('@') {
            Some(command) => vec![(0, line.len(), command)],
            None => tags_in(line),
        };
        let mut at = 0;
        for (start, end, body) in tags {
            let ops = def.as_mut().map_or(&mut outer, |d| &mut d.1);
            if !line[at..start].trim().is_empty() {
                ops.push(Op::Text);
            }
            at = end;
            let tag = parse_tag(body);
            match tag.name.to_ascii_lowercase().as_str() {
                "iscript" => script = Some(String::new()),
                "macro" => def = Some((tag, Vec::new())),
                "endmacro" => {
                    if let Some((tag, body)) = def.take() {
                        outer.push(Op::Def(tag, Rc::new(structure(body))));
                    }
                }
                _ => ops.push(Op::Tag(tag)),
            }
        }
        if !line[at..].trim().is_empty() {
            def.as_mut().map_or(&mut outer, |d| &mut d.1).push(Op::Text);
        }
    }
    structure(outer)
}

fn structure(ops: Vec<Op>) -> Program {
    let mut p = Program { balanced: true, ..Program::default() };
    let mut open: Vec<(usize, Vec<usize>)> = Vec::new();
    for (i, op) in ops.iter().enumerate() {
        match op {
            Op::Label(l) => {
                p.labels.entry(l.clone()).or_insert(i);
            }
            Op::Tag(t) => match t.name.to_ascii_lowercase().as_str() {
                "if" | "ignore" => open.push((i, Vec::new())),
                "elsif" | "else" => match open.last_mut() {
                    Some(o) => o.1.push(i),
                    None => p.balanced = false,
                },
                "endif" | "endignore" => match open.pop() {
                    Some((at, mut clauses)) => {
                        for &c in &clauses {
                            p.end.insert(c, i);
                        }
                        clauses.push(i);
                        p.clauses.insert(at, clauses);
                    }
                    None => p.balanced = false,
                },
                _ => {}
            },
            _ => {}
        }
    }
    p.balanced &= open.is_empty();
    p.ops = ops;
    p
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn labels_conditionals_scripts_and_definitions() {
        let p = parse("*start|入口\n[if exp=\"mp.a\"]はい[elsif exp=\"mp.b\"][eval exp=\"x\"][else]いいえ[endif]\n[iscript]\nvar a = 1;\n[endscript]\n[macro name=%name]\n[char_disp * name=%tagname]\n[endmacro]\n@jump target=*start");
        assert_eq!(p.labels.get("start"), Some(&0));
        assert!(p.balanced);
        let at_if = 1;
        assert_eq!(p.clauses[&at_if].len(), 3);
        let end = *p.clauses[&at_if].last().unwrap();
        assert_eq!(p.end[&p.clauses[&at_if][0]], end);
        assert!(p.ops.iter().any(|o| matches!(o, Op::Script(code) if code.contains("var a = 1;"))));
        let Some(Op::Def(tag, body)) = p.ops.iter().find(|o| matches!(o, Op::Def(..))) else { panic!() };
        assert_eq!(tag.attrs["name"], "%name");
        assert!(matches!(&body.ops[0], Op::Tag(t) if t.name == "char_disp"));
        assert!(matches!(p.ops.last(), Some(Op::Tag(t)) if t.name == "jump"));
    }
}
