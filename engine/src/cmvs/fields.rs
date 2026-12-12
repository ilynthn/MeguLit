// SPDX-License-Identifier: GPL-3.0-or-later
//! Optional PS2A facts from the already decoded routine. CVNS uses other commands.
use super::{dword,word,Arg,Flow,Routine,BUTTON,DRAW,LOG,SELECT,WAIT};
use crate::model::{Control,Line,MessageWindow};

#[derive(Default,Clone,Copy)]
pub(in crate::cmvs) struct Presentation {
    window:Option<u32>, rect:Option<(i32,i32,u32,u32)>, cursor:Option<(i32,i32)>,
    size:Option<u32>, color:Option<u32>, wait:bool, history:bool,
    pub(in crate::cmvs) history_only:bool,
}

impl Presentation {
    pub(in crate::cmvs) fn apply(self, line:&mut Line) {
        if let Some(id)=self.window {
            let mut window=MessageWindow{id:Some(id.to_string()),..Default::default()};
            if let Some((x,y,w,h))=self.rect {
                window.x=Some(x);window.y=Some(y);window.w=Some(w);window.h=Some(h);
            }
            line.window=Some(window);
        }
        if let Some((x,y))=self.cursor {
            let mut pen=Control::new(0,"cursor");
            pen.x=Some(x);pen.y=Some(y);
            line.controls.push(pen);
        }
        if self.wait {line.controls.push(Control::new(line.text.encode_utf16().count(),"wait"));}
        if self.history {line.backlog=Some(true);}
        line.size=self.size;
        line.color=self.color.map(|rgb|format!("#{rgb:06x}"));
    }

    // The same routine can route the message through several drawing blocks.
    fn intersect(&mut self, other:Self) {
        if self.window!=other.window {*self=Self::default();return;}
        if self.rect!=other.rect {self.rect=None;}
        if self.cursor!=other.cursor {self.cursor=None;}
        if self.size!=other.size {self.size=None;}
        if self.color!=other.color {self.color=None;}
    }
}

impl Arg {
    fn integer(self)->Option<u32> {self.value.filter(|_| self.kind==0x200)}
    fn body(self, code:&[u8], argc:usize)->bool {
        self.kind==0x201 && self.push==self.at+10 && word(code,self.at+2)==Some(0x122)
            && dword(code,self.at+4)==Some(4*(argc as u32+1))
    }
}

impl Flow {
    // System commands pop arguments right to left. A branch into the pushes can
    // substitute a different stack, so only the first expression may be a label.
    fn input(&self, at:usize)->Option<&[Arg]> {
        let a=self.inputs.get(&at)?;
        (!self.targets.contains(&at) && !a.iter().enumerate().any(|(i,arg)|
            self.targets.contains(&arg.push) || i>0 && self.targets.contains(&arg.at))).then_some(a)
    }

    fn draw(&self, code:&[u8], at:usize, argc:usize)->Option<Presentation> {
        let [body,flags,window]=self.input(at)? else {return None};
        if flags.kind!=0x200 || !body.body(code,argc) {return None;}
        let id=window.integer().filter(|&n|n<8)?;
        let mut view=Presentation{window:Some(id),..Default::default()};
        // Only contiguous window setup in this basic block is unambiguous. Read
        // it forwards so a computed setter replaces (and hides) an old literal.
        let mut commands=Vec::new();
        let mut begin=body.at;
        while !self.targets.contains(&begin) {
            let Some(prev)=begin.checked_sub(2) else {break};
            let Some(op @ (0x2140|0x2143..=0x2149|0x214f|0x2155|0x215d))=word(code,prev) else {break};
            let Some(args)=self.input(prev) else {break};
            if args.iter().any(|arg|arg.kind!=0x200) {break;}
            let Some(slot)=args.last().and_then(|s|s.integer()) else {break};
            begin=args[0].at;
            if slot==id {
                commands.push((op,args));
                if matches!(op,0x2140|0x215d) {break;}
            }
        }
        for (op,args) in commands.into_iter().rev() {
            let value=|i:usize|args.iter().rev().nth(i)?.integer();
            match (op,args.len()) {
                (0x2140,6)|(0x215d,8) if value(1).is_some_and(|n|n<12)=>{
                    view.rect=value(2).zip(value(3)).zip(value(4).zip(value(5)))
                        .filter(|&(_, (w,h))| (w as i32)>0 && (h as i32)>0)
                        .map(|((x,y),(w,h))|(x as i32,y as i32,w,h));
                }
                (0x2143,2)=>view.size=value(1).filter(|&n|(n as i32)>0),
                (0x2146,3)=>view.color=value(1).filter(|&n|n<=0xffffff),
                // 2145 sets the text area and resets the pen, not the window bounds.
                (0x2145,5)|(0x214f,3)=>view.cursor=value(1).zip(value(2)).map(|(x,y)|(x as i32,y as i32)),
                (0x2144|0x2148,3)|(0x2147|0x2149|0x2155,2)=>{},
                _=>view=Presentation{window:Some(id),..Default::default()},
            }
        }
        Some(view)
    }

    pub(super) fn presentation(&self, code:&[u8], entry:usize, info:&Routine)->Presentation {
        let sites=|flag|info.sites.iter().copied().filter(move |at|self.effects[at]==flag);
        let mut view=sites(DRAW).map(|at|self.draw(code,at,info.argc).unwrap_or_default())
            .reduce(|mut a,b|{a.intersect(b);a}).unwrap_or_default();
        // A helper may log even on a path that skips output. A history string
        // proves only backlog inclusion, not voice ownership or player read state.
        view.history=info.all_log && sites(LOG).all(|at|matches!(self.input(at),Some(a)
            if a.len()==10 && a[..6].iter().all(|v|v.kind==0x200)
                && a[6..].iter().all(|v|v.kind==0x201) && a[7].body(code,info.argc)));
        // Only a direct helper consisting of one history insertion and
        // return proves this is not fresh speech. Other calls may draw too.
        view.history_only=view.history && info.sites.len()==1 && sites(LOG).any(|at|
            self.input(at).and_then(|a|a.first()).is_some_and(|a|a.at==entry)
            && word(code,at+2)==Some(0x411));
        if let (Some(id),Some(last))=(view.window,sites(DRAW).next_back()) {
            view.wait=info.draws_wait && sites(WAIT).next().is_some()
                && sites(WAIT).all(|at|at>last && word(code,at)==Some(0x2153)
                    && matches!(self.input(at),Some([channel,read,slot])
                        if channel.kind==0x200 && read.kind==0x200 && slot.integer()==Some(id)));
        }
        view
    }
}

// Decimal script offsets are kept separate from the helper's local switch.
// That switch only associates strings with button indices. To use the caller's
// switch we must also prove how the selected id became its selector.
#[derive(Clone,Copy,PartialEq)]
enum Term { Number(u32),Local(u32),Global(u32),System(u32),Op(u16) }

fn global(code:&[u8],at:usize)->Option<u32> {
    if word(code,at)?!=0x101 || word(code,at+2)?!=0x200 || word(code,at+4)?!=0x100
        || word(code,at+10)?!=0x20f {return None;}
    dword(code,at+6)
}

fn terms(code:&[u8],at:usize)->Option<(Vec<Term>,usize)> {
    if word(code,at)!=Some(0x200) {return None;}
    let mut p=at+2;
    let mut result=Vec::new();
    while result.len()<=16 {
        let tag=word(code,p)?;
        p+=2;
        if tag==0x20f {return Some((result,p));}
        if (0x160..=0x172).contains(&tag) {result.push(Term::Op(tag));continue;}
        if tag==0x101 {
            result.push(Term::Global(global(code,p-2)?));
            p+=10;
        } else {
            let value=dword(code,p)?;
            result.push(match tag {0x100=>Term::Number(value),0x108=>Term::Local(value),0x10f=>Term::System(value),_=>return None});
            p+=4;
        }
    }
    None
}

impl Flow {
    // The selected index must survive cleanup on the way back to the caller.
    // A history copy of the same value is safe even if its dynamic destination
    // aliases the selector. A second write or an intervening call is not.
    fn preserved(&self, code:&[u8], begin:usize, selector:u32)->Option<()> {
        let mut work=vec![begin];
        let mut seen=std::collections::HashSet::new();
        let mut returns=false;
        while let Some(pc)=work.pop() {
            if !seen.insert(pc) {continue;}
            if seen.len()>256 {return None;}
            let (&end,stop)=self.stops.range(pc..).next()?;
            for &at in self.writes.range(pc..end) {
                if word(code,at)?==0x410 {return None;}
                if global(code,at+2).is_some_and(|n|n!=selector) {continue;}
                let rhs=super::expr(code,at+4,0,&mut Vec::new())?;
                if global(code,rhs)?!=selector || word(code,rhs+12)?!=0x170
                    || word(code,rhs+14)?!=0x20f {return None;}
            }
            match stop.op {
                0x411=>returns=true,
                0x400|0x405|0x407=>work.push(stop.dest),
                0x401..=0x403=>work.extend([stop.end,stop.dest]),
                _=>return None,
            }
        }
        returns.then_some(())
    }

    // 2217 writes system integer 0. Follow the successful fallthrough across
    // guards only, through the local copy and the matching id -> index conversion.
    fn selection(&self, code:&[u8], mut pc:usize, bias:u32)->Option<u32> {
        use Term::*;
        let mut local=None;
        for _ in 0..12 {
            if self.targets.contains(&pc) {return None;}
            if let Some(stop)=self.stops.get(&pc) {
                if !matches!(stop.op,0x401|0x402) {return None;}
                pc=stop.end;
                continue;
            }
            let (values,end)=terms(code,pc)?;
            match values.as_slice() {
                [Local(i),System(0),Op(0x170)] if local.is_none()=>local=Some(*i),
                [Global(g),Local(i),Number(n),Op(0x164),Op(0x170)] if Some(*i)==local && *n==bias=>{
                    self.preserved(code,end,*g)?;
                    return Some(*g);
                }
                _ if values.iter().any(|v|matches!(v,Op(0x170)))=>return None,
                _=>{}
            }
            pc=end;
        }
        None
    }

    pub(super) fn choice_targets(&self, code:&[u8], info:&Routine, pc:usize, count:usize)->Option<Vec<usize>> {
        use Term::*;
        let (index,mut next)=terms(code,pc)?;
        let [Global(selector)]=index.as_slice() else {return None;};
        if self.targets.contains(&pc) || info.menu_cases.len()!=count {return None;}
        let mut inputs=info.sites.iter().filter(|at|self.effects[at]==BUTTON);
        let button=*inputs.next()?;
        let [id,slot]=self.input(button)? else {return None;};
        if inputs.next().is_some() {return None;}
        let group=slot.integer()?;
        let (expr,_)=terms(code,id.at)?;
        let [Number(bias),Local(i),Op(0x163)]=expr.as_slice() else {return None;};
        let mut arm=*info.menu_cases.first()?;
        if self.case_vars.get(&arm)!=Some(i) {return None;}
        for &at in &info.menu_cases {
            if at!=arm || self.targets.contains(&at) {return None;}
            arm=self.stops.get(&at)?.end;
        }
        let mut selects=info.sites.iter().filter(|at|self.effects[at]==SELECT);
        let select=*selects.next()?;
        if selects.next().is_some() || select<=button
            || !matches!(self.input(select),Some([s]) if s.integer()==Some(group))
            || self.selection(code,select+2,*bias)?!=*selector {return None;}

        let mut destinations=vec![None;count];
        for _ in 0..count {
            let stop=self.stops.get(&next)?;
            if stop.op!=0x403 || self.targets.contains(&next) {return None;}
            let jump=destinations.get_mut(dword(code,next+2)? as usize)?;
            if jump.replace(stop.dest).is_some() {return None;}
            next=stop.end;
        }
        if word(code,next)==Some(0x403) {return None;}
        destinations.into_iter().collect()
    }
}
