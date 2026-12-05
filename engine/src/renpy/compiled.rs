// SPDX-License-Identifier: GPL-3.0-or-later
use super::{menu_visibility, source, Document, Event, Say};
use serde::Deserialize;

#[derive(Default, Deserialize)]
#[serde(default)]
struct Node {
    op: String, at: usize, who: String, what: String, identifier: String,
    language: String, varname: String, source: String, old: String, new: String,
    line: String, target: String, block: Vec<Node>, branches: Vec<Vec<Node>>, items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item { caption: String, #[serde(default)] condition: String, body: Option<Vec<Node>> }

fn walk(nodes: &[Node], doc: &mut Document, lang: &str, id: &str) {
    for n in nodes {
        match n.op.as_str() {
            "Label" | "Init" | "If" | "While" => {
                doc.events.push(Event::Boundary);
                walk(&n.block, doc, lang, id);
                for branch in &n.branches { doc.events.push(Event::Boundary); walk(branch, doc, lang, id); }
                doc.events.push(Event::Boundary);
            }
            "Translate" | "TranslateBlock" => walk(&n.block, doc, &n.language, &n.identifier),
            "Say" | "TranslateSay" => {
                let lang = if n.language.is_empty() { lang } else { &n.language };
                let id = if n.identifier.is_empty() { id } else { &n.identifier };
                let line = Say { at:n.at, who:n.who.clone(), text:n.what.clone(), id:id.into(), ..Default::default() };
                if lang.is_empty() { doc.events.push(Event::Say(line)); }
                else { doc.translations.push((lang.into(),line)); }
            }
            "Define" => doc.character(&n.varname,&n.source),
            "TranslateString" => doc.strings.push((n.language.clone(), n.old.clone(), n.new.clone())),
            "UserStatement" if n.line.trim()=="nvl clear" => doc.events.push(Event::NvlClear),
            "UserStatement" => if let Some(v) = source::voice(&n.line) { doc.events.push(Event::Voice(v)); },
            "Menu" => {
                let mut options = Vec::new();
                let mut visible_bodies = Vec::new();
                let mut partial = false;
                for item in &n.items {
                    if let Some(body) = &item.body {
                        let visible = menu_visibility(&item.condition);
                        if visible == Some(false) { continue; }
                        partial |= visible.is_none();
                        let target = body.first().filter(|n| n.op=="Jump" && !n.target.is_empty()).map(|n|n.target.clone());
                        options.push((item.caption.clone(),target));
                        visible_bodies.push(body);
                    } else if !item.caption.is_empty() {
                        doc.events.push(Event::Say(Say { at:n.at,text:item.caption.clone(),..Default::default() }));
                    }
                }
                doc.events.push(Event::Menu(n.at, options, partial));
                for body in visible_bodies {
                    doc.events.push(Event::Boundary); walk(body, doc, lang, id);
                }
                doc.events.push(Event::Boundary);
            }
            "Jump" | "Call" | "Return" => doc.events.push(Event::Boundary),
            _ => {}
        }
    }
}

pub(super) fn document(data: &[u8]) -> Result<Document,serde_json::Error> {
    let nodes:Vec<Node> = serde_json::from_slice(data)?;
    let mut doc = Document::default();
    walk(&nodes, &mut doc, "", "");
    Ok(doc)
}
