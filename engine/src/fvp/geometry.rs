// SPDX-License-Identifier: GPL-3.0-or-later
//! Static FVP text primitives. A primitive can move with its parent group.
//! These are candidate local setups, never the active LineLayout or permission to hide.
use super::{decode, parameter, roles, syscalls, u32_at, Op, Roles};
use serde::Serialize;
use std::collections::{BTreeSet, HashMap, HashSet};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Analysis {
    local_surfaces: BTreeSet<Surface>,
}

#[derive(Serialize, PartialOrd, Ord, Eq, PartialEq)]
struct Surface {
    role: &'static str,
    buffer: i32,
    primitive: i32,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    setup: usize,
}

type Sys<'a> = &'a [(&'a str, u8)];
type Calls<'a> = HashMap<usize, Vec<(&'a [Op], usize)>>;
type Labels = HashMap<i32, Option<&'static str>>;

fn syscall(op: Op, sys: Sys, name: &str, argc: u8) -> bool {
    op.tag == 3 && sys.get(op.arg) == Some(&(name, argc))
}

fn mark(labels: &mut Labels, id: i32, role: &'static str) {
    if (0..32).contains(&id) {
        let old = labels.entry(id).or_insert(Some(role));
        if *old != Some(role) {
            *old = None;
        }
    }
}

// HistoryGet(1, entry) -> local, then TextPrint(base + row, local).
// A history write, actor name or voice field does not draw the backlog.
fn history(f: &[Op], sys: Sys, calls: &Calls, labels: &mut Labels) {
    let Some(sites) = calls.get(&f[0].at) else { return };
    let Some(read) = f.windows(5).find(|w| {
        w[0].integer() == Some(1) && parameter(w[1], 2) == Some(1)
            && syscall(w[2], sys, "HistoryGet", 2) && w[3].tag == 20 && w[4].tag == 22
    }) else { return };
    let Some(print) = f.windows(3).find(|w| {
        w[0].tag == 16 && w[1].tag == 16 && w[1].arg == read[4].arg
            && syscall(w[2], sys, "TextPrint", 2)
    }) else { return };
    let Some(index) = f.windows(4).find(|w| {
        w[0].integer().is_some() && parameter(w[1], 2) == Some(0) && w[2].tag == 26
            && w[3].tag == 22 && w[3].arg == print[0].arg
    }) else { return };
    if index[3].arg == read[4].arg || read[4].at >= print[0].at || index[3].at >= print[0].at
        || f.iter().any(|o| o.tag == 22 && o.at < print[0].at
            && (o.arg == read[4].arg && o.at > read[4].at || o.arg == index[3].arg && o.at > index[3].at)) {
        return;
    }
    let Some(base) = index[0].integer().filter(|n| (0..32).contains(n)) else { return };
    for &(caller, pos) in sites {
        if pos < 2 || !matches!(caller[pos-1].tag, 8..=16) { continue; }
        let row = caller[pos-2];
        if let Some(slot) = row.integer() {
            if (0..32).contains(&slot) { mark(labels, base+slot, "backlog"); }
        } else if row.tag == 16 {
            // Circular list: row += 1; if row >= capacity { row = 0; }
            let tail = &caller[pos+1..caller.len().min(pos+65)];
            let Some(w) = tail.windows(10).find(|w| w[3].tag == 22 && w[3].arg == row.arg)
                else { continue };
            if w[0].tag == 16 && w[0].arg == row.arg && w[1].integer() == Some(1)
                    && w[2].tag == 26
                    && w[4].tag == 16 && w[4].arg == row.arg && w[6].tag == 37
                    && w[7].tag == 7 && w[7].arg == w[9].end
                    && w[8].integer() == Some(0) && w[9].tag == 22 && w[9].arg == row.arg
            {
                if let Some(n) = w[5].integer().filter(|n| (1..=32-base).contains(n)) {
                    for slot in 0..n { mark(labels, base+slot, "backlog"); }
                }
            }
        }
    }
}

fn identify(f: &[Op], sys: Sys, roles: &Roles, calls: &Calls, labels: &mut Labels) {
    let addr = f[0].at;
    let argc = f[0].arg & 255;
    if argc == 2 { history(f, sys, calls, labels); }
    let role = if roles.displayed_plates.contains(&addr) {
        "name"
    } else if roles.options.contains(&addr) && calls.get(&addr)
        .is_some_and(|sites| sites.iter().any(|(caller, _)| roles.story.contains(&caller[0].at))) {
        "choice"
    } else {
        return;
    };
    // Only a print of the first argument's exact destination, not neighbouring UI.
    let mut destinations = HashSet::new();
    for w in f.windows(3) {
        if w[1].tag == 21 {
            destinations.remove(&w[1].arg);
            if parameter(w[0], argc) == Some(0) { destinations.insert(w[1].arg); }
        }
        if w[1].tag != 15 || !syscall(w[2], sys, "TextPrint", 2) { continue; }
        let Some(id) = w[0].integer() else { continue };
        if destinations.contains(&w[1].arg) { mark(labels, id, role); }
    }
}

// Consume one postfix constant. Unknown expressions must not shift the rest
// of the arguments or turn into NIL defaults.
fn scalar(ops: &mut &[Op], args: &[Option<i32>], depth: u8) -> Option<i32> {
    let (op, rest) = ops.split_last()?;
    *ops = rest;
    match op.tag {
        16 => *args.get(parameter(*op, args.len())?)?,
        25..=28 if depth > 0 => {
            let b = scalar(ops, args, depth-1)?;
            if op.tag == 25 { return b.checked_neg(); }
            let a = scalar(ops, args, depth-1)?;
            match op.tag {
                26 => a.checked_add(b),
                27 => a.checked_sub(b),
                _ => a.checked_mul(b),
            }
        }
        _ => op.integer(),
    }
}

fn arguments(f: &[Op], mut caller: &[Op]) -> Option<Vec<Option<i32>>> {
    let argc = f[0].arg & 255;
    let mut args = vec![None; argc];
    for arg in args.iter_mut().rev() {
        if caller.last()?.tag == 8 {
            caller = &caller[..caller.len()-1];
            // Only the exact prologue below can supply a missing argument.
        } else {
            *arg = Some(scalar(&mut caller, &[], 16)?);
        }
    }
    // if parameter == NIL { parameter = literal expression; }
    for (i, store) in f.iter().enumerate().filter(|(_,o)| o.tag == 22 && (o.arg as i8) < 0) {
        let index = usize::try_from(store.arg as i8 as i32 + argc as i32 + 1).ok()?;
        let arg = args.get_mut(index)?;
        let mut prefix = &f[..i];
        let default = scalar(&mut prefix, &[], 16)?;
        let [.., load, nil, eq, branch] = prefix else { return None };
        if load.tag != 16 || load.arg != store.arg || nil.tag != 8 || eq.tag != 34
            || branch.tag != 7 || branch.arg != store.end { return None; }
        arg.get_or_insert(default);
    }
    Some(args)
}

fn surface(setup: usize, mut prim: &[Op], mut size: &[Op], args: &[Option<i32>], labels: &Labels) -> Option<Surface> {
    let y = scalar(&mut prim, args, 16)?;
    let x = scalar(&mut prim, args, 16)?;
    let buffer = scalar(&mut prim, args, 16)?;
    let role = (*labels.get(&buffer)?)?;
    let primitive = scalar(&mut prim, args, 16)?;
    let h = scalar(&mut size, args, 16)?;
    let w = scalar(&mut size, args, 16)?;
    if primitive < 0 || w <= 0 || h <= 0 || scalar(&mut size, args, 16)? != buffer { return None; }
    Some(Surface {role, buffer, primitive, x, y, w, h, setup})
}

/// Opt-in offline analysis. Do not project any of these rectangles onto a
/// running game: branches may rebind a surface, scroll it or hide the group.
pub fn classify(b: &[u8]) -> Option<Analysis> {
    let end = u32_at(b, 0)?;
    let sys = syscalls(b, end)?;
    let code = decode(b, end)?;
    let roles = roles(b, &code, &sys, true)?;
    let funcs = code.chunk_by(|_, next| next.tag != 1).filter(|f| f[0].tag == 1).collect::<Vec<_>>();
    let mut calls = Calls::new();
    for &f in &funcs {
        for (i, op) in f.iter().enumerate().filter(|(_,o)| o.tag == 2) {
            calls.entry(op.arg).or_default().push((f,i));
        }
    }
    let mut labels = Labels::new();
    for (&addr, presentation) in &roles.presentation {
        if calls.contains_key(&addr) { mark(&mut labels, presentation.id, "line"); }
    }
    for &f in &funcs { identify(f, &sys, &roles, &calls, &mut labels); }
    let mut local_surfaces = BTreeSet::new();
    for &f in &funcs {
        let mut prim = None;
        for (i, op) in f.iter().enumerate() {
            if syscall(*op, &sys, "PrimSetText", 4) {
                prim = Some(i);
            } else if matches!(op.tag, 4..=7) {
                prim = None;
            } else if syscall(*op, &sys, "TextBuff", 3) {
                let Some(at) = prim.take() else { continue };
                let resolve = |args: &[Option<i32>]| surface(f[at].at, &f[..at], &f[at+1..i], args, &labels);
                if let Some(s) = resolve(&[]) {
                    local_surfaces.insert(s);
                } else if matches!(f[0].arg & 255, 1..=5) && i < 128 {
                    // Only expand small setup prologues. General scripts can
                    // change their arguments in unrelated control flow.
                    for &(caller, pos) in calls.get(&f[0].at).into_iter().flatten() {
                        if let Some(s) = arguments(&f[..i], &caller[..pos]).and_then(|args| resolve(&args)) {
                            local_surfaces.insert(s);
                        }
                    }
                }
            }
        }
    }
    Some(Analysis {local_surfaces})
}
