// SPDX-License-Identifier: GPL-3.0-or-later
//! The layout editor emits object declarations and scoped setup commands.
//! Only a declared msg object presents a message. Image and button objects
//! use the same load/position commands and must not become lines.
use super::display;
use crate::model::{Line, LineLayout, MessageWindow};
use std::collections::{HashMap, HashSet};

#[derive(Default)]
struct Scope<'a> {
    name: &'a str,
    origin: Option<(i32, i32)>,
    area: Option<(i32, i32, u32, u32)>,
    output: Option<(usize, &'a str)>,
}

fn area(raw: &str) -> Option<(i32, i32, u32, u32)> {
    let mut values = raw.split(',').map(str::trim);
    let x = values.next()?.parse().ok()?;
    let y = values.next()?.parse().ok()?;
    let w = values.next()?.parse().ok()?;
    let h = values.next()?.parse().ok()?;
    (values.next().is_none() && w != 0 && h != 0).then_some((x, y, w, h))
}

fn origin(raw: &str) -> Option<(i32, i32)> {
    let mut values = raw.split(',').map(str::trim);
    let x = values.next()?.parse().ok()?;
    let y = values.next()?.parse().ok()?;
    let _order = values.next()?.parse::<i32>().ok()?;
    values.next().is_none().then_some((x, y))
}

impl Scope<'_> {
    fn caption(self, canvas: [u32; 2]) -> Option<(usize, Line)> {
        let (pos, text) = self.output?;
        let mut row = display(text, true);
        if row.text.is_empty() { return None; }
        let mut window = MessageWindow { id: Some(self.name.into()), ..Default::default() };
        if let Some((x, y)) = self.origin {
            window.x = Some(x);
            window.y = Some(y);
            window.kind = Some("custom".into());
            // The local text rectangle is distinct from the dimensions of
            // the object loaded by \l. The latter remain unknown.
            if let Some((dx, dy, w, h)) = self.area {
                if !canvas.contains(&0) {
                    if let (Some(x), Some(y)) = (x.checked_add(dx), y.checked_add(dy)) {
                        row.layout = Some(LineLayout {
                            client: canvas, x, y, w, h, size: row.size, step: None, align: None,
                        });
                    }
                }
            }
        }
        row.window = Some(window);
        Some((pos, row))
    }
}

pub(super) fn captions(source: &str) -> HashMap<usize, Line> {
    let mut rows = HashMap::new();
    let mut canvas = [0, 0];
    let mut messages = HashSet::new();
    let mut scope: Option<Scope> = None;
    for (i, raw) in source.lines().map(str::trim).enumerate() {
        if let Some(w) = raw.strip_prefix("//BackGroundWidth=") {
            canvas[0] = w.parse().unwrap_or(0);
        } else if let Some(h) = raw.strip_prefix("//BackGroundHeight=") {
            canvas[1] = h.parse().unwrap_or(0);
        } else if raw.is_empty() || raw.starts_with("//") || raw.starts_with(';') {
            continue;
        } else if let Some(decl) = raw.strip_prefix(r"\gvar,") {
            scope = None;
            if let Some((kind, name)) = decl.split_once(',') {
                messages.remove(name);
                if kind == "msg" && !name.is_empty() && !name.contains([',','[',']']) {
                    messages.insert(name);
                }
            }
        } else if let Some(name) = raw.strip_prefix(r"\del,") {
            messages.remove(name);
            scope = None;
        } else if let Some(name) = raw.strip_prefix(r"\scp,") {
            scope = messages.contains(name).then(||Scope { name, ..Default::default() });
        } else if raw == r"\e" {
            if let Some((pos, line)) = scope.take().and_then(|s|s.caption(canvas)) {
                rows.insert(pos, line);
            }
        } else if let Some(obj) = &mut scope {
            if let Some(v) = raw.strip_prefix(r"\ts,") {
                obj.area = area(v);
            } else if let Some(v) = raw.strip_prefix(r"\p,") {
                obj.origin = origin(v);
            } else if let Some(text) = super::quoted(raw, r"\o,").filter(|_|obj.output.is_none()) {
                obj.output = Some((i, text));
            } else if !raw.starts_with(r"\l,") {
                // No cross-branch inference or multi-write object simulation.
                scope = None;
            }
        }
    }
    rows
}
