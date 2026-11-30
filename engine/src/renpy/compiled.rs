// SPDX-License-Identifier: GPL-3.0-or-later
use super::{source, Document, Event, Say};
use serde::Deserialize;

#[derive(Default, Deserialize)]
#[serde(default)]
struct Node {
    op: String, at: usize, who: String, what: String, identifier: String,
    language: String, varname: String, source: String, old: String, new: String,
    line: String, target: String, block: Vec<Node>, branches: Vec<Vec<Node>>, items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item { caption: String, body: Option<Vec<Node>> }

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
            "Define" => if let Some(name) = source::character(&n.source) { doc.cast.insert(n.varname.clone(),name); },
            "TranslateString" => doc.strings.push((n.language.clone(), n.old.clone(), n.new.clone())),
            "UserStatement" => if let Some(v) = source::voice(&n.line) { doc.events.push(Event::Voice(v)); },
            "Menu" => {
                let mut options = Vec::new();
                for item in &n.items {
                    if let Some(body) = &item.body {
                        let target = body.first().filter(|n| n.op=="Jump" && !n.target.is_empty()).map(|n|n.target.clone());
                        options.push((item.caption.clone(),target));
                    } else if !item.caption.is_empty() {
                        doc.events.push(Event::Say(Say { at:n.at,text:item.caption.clone(),..Default::default() }));
                    }
                }
                doc.events.push(Event::Menu(n.at,options));
                for body in n.items.iter().filter_map(|item|item.body.as_ref()) {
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
