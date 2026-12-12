// SPDX-License-Identifier: GPL-3.0-or-later
//! Two CP932 service tables with an EXTRA section. The initial count and
//! an individual call number alone are both ambiguous in other formats.
use super::{compose, Actor, Kind, Line, Program};

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Dialect { Func69, Func6f }

pub(super) fn detect(p:&Program) -> Option<Dialect> {
    let mut profile = None;
    for i in 4..p.code.len()/8 {
        let Some((7,id)) = p.op(i) else { continue };
        if !p.pushed(i-4,1) || !p.pushed(i-2,1) { continue; }
        let table = match id {
            0x40069 => Dialect::Func69,
            0x4006f => Dialect::Func6f,
            // Reject malformed notifications at the call site, not as a
            // second message-table signature.
            _ if Dialect::Func69.notification(id) || Dialect::Func6f.notification(id) => continue,
            _ => return None,
        };
        if profile.is_some_and(|known|known!=table) { return None; }
        profile = Some(table);
    }
    profile
}

#[cfg(test)]
mod tests {
    use super::{compose,Dialect::*};

    #[test]
    fn typed_operands_do_not_extend_into_the_next_string() {
        let row=compose(&["@v00000001x","ABC🌙@m02雨","@k"],true,Some(Func6f)).unwrap();
        assert_eq!(row.voice.as_deref(),Some("00000001x"));
        assert_eq!(row.text,"ABC🌙雨");
        assert_eq!((row.controls[0].at,row.controls[1].at),(5,6));
        let hyphen=compose(&["@v00000001-台詞"],true,Some(Func6f)).unwrap();
        assert_eq!(hyphen.text,"-台詞");
        assert_eq!(hyphen.voice.as_deref(),Some("00000001"));
        assert!(compose(&["@v00000001xABC雨"],true,Some(Func6f)).is_none());
        assert!(compose(&["@v12345678_b雨"],true,Some(Func69)).is_none());
        assert!(compose(&["@r空@そら@n"],true,Some(Func69)).is_none());
    }

    #[test]
    fn malformed_operands_are_not_raw_controls() {
        for (profile,bad) in [
            (Func69,"@s001雨"),(Func69,"@s00125雨"),(Func69,"@i12雨"),
            (Func6f,"@m---雨"),(Func6f,"@s1200雨"),(Func6f,"@i120雨"),
            (Func6f,"@t123雨"),(Func6f,"@v1234567雨"),(Func6f,"@v123456789雨"),
        ] {assert!(compose(&[bad],true,Some(profile)).is_none());}
        assert!(compose(&["@m0","4台詞","@k"],true,Some(Func6f)).is_none());
        assert!(compose(&["@n","台詞","@k"],true,Some(Func6f)).is_none());
    }
}

impl Program<'_> {
    // Exactly one literal operand for this typed push. Repeated zero
    // opcodes also occur in expressions; they are not a row of constants.
    pub(super) fn pushed(&self, base: usize, kind: usize) -> bool {
        !base.checked_sub(1).and_then(|i|self.op(i)).is_some_and(|p|p.0==0) &&
        matches!(self.op(base), Some((0,n)) if kind!=1 || n<self.strings.len()) &&
        self.op(base+1)==Some((5,kind))
    }

    fn operand_string(&self, at:usize, op:usize, arg:usize) -> Option<String> {
        if self.op(at+1)?!=(op,arg) {return None;}
        self.literal(at)
    }
}

impl Dialect {
    pub(super) fn message(self) -> usize {
        match self { Self::Func69=>0x40069, Self::Func6f=>0x4006f }
    }

    pub(super) fn continuation(self) -> usize {
        match self { Self::Func69=>0x1006a, Self::Func6f=>0x10071 }
    }

    pub(super) fn selection(self) -> usize {
        match self { Self::Func69=>0x30062, Self::Func6f=>0x30066 }
    }

    pub(super) fn notification(self, call: usize) -> bool {
        matches!(call,0x20023|0x20015|0x10017) ||
            call==match self {Self::Func69=>0x2006e,Self::Func6f=>0x20075}
    }

    pub(super) fn notice(self, p:&Program, i:usize, call:usize) -> Option<Line> {
        let start = i.checked_sub(2*(call>>16))?;
        let mut text = None;
        for at in (start..i).step_by(2) {
            if p.pushed(at,1) && text.is_none() { text = Some(p.string_arg(at)?); }
            else if !p.pushed(at,0) { return None; }
        }
        let mut row = compose(&[&text?],true,Some(self))?;
        row.kind = Some(Kind::System);
        Some(row)
    }

    pub(super) fn option(self, p:&Program, i:usize) -> Option<Line> {
        let start = i.checked_sub(6)?;
        if !p.pushed(start,0) || !p.pushed(start+2,1) || !p.pushed(start+4,0) {return None;}
        compose(&[&p.string_arg(start+2)?],true,Some(self))
    }

    // The runtime concatenates a control prefix, the message and a
    // control suffix. Read all three operands separately. A dangling
    // marker cannot consume the beginning of the next string.
    pub(super) fn composite(self,p:&Program,i:usize) -> Option<(Actor,Line)> {
        let base = i.checked_sub(12)?;
        if !p.pushed(base,1) || p.op(base+6)?!=(9,1) || p.op(base+7)?!=(4,0)
            || p.op(base+10)?!=(9,1) || p.op(base+11)?!=(5,1) {return None;}
        let actor = Actor::new(&p.string_arg(base)?,true);
        let prefix = p.operand_string(base+2,4,0)?;
        let body = p.operand_string(base+4,6,1)?;
        let suffix = p.operand_string(base+8,6,1)?;
        let row = compose(&[&prefix,&body,&suffix],true,Some(self))?;
        Some((actor,row))
    }

    // Voice archive stems, including the suffix. A longer ASCII word
    // does not prove a boundary between the file id and the message.
    pub(super) fn voice(self, raw:&str) -> bool {
        match self {
            Self::Func69 => (8..=9).contains(&raw.len()) && raw.bytes().all(|c|c.is_ascii_alphanumeric()),
            Self::Func6f => {
                let Some(digits) = raw.get(..8) else {return false};
                digits.bytes().all(|b|b.is_ascii_digit()) &&
                    (raw.len()==8 || matches!(&raw.as_bytes()[8..],[c]|[b'_',c] if c.is_ascii_alphabetic()))
            }
        }
    }

    pub(super) fn width(self, code:char) -> Option<usize> {
        match (self,code) {
            (_, 'm') | (Self::Func6f, 'i') => Some(2),
            (Self::Func69,'s') => Some(4),
            _ => None,
        }
    }
}
