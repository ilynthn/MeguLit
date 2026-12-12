// SPDX-License-Identifier: GPL-3.0-or-later
//! Explicit offline choice fields. A button value is a one-based case
//! constant. Its destination is a label or a byte offset in decoded MJO.
use super::{jump, skip_lines, Choice, HashSet, Instruction};

pub(super) fn detailed(
    ops: &[Instruction],
    at: usize,
    entries: &HashSet<usize>,
    mut group: Choice,
) -> Option<Choice> {
    let call = &ops[at];
    let first = at - group.options.len();
    if call.args[1] != 0 || group.options.iter().any(|o| o.text.is_empty())
        || ops[first+1..=at].iter().any(|i| entries.contains(&i.offset)) {
        return None;
    }
    // CALLP displays the menu but drops its return. A following switch
    // therefore cannot dispatch this selection.
    if call.op == 0x810 {
        return Some(group);
    }
    if let Some(cases) = dispatch(ops, at, entries) {
        for (button, target, kind) in cases {
            if button == -1 {
                group.cancel_target = Some(target);
                group.cancel_target_kind = Some(kind);
            } else if button > 0 {
                if let Some(option) = group.options.get_mut((button-1) as usize) {
                    option.selection = Some(button as u64);
                    option.target = Some(target);
                    option.target_kind = Some(kind);
                }
            }
        }
    }
    Some(group)
}

// Some scripts save the result in an unmodified local int (scope bits
// 0x60), pop the assignment result, then load the same slot. A no-argument
// CALLP consumes and returns nothing, so cannot receive a reference to
// that local. Never cross another store or an incoming branch.
fn case_register(ops: &[Instruction], at: usize, entries: &HashSet<usize>) -> Option<usize> {
    let mut pos = skip_lines(ops, at+1);
    let store = ops.get(pos)?;
    if store.op == 0x1b0 && matches!(store.args.as_slice(), [0x60, _, 0..=0x7fff]) {
        pos = skip_lines(ops, pos+1);
        if ops.get(pos)?.op != 0x82f { return None; }
        pos = skip_lines(ops, pos+1);
        let call = ops.get(pos)?;
        if call.op == 0x810 && matches!(call.args.as_slice(), [_, 0, 0]) {
            pos = skip_lines(ops, pos+1);
        }
        let load = ops.get(pos)?;
        if load.op != 0x802 || load.args != store.args { return None; }
        pos = skip_lines(ops, pos+1);
    }
    if ops.get(pos)?.op != 0x830 || ops[at+1..=pos].iter().any(|i| entries.contains(&i.offset)) {
        return None;
    }
    Some(pos)
}

type Arm = (i32, String, &'static str);

fn dispatch(ops: &[Instruction], at: usize, entries: &HashSet<usize>) -> Option<Vec<Arm>> {
    let mut edge = case_register(ops, at, entries)?;
    let mut buttons = HashSet::new();
    let mut arms = Vec::new();
    loop {
        // BR.CASE sets the register. BNE.CASE jumps on a mismatch. Walk
        // those edges rather than searching the script for later cases.
        let pos = skip_lines(ops, jump(ops, edge)?);
        let Some(case) = ops.get(pos).filter(|i| i.op == 0x800) else { break };
        edge = skip_lines(ops, pos+1);
        if !ops.get(edge).is_some_and(|i| i.op == 0x831) { break; }
        let button = case.args[0] as i32;
        if !buttons.insert(button) { return None; }
        let miss = skip_lines(ops, jump(ops, edge)?);
        let body = skip_lines(ops, edge+1);
        if miss == edge || miss == body { return None; }
        let first = ops.get(body)?;
        let next = skip_lines(ops, body+1);
        if first.op == 0x82c {
            let dest = jump(ops, body)?;
            if [body, miss].contains(&skip_lines(ops, dest)) { return None; }
            arms.push((button, ops[dest].offset.to_string(), "byte"));
        } else if first.op == 0x801 && !first.text.is_empty() && next != miss
            && ops.get(next).is_some_and(|i| i.op == 0x835 && i.args == [0x718ef651,1]) {
            arms.push((button, first.text.clone(), "label"));
        } else {
            // An inline arm starts at its first executable instruction.
            // Do not mistake a filename, effect parameter or voice on the
            // stack for an external script label.
            arms.push((button, first.offset.to_string(), "byte"));
        }
    }
    Some(arms)
}
