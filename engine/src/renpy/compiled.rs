// SPDX-License-Identifier: GPL-3.0-or-later
use super::{fields, menu_visibility, source, Arm, Document, Event, Say};
use serde::Deserialize;

#[derive(Default, Deserialize)]
#[serde(default)]
struct Node {
    op: String, at: usize, who: String, what: String, identifier: String,
    language: String, varname: String, source: String, old: String, new: String,
    args: fields::Args,
    set: Option<String>,
    line: String, target: String, block: Vec<Node>, branches: Vec<Vec<Node>>, items: Vec<Item>,
}

#[derive(Deserialize)]
struct Item { caption: String, #[serde(default)] condition: String, body: Option<Vec<Node>> }

fn walk(nodes: &[Node], doc: &mut Document, lang: &str, id: &str) {
    let mut audio=None;
    for n in nodes {
        // Localized units can contain their own actions. Never leak their
        // menus, jumps, or name definitions into the base story's state.
        if doc.rich && !lang.is_empty() && !matches!(n.op.as_str(),"Say"|"TranslateSay"|"UserStatement"|"Translate"|"TranslateString") {
            audio=None;
            continue;
        }
        match n.op.as_str() {
            "If" if doc.rich => {
                for (i,branch) in n.branches.iter().enumerate() {
                    doc.events.push(if i==0 {Event::EnterIf} else {Event::Boundary});
                    walk(branch,doc,lang,id);
                }
                doc.events.push(Event::Boundary);
            }
            "Python" if doc.rich => doc.events.push(Event::Boundary),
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
                let who=if doc.rich {
                    fields::literal(&n.who).map(|name|format!("={name}")).unwrap_or_else(||n.who.clone())
                } else {n.who.clone()};
                let line = Say { at:n.at, who, text:n.what.clone(), id:id.into(), args:n.args.clone(), audio:audio.take(), ..Default::default() };
                if lang.is_empty() { doc.events.push(Event::Say(line)); }
                else { doc.translations.push((lang.into(),line)); }
            }
            "Define" => doc.character(&n.varname,&n.source),
            "TranslateString" => doc.strings.push((n.language.clone(), n.old.clone(), n.new.clone())),
            "UserStatement" if n.line.trim()=="nvl clear" && (!doc.rich || lang.is_empty()) => doc.events.push(Event::NvlClear),
            "UserStatement" if doc.rich => {
                if let Some(event)=fields::voice(&n.line) {
                    if lang.is_empty() {doc.events.push(Event::Voice(event));}
                    else {audio=event;}
                }
            }
            "UserStatement" => if let Some(v) = source::voice(&n.line) { doc.events.push(Event::Voice(Some((v,true)))); },
            "Menu" => {
                let mut options = Vec::new();
                let mut visible_bodies = Vec::new();
                let mut partial = false;
                for (index,item) in n.items.iter().enumerate() {
                    if let Some(body) = &item.body {
                        let visible = menu_visibility(&item.condition);
                        if visible == Some(false) { continue; }
                        partial |= visible.is_none();
                        let target = body.first().filter(|n| n.op=="Jump" && !n.target.is_empty()).map(|n|n.target.clone());
                        options.push(Arm {
                            label:item.caption.clone(),
                            target,
                            condition:visible.is_none().then(||item.condition.trim().into()),
                            selection:Some(index as u64),
                        });
                        visible_bodies.push(body);
                    } else if !item.caption.is_empty() {
                        doc.events.push(Event::Say(Say { at:n.at,text:item.caption.clone(),caption:true,..Default::default() }));
                    }
                }
                doc.events.push(Event::Menu(n.at,options,partial,n.set.clone()));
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

pub(super) fn document(data: &[u8],rich:bool) -> Result<Document,serde_json::Error> {
    let nodes:Vec<Node> = serde_json::from_slice(data)?;
    let mut doc = Document {rich,..Default::default()};
    walk(&nodes, &mut doc, "", "");
    Ok(doc)
}
